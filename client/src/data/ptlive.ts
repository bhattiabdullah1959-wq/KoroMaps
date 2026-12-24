/**
 * Live public transport check. The Koro Maps relay asks the Public Transport
 * Victoria Timetable API for departures at the stops near a plan, and this
 * module matches those live departures to the ride legs of the saved timetable
 * plan. Live data only ever adds a note to a leg (late, cancelled and so on);
 * the times in the plan always stay the saved timetable. When there is no relay
 * or no PTV key, the caller gets a plain "not connected" or "unavailable"
 * answer and the plan stays timetable-only.
 */
import { appUrl } from './base.ts';
import type { TransitPlan, TransitRideLeg, TransitMode } from './transit.ts';

export type LiveDeparture = {
  stopId: number;
  stopName: string;
  routeType: number;
  routeNumber: string;
  routeName: string;
  headsign: string;
  directionId: number;
  /** Scheduled departure in Melbourne time, HH:MM. */
  scheduled: string;
  /** Live estimate in Melbourne time, HH:MM, when the feed has one. */
  estimated: string | null;
  delayMin: number | null;
  cancelled: boolean;
  atPlatform: boolean;
  platform: string | null;
};

export type LiveResult = {
  status: 'live' | 'not-configured' | 'unavailable';
  departures: LiveDeparture[];
  source?: string;
  fetchedAt?: string;
  message?: string;
};

export type LiveStatus = 'on-time' | 'late' | 'early' | 'cancelled' | 'scheduled' | 'unmatched';

export type LiveUpdate = {
  /** Index of the ride leg in plan.legs. */
  legIndex: number;
  status: LiveStatus;
  delayMin: number | null;
  estimated: string | null;
  /** Live stop name the leg matched, when it did. */
  stopName?: string;
};

/** PTV Timetable API route types: 0 train, 1 tram, 2 bus, 3 V/Line, 4 night bus. */
const ROUTE_TYPE: Record<TransitMode, number> = { train: 0, tram: 1, bus: 2, coach: 3 };

/** Live times agree with the saved timetable when they are within this many minutes. */
const TIME_WINDOW_MIN = 12;
/** The relay is asked for the weekday period; stop the wait after this long. */
const FETCH_TIMEOUT_MS = 8000;

const NOT_CONNECTED_MESSAGE = 'Live times are not connected on this relay, so this plan uses the saved timetable only.';
const UNREACHABLE_MESSAGE = 'Cannot reach the relay for live times, so this plan uses the saved timetable only.';

/** YYYYMMDD (the app's date form) to DDMMYYYY (the date form the PTV Timetable API takes). */
export function apiDate(ymd: string): string {
  return /^\d{8}$/.test(ymd) ? `${ymd.slice(6, 8)}${ymd.slice(4, 6)}${ymd.slice(0, 4)}` : ymd;
}

function liveUrl(lat: number, lng: number, ymd: string, max: number, base?: string): string {
  const path = `/api/ptv/live?lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}&date=${encodeURIComponent(apiDate(ymd))}&max=${Math.max(1, Math.trunc(max))}`;
  return base ? base.replace(/\/+$/, '') + path : appUrl(path);
}

function cleanDeparture(raw: unknown): LiveDeparture | null {
  if (!raw || typeof raw !== 'object') return null;
  const d = raw as Record<string, unknown>;
  if (typeof d.scheduled !== 'string' || !/^\d{2}:\d{2}$/.test(d.scheduled)) return null;
  const routeType = Number(d.routeType);
  if (!Number.isFinite(routeType)) return null;
  const delay = typeof d.delayMin === 'number' && Number.isFinite(d.delayMin) ? Math.round(d.delayMin) : null;
  return {
    stopId: Number(d.stopId) || 0,
    stopName: typeof d.stopName === 'string' ? d.stopName : '',
    routeType,
    routeNumber: typeof d.routeNumber === 'string' ? d.routeNumber : '',
    routeName: typeof d.routeName === 'string' ? d.routeName : '',
    headsign: typeof d.headsign === 'string' ? d.headsign : '',
    directionId: Number(d.directionId) || 0,
    scheduled: d.scheduled,
    estimated: typeof d.estimated === 'string' && /^\d{2}:\d{2}$/.test(d.estimated) ? d.estimated : null,
    delayMin: delay,
    cancelled: d.cancelled === true,
    atPlatform: d.atPlatform === true,
    platform: typeof d.platform === 'string' && d.platform ? d.platform : null,
  };
}

/**
 * Asks the relay for live departures near a point. Never throws: every failure
 * comes back as a status the screen can show as a plain line of text.
 */
