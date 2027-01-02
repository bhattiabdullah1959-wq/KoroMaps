/**
 * Public transport planning over the saved Victorian timetable
 * (scripts/build-pt-fixture.py, from the official PTV GTFS Schedule feed).
 *
 * The planner is offline and timetable-based: trains, trams, city and town
 * buses and regional coaches and buses leave at their scheduled times, one
 * ride or two rides with one change. Weekday public holidays use the Sunday
 * timetable, with the Saturday timetable as fallback. Walking to and from
 * stops is an estimate (straight-line distance plus 25% at 4.8 km/h), not a
 * footpath route. There are no live delays.
 */
import { appUrl } from './base.ts';
import { ACT_PUBLIC_HOLIDAYS, NSW_PUBLIC_HOLIDAYS, NT_PUBLIC_HOLIDAYS, QLD_PUBLIC_HOLIDAYS, SA_PUBLIC_HOLIDAYS, TAS_PUBLIC_HOLIDAYS, WA_PUBLIC_HOLIDAYS, isPublicHoliday } from './fares.ts';
import { activeRegion } from './region.ts';
import { metresBetween, type LngLat } from './geo.ts';
import type { RouteResult } from './network.ts';

export type TransitMode = 'train' | 'tram' | 'coach' | 'bus';

export type TransitRoute = { id: number; short: string; long: string; mode: TransitMode; colour: string };
export type TransitStop = { id: number; name: string; lng: number; lat: number };
export type TransitPattern = {
  id: number;
  route: number;
  dir: number;
  stops: { stop: number; offset: number }[];
  deps: [number[], number[], number[]];
};
export type TransitMeta = {
  source: string;
  licence: string;
  attribution: string;
  sourceUrl: string;
  exported: string;
  validFrom: string;
  validTo: string;
  days: { wd: string; sat: string; sun: string };
};
export type TransitOccurrence = { pattern: number; index: number };
export type TransitNetwork = {
  meta: TransitMeta;
  routes: TransitRoute[];
  stops: TransitStop[];
  patterns: TransitPattern[];
  occurrences: Map<number, TransitOccurrence[]>;
  grid: Map<string, number[]>;
};

export type TransitFile = {
  format: string;
  source: string;
  licence: string;
  attribution: string;
  sourceUrl: string;
  exported: string;
  validFrom: string;
  validTo: string;
  days: { wd: string; sat: string; sun: string };
  names: string[];
  routes: [string, string, string, string][];
  stops: [number, number, number][];
  patterns: [number, number, [number, number][], number[], number[], number[]][];
};

const GRID = 0.02;
/** 4.8 km/h in metres per minute. */
const WALK_M_PER_MIN = 80;
/**
 * Street detour applied to straight-line walking distances: straight-line plus 25%.
 * Measured walking routes are commonly 1.15-1.27 times crow-flies in grid cities and
 * about 1.30 in mixed central networks, up to 1.40 in car-based suburbs (Boeing 2019,
 * circuity of walkable and drivable networks); pedestrian guidance treats detours of
 * 1.0-1.25 as acceptable. The older 1.2 (plus 20%) sat at the low, optimistic end.
 */
const WALK_DETOUR = 1.25;
/** How far a stop may be from the start or destination, straight line. */
export const MAX_STOP_WALK_M = 2500;
/** How far apart two stops may be for a walking change. */
const TRANSFER_MAX_M = 200;
/** Minutes kept between arriving and boarding the next service at the same stop. */
const TRANSFER_BUFFER_MIN = 2;

function cellKey(lng: number, lat: number): string {
  return `${Math.floor(lng / GRID)}:${Math.floor(lat / GRID)}`;
}

export function toTransitNetwork(file: TransitFile): TransitNetwork {
  const routes: TransitRoute[] = file.routes.map((r, i) => ({
    id: i,
    short: r[0],
    long: r[1],
    mode: (['train', 'tram', 'coach', 'bus'].includes(r[2]) ? r[2] : 'bus') as TransitMode,
    colour: r[3] ?? '',
  }));
  const stops: TransitStop[] = file.stops.map((s, i) => ({
    id: i,
    name: file.names[s[0]] ?? '',
    lat: s[1],
    lng: s[2],
  }));
  const occurrences = new Map<number, TransitOccurrence[]>();
  const grid = new Map<string, number[]>();
  for (const s of stops) {
    const key = cellKey(s.lng, s.lat);
    const list = grid.get(key);
    if (list) list.push(s.id);
    else grid.set(key, [s.id]);
  }
  const patterns: TransitPattern[] = file.patterns.map((p, i) => {
    const pattern: TransitPattern = {
      id: i,
      route: p[0],
      dir: p[1],
      stops: p[2].map(([stop, offset]) => ({ stop, offset })),
      deps: [p[3], p[4], p[5]],
    };
    for (let j = 0; j < pattern.stops.length; j++) {
      const stop = pattern.stops[j].stop;
      const list = occurrences.get(stop);
      if (list) list.push({ pattern: i, index: j });
      else occurrences.set(stop, [{ pattern: i, index: j }]);
    }
    return pattern;
  });
  const meta: TransitMeta = {
    source: file.source,
    licence: file.licence,
    attribution: file.attribution,
    sourceUrl: file.sourceUrl,
    exported: file.exported,
    validFrom: file.validFrom,
    validTo: file.validTo,
    days: file.days,
  };
  return { meta, routes, stops, patterns, occurrences, grid };
}

