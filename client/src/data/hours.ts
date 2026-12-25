/**
 * Opening hours from OpenStreetMap (`opening_hours` tag), in the forms fuel stations
 * use: "24/7", "24 hours", "Mo-Fr 06:00-22:00; Sa-Su 07:00-21:00", "Mo-Su 05:00-00:00",
 * overnight spans such as "22:00-06:00", several spans in one day
 * ("06:00-12:00,13:00-18:00"), "Su off", public holiday rules ("PH off",
 * "PH 10:00-13:00"), date rules ("Dec 25 off", "Dec 24-Jan 1 off", "Dec 24 08:00-12:00")
 * and sunrise/sunset spans ("06:00-sunset", "sunrise-sunset", with an optional offset
 * such as "sunset+00:30").
 *
 * Public holidays use the built-in Victorian list in `fares.ts`. On a listed public
 * holiday the PH rules replace the weekday rules; after the list ends the holiday is
 * not known, so an "off" holiday rule makes the answer null instead of a guess.
 * Sunrise and sunset are worked out from the station's coordinates when they are
 * given, in the device's clock. When no rule can be read the answer is null: not
 * known, so the station is treated as open.
 */
import { metresBetween } from './geo.ts';
import { HOLIDAY_CALENDAR_LAST, isPublicHoliday } from './fares.ts';
import type { PoiIndex } from './pois.ts';

export type OpenState = boolean | null;

const DAY_CODES = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'];
const DAY_TOKEN = /^(?:mo|tu|we|th|fr|sa|su)(?:-(?:mo|tu|we|th|fr|sa|su))?(?:,(?:mo|tu|we|th|fr|sa|su)(?:-(?:mo|tu|we|th|fr|sa|su))?)*$/i;
const MONTH_CODES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const TIME_TOKEN = '(?:\\d{1,2}:\\d{2}|(?:sunrise|sunset|dawn|dusk)(?:[+-]\\d{1,2}:\\d{2})?)';
const SPAN_RE = new RegExp(`^(${TIME_TOKEN})\\s*-\\s*(${TIME_TOKEN})$`, 'i');

/** A clock time in minutes from midnight, or sunrise/sunset plus an offset in minutes. */
type TimeSpec = number | { sun: 'rise' | 'set'; offset: number };

type Rule = {
  /** Weekday selector: 0 = Monday ... 6 = Sunday; null means every day. */
  days: Set<number> | null;
  /** "PH": the rule applies only on a Victorian public holiday. */
  ph: boolean;
  /** Month-day selector as [from, to] with month * 100 + day (may wrap the year end). */
  date: [number, number] | null;
  /** Opening spans; a start after the end runs past midnight. */
  spans: [TimeSpec, TimeSpec][];
  /** "off": closed all day when the selectors match. */
  off: boolean;
};

function parseDays(text: string): Set<number> | null {
  const days = new Set<number>();
  for (const part of text.split(',')) {
    const bits = part.split('-');
    const a = DAY_CODES.indexOf(bits[0].toLowerCase());
    if (a < 0 || bits.length > 2) return null;
    const b = bits.length === 2 ? DAY_CODES.indexOf(bits[1].toLowerCase()) : a;
    if (b < 0) return null;
    let d = a;
    for (let i = 0; i < 7; i++) {
      days.add(d);
      if (d === b) break;
      d = (d + 1) % 7;
    }
  }
  return days.size > 0 ? days : null;
}

function parseTime(text: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59 || (h === 24 && min !== 0)) return null;
  return h * 60 + min;
}

function parseTimeSpec(text: string): TimeSpec | null {
  const fixed = parseTime(text);
  if (fixed != null) return fixed;
  const m = /^(sunrise|sunset|dawn|dusk)(?:([+-])(\d{1,2}):(\d{2}))?$/i.exec(text);
  if (!m) return null;
  const word = m[1].toLowerCase();
  const sun = word === 'sunrise' || word === 'dawn' ? 'rise' : 'set';
  let offset = 0;
  if (m[2]) {
    const h = Number(m[3]);
    const min = Number(m[4]);
    if (h > 12 || min > 59) return null;
    offset = (h * 60 + min) * (m[2] === '-' ? -1 : 1);
  }
  return { sun, offset };
}

