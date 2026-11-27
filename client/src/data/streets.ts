import type { Feature, LineString } from 'geojson';

export type Street = {
  id: number;
  name: string;
  klass: string;
  lat: number;
  lng: number;
  /** metres from the search origin, filled by rankStreets */
  distance?: number;
};

type Fixture = {
  type: 'FeatureCollection';
  licence: string;
  attribution: string;
  features: Feature<LineString, Record<string, unknown>>[];
};

let cache: Promise<Fixture> | null = null;

/**
 * Search runs against the real OSM fixture (1013 ways, ODbL) instead of Photon
 * until the geocoding service is wired at M1. Same result shape, honest source.
 */
export function loadFixture(): Promise<Fixture> {
  cache ??= fetch('/fixtures/melbourne.geojson').then((r) => {
    if (!r.ok) throw new Error(`fixture ${r.status}`);
    return r.json();
  });
  return cache;
}

export function toStreets(fixture: Fixture): Street[] {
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

const R = 6_371_000;
export function metresBetween(a: [number, number], b: [number, number]): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLng = toRad(b[0] - a[0]);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(s)));
}

export function rankStreets(streets: Street[], query: string, origin: [number, number]): Street[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  return streets
    .map((s) => ({ ...s, distance: metresBetween(origin, [s.lng, s.lat]) }))
    .filter((s) => s.name.toLowerCase().includes(q))
    .sort((a, b) => a.name.toLowerCase().indexOf(q) - b.name.toLowerCase().indexOf(q) || (a.distance ?? 0) - (b.distance ?? 0))
    .slice(0, 6);
}

export function formatDistance(m?: number): string {
  if (m == null) return '';
  return m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
}