// ---- Melbourne clock -------------------------------------------------------

/** A chosen departure: local date as YYYYMMDD and minutes after midnight. */
export type LeaveAt = { ymd: string; minutes: number };

/** True when a chosen departure is before the current Melbourne minute. */
export function isPastDeparture(when: LeaveAt, now: MelbourneTime = melbourneTime()): boolean {
  return when.ymd < now.ymd || (when.ymd === now.ymd && when.minutes < now.minutes);
}

/**
 * A picked or typed date (YYYYMMDD) with the clock time already chosen. A day before
 * today is refused (null); today with a time that has already gone starts from the
 * current minute.
 */
export function departureOnDate(ymd: string, minutes: number, now: MelbourneTime = melbourneTime()): LeaveAt | null {
  if (ymd < now.ymd) return null;
  const next = ymd === now.ymd && minutes < now.minutes ? now.minutes : minutes;
  return { ymd, minutes: next };
}

/**
 * One press of the 15-minute earlier or later button, checked against the live clock.
 * Leaving now, or a chosen time the clock has already passed, steps from the live
 * clock; a chosen time still ahead steps from itself. Null when the step would land
 * in the past (nothing changes).
 */
export function stepDeparture(leaveAt: LeaveAt | null, delta: number, now: MelbourneTime = melbourneTime()): LeaveAt | null {
  const base = leaveAt === null || isPastDeparture(leaveAt, now) ? { ymd: now.ymd, minutes: now.minutes } : leaveAt;
  const next = { ymd: base.ymd, minutes: Math.max(0, Math.min(1439, base.minutes + delta)) };
  return isPastDeparture(next, now) ? null : next;
}

export type MelbourneTime = {
  /** Minutes after midnight in Melbourne. */
  minutes: number;
  /** 0 weekday, 1 Saturday, 2 Sunday — the order the fixture's departure lists use. */
  dayIndex: 0 | 1 | 2;
  /** Local date as YYYYMMDD. */
  ymd: string;
  /** 0 Monday … 6 Sunday. */
  weekday: number;
};

const WEEKDAY_INDEX: Record<string, number> = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

/**
 * The timetable day table for a departure: Saturday (1), Sunday (2), a
 * weekday Victorian public holiday (2, the Sunday timetable), or another
 * weekday (0). `melbourneTime`/`melbourneTimeOn` keep their weekday-based
 * dayIndex because fares and date logic rely on it; the planner uses this.
 */
export function transitServiceDay(when: Pick<MelbourneTime, 'weekday' | 'dayIndex' | 'ymd'>): 0 | 1 | 2 {
  if (when.weekday === 5) return 1;
  if (when.weekday === 6) return 2;
  return isTransitHoliday(when.ymd) ? 2 : 0;
}

/** True for a public holiday on the active region's timetable list (Victoria by default). */
function isTransitHoliday(ymd: string): boolean {
  if (activeRegion.id === 'act') return ACT_PUBLIC_HOLIDAYS.has(ymd);
  if (activeRegion.id === 'tas') return TAS_PUBLIC_HOLIDAYS.has(ymd);
  if (activeRegion.id === 'nt') return NT_PUBLIC_HOLIDAYS.has(ymd);
  if (activeRegion.id === 'sa') return SA_PUBLIC_HOLIDAYS.has(ymd);
  if (activeRegion.id === 'wa') return WA_PUBLIC_HOLIDAYS.has(ymd);
  if (activeRegion.id === 'qld') return QLD_PUBLIC_HOLIDAYS.has(ymd);
  if (activeRegion.id === 'nsw') return NSW_PUBLIC_HOLIDAYS.has(ymd);
  return isPublicHoliday(ymd);
}

/** True for a public holiday of the active region that falls Monday to Friday. */
function isWeekdayHoliday(ymd: string): boolean {
  return melbourneTimeOn(ymd, 0).weekday < 5 && isTransitHoliday(ymd);
}

/** Timetable tables to try in order: Sunday then Saturday on a weekday holiday. */
function serviceDaysFor(when: Pick<MelbourneTime, 'weekday' | 'dayIndex' | 'ymd'>): (0 | 1 | 2)[] {
  return isWeekdayHoliday(when.ymd) ? [2, 1] : [transitServiceDay(when)];
}

export function melbourneTime(now: Date = new Date()): MelbourneTime {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Australia/Melbourne',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts: Record<string, string> = {};
  for (const p of fmt.formatToParts(now)) parts[p.type] = p.value;
  const weekday = WEEKDAY_INDEX[parts.weekday] ?? 1;
  const dayIndex = (weekday === 5 ? 1 : weekday === 6 ? 2 : 0) as 0 | 1 | 2;
  return {
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    dayIndex,
    ymd: `${parts.year}${parts.month}${parts.day}`,
    weekday,
  };
}

// ---- formatting ------------------------------------------------------------

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "09:42" from minutes after midnight, wrapping past midnight. */
export function formatClock(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** "20261215" to "15 Dec 2026". */
export function formatYmd(ymd: string): string {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(4, 6));
  const d = Number(ymd.slice(6, 8));
  if (!y || !m || !d) return ymd;
  return `${d} ${MONTHS[m - 1] ?? ''} ${y}`;
}

