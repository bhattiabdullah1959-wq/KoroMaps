/**
 * Driver road reports ("Road closed" and "Hazard") from a Koro Maps relay, and the
 * checks that put them on the route: which reports lie along the line, how far ahead
 * they are, and the words for the plan and the guidance banner. Reports live in the
 * relay's memory only (60 minutes for a road closure, 30 minutes for a hazard) and
 * Koro Maps keeps no copy on the device. Without a relay there are no reports, and
 * the report buttons say so.
 */
import { appUrl } from './base.ts';
import { formatDistance, type LngLat } from './geo.ts';
import { projectOntoRoute } from './network.ts';

export type HazardKind = 'closure' | 'hazard';

export type HazardReport = {
  id: string;
  kind: HazardKind;
  lat: number;
  lng: number;
  /** When the first driver reported it (epoch ms). */
  at: number;
  /** When it stops showing (epoch ms, on the relay's clock). */
  expiresAt: number;
  /** How many drivers reported it at this spot. */
  confirms: number;
};

/** A live report that lies on the route, with metres along the route and metres ahead of the driver. */
export type HazardOnRoute = { report: HazardReport; alongM: number; aheadM: number };

export type HazardBox = { south: number; north: number; west: number; east: number };

export const HAZARD_LABEL: Record<HazardKind, string> = { closure: 'Road closed', hazard: 'Hazard' };
/** How long a report lasts from the time it was made or last confirmed. */
export const HAZARD_TTL_MIN: Record<HazardKind, number> = { closure: 60, hazard: 30 };
/** Victoria, with a small border margin: the same box the relay accepts. */
export const HAZARD_BOX: HazardBox = { west: 140.6, south: -39.45, east: 150.55, north: -33.75 };
/** A report this close to the route line lies on the route. */
export const HAZARD_CORRIDOR_M = 60;
/** A report behind the route start or the driver by less than this never counts as ahead. */
export const HAZARD_BEHIND_M = 25;
/** The guidance banner warns when a report is at most this far ahead. */
export const HAZARD_ALERT_AHEAD_M = 800;
/** "Find a new way" steers the car away from this radius around the reported spot. */
export const HAZARD_AVOID_M: Record<HazardKind, number> = { closure: 150, hazard: 100 };
/** While guidance runs, the relay is asked for new reports this often. */
export const HAZARD_POLL_MS = 30_000;

export type FetchHazardsResult =
  | { ok: true; hazards: HazardReport[] }
  | { ok: false; reason: 'no-relay' | 'unreachable' };

/** What the app knows about the road report relay for the open route. 'outside': the route is not in Victoria, where reports are offered. */
export type HazardRelayState = 'idle' | 'ok' | 'none' | 'down' | 'outside';

/** One sentence for the open plan or guidance banner about road reports; null when the relay answers (the report buttons show instead). */
export function hazardRelayNote(offline: boolean, relay: HazardRelayState): string | null {
  if (offline) return 'You are offline. Road reports need the internet.';
  if (relay === 'ok') return null;
  if (relay === 'outside') return 'Road reports cover Victoria only.';
  if (relay === 'none') return 'Road reports need a Koro Maps relay. This copy has no relay.';
  if (relay === 'down') return 'Road reports need a Koro Maps relay, and it is not answering now.';
  return 'Checking for road reports…';
}

export type PostHazardResult =
  | { ok: true; report: HazardReport; confirmed: boolean }
  | { ok: false; error: string };

/** Reads a relay reply or a saved list. Bad rows are dropped, and so are reports the device clock has passed. */
export function parseHazards(raw: unknown, now = Date.now()): HazardReport[] {
  const list = raw && typeof raw === 'object' && Array.isArray((raw as { hazards?: unknown }).hazards)
    ? (raw as { hazards: unknown[] }).hazards
    : null;
  const out: HazardReport[] = [];
  if (!list) return out;
  for (const it of list) {
    if (!it || typeof it !== 'object') continue;
    const r = it as Record<string, unknown>;
    if (r.kind !== 'closure' && r.kind !== 'hazard') continue;
    if (typeof r.id !== 'string' || !r.id) continue;
    if (typeof r.lat !== 'number' || typeof r.lng !== 'number' || !Number.isFinite(r.lat) || !Number.isFinite(r.lng)) continue;
    if (typeof r.at !== 'number' || typeof r.expiresAt !== 'number' || !Number.isFinite(r.at) || !Number.isFinite(r.expiresAt)) continue;
    // A report is over the moment the device clock passes its end time, with no relay round trip.
    if (r.expiresAt <= now) continue;
    out.push({
      id: r.id,
      kind: r.kind,
      lat: r.lat,
      lng: r.lng,
      at: r.at,
      expiresAt: r.expiresAt,
      confirms: typeof r.confirms === 'number' && Number.isFinite(r.confirms) ? Math.max(1, Math.round(r.confirms)) : 1,
    });
  }
  return out;
}

