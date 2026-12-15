import type { Feature, Point } from 'geojson';
import { metresBetween } from './geo.ts';
import type { RoadFeature } from './network.ts';

export type Street = {
  id: number;
  name: string;
  klass: string;
  lat: number;
  lng: number;
  /** metres from the search origin, filled by rankDestinations */
  distance?: number;
};

export type Town = {
  id: number;
  name: string;
  place: string;
  lng: number;
  lat: number;
};

export type Destination = {
  id: string;
  name: string;
  kind: 'street' | 'town' | 'trail';
  lng: number;
  lat: number;
  /** Road class for a street; "city" or "town" for a town; the OSM highway kind for a trail. */
  klass: string;
  distance?: number;
};

/** A named off-road trail from `victoria-trail-heads.json`. */
export type TrailHead = {
  name: string;
  kind: string;
  lengthM: number;
  lng: number;
  lat: number;
};

type RoadFixture = {
  type: 'FeatureCollection';
  licence: string;
  attribution: string;
  features: RoadFeature[];
};

type TownFixture = {
  type: 'FeatureCollection';
  licence: string;
  attribution: string;
  features: Feature<Point, { name?: string; place?: string; population?: string }>[];
};

type TrailHeadFixture = {
  type: 'FeatureCollection';
  licence: string;
  attribution: string;
  features: Feature<Point, { name?: string; kind?: string; lengthM?: number }>[];
};

/** Plain-English names for the OSM highway kinds used by trails. */
export const TRAIL_KIND_LABEL: Record<string, string> = {
  cycleway: 'Cycleway',
  path: 'Trail',
  footway: 'Footpath',
  steps: 'Steps',
  bridleway: 'Bridleway',
  track: 'Track',
  pedestrian: 'Pedestrian street',
};

export const CLASS_LABEL: Record<string, string> = {
  motorway: 'Freeway',
  primary: 'Main road',
  secondary: 'Road',
  tertiary: 'Road',
  local: 'Street',
};

let roadCache: Promise<RoadFixture> | null = null;
let townCache: Promise<TownFixture> | null = null;
let trailHeadCache: Promise<TrailHead[]> | null = null;

/**
 * Search runs against the real OSM fixtures (ODbL) instead of Photon until the
 * geocoding service is wired at M1. Same result shape, honest source.
 */
export function loadFixture(): Promise<RoadFixture> {
  roadCache ??= fetch('/fixtures/melbourne.geojson').then((r) => {
    if (!r.ok) throw new Error(`fixture ${r.status}`);
    return r.json();
  });
  return roadCache;
}

export function loadTowns(): Promise<Town[]> {
  townCache ??= fetch('/fixtures/victoria-towns.geojson').then((r) => {
    if (!r.ok) throw new Error(`towns ${r.status}`);
    return r.json();
  });
  return townCache.then(toTowns);
}

/** Named off-road trails for search, loaded from the small heads fixture. */
export function loadTrailHeads(): Promise<TrailHead[]> {
  trailHeadCache ??= fetch('/fixtures/victoria-trail-heads.json').then((r) => {
    if (!r.ok) throw new Error(`trail heads ${r.status}`);
    return r.json() as Promise<TrailHeadFixture>;
  });
  return trailHeadCache.then((fixture) => {
    const out: TrailHead[] = [];
    for (const f of fixture.features) {
      const name = f.properties?.name;
      const coords = f.geometry?.coordinates;
      if (!name || !coords) continue;
      out.push({
        name,
        kind: String(f.properties?.kind ?? 'path'),
        lengthM: Number(f.properties?.lengthM ?? 0),
        lng: coords[0],
        lat: coords[1],
      });
    }
    return out;
  });
}

export function toStreets(fixture: RoadFixture): Street[] {
  const seen = new Map<string, Street>();
  for (const f of fixture.features) {
    const p = f.properties as Record<string, string | undefined>;
    if (!p.name || seen.has(p.name)) continue;
    const mid = f.geometry.coordinates[Math.floor(f.geometry.coordinates.length / 2)];
    if (!mid) continue;
    seen.set(p.name, {
      id: Number(p.osm_id),
      name: p.name,
      klass: String(p.class ?? 'local'),
      lng: mid[0],
      lat: mid[1],
    });
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function toTowns(fixture: TownFixture): Town[] {
  const towns: Town[] = [];
  for (const f of fixture.features) {
    const name = f.properties?.name;
    const coords = f.geometry?.coordinates;
    if (!name || !coords) continue;
    towns.push({
      id: Number(f.id),
      name,
      place: String(f.properties?.place ?? 'town'),
      lng: coords[0],
      lat: coords[1],
    });
  }
  return towns;
}

/** Display noun for a place node, used before the state name in search and the drive sheet. */
export function placeKindLabel(place: string): string {
  if (place === 'city') return 'City';
  if (place === 'suburb') return 'Suburb';
  if (place === 'village') return 'Village';
  return 'Town';
}

/** Case, accents and punctuation folded, so "st kilda" finds "St. Kilda Rd". */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * One ranked list of streets in the dev map, Victorian places (cities, towns,
 * suburbs and villages) and named trails.
 * Matches on the folded name, earliest match first, then nearest, then
 * alphabetical — the order the iOS PlaceIndex uses. A query shorter than two
 * letters returns nothing.
 */
export function rankDestinations(
  streets: Street[],
  towns: Town[],
  query: string,
  origin: [number, number],
  limit = 7,
  trailHeads: TrailHead[] = [],
): Destination[] {
  const needle = fold(query);
  if (needle.length < 2) return [];

  const ranked: { destination: Destination; offset: number; order: number }[] = [];
  const consider = (name: string, make: (distance: number) => Destination) => {
    const folded = fold(name);
    const at = folded.indexOf(needle);
    if (at < 0) return;
    ranked.push({ destination: make(0), offset: at, order: ranked.length });
  };

  for (const s of streets) {
    consider(s.name, () => ({
      id: `street-${s.id}`,
      name: s.name,
      kind: 'street',
      lng: s.lng,
      lat: s.lat,
      klass: s.klass,
      distance: metresBetween(origin, [s.lng, s.lat]),
    }));
  }
  for (const t of towns) {
    consider(t.name, () => ({
      id: `town-${t.id}`,
      name: t.name,
      kind: 'town',
      lng: t.lng,
      lat: t.lat,
      klass: t.place,
      distance: metresBetween(origin, [t.lng, t.lat]),
    }));
  }
  for (let i = 0; i < trailHeads.length; i++) {
    const t = trailHeads[i];
    consider(t.name, () => ({
      id: `trail-${i}`,
      name: t.name,
      kind: 'trail',
      lng: t.lng,
      lat: t.lat,
      klass: t.kind,
      distance: metresBetween(origin, [t.lng, t.lat]),
    }));
  }

  ranked.sort(
    (a, b) =>
      a.offset - b.offset ||
      (a.destination.distance ?? 0) - (b.destination.distance ?? 0) ||
      a.destination.name.localeCompare(b.destination.name),
  );
  return ranked.slice(0, limit).map((r) => r.destination);
}