/** MelbourneTime for a calendar date (YYYYMMDD) at a minute of the day. */
export function melbourneTimeOn(ymd: string, minutes: number): MelbourneTime {
  const d = new Date(Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(4, 6)) - 1, Number(ymd.slice(6, 8))));
  const weekday = (d.getUTCDay() + 6) % 7; // 0 Monday … 6 Sunday
  const dayIndex = (weekday === 5 ? 1 : weekday === 6 ? 2 : 0) as 0 | 1 | 2;
  return { minutes, dayIndex, ymd, weekday };
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** "20261215" to "Tue 15 Dec 2026". */
export function formatYmdWeekday(ymd: string): string {
  const { weekday } = melbourneTimeOn(ymd, 0);
  return `${DAYS[weekday]} ${formatYmd(ymd)}`;
}

/** A typed date in day/month/year order (19/12/2026; a one-digit day or month is fine) as YYYYMMDD; null when malformed or impossible. */
export function inputDateToYmd(value: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = Number(m[3]);
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return `${m[3]}${String(mo).padStart(2, '0')}${String(d).padStart(2, '0')}`;
}

/** "20261219" as "19/12/2026" (Australian day/month/year order). */
export function ymdToInputDate(ymd: string): string {
  return `${ymd.slice(6, 8)}/${ymd.slice(4, 6)}/${ymd.slice(0, 4)}`;
}

/** A typed 24-hour time (HH:MM, or H:MM; 09:30 to 23:59, 0:00 to 9:59) as minutes after midnight; null when malformed. */
export function inputTimeToMinutes(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December',
];

/** Full month name and year for the calendar heading, e.g. "December 2026"; month is 1–12. */
export function formatMonthYear(year: number, month: number): string {
  return `${MONTHS_LONG[month - 1] ?? ''} ${year}`;
}

/** Previous or next month; month is 1–12. */
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const total = year * 12 + (month - 1) + delta;
  return { year: Math.floor(total / 12), month: (total % 12) + 1 };
}

/** Calendar cells for one month, Monday first: blanks before the 1st, then YYYYMMDD for each day. */
export function calendarCells(year: number, month: number): (string | null)[] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7; // 0 Monday … 6 Sunday
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(`${year}${String(month).padStart(2, '0')}${String(d).padStart(2, '0')}`);
  return cells;
}

export const TRANSIT_MODE_LABEL: Record<TransitMode, string> = {
  train: 'Train',
  tram: 'Tram',
  coach: 'Coach',
  bus: 'Bus',
};

// ---- plan types ------------------------------------------------------------

export type TransitWalkLeg = {
  kind: 'walk';
  /** Estimated street metres (straight-line distance plus 25%). */
  metres: number;
  minutes: number;
  fromName: string;
  toName: string;
  startMin: number;
  endMin: number;
};

export type TransitRideLeg = {
  kind: 'ride';
  mode: TransitMode;
  route: TransitRoute;
  board: TransitStop;
  alight: TransitStop;
  departMin: number;
  arriveMin: number;
  /** Stops passed, not counting the boarding stop. */
  stops: number;
  metres: number;
  /** Name of the last stop on the pattern, shown as "towards …". */
  towards: string;
};

export type TransitLeg = TransitWalkLeg | TransitRideLeg;

export type TransitPlan = {
  legs: TransitLeg[];
  /** Clock minute the trip starts (now). */
  startMin: number;
  /** Clock minute of arrival at the destination; may be past midnight. */
  arriveMin: number;
  totalS: number;
  walkM: number;
  rideM: number;
  rides: number;
  dayIndex: 0 | 1 | 2;
  dayLabel: string;
  /** Set when the departure date is outside the saved feed window. */
  dateNote: string | null;
  /** Ride plus walking geometry for the map, start to destination. */
  coordinates: LngLat[];
  /** True when walking straight there is quicker than any ride (short trips). */
  walkOnly: boolean;
};

export type TransitResult = { ok: true; plan: TransitPlan } | { ok: false; error: string };

// ---- planner ---------------------------------------------------------------

function nearby(net: TransitNetwork, point: LngLat, maxM: number): { stop: TransitStop; metres: number }[] {
  const span = Math.max(1, Math.ceil(maxM / (GRID * 111320 * 0.8)));
  const cx = Math.floor(point[0] / GRID);
  const cy = Math.floor(point[1] / GRID);
  const out: { stop: TransitStop; metres: number }[] = [];
  for (let ix = cx - span; ix <= cx + span; ix++) {
    for (let iy = cy - span; iy <= cy + span; iy++) {
      const list = net.grid.get(`${ix}:${iy}`);
      if (!list) continue;
      for (const id of list) {
        const stop = net.stops[id];
        const metres = metresBetween(point, [stop.lng, stop.lat]);
        if (metres <= maxM) out.push({ stop, metres });
      }
    }
  }
  out.sort((a, b) => a.metres - b.metres);
  return out;
}

