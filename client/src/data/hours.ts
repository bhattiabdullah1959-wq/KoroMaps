/**
 * Opening hours from OpenStreetMap (`opening_hours` tag), in the simple forms that
 * fuel stations use: "24/7", "24 hours", "Mo-Fr 06:00-22:00; Sa-Su 07:00-21:00",
 * "Mo-Su 05:00-00:00", overnight spans such as "22:00-06:00", several spans in one day
 * ("06:00-12:00,13:00-18:00") and "Su off".
 *
 * Anything outside that subset (public holiday rules, months, "sunrise-sunset",
 * "by appointment" and the like) is ignored, rule by rule. When no rule can be read
 * the answer is null: not known, so the station is treated as open.
 */
import { metresBetween } from './geo.ts';
import type { PoiIndex } from './pois.ts';

export type OpenState = boolean | null;

const DAY_CODES = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'];
const DAY_TOKEN = /^(?:mo|tu|we|th|fr|sa|su)(?:-(?:mo|tu|we|th|fr|sa|su))?(?:,(?:mo|tu|we|th|fr|sa|su)(?:-(?:mo|tu|we|th|fr|sa|su))?)*$/i;

type Rule = {
  /** Days the rule covers: 0 = Monday ... 6 = Sunday. */
  days: Set<number>;
  /** Opening spans in minutes from midnight; a start after the end runs past midnight. */
  spans: [number, number][];
  /** "off": closed all day on those days. */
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

const ALL_DAYS = () => new Set([0, 1, 2, 3, 4, 5, 6]);

function parseRule(text: string): Rule | null {
  let rest = text.trim();
  if (!rest) return null;
  if (rest === '24/7') return { days: ALL_DAYS(), spans: [[0, 1440]], off: false };
  const first = rest.split(/\s+/)[0];
  let days: Set<number> | null = null;
  if (DAY_TOKEN.test(first)) {
    days = parseDays(first);
    if (!days) return null;
    rest = rest.slice(first.length).trim();
  }
  const cover = days ?? ALL_DAYS();
  if (!rest) return null;
  if (/^(off|closed)$/i.test(rest)) return { days: cover, spans: [], off: true };
  if (/^(24\s*hours?|24\/7|00:00\s*-\s*24:00)$/i.test(rest)) return { days: cover, spans: [[0, 1440]], off: false };
  const spans: [number, number][] = [];
  for (const part of rest.split(',')) {
    const m = /^(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/.exec(part.trim());
    if (!m) return null;
    const a = parseTime(m[1]);
    const b = parseTime(m[2]);
    if (a == null || b == null || a >= 1440 || a === b) return null;
    spans.push([a, b]);
  }
  return spans.length > 0 ? { days: cover, spans, off: false } : null;
}

/** Open at the given local time: true, false, or null when the hours cannot be read. */
export function isOpenAt(openingHours: string, when: Date): OpenState {
  const rules: Rule[] = [];
  for (const part of openingHours.split(';')) {
    const rule = parseRule(part);
    if (rule) rules.push(rule);
  }
  if (rules.length === 0) return null;
  const day = (when.getDay() + 6) % 7; // 0 = Monday
  const prev = (day + 6) % 7;
  const minute = when.getHours() * 60 + when.getMinutes();
  if (rules.some((r) => r.off && r.days.has(day))) return false;
  for (const r of rules) {
    if (r.off) continue;
    for (const [a, b] of r.spans) {
      if (a < b) {
        if (r.days.has(day) && minute >= a && minute < b) return true;
      } else if ((r.days.has(day) && minute >= a) || (r.days.has(prev) && minute < b)) {
        return true; // runs past midnight
      }
    }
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