export async function fetchLive(
  lat: number,
  lng: number,
  ymd: string,
  max = 12,
  fetchImpl: typeof fetch = fetch,
  base?: string,
): Promise<LiveResult> {
  const url = liveUrl(lat, lng, ymd, max, base);
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS) : null;
  try {
    const res = await fetchImpl(url, controller ? { signal: controller.signal } : undefined);
    const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!data || typeof data !== 'object') {
      const missing = !res.ok && res.status === 404;
      return {
        status: 'unavailable',
        departures: [],
        message: missing ? NOT_CONNECTED_MESSAGE : 'The relay sent an unexpected reply for live times.',
      };
    }
    if (data.ok === true) {
      const list = Array.isArray(data.departures) ? data.departures : [];
      const departures = list.map(cleanDeparture).filter((d): d is LiveDeparture => d !== null);
      return {
        status: 'live',
        departures,
        source: typeof data.source === 'string' ? data.source : undefined,
        fetchedAt: typeof data.fetchedAt === 'string' ? data.fetchedAt : undefined,
      };
    }
    const reason = typeof data.reason === 'string' ? data.reason : '';
    if (reason === 'not_configured') {
      return { status: 'not-configured', departures: [], message: NOT_CONNECTED_MESSAGE };
    }
    if (!res.ok && res.status === 404) {
      return { status: 'unavailable', departures: [], message: NOT_CONNECTED_MESSAGE };
    }
    const detail = typeof data.message === 'string' && data.message ? ` ${data.message}` : '';
    return {
      status: 'unavailable',
      departures: [],
      message: reason === 'bad_request' ? `The live check was refused for this place.${detail}` : `The live times could not be fetched.${detail}`,
    };
  } catch {
    return { status: 'unavailable', departures: [], message: UNREACHABLE_MESSAGE };
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

// ---- matching live departures to the plan ----------------------------------

/** Words that do not tell two stops apart: "Flinders Street Station" and "Flinders Street Railway Station" are one stop. */
const GENERIC_STOP_WORDS = new Set([
  'station', 'railway', 'stop', 'platform', 'tram', 'bus', 'train', 'coach', 'terminal', 'interchange', 'reserve',
]);

function foldName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function nameTokens(name: string): string[] {
  return foldName(name).split(' ').filter((t) => t.length > 0 && !GENERIC_STOP_WORDS.has(t));
}

/** True when two stop names look like the same stop. */
export function sameStopName(a: string, b: string): boolean {
  const fa = foldName(a);
  const fb = foldName(b);
  if (!fa || !fb) return false;
  if (fa === fb) return true;
  if (fa.includes(fb) || fb.includes(fa)) return true;
  const ta = nameTokens(a);
  const tb = nameTokens(b);
  if (ta.length === 0 || tb.length === 0) return false;
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const set = new Set(long);
  return short.every((t) => set.has(t));
}

function sameRoute(a: string, b: string): boolean {
  const fa = foldName(a);
  const fb = foldName(b);
  if (!fa || !fb) return false;
  if (fa === fb) return true;
  const short = fa.length <= fb.length ? fa : fb;
  const long = fa.length <= fb.length ? fb : fa;
  return short.length >= 2 && long.includes(short);
}

function clockMinutes(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 47 || min > 59) return null;
  return (h % 24) * 60 + min;
}

function minutesApart(a: number, b: number): number {
  const diff = Math.abs(a - b) % 1440;
  return Math.min(diff, 1440 - diff);
}

function liveDelayMin(d: LiveDeparture, scheduled: number): number | null {
  if (d.delayMin !== null) return d.delayMin;
  if (d.estimated === null) return null;
  const est = clockMinutes(d.estimated);
  if (est === null) return null;
  const diff = (est - scheduled) % 1440;
  return diff > 720 ? diff - 1440 : diff < -720 ? diff + 1440 : diff;
}

/**
 * Matches live departures to the ride legs of a plan (ride legs only, one
 * update each, legIndex pointing into plan.legs). Live departures describe the
 * day they were fetched for; a plan for another day is left unmatched.
 */
export function applyLive(plan: TransitPlan, departures: LiveDeparture[], dayIndex: 0 | 1 | 2 = plan.dayIndex): LiveUpdate[] {
  const updates: LiveUpdate[] = [];
  const sameDay = plan.dayIndex === dayIndex;

  plan.legs.forEach((leg, legIndex) => {
    if (leg.kind !== 'ride') return;
    const ride: TransitRideLeg = leg;
    const unmatched: LiveUpdate = { legIndex, status: 'unmatched', delayMin: null, estimated: null };
    if (!sameDay || departures.length === 0) {
      updates.push(unmatched);
      return;
    }
    const dep = clockMinutes(`${String(Math.floor(ride.departMin / 60) % 24).padStart(2, '0')}:${String(Math.round(ride.departMin) % 60).padStart(2, '0')}`);
    if (dep === null) {
      updates.push(unmatched);
      return;
    }
    const wantType = ROUTE_TYPE[ride.mode];
    let best: { d: LiveDeparture; gap: number; both: boolean } | null = null;
    for (const d of departures) {
      if (d.routeType !== wantType) continue;
      const at = clockMinutes(d.scheduled);
      if (at === null) continue;
      const gap = minutesApart(at, dep);
      if (gap > TIME_WINDOW_MIN) continue;
      const stop = sameStopName(ride.board.name, d.stopName);
      const route = sameRoute(ride.route.short, d.routeNumber);
      // A stop name match is preferred; the route number may stand in when the
      // stop names look nothing alike (for example "Southern Cross" and "Spencer St").
      if (!stop && !route) continue;
      const both = stop && route;
      if (!best || (both && !best.both) || (both === best.both && gap < best.gap)) {
        best = { d, gap, both };
      }
    }
    if (!best) {
      updates.push(unmatched);
      return;
    }
    const d = best.d;
    const delay = liveDelayMin(d, clockMinutes(d.scheduled) ?? dep);
    let status: LiveStatus;
    if (d.cancelled) status = 'cancelled';
    else if (d.estimated === null) status = 'scheduled';
    else if (delay === null || Math.abs(delay) <= 1) status = 'on-time';
    else status = delay >= 2 ? 'late' : 'early';
    updates.push({
      legIndex,
      status,
      delayMin: status === 'scheduled' ? null : delay,
      estimated: d.estimated,
      stopName: d.stopName || undefined,
    });
  });

  return updates;
}