function inside(target: number[], value: number): number {
  let lo = 0;
  let hi = target.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (target[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

type Ride = { pattern: number; boardIdx: number; alightIdx: number; dep: number; arr: number; transferM: number };
type Label = { at: number; rides: Ride[]; firstStop: number; accessM: number; accessMin: number; transferM: number };
type Candidate = Label & { lastAlight: number; totalWalkM: number };

/** After the last trip of the day, the next morning's table is tried only for trips that arrive before this many minutes after midnight (04:00). */
export const ROLLOVER_ARRIVE_BEFORE_MIN = 4 * 60;

/**
 * Plans a trip from `from` to `to` starting at `when` (Melbourne time). Direct
 * rides win on earliest arrival; if none reaches the destination, one change is
 * tried, and a second change only when neither found a route. When nothing is
 * left on the chosen day's table, the early morning of the next day is tried
 * (trips that arrive before 04:00), with the walk still starting at `when`.
 * Returns an error message when no stop is in reach or nothing runs.
 */
export function planTransit(
  net: TransitNetwork,
  from: LngLat,
  to: LngLat,
  when: MelbourneTime,
  destName = 'this place',
  originName = 'your start point',
  suggestTomorrow = true,
): TransitResult {
  const serviceDays = serviceDaysFor(when);
  const day = serviceDays[0];
  const startMin = when.minutes;
  const dayName = (d: 0 | 1 | 2) => `${['Weekday', 'Saturday', 'Sunday'][d]}, ${formatYmd(net.meta.days[(['wd', 'sat', 'sun'] as const)[d]])}`;
  // Outside the saved window, and a weekday public holiday uses the Sunday timetable
  // (or the Saturday timetable when the Sunday table has no service), so name both
  // limits for whichever day the trips come from.
  const notesFor = (ymd: string, d: 0 | 1 | 2): string | null => {
    const outside = (ymd < net.meta.validFrom || ymd > net.meta.validTo) && net.meta.validFrom && net.meta.validTo
      ? `The saved timetable covers ${formatYmd(net.meta.validFrom)} to ${formatYmd(net.meta.validTo)}. This date is outside that window, so check times before you travel.`
      : null;
    const holiday = isWeekdayHoliday(ymd)
      ? activeRegion.id === 'vic'
        ? `${formatYmd(ymd)} is a Victorian public holiday: this plan uses the ${d === 1 ? 'Saturday' : 'Sunday'} timetable.`
        : `${formatYmd(ymd)} is a public holiday in ${activeRegion.name}: this plan uses the ${d === 1 ? 'Saturday' : 'Sunday'} timetable.`
      : null;
    return [outside, holiday].filter(Boolean).join(' ') || null;
  };
  const dateNote = notesFor(when.ymd, day);
  const fromLabel = originName === 'your start point' ? 'Your start' : originName;

  // Short trips: walking straight there is offered when no ride gets in sooner.
  const directM = metresBetween(from, to);
  const walkOnlyM = Math.round(directM * WALK_DETOUR);
  const walkOnlyMin = (directM * WALK_DETOUR) / WALK_M_PER_MIN;
  const walkOnlyAllowed = directM <= MAX_STOP_WALK_M;
  const walkOnly = (): TransitResult => ({
    ok: true,
    plan: {
      legs: [
        {
          kind: 'walk',
          metres: walkOnlyM,
          minutes: walkOnlyMin,
          fromName: fromLabel,
          toName: destName,
          startMin,
          endMin: startMin + walkOnlyMin,
        },
      ],
      startMin,
      arriveMin: startMin + walkOnlyMin,
      totalS: Math.max(60, Math.round(walkOnlyMin * 60)),
      walkM: walkOnlyM,
      rideM: 0,
      rides: 0,
      dayIndex: day,
      dayLabel: dayName(day),
      dateNote,
      coordinates: [from, to],
      walkOnly: true,
    },
  });

  // All stops within reach each side, so a coach terminal or station is not crowded out
  // by closer tram and bus stops in the city.
  const accessList = nearby(net, from, MAX_STOP_WALK_M);
  if (accessList.length === 0) {
    if (walkOnlyAllowed) return walkOnly();
    return {
      ok: false,
      error: `No train, tram, coach or bus stop within ${MAX_STOP_WALK_M / 1000} km of ${originName} on the saved timetable.`,
    };
  }
  const egressList = nearby(net, to, MAX_STOP_WALK_M);
  if (egressList.length === 0) {
    if (walkOnlyAllowed) return walkOnly();
    return {
      ok: false,
      error: `No train, tram, coach or bus stop within ${MAX_STOP_WALK_M / 1000} km of ${destName} on the saved timetable.`,
    };
  }
  const access = accessList.map((a) => ({
    stop: a.stop,
    walkM: Math.round(a.metres * WALK_DETOUR),
    walkMin: (a.metres * WALK_DETOUR) / WALK_M_PER_MIN,
  }));
  const egress = new Map<number, { metres: number; minutes: number }>();
  let minEgress = Infinity;
  for (const e of egressList) {
    const metres = Math.round(e.metres * WALK_DETOUR);
    const minutes = (e.metres * WALK_DETOUR) / WALK_M_PER_MIN;
    egress.set(e.stop.id, { metres, minutes });
    if (minutes < minEgress) minEgress = minutes;
  }

  // Finds the earliest-arriving trip on one day table, starting `startTable` minutes
  // after that table's midnight. Minutes returned are in that table's own clock.
  const search = (day: 0 | 1 | 2, startTable: number): Candidate | null => {
  let best: Candidate | null = null;
  const consider = (cand: Candidate) => {
    if (!best) {
      best = cand;
      return;
    }
    if (cand.at < best.at - 1e-9) best = cand;
    else if (Math.abs(cand.at - best.at) <= 1e-9) {
      if (cand.rides.length < best.rides.length) best = cand;
      else if (cand.rides.length === best.rides.length && cand.totalWalkM < best.totalWalkM) best = cand;
    }
  };

  const label1 = new Map<number, Label>();
  for (const a of access) {
    const readyAt = startTable + a.walkMin;
    for (const occ of net.occurrences.get(a.stop.id) ?? []) {
      const p = net.patterns[occ.pattern];
      const deps = p.deps[day];
      if (!deps || deps.length === 0) continue;
      const firstOff = p.stops[0].offset;
      const boardOff = p.stops[occ.index].offset;
      // Table times are for the first stop of the trip; move them to the stop where you board.
      const boardFrom = boardOff - firstOff;
      const k = inside(deps, readyAt - boardFrom);
      if (k >= deps.length) continue;
      const dep = deps[k] + boardFrom;
      const lastOff = p.stops[p.stops.length - 1].offset;
      if (best && dep + (lastOff - boardOff) + minEgress >= best.at - 1e-9) continue;
      for (let j = occ.index + 1; j < p.stops.length; j++) {
        const stop = p.stops[j].stop;
        const arr = dep + (p.stops[j].offset - boardOff);
        if (best && arr + minEgress >= best.at - 1e-9) break;
        const ride: Ride = { pattern: p.id, boardIdx: occ.index, alightIdx: j, dep, arr, transferM: 0 };
        const prev = label1.get(stop);
        if (!prev || arr < prev.at) {
          label1.set(stop, {
            at: arr,
            rides: [ride],
            firstStop: a.stop.id,
            accessM: a.walkM,
            accessMin: a.walkMin,
            transferM: 0,
          });
        }
        const eg = egress.get(stop);
        if (eg && stop !== a.stop.id) {
          consider({
            at: arr + eg.minutes,
            rides: [ride],
            firstStop: a.stop.id,
            accessM: a.walkM,
            accessMin: a.walkMin,
            transferM: 0,
            lastAlight: stop,
            totalWalkM: a.walkM + eg.metres,
          });
        }
      }
    }
  }

  // One change: from every stop reached by a first ride, try a second ride that
  // leaves from the same stop or one within a short walk. When no direct or
  // one-change route is found, the same step runs once more from the two-ride
  // stops, which allows a second change.
  const explore = (labels: Map<number, Label>, record: Map<number, Label> | null) => {
    const reached = [...labels.entries()].sort((a, b) => a[1].at - b[1].at);
    for (const [stopIdx, lab] of reached) {
      if (best && lab.at + minEgress + TRANSFER_BUFFER_MIN >= best.at - 1e-9) break;
      const lastPattern = lab.rides[lab.rides.length - 1].pattern;
      const here = net.stops[stopIdx];
      const boards: { stop: number; extraMin: number; extraM: number }[] = [
        { stop: stopIdx, extraMin: TRANSFER_BUFFER_MIN, extraM: 0 },
      ];
      for (const n of nearby(net, [here.lng, here.lat], TRANSFER_MAX_M)) {
        if (n.stop.id === stopIdx) continue;
        const metres = Math.round(n.metres * WALK_DETOUR);
        boards.push({ stop: n.stop.id, extraMin: TRANSFER_BUFFER_MIN + metres / WALK_M_PER_MIN, extraM: metres });
      }
      for (const b of boards) {
        const readyAt = lab.at + b.extraMin;
        if (best && readyAt + minEgress >= best.at - 1e-9) continue;
        for (const occ of net.occurrences.get(b.stop) ?? []) {
          if (occ.pattern === lastPattern) continue;
          const p = net.patterns[occ.pattern];
          const deps = p.deps[day];
          if (!deps || deps.length === 0) continue;
          const firstOff = p.stops[0].offset;
          const boardOff = p.stops[occ.index].offset;
          // Table times are for the first stop of the trip; move them to the stop where you board.
          const boardFrom = boardOff - firstOff;
          const k = inside(deps, readyAt - boardFrom);
          if (k >= deps.length) continue;
          const dep = deps[k] + boardFrom;
          const lastOff = p.stops[p.stops.length - 1].offset;
          if (best && dep + (lastOff - boardOff) + minEgress >= best.at - 1e-9) continue;
          for (let j = occ.index + 1; j < p.stops.length; j++) {
            const stop = p.stops[j].stop;
            const arr = dep + (p.stops[j].offset - boardOff);
            if (best && arr + minEgress >= best.at - 1e-9) break;
            if (stop === lab.firstStop) continue;
            const ride: Ride = { pattern: p.id, boardIdx: occ.index, alightIdx: j, dep, arr, transferM: b.extraM };
            // Keep the best two-ride arrival at every stop while no route is known yet.
            // A two-ride arrival that is no earlier than the one-ride arrival at the same
            // stop is dropped: the third ride could leave from the one-ride label instead.
            if (record && !best) {
              const one = label1.get(stop);
              const prev = record.get(stop);
              if ((!one || arr < one.at) && (!prev || arr < prev.at)) {
                record.set(stop, {
                  at: arr,
                  rides: [...lab.rides, ride],
                  firstStop: lab.firstStop,
                  accessM: lab.accessM,
                  accessMin: lab.accessMin,
                  transferM: lab.transferM + b.extraM,
                });
              }
            }
            const eg = egress.get(stop);
            if (!eg) continue;
            const total = arr + eg.minutes;
            if (best && total > best.at + 1e-9) continue;
            consider({
              at: total,
              rides: [...lab.rides, ride],
              firstStop: lab.firstStop,
              accessM: lab.accessM,
              accessMin: lab.accessMin,
              transferM: lab.transferM + b.extraM,
              lastAlight: stop,
              totalWalkM: lab.accessM + lab.transferM + b.extraM + eg.metres,
            });
          }
        }
      }
    }
  };
  const label2 = new Map<number, Label>();
  explore(label1, label2);
  if (!best && label2.size > 0) explore(label2, null);
  return best;
  };

  let best: Candidate | null = null;
  let planDay: 0 | 1 | 2 = day;
  // A weekday public holiday uses the Sunday table first; if it has no trip for this
  // journey, the Saturday table is tried before giving up or rolling over.
  for (const d of serviceDays) {
    const found = search(d, startMin);
    if (found) {
      best = found;
      planDay = d;
      break;
    }
  }
  let offset = 0;
  let planYmd = when.ymd;
  // Nothing is left on this day's table. Look at the early morning of the next day, where
  // the timetable keeps the trips that run on after midnight: the walk to the stop still
  // starts now, so a plan at 23:50 can catch the 00:10 train. Only trips that arrive
  // before 04:00 count as part of tonight; anything later would mean waiting hours at a
  // stop, so it is left to the "no service" message below.
  if (!best) {
    const nextYmd = addDaysYmd(when.ymd, 1);
    const nextWhen = melbourneTimeOn(nextYmd, 0);
    for (const d of serviceDaysFor(nextWhen)) {
      const next = search(d, startMin - 1440);
      if (next && next.at < ROLLOVER_ARRIVE_BEFORE_MIN) {
        best = next;
        offset = 1440;
        planDay = d;
        planYmd = nextYmd;
        break;
      }
    }
  }

  if (walkOnlyAllowed && (!best || startMin + walkOnlyMin <= best.at + offset + 0.5)) return walkOnly();

  if (!best) {
    // No service is left today. Look at the next day from its first minute, once,
    // so the message can name tomorrow's first trip instead of only saying no.
    let hint = '';
    if (suggestTomorrow) {
      const nextYmd = addDaysYmd(when.ymd, 1);
      const next = planTransit(net, from, to, melbourneTimeOn(nextYmd, 0), destName, originName, false);
      const firstRide = next.ok && !next.plan.walkOnly ? next.plan.legs.find((l): l is TransitRideLeg => l.kind === 'ride') : undefined;
      if (next.ok && firstRide) {
        hint =
          ` No service is left today. Tomorrow (${formatYmdWeekday(nextYmd)}) the first trip leaves ` +
          `${firstRide.board.name} at ${formatClock(firstRide.departMin)} and arrives at ${formatClock(next.plan.arriveMin)}.`;
      }
    }
    return {
      ok: false,
      error:
        `No public transport route to ${destName} at this time on the saved timetable. ` +
        'It covers trains, trams, city and town buses, and regional coaches.' +
        (dateNote ? ` ${dateNote}` : '') +
        hint,
    };
  }

  const chosen: Candidate = best;
  const legs: TransitLeg[] = [];
  const coordinates: LngLat[] = [from];
  const firstRide = chosen.rides[0];
  const firstPattern = net.patterns[firstRide.pattern];
  const firstBoard = net.stops[firstPattern.stops[firstRide.boardIdx].stop];
  legs.push({
    kind: 'walk',
    metres: chosen.accessM,
    minutes: chosen.accessMin,
    fromName: fromLabel,
    toName: firstBoard.name,
    startMin,
    endMin: startMin + chosen.accessMin,
  });
  coordinates.push([firstBoard.lng, firstBoard.lat]);

  let rideM = 0;
  let totalWalkM = chosen.accessM;
  for (let r = 0; r < chosen.rides.length; r++) {
    const ride = chosen.rides[r];
    const p = net.patterns[ride.pattern];
    const route = net.routes[p.route];
    const board = net.stops[p.stops[ride.boardIdx].stop];
    const alight = net.stops[p.stops[ride.alightIdx].stop];
    let metres = 0;
    let prev: LngLat = [board.lng, board.lat];
    for (let j = ride.boardIdx + 1; j <= ride.alightIdx; j++) {
      const s = net.stops[p.stops[j].stop];
      const c: LngLat = [s.lng, s.lat];
      metres += metresBetween(prev, c);
      coordinates.push(c);
      prev = c;
    }
    rideM += metres;
    legs.push({
      kind: 'ride',
      mode: route.mode,
      route,
      board,
      alight,
      departMin: ride.dep + offset,
      arriveMin: ride.arr + offset,
      stops: ride.alightIdx - ride.boardIdx,
      metres: Math.round(metres),
      towards: net.stops[p.stops[p.stops.length - 1].stop].name,
    });
    if (r < chosen.rides.length - 1) {
      const nextRide = chosen.rides[r + 1];
      const np = net.patterns[nextRide.pattern];
      const nextBoard = net.stops[np.stops[nextRide.boardIdx].stop];
      if (nextRide.transferM > 0) {
        const minutes = nextRide.transferM / WALK_M_PER_MIN;
        totalWalkM += nextRide.transferM;
        legs.push({
          kind: 'walk',
          metres: nextRide.transferM,
          minutes,
          fromName: alight.name,
          toName: nextBoard.name,
          startMin: ride.arr + offset,
          endMin: ride.arr + offset + minutes,
        });
        coordinates.push([nextBoard.lng, nextBoard.lat]);
      }
    }
  }

  const lastRide = chosen.rides[chosen.rides.length - 1];
  const lastPattern = net.patterns[lastRide.pattern];
  const lastAlight = net.stops[lastPattern.stops[lastRide.alightIdx].stop];
  const eg = egress.get(lastAlight.id);
  if (!eg) return { ok: false, error: 'The public transport plan could not be completed.' };
  totalWalkM += eg.metres;
  coordinates.push(to);
  legs.push({
    kind: 'walk',
    metres: eg.metres,
    minutes: eg.minutes,
    fromName: lastAlight.name,
    toName: destName,
    startMin: chosen.at - eg.minutes + offset,
    endMin: chosen.at + offset,
  });

  const arriveAbs = chosen.at + offset;
  const plan: TransitPlan = {
    legs,
    startMin,
    arriveMin: arriveAbs,
    totalS: Math.max(60, Math.round((arriveAbs - startMin) * 60)),
    walkM: totalWalkM,
    rideM: Math.round(rideM),
    rides: chosen.rides.length,
    dayIndex: planDay,
    dayLabel: dayName(planDay),
    dateNote: notesFor(planYmd, planDay),
    coordinates,
    walkOnly: false,
  };
  return { ok: true, plan };
}

function addDaysYmd(ymd: string, days: number): string {
  const d = new Date(Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(4, 6)) - 1, Number(ymd.slice(6, 8)) + days));
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
}

/**
 * The calendar day a plan starts on: the day of the first touch-on, so the fares follow it.
 * With "Arrive by", a trip whose arrival minute is 24:00 or later left on the day before the
 * chosen arrival date. A "Leave at" plan starts on its chosen day, even when it arrives
 * after midnight.
 */
export function tripStartYmd(
  arriveBy: boolean,
  leaveAt: LeaveAt | null,
  plan: Pick<TransitPlan, 'arriveMin'> | null,
  todayYmd: string,
): string {
  const day = leaveAt?.ymd ?? todayYmd;
  return arriveBy && leaveAt && plan && plan.arriveMin >= 1440 ? addDaysYmd(day, -1) : day;
}

/**
 * The myki fare day (YYYYMMDD) for a plan: the day the first touch-on falls in, which can
 * differ from the day the trip leaves or arrives. A new myki day starts at 03:00 (Transport
 * Victoria: "A new day of myki fares begins at 3am"), so a first ride after midnight and
 * before 03:00 belongs to the day before. The plan's clock minutes count from midnight of
 * its start day (tripStartYmd) and can pass 24:00 for a trip that runs past midnight.
 */
export function mykiFareDayYmd(planStartYmd: string, plan: Pick<TransitPlan, 'legs'> | null): string {
  const ride = plan ? plan.legs.find((l): l is TransitRideLeg => l.kind === 'ride') : undefined;
  if (!ride) return planStartYmd;
  return addDaysYmd(planStartYmd, Math.floor((ride.departMin - 3 * 60) / 1440));
}

/**
 * Plans a trip through ordered waypoints, leaving when at the first point and
 * taking the next leg from the arrival time of the one before it. If any leg has
 * no service, the error names the stop that failed, or both ends of the last leg
 * when the trip cannot reach its destination. Stops are never reordered.
 */
export function planTransitVia(
  net: TransitNetwork,
  from: LngLat,
  via: LngLat[],
  to: LngLat,
  when: MelbourneTime,
  destName = 'this place',
  originName = 'your start point',
  viaNames: string[] = [],
): TransitResult {
  if (via.length === 0) return planTransit(net, from, to, when, destName, originName);
  const points = [from, ...via, to];
  const legs: TransitLeg[] = [];
  const coordinates: LngLat[] = [];
  let currentWhen = when;
  let absoluteNow = when.minutes;
  let totalWalkM = 0;
  let totalRideM = 0;
  let totalRides = 0;
  let allWalk = true;
  const notes = new Set<string>();
  let firstPlan: TransitPlan | null = null;
  for (let i = 1; i < points.length; i++) {
    const isLast = i === points.length - 1;
    const segDest = isLast ? destName : viaNames[i - 1] ?? `stop ${i}`;
    const segOrigin = i === 1 ? originName : viaNames[i - 2] ?? `stop ${i - 1}`;
    const res = planTransit(net, points[i - 1], points[i], currentWhen, segDest, segOrigin);
    if (!res.ok) {
      // The first leg fails at the first stop; a middle leg at the stop it cannot reach; the last
      // leg is the trip to the destination, so name both ends instead of calling it a stop.
      const prefix = isLast
        ? (i === 1 ? '' : `Could not plan the trip from ${segOrigin} to ${segDest}. `)
        : `Could not plan the stop at ${segDest}. `;
      return { ok: false, error: `${prefix}${res.error}` };
    }
    const p = res.plan;
    if (i === 1) firstPlan = p;
    const elapsed = p.arriveMin - p.startMin;
    absoluteNow += elapsed;
    const dayShift = Math.floor(absoluteNow / 1440);
    currentWhen = melbourneTimeOn(addDaysYmd(when.ymd, dayShift), ((absoluteNow % 1440) + 1440) % 1440);
    for (const leg of p.legs) legs.push(leg);
    for (const c of p.coordinates) {
      const last = coordinates[coordinates.length - 1];
      if (last && last[0] === c[0] && last[1] === c[1]) continue;
      coordinates.push(c);
    }
    totalWalkM += p.walkM;
    totalRideM += p.rideM;
    totalRides += p.rides;
    allWalk = allWalk && p.walkOnly;
    if (p.dateNote) notes.add(p.dateNote);
  }
  const firstDay = firstPlan?.dayIndex ?? transitServiceDay(when);
  const dayKey = (['wd', 'sat', 'sun'] as const)[firstDay];
  const dayLabel = `${['Weekday', 'Saturday', 'Sunday'][firstDay]}, ${formatYmd(net.meta.days[dayKey])}`;
  return {
    ok: true,
    plan: {
      legs,
      startMin: when.minutes,
      arriveMin: absoluteNow,
      totalS: Math.max(60, Math.round((absoluteNow - when.minutes) * 60)),
      walkM: totalWalkM,
      rideM: Math.round(totalRideM),
      rides: totalRides,
      dayIndex: firstDay,
      dayLabel,
      dateNote: notes.size > 0 ? [...notes].join(' ') : null,
      coordinates,
      walkOnly: allWalk,
    },
  };
}

const DAY_MS = 86_400_000;

/** Whole days since 1 Jan 1970 for a YYYYMMDD date. */
function dayNumber(ymd: string): number {
  return Math.floor(Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(4, 6)) - 1, Number(ymd.slice(6, 8))) / DAY_MS);
}