/** Month-day as month * 100 + day, with month 1 = January. */
function parseMonthDay(month: string, day: string): number | null {
  const idx = MONTH_CODES.indexOf(month.slice(0, 3).toLowerCase());
  const d = Number(day);
  if (idx < 0 || !(d >= 1 && d <= 31)) return null;
  return (idx + 1) * 100 + d;
}

function parseRule(text: string): Rule | null {
  let rest = text.trim();
  if (!rest) return null;
  if (rest === '24/7') return { days: null, ph: false, date: null, spans: [[0, 1440]], off: false };
  let days: Set<number> | null = null;
  let ph = false;
  let date: [number, number] | null = null;
  // Selectors come first: weekdays, PH and month-day dates, in any order, joined by
  // spaces or commas ("PH,Su 08:00-20:00" is both a holiday rule and a Sunday rule).
  for (let guard = 0; guard < 6 && rest; guard++) {
    const mDay = /^((?:mo|tu|we|th|fr|sa|su)(?:-(?:mo|tu|we|th|fr|sa|su))?(?:,(?:mo|tu|we|th|fr|sa|su)(?:-(?:mo|tu|we|th|fr|sa|su))?)*)(?=[\s,]|$)/i.exec(rest);
    if (mDay && DAY_TOKEN.test(mDay[1])) {
      const parsed = parseDays(mDay[1]);
      if (!parsed) return null;
      days = parsed;
      rest = rest.slice(mDay[0].length).replace(/^\s*,?\s*/, '');
      continue;
    }
    const mPh = /^ph(?=[\s,]|$)/i.exec(rest);
    if (mPh) {
      ph = true;
      rest = rest.slice(mPh[0].length).replace(/^\s*,?\s*/, '');
      continue;
    }
    const mDate = /^([a-z]{3,9})\s+(\d{1,2})(?:\s*-\s*([a-z]{3,9})\s+(\d{1,2}))?(?:\s*,\s*|\s+|$)/i.exec(rest);
    if (mDate) {
      const a = parseMonthDay(mDate[1], mDate[2]);
      const b = mDate[3] ? parseMonthDay(mDate[3], mDate[4]) : a;
      if (a == null || b == null) return null;
      date = [a, b];
      rest = rest.slice(mDate[0].length).trim();
      continue;
    }
    break;
  }
  if (!rest) return null;
  const base = { days, ph, date };
  if (/^(off|closed)$/i.test(rest)) return { ...base, spans: [], off: true };
  if (/^(24\s*hours?|24\/7|00:00\s*-\s*24:00)$/i.test(rest)) return { ...base, spans: [[0, 1440]], off: false };
  const spans: [TimeSpec, TimeSpec][] = [];
  for (const part of rest.split(',')) {
    const m = SPAN_RE.exec(part.trim());
    if (!m) return null;
    const a = parseTimeSpec(m[1]);
    const b = parseTimeSpec(m[2]);
    if (a == null || b == null) return null;
    if (typeof a === 'number' && typeof b === 'number') {
      if (a >= 1440 || a === b) return null;
    } else if (typeof a === 'number' && a >= 1440) {
      return null;
    }
    spans.push([a, b]);
  }
  return spans.length > 0 ? { ...base, spans, off: false } : null;
}

function inDateRange(range: [number, number], mmdd: number): boolean {
  const [a, b] = range;
  return a <= b ? mmdd >= a && mmdd <= b : mmdd >= a || mmdd <= b;
}

const RAD = Math.PI / 180;

/**
 * Sunrise or sunset at the place, as minutes on the device's clock (0 to 1440).
 * Uses the standard sunrise equation (about 2 minutes' accuracy). Null when the sun
 * does not rise or set that day or the coordinates are not valid.
 */
