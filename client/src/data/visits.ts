/**
 * Past visits for Lucky Dip: the places the driver has planned a trip to on this
 * device. Kept in localStorage only — there is no account and no relay copy — and
 * capped at the 60 most recently planned places.
 *
 * Lucky Dip picks one of them at random, weighted by how often the place was planned
 * (one extra share when it was planned in the last 30 days). A place that was never
 * planned before cannot be picked: Lucky Dip only chooses from the driver's own list.
 */
import type { Destination } from './streets.ts';

export const VISITS_KEY = 'michi.visits.v1';
export const MAX_VISITS = 60;
/** A visit in this window adds one extra share to the pick. */
export const RECENT_VISIT_MS = 30 * 24 * 60 * 60 * 1000;

export type Visit = {
  /** The destination id, so planning the same place again counts as one place. */
  id: string;
  name: string;
  kind: Destination['kind'];
  klass: string;
  lng: number;
  lat: number;
  /** How many times a trip to this place was planned. */
  count: number;
  /** Time of the latest planned trip to this place, in ms since 1970. */
  lastMs: number;
};

export const VISIT_KIND_LABEL: Record<Destination['kind'], string> = {
  street: 'Street',
  town: 'Town',
  trail: 'Trail',
  address: 'Address',
  poi: 'Shop or service',
};

const KINDS = new Set(['street', 'town', 'trail', 'address', 'poi']);

function isVisit(value: unknown): value is Visit {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    v.name.length > 0 &&
    typeof v.kind === 'string' &&
    KINDS.has(v.kind) &&
    typeof v.klass === 'string' &&
    typeof v.lng === 'number' &&
    Number.isFinite(v.lng) &&
    Math.abs(v.lng) <= 180 &&
    typeof v.lat === 'number' &&
    Number.isFinite(v.lat) &&
    Math.abs(v.lat) <= 90 &&
    typeof v.count === 'number' &&
    Number.isFinite(v.count) &&
    v.count >= 1 &&
    typeof v.lastMs === 'number' &&
    Number.isFinite(v.lastMs) &&
    v.lastMs >= 0
  );
}

/** Reads stored visits strictly: anything malformed is dropped, newest first. */
export function parseVisits(json: string | null): Visit[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isVisit).slice(0, MAX_VISITS);
  } catch {
    return [];
  }
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function loadVisits(store: Store | null = typeof localStorage === 'undefined' ? null : localStorage): Visit[] {
  if (!store) return [];
  try {
    return parseVisits(store.getItem(VISITS_KEY));
  } catch {
    return [];
  }
}

export function saveVisits(visits: Visit[], store: Store | null = typeof localStorage === 'undefined' ? null : localStorage): void {
  if (!store) return;
  try {
    store.setItem(VISITS_KEY, JSON.stringify(visits));
  } catch {
    // Storage full or blocked; Lucky Dip still works for this visit.
  }
}

/** Adds one planned trip to the list: a known place counts up and moves to the front. */
export function recordVisit(visits: Visit[], dest: Destination, nowMs: number = Date.now()): Visit[] {
  const prev = visits.find((v) => v.id === dest.id);
  const entry: Visit = {
    id: dest.id,
    name: dest.name,
    kind: dest.kind,
    klass: dest.klass,
    lng: dest.lng,
    lat: dest.lat,
    count: (prev?.count ?? 0) + 1,
    lastMs: nowMs,
  };
  const next = [entry, ...visits.filter((v) => v.id !== dest.id)];
  return next.length > MAX_VISITS ? next.slice(0, MAX_VISITS) : next;
}

export function visitToDestination(visit: Visit): Destination {
  return { id: visit.id, name: visit.name, kind: visit.kind, lng: visit.lng, lat: visit.lat, klass: visit.klass };
}

/**
 * Picks one past visit at random. Each place gets one share per planned trip, plus
 * one share when its latest trip is within 30 days. `excludeId` (for "Spin again")
 * leaves out the place just shown, unless it is the only one. Null when there are
 * no visits to pick from.
 */
export function luckyDip(
  visits: Visit[],
  random: () => number = Math.random,
  nowMs: number = Date.now(),
  excludeId?: string | null,
): Visit | null {
  if (visits.length === 0) return null;
  const pool = excludeId && visits.length > 1 ? visits.filter((v) => v.id !== excludeId) : visits;
  if (pool.length === 0) return null;
  const weights = pool.map((v) => Math.max(1, Math.floor(v.count)) + (nowMs - v.lastMs >= 0 && nowMs - v.lastMs <= RECENT_VISIT_MS ? 1 : 0));
  const total = weights.reduce((sum, w) => sum + w, 0);
  const roll = Math.min(Math.max(random(), 0), 0.999999) * total;
  let left = roll;
  for (let i = 0; i < pool.length; i++) {
    left -= weights[i];
    if (left < 0) return pool[i];
  }
  return pool[pool.length - 1];
}
