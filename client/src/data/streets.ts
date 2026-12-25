import type { Feature, Point } from 'geojson';
import { appUrl } from './base.ts';
import { metresBetween } from './geo.ts';
import { searchAddresses, type AddressIndex } from './addresses.ts';
import { poiMatch, poiKlass, type PoiIndex } from './pois.ts';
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
  kind: 'street' | 'town' | 'trail' | 'address' | 'poi';
  lng: number;
  lat: number;
  /**
   * Road class for a street; the OSM place kind for a town; the trail kind for a trail;
   * "suburb postcode" for an address; "Category, Locality" for a shop or service ("poi").
   */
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
  roadCache ??= fetch(appUrl('/fixtures/melbourne.geojson')).then((r) => {
    if (!r.ok) throw new Error(`fixture ${r.status}`);
    return r.json();
  });
  return roadCache;
}

export function loadTowns(): Promise<Town[]> {
  townCache ??= fetch(appUrl('/fixtures/victoria-towns.geojson')).then((r) => {
    if (!r.ok) throw new Error(`towns ${r.status}`);
    return r.json();
  });
  return townCache.then(toTowns);
}

/** Named off-road trails for search, loaded from the small heads fixture. */
export function loadTrailHeads(): Promise<TrailHead[]> {
  trailHeadCache ??= fetch(appUrl('/fixtures/victoria-trail-heads.json')).then((r) => {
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

/** Case, accents, apostrophes and punctuation folded, so "st kilda" finds "St. Kilda Rd"
 * and "ashbys" finds "Ashby's Track". */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['\u2018\u2019]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Words joined up, so a query with a space for an apostrophe ("o connors") still matches. */
const compactFolded = (folded: string) => folded.replace(/ /g, '');

/** Where `needle` sits in a folded name, and whether the whole name matches. Tries the
 * spaces as typed first, then with all spaces joined ("abeckett" finds "A'Beckett"). */
export function foldedMatch(folded: string, needle: string): { at: number; exact: boolean } | null {
  const at = folded.indexOf(needle);
  if (at >= 0) return { at, exact: folded === needle };
  const compactName = compactFolded(folded);
  const compactNeedle = compactFolded(needle);
  if (!compactNeedle) return null;
  const cAt = compactName.indexOf(compactNeedle);
  return cAt >= 0 ? { at: cAt, exact: compactName === compactNeedle } : null;
}

/** True when a destination search has at least two letters or digits after folding. */
export function isDestinationSearch(query: string): boolean {
  return fold(query).length >= 2;
}

/** True when two destinations are the same place: the same id, or points less than 1 m apart. */
export function samePlace(a: Destination, b: Destination): boolean {
  if (a.id === b.id) return true;
  return metresBetween([a.lng, a.lat], [b.lng, b.lat]) < 1;
}

export type DrivePlaceMatch = { kind: 'destination' } | { kind: 'stop'; index: number };

/**
 * Where a place already is on the drive: the final destination, a stop's
 * zero-based position, or null when the place is not on the drive yet.
 */
export function findOnDrive(destination: Destination, stops: Destination[], place: Destination): DrivePlaceMatch | null {
  if (samePlace(place, destination)) return { kind: 'destination' };
  const index = stops.findIndex((s) => samePlace(place, s));
  return index >= 0 ? { kind: 'stop', index } : null;
}

/** Short text shown when a place is already on the drive. */
export function alreadyOnDriveText(place: Destination, match: DrivePlaceMatch): string {
  return match.kind === 'destination'
    ? `${place.name} is already the destination.`
    : `${place.name} is already stop ${match.index + 1}.`;
}

/** Most shop and service rows one search returns; the list is nearest first. */
export const MAX_POI_RESULTS = 100;

/**
 * One ranked list of places: streets in the CBD map, Victorian places (cities, towns,
 * suburbs and villages), named trails, addresses (when the query has a house number)
 * and shops and services (when the shop index is loaded).
 *
 * Plain places rank by match quality: an exact name comes first (so "Ballarat" beats
 * "Ballarat East", "Werribee" beats "Werribee River Trail" and "Kmart" beats "Kmart
 * Tyre"), after that the earliest match in the folded name, then the nearest, then
 * alphabetical. They stop at `limit` (seven) so a town is never buried.
 *
 * Shops and services rank purely nearest first, whatever the word's place in the name,
 * so a generic word like "pharmacy" or "supermarket" puts a shop 1 km away before one
 * 40 km away. They are not cut at seven: every store that matches is listed, nearest
 * first, up to `poiLimit` (so "kmart" shows every Kmart in Victoria). The two lists
 * merge with the plain-place rule, so an exact town name still leads. A query with
 * fewer than two letters or digits after folding returns nothing.
 */
export function rankDestinations(
  streets: Street[],
  towns: Town[],
  query: string,
  origin: [number, number],
  limit = 7,
  trailHeads: TrailHead[] = [],
  addresses: AddressIndex | null = null,
  pois: PoiIndex | null = null,
  poiLimit = MAX_POI_RESULTS,
): Destination[] {
  if (!isDestinationSearch(query)) return [];
  const needle = fold(query);

  type Ranked = { destination: Destination; offset: number; exact: boolean; order: number; poi: boolean };
  const ranked: Ranked[] = [];
  const consider = (name: string, make: () => Destination) => {
    const hit = foldedMatch(fold(name), needle);
    if (!hit) return;
    ranked.push({ destination: make(), offset: hit.at, exact: hit.exact, order: ranked.length, poi: false });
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

  if (addresses && /\d/.test(query)) {
    for (const hit of searchAddresses(addresses, query, origin, limit)) {
      const name = `${hit.house} ${hit.street}`;
      const klass = hit.postcode ? `${hit.locality} ${hit.postcode}` : hit.locality;
      ranked.push({
        destination: {
          id: `address-${hit.lng.toFixed(5)},${hit.lat.toFixed(5)},${hit.house}`,
          name,
          kind: 'address',
          lng: hit.lng,
          lat: hit.lat,
          klass,
          distance: hit.distance,
        },
        offset: hit.exactWords ? 0 : 1,
        exact: foldedMatch(fold(name), needle)?.exact ?? false,
        order: ranked.length,
        poi: false,
      });
    }
  }

  if (pois) {
    for (const p of pois.places) {
      const hit = poiMatch(p, needle);
      if (!hit) continue;
      ranked.push({
        destination: {
          id: `poi-${p.fn.replace(/ /g, '-')}-${p.lat.toFixed(4)},${p.lng.toFixed(4)}`,
          name: p.name,
          kind: 'poi',
          lng: p.lng,
          lat: p.lat,
          klass: poiKlass(p),
          distance: metresBetween(origin, [p.lng, p.lat]),
        },
        offset: hit.at,
        exact: hit.exact,
        order: ranked.length,
        poi: true,
      });
    }
  }

  // Plain places sort by match quality first: exact name, then the earliest match in
  // the name, then distance, then alphabetical. Shops and services sort purely nearest
  // first, so a generic word like "pharmacy" or "supermarket" puts a shop 1 km away
  // before one 40 km away. The two lists merge with the plain-place rule, so an exact
  // town name still leads the list.
  const byMatch = (a: Ranked, b: Ranked) =>
    Number(b.exact) - Number(a.exact) ||
    a.offset - b.offset ||
    (a.destination.distance ?? 0) - (b.destination.distance ?? 0) ||
    a.destination.name.localeCompare(b.destination.name);
  const byDistance = (a: Ranked, b: Ranked) =>
    (a.destination.distance ?? 0) - (b.destination.distance ?? 0) ||
    a.destination.name.localeCompare(b.destination.name);
  const plain = ranked.filter((r) => !r.poi).sort(byMatch).slice(0, limit);
  const shops = ranked.filter((r) => r.poi).sort(byDistance).slice(0, poiLimit);
  const out: Destination[] = [];
  let p = 0;
  let s = 0;
  while (p < plain.length || s < shops.length) {
    const nextPlain = p < plain.length ? plain[p] : null;
    const nextShop = s < shops.length ? shops[s] : null;
    if (nextPlain && (!nextShop || byMatch(nextPlain, nextShop) <= 0)) {
      out.push(nextPlain.destination);
      p += 1;
    } else if (nextShop) {
      out.push(nextShop.destination);
      s += 1;
    }
  }
  return out;
}