function sunMinutes(when: Date, lat: number, lng: number, kind: 'rise' | 'set'): number | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const year = when.getFullYear();
  const dayOfYear = Math.floor((Date.UTC(year, when.getMonth(), when.getDate()) - Date.UTC(year, 0, 0)) / 86400000);
  const lngHour = lng / 15;
  const t = dayOfYear + ((kind === 'rise' ? 6 : 18) - lngHour) / 24;
  const M = 0.9856 * t - 3.289;
  let L = M + 1.916 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 282.634;
  L = ((L % 360) + 360) % 360;
  let RA = Math.atan(0.91764 * Math.tan(L * RAD)) / RAD;
  RA = ((RA % 360) + 360) % 360;
  RA = (RA + (Math.floor(L / 90) * 90 - Math.floor(RA / 90) * 90)) / 15;
  const sinDec = 0.39782 * Math.sin(L * RAD);
  const cosDec = Math.cos(Math.asin(sinDec));
  const cosH = (Math.cos(90.833 * RAD) - sinDec * Math.sin(lat * RAD)) / (cosDec * Math.cos(lat * RAD));
  if (!(cosH >= -1 && cosH <= 1)) return null;
  let H = kind === 'rise' ? 360 - Math.acos(cosH) / RAD : Math.acos(cosH) / RAD;
  H /= 15;
  const T = H + RA - 0.06571 * t - 6.622;
  const ut = (((T - lngHour) % 24) + 24) % 24;
  const local = ut * 60 - when.getTimezoneOffset();
  return ((local % 1440) + 1440) % 1440;
}

type DayClock = { day: number; mmdd: number };

function dayClock(d: Date): DayClock {
  return { day: (d.getDay() + 6) % 7, mmdd: (d.getMonth() + 1) * 100 + d.getDate() };
}

/**
 * True when a rule covers the day. On a listed public holiday the PH rules replace the
 * weekday rules; a rule with both PH and weekdays ("PH,Su 08:00-20:00") covers those
 * weekdays on other days and every public holiday.
 */
function fitsSelectors(rule: Rule, clock: DayClock, holiday: boolean, hasPhRules: boolean): boolean {
  if (rule.ph) {
    if (!holiday) {
      if (!rule.days || !rule.days.has(clock.day)) return false;
    }
  } else if (holiday && hasPhRules) {
    return false;
  }
  if (rule.ph && holiday) return !rule.date || inDateRange(rule.date, clock.mmdd);
  if (rule.days && !rule.days.has(clock.day)) return false;
  if (rule.date && !inDateRange(rule.date, clock.mmdd)) return false;
  return true;
}

/**
 * Open at the given local time: true, false, or null when the hours cannot be read.
 * `place` (the station's latitude and longitude) is needed only for sunrise/sunset.
 */
