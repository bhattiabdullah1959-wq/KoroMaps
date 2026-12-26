/**
 * Past visits and Lucky Dip: the places the driver has planned a trip to on this
 * device. Kept in localStorage only — there is no account and no relay copy — and
 * capped at the 60 most recently planned places.
 *
 * Lucky Dip picks one past visit at random, then picks a random place near it that
 * is not already in the past visits: a town near a visited town, a trail near a
 * visited trail, a place of the same category near a visited place, or (for a
 * visited street or address) a town, trail or place near it. The pick is uniform,
 * not weighted by how often a place was planned.
 */
import { metresBetween } from './geo.ts';
import { TRAIL_KIND_LABEL, fold, placeKindLabel, type Destination, type Town, type TrailHead } from './streets.ts';
import { poiKlass, type PoiIndex } from './pois.ts';

export const VISITS_KEY = 'michi.visits.v1';
export const MAX_VISITS = 60;
/** A new place within this distance of the past trip counts as near it. */
export const LUCKY_NEAR_M = 50_000;
/** Next rings tried when there is no new place in the nearer ring. */
const LUCKY_RINGS = [LUCKY_NEAR_M, 150_000, Number.POSITIVE_INFINITY] as const;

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

/** A Lucky Dip result: a new place and the past trip it is near. */
export type LuckyPick = {
  destination: Destination;
  anchor: Visit;
  /** Straight-line metres from the past trip to the new place. */
  nearM: number;
};

export const VISIT_KIND_LABEL: Record<Destination['kind'], string> = {
  street: 'Street',
  town: 'Town',
  trail: 'Trail',
  address: 'Address',
  poi: 'Place',
  pin: 'Pin',
};

const KINDS = new Set(['street', 'town', 'trail', 'address', 'poi', 'pin']);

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
 * All the searchable places Lucky Dip can suggest, in the same shape and with the
 * same ids as search results so a planned trip is excluded next time. Placeholder
 * trail names such as "(dead end)" are left out.
 */
export function luckyPlaces(towns: Town[], trailHeads: TrailHead[], pois: PoiIndex | null): Destination[] {
  const out: Destination[] = [];
  for (const t of towns) {
    out.push({ id: `town-${t.id}`, name: t.name, kind: 'town', lng: t.lng, lat: t.lat, klass: t.place });
  }
  for (let i = 0; i < trailHeads.length; i++) {
    const t = trailHeads[i];
    const name = t.name.trim();
    if (name.length < 3 || name.startsWith('(')) continue;
    out.push({ id: `trail-${i}`, name, kind: 'trail', lng: t.lng, lat: t.lat, klass: t.kind });
  }
  if (pois) {
    for (const p of pois.places) {
      out.push({
        id: `poi-${p.fn.replace(/ /g, '-')}-${p.lat.toFixed(4)},${p.lng.toFixed(4)}`,
        name: p.name,
        kind: 'poi',
        lng: p.lng,
        lat: p.lat,
        klass: poiKlass(p),
      });
    }
  }
  return out;
}

/** Heading text for a Lucky Dip pick, e.g. "Town · Suburb" or "Place · Attraction, Lal Lal". */
export function luckyKindLabel(dest: Destination): string {
  if (dest.kind === 'town') {
    const label = placeKindLabel(dest.klass);
    return label === 'Town' ? 'Town' : `Town · ${label}`;
  }
  if (dest.kind === 'trail') {
    return `Trail · ${TRAIL_KIND_LABEL[dest.klass] ?? dest.klass}`;
  }
  return `${VISIT_KIND_LABEL[dest.kind]}${dest.klass ? ` · ${dest.klass}` : ''}`;
}

const clampRoll = (roll: number) => (Number.isFinite(roll) ? Math.min(Math.max(roll, 0), 0.999999) : 0);

function pickRandom<T>(items: T[], random: () => number): T {
  return items[Math.floor(clampRoll(random()) * items.length)];
}

/** First part of a place's klass, e.g. "Attraction" from "Attraction, Lal Lal". */
function categoryOf(dest: Destination): string {
  return dest.klass.split(',')[0].trim();
}

/** A place is visited when it has a visit id, or the same folded name within 300 m. */
function isVisited(candidate: Destination, visits: Visit[]): boolean {
  const folded = fold(candidate.name);
  return visits.some(
    (v) =>
      v.id === candidate.id ||
      (fold(v.name) === folded && metresBetween([v.lng, v.lat], [candidate.lng, candidate.lat]) < 300),
  );
}

/**
 * Picks one place from the pool in the nearest ring around the anchor. With
 * `balanced`, the kind (town, trail or place) is chosen at random first so the
 * many shops and services do not crowd out towns and trails.
 */
function chooseNear(pool: Destination[], anchor: Visit, random: () => number, balanced: boolean): Destination | null {
  if (pool.length === 0) return null;
  for (const radius of LUCKY_RINGS) {
    const near = pool.filter((d) => metresBetween([anchor.lng, anchor.lat], [d.lng, d.lat]) <= radius);
    if (near.length === 0) continue;
    if (!balanced) return pickRandom(near, random);
    const buckets = new Map<Destination['kind'], Destination[]>();
    for (const d of near) {
      const bucket = buckets.get(d.kind);
      if (bucket) bucket.push(d);
      else buckets.set(d.kind, [d]);
    }
    const kinds = [...buckets.keys()].sort();
    const kind = kinds[Math.floor(clampRoll(random()) * kinds.length)];
    return pickRandom(buckets.get(kind) as Destination[], random);
  }
  return null;
}

/**
 * Lucky Dip: base the pick on one past trip chosen at random, then choose a random
 * new place near it that has never been planned before. The pick is uniform, not
 * weighted by visit count or recency. `excludeId` (for "Spin again") leaves out
 * the place just shown when another choice exists. Null when there are no past
 * visits or no new places to pick from.
 */
export function luckyDip(
  visits: Visit[],
  candidates: Destination[],
  random: () => number = Math.random,
  excludeId?: string | null,
): LuckyPick | null {
  if (visits.length === 0 || candidates.length === 0) return null;
  const fresh = candidates.filter((c) => !isVisited(c, visits));
  if (fresh.length === 0) return null;
  const anchor = pickRandom(visits, random);
  const finish = (destination: Destination | null): LuckyPick | null =>
    destination
      ? { destination, anchor, nearM: metresBetween([anchor.lng, anchor.lat], [destination.lng, destination.lat]) }
      : null;

  const pools: { items: Destination[]; balanced: boolean }[] = [];
  if (anchor.kind === 'town' || anchor.kind === 'trail') {
    pools.push({ items: fresh.filter((d) => d.kind === anchor.kind), balanced: false });
  } else if (anchor.kind === 'poi') {
    const category = categoryOf(anchor);
    pools.push({ items: fresh.filter((d) => d.kind === 'poi' && categoryOf(d) === category), balanced: false });
    pools.push({ items: fresh.filter((d) => d.kind === 'poi'), balanced: false });
    pools.push({ items: fresh, balanced: true });
  } else {
    pools.push({ items: fresh, balanced: true });
  }

  // First try to honour "Spin again" by leaving out the place just shown.
  if (excludeId) {
    for (const pool of pools) {
      const items = pool.items.filter((d) => d.id !== excludeId);
      if (items.length === 0) continue;
      const found = chooseNear(items, anchor, random, pool.balanced);
      if (found) return finish(found);
    }
  }
  for (const pool of pools) {
    const found = chooseNear(pool.items, anchor, random, pool.balanced);
    if (found) return finish(found);
  }
  return null;
}