/** The box to ask the relay about for a route: its bounds plus a margin, kept inside Victoria. */
export function routeBox(coordinates: LngLat[], marginM = 150, box: HazardBox = HAZARD_BOX): HazardBox | null {
  if (coordinates.length === 0) return null;
  let south = Infinity;
  let north = -Infinity;
  let west = Infinity;
  let east = -Infinity;
  for (const [lng, lat] of coordinates) {
    if (lng < west) west = lng;
    if (lng > east) east = lng;
    if (lat < south) south = lat;
    if (lat > north) north = lat;
  }
  const midLat = (south + north) / 2;
  const dLat = marginM / 110_540;
  const dLng = marginM / (111_320 * Math.max(0.1, Math.cos((midLat * Math.PI) / 180)));
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const out = {
    south: clamp(south - dLat, box.south, box.north),
    north: clamp(north + dLat, box.south, box.north),
    west: clamp(west - dLng, box.west, box.east),
    east: clamp(east + dLng, box.west, box.east),
  };
  return out.south < out.north && out.west < out.east ? out : null;
}

/**
 * Live reports that lie on the route, at least HAZARD_BEHIND_M ahead of `fromM` (how
 * far along the route the driver is), nearest first. Reports off the route, behind
 * the driver and past their end time are left out.
 */
export function hazardsAlongRoute(
  reports: HazardReport[],
  coordinates: LngLat[],
  opts: { fromM?: number; corridorM?: number; now?: number } = {},
): HazardOnRoute[] {
  const fromM = opts.fromM ?? 0;
  const corridorM = opts.corridorM ?? HAZARD_CORRIDOR_M;
  const now = opts.now ?? Date.now();
  const out: HazardOnRoute[] = [];
  if (coordinates.length === 0) return out;
  for (const report of reports) {
    if (report.expiresAt <= now) continue;
    const proj = projectOntoRoute(coordinates, [report.lng, report.lat]);
    if (!proj || proj.offRouteM > corridorM) continue;
    const aheadM = proj.alongM - fromM;
    if (aheadM < HAZARD_BEHIND_M) continue;
    out.push({ report, alongM: proj.alongM, aheadM });
  }
  return out.sort((a, b) => a.alongM - b.alongM);
}

/** True when a route passes right by a report (within the corridor), at any point along it. */
export function routePassesReport(report: HazardReport, coordinates: LngLat[], corridorM = HAZARD_CORRIDOR_M): boolean {
  if (coordinates.length === 0) return false;
  const proj = projectOntoRoute(coordinates, [report.lng, report.lat]);
  return proj != null && proj.offRouteM <= corridorM;
}

/** "just now", "15 min ago", "1 h ago". */
export function hazardAgo(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return 'just now';
  const min = Math.round(s / 60);
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h === 1 ? '1 h ago' : `${h} h ago`;
}

/** One line for the drive plan: "Road closed 2.4 km ahead · reported 15 min ago · 2 reports." */
export function hazardRouteLine(h: HazardOnRoute, now = Date.now()): string {
  const where = h.aheadM < 40 ? 'at the start of the route' : `${formatDistance(h.aheadM)} ahead`;
  const more = h.report.confirms > 1 ? ` · ${h.report.confirms} reports` : '';
  return `${HAZARD_LABEL[h.report.kind]} ${where} · reported ${hazardAgo(now - h.report.at)}${more}.`;
}

const boxQuery = (box: HazardBox) => `north=${box.north}&south=${box.south}&east=${box.east}&west=${box.west}`;

/** Asks the relay for active reports in a box. A copy with no relay answers 404 and is told apart from a relay that is down. */
export async function fetchHazards(box: HazardBox, fetchImpl: typeof fetch = fetch, now = Date.now()): Promise<FetchHazardsResult> {
  try {
    const res = await fetchImpl(appUrl(`/api/hazards?${boxQuery(box)}`), {
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (res.status === 404 || res.status === 405 || res.status === 501) return { ok: false, reason: 'no-relay' };
    if (!res.ok) return { ok: false, reason: 'unreachable' };
    const data: unknown = await res.json().catch(() => null);
    if (!data || typeof data !== 'object' || !Array.isArray((data as { hazards?: unknown }).hazards)) return { ok: false, reason: 'no-relay' };
    return { ok: true, hazards: parseHazards(data, now) };
  } catch {
    return { ok: false, reason: 'unreachable' };
  }
}

/** Sends a road report to the relay. Never throws; a failure returns words for the driver. */
export async function postHazard(
  kind: HazardKind,
  pos: { lng: number; lat: number },
  clientId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PostHazardResult> {
  try {
    const res = await fetchImpl(appUrl('/api/hazards'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, lat: pos.lat, lng: pos.lng, client: clientId }),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean; confirmed?: boolean; hazard?: HazardReport; error?: string } | null;
    if (res.ok && data && data.ok === true && data.hazard && typeof data.hazard === 'object') {
      return { ok: true, report: data.hazard, confirmed: data.confirmed === true };
    }
    if (res.status === 404 || res.status === 405 || res.status === 501) {
      return { ok: false, error: 'Road reports need the Koro Maps relay. This copy has no relay.' };
    }
    if (data && typeof data.error === 'string' && data.error) return { ok: false, error: data.error };
    return { ok: false, error: 'The relay could not take that report. Try again.' };
  } catch {
    return { ok: false, error: 'Cannot reach the Koro Maps relay. A road report needs the internet.' };
  }
}