export function isOpenAt(
  openingHours: string,
  when: Date,
  place?: { lat: number; lng: number } | null,
): OpenState {
  const rules: Rule[] = [];
  const addRule = (text: string): boolean => {
    const rule = parseRule(text);
    if (rule) rules.push(rule);
    return rule != null;
  };
  for (const part of openingHours.split(';')) {
    // A comma joins time spans inside a rule, but also separates rules in the wild
    // ("Mo-Fr 05:00-22:00, Sa-Su 06:00-21:00"): split on commas only when the whole
    // part does not read as one rule.
    if (addRule(part)) continue;
    for (const piece of part.split(',')) addRule(piece);
  }
  if (rules.length === 0) return null;
  const phRules = rules.filter((r) => r.ph);
  const hasPhRules = phRules.length > 0;
  const ymd = `${when.getFullYear()}${String(when.getMonth() + 1).padStart(2, '0')}${String(when.getDate()).padStart(2, '0')}`;
  const holidayKnown = ymd <= HOLIDAY_CALENDAR_LAST;
  const holiday = holidayKnown && isPublicHoliday(ymd);
  const unknownHoliday = !holidayKnown && hasPhRules;

  const today = dayClock(when);
  const yesterday = dayClock(new Date(when.getFullYear(), when.getMonth(), when.getDate() - 1));
  const minute = when.getHours() * 60 + when.getMinutes();

  let sun: { rise: number | null; set: number | null } | null = null;
  const resolve = (spec: TimeSpec): number | null => {
    if (typeof spec === 'number') return spec;
    if (!place) return null;
    if (!sun) sun = { rise: sunMinutes(when, place.lat, place.lng, 'rise'), set: sunMinutes(when, place.lat, place.lng, 'set') };
    const base = spec.sun === 'rise' ? sun.rise : sun.set;
    return base == null ? null : base + spec.offset;
  };

  let readable = 0;
  let open = false;
  let closedToday = false;
  for (const r of rules) {
    if (r.off) {
      if (fitsSelectors(r, today, holiday, hasPhRules)) closedToday = true;
      continue;
    }
    const numeric: [number, number][] = [];
    let ok = true;
    for (const [a, b] of r.spans) {
      const ra = resolve(a);
      const rb = resolve(b);
      if (ra == null || rb == null) { ok = false; break; }
      numeric.push([
        ((ra % 1440) + 1440) % 1440,
        rb === 1440 ? 1440 : ((rb % 1440) + 1440) % 1440, // keep 24:00 as the end of the day
      ]);
    }
    if (!ok) continue; // sunrise/sunset with no place, or a polar day: rule not readable
    readable++;
    const todayMatch = fitsSelectors(r, today, holiday, hasPhRules);
    const prevMatch = fitsSelectors(r, yesterday, false, hasPhRules) || fitsSelectors(r, yesterday, holiday, hasPhRules);
    for (const [a, b] of numeric) {
      if (a === b) {
        // A sunrise-to-sunset span that crosses midnight (resolved end before start).
        continue;
      }
      if (a < b) {
        if (todayMatch && minute >= a && minute < b) open = true;
      } else if ((todayMatch && minute >= a) || (prevMatch && minute < b)) {
        open = true; // runs past midnight
      }
    }
  }
  if (closedToday) return false;
  if (readable === 0) return null;
  if (open) {
    // After the holiday list ends, an "off" holiday rule could close the day.
    if (unknownHoliday && phRules.some((r) => r.off)) return null;
    return true;
  }
  return false;
}

/** How far a fuel-price station may be from its OpenStreetMap point and still be the same site. */
export const STATION_HOURS_MATCH_M = 80;

/**
 * Pairs each fuel-price station with the opening hours of the OpenStreetMap fuel
 * station at the same site (the nearest tagged place within 80 m). Stations with no
 * nearby opening hours are left out of the map and so stay "not known".
 */
export function matchStationHours(
  pois: PoiIndex,
  stations: { id: string; lat: number; lng: number }[],
  maxM = STATION_HOURS_MATCH_M,
): Map<string, string> {
  const out = new Map<string, string>();
  const cell = 0.001; // about 100 m, so an 80 m match is in the 3x3 cells around
  const grid = new Map<string, { lng: number; lat: number; oh: string }[]>();
  for (const p of pois.places) {
    if (!p.oh) continue;
    const key = `${Math.floor(p.lng / cell)},${Math.floor(p.lat / cell)}`;
    const list = grid.get(key);
    if (list) list.push({ lng: p.lng, lat: p.lat, oh: p.oh });
    else grid.set(key, [{ lng: p.lng, lat: p.lat, oh: p.oh }]);
  }
  for (const s of stations) {
    const cx = Math.floor(s.lng / cell);
    const cy = Math.floor(s.lat / cell);
    let bestOh = '';
    let bestM = maxM;
    for (let ix = cx - 1; ix <= cx + 1; ix++) {
      for (let iy = cy - 1; iy <= cy + 1; iy++) {
        const list = grid.get(`${ix},${iy}`);
        if (!list) continue;
        for (const p of list) {
          const d = metresBetween([s.lng, s.lat], [p.lng, p.lat]);
          if (d <= bestM) {
            bestM = d;
            bestOh = p.oh;
          }
        }
      }
    }
    if (bestOh) out.set(s.id, bestOh);
  }
  return out;
}