function ymdFromDayNumber(n: number): string {
  const d = new Date(n * DAY_MS);
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
}

/** How far back an "arrive by" search looks for a departure, in minutes. */
export const ARRIVE_BY_WINDOW_MIN = 8 * 60;

/**
 * Plans the latest trip that arrives on or before `arrive` (Melbourne time). It uses the
 * normal planner (direct rides first, then one change, then two) for departure times
 * inside a window of ARRIVE_BY_WINDOW_MIN minutes before the arrival time. Arrival only
 * moves later as the departure moves later, so a binary search over the minutes finds
 * the last departure that still arrives in time. `notBefore` is the current time, so a
 * departure that has already gone is never offered. Returns an error when nothing in the
 * window arrives in time.
 */
export function planArriveByTransit(
  net: TransitNetwork,
  from: LngLat,
  via: LngLat[],
  to: LngLat,
  arrive: LeaveAt,
  destName = 'this place',
  originName = 'your start point',
  viaNames: string[] = [],
  notBefore: LeaveAt | null = null,
): TransitResult {
  const target = dayNumber(arrive.ymd) * 1440 + arrive.minutes;
  const clockOf = (abs: number) => ((abs % 1440) + 1440) % 1440;
  const tryAt = (abs: number): { res: TransitResult; arrives: number } => {
    const res = planTransitVia(net, from, via, to, melbourneTimeOn(ymdFromDayNumber(Math.floor(abs / 1440)), clockOf(abs)), destName, originName, viaNames);
    return { res, arrives: res.ok ? abs + (res.plan.arriveMin - res.plan.startMin) : Infinity };
  };
  const earliest = Math.max(target - ARRIVE_BY_WINDOW_MIN, notBefore ? dayNumber(notBefore.ymd) * 1440 + notBefore.minutes : -Infinity);
  const first = tryAt(earliest);
  if (!first.res.ok || first.arrives > target) {
    const outside = net.meta.validFrom && net.meta.validTo && (arrive.ymd < net.meta.validFrom || arrive.ymd > net.meta.validTo)
      ? ` The saved timetable covers ${formatYmd(net.meta.validFrom)} to ${formatYmd(net.meta.validTo)}.`
      : '';
    return {
      ok: false,
      error:
        `No public transport route arrives by ${formatClock(arrive.minutes)} on ${formatYmdWeekday(arrive.ymd)} ` +
        `on the saved timetable, leaving after ${formatClock(clockOf(earliest))}. Try a later arrival time.${outside}`,
    };
  }
  let lo = earliest;
  let hi = target - 1;
  let best = first;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const t = tryAt(mid);
    if (t.res.ok && t.arrives <= target) {
      best = t;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best.res;
}

/** Wraps a plan in the route shape the sheet, map and invite link already use. */
export function planToRoute(plan: TransitPlan): RouteResult {
  return {
    coordinates: plan.coordinates,
    distanceM: plan.walkM + plan.rideM,
    durationS: plan.totalS,
    freewayM: 0,
    speedLimits: [],
    speedLimitSpans: [],
    laneSpans: [],
    roadClassSpans: [],
    offroadM: 0,
  };
}

let transitCache: Promise<TransitNetwork> | null = null;

/** Loads and indexes the saved timetable once per page. */
export function loadTransit(): Promise<TransitNetwork> {
  transitCache ??= fetch(appUrl('/fixtures/victoria-transit.json'))
    .then((r) => {
      if (!r.ok) throw new Error(`transit ${r.status}`);
      return r.json() as Promise<TransitFile>;
    })
    .then(toTransitNetwork);
  transitCache.catch(() => { transitCache = null; });
  return transitCache;
}
