/**
 * A pin dropped on the map (outside the group-stop picking mode): a destination at
 * any tapped point. The name comes from the closest map name: the name itself when
 * the tap is within 1.5 km, "Near <name>" within 25 km, else "Pinned location".
 */
import { metresBetween, type LngLat } from './geo.ts';
import type { MapLabelIndex } from './mapLabels.ts';
import type { Destination } from './streets.ts';

/**
 * Rough box around the roads Koro Maps has (Victoria), with a little margin for
 * towns on the border such as Albury, Moama, Yarrawonga and Mildura. A route to a
 * point outside it is refused instead of snapping to the nearest Victorian road.
 */
export const ROAD_COVERAGE = { west: 140.6, south: -39.45, east: 150.55, north: -33.75 };

/** True when a point lies inside the road coverage box. */
export function insideRoadCoverage(p: { lng: number; lat: number }): boolean {
  return p.lng >= ROAD_COVERAGE.west && p.lng <= ROAD_COVERAGE.east
    && p.lat >= ROAD_COVERAGE.south && p.lat <= ROAD_COVERAGE.north;
}

/** Name kinds that can name a pin; road and river names are left out. */
const PIN_NAMING_KINDS = new Set(['city', 'town', 'suburb', 'park', 'poi', 'fuel', 'water', 'waterfall', 'peak', 'shopping']);

export type NearestLabel = { name: string; typeId: string; metres: number };

/** Closest place name to a point within `maxMetres`, or null when none is that close. */
export function nearestMapLabel(index: MapLabelIndex, lng: number, lat: number, maxMetres: number): NearestLabel | null {
  if (!(maxMetres > 0)) return null;
  const dLat = maxMetres / 110_540;
  const cos = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const dLng = maxMetres / (111_320 * cos);
  let best: NearestLabel | null = null;
  for (let t = 0; t < index.types.length; t++) {
    const def = index.types[t];
    if (!PIN_NAMING_KINDS.has(def.kind)) continue;
    for (const row of index.byType[t]) {
      if (row.lat < lat - dLat || row.lat > lat + dLat) continue;
      if (row.lng < lng - dLng || row.lng > lng + dLng) continue;
      const metres = metresBetween([lng, lat], [row.lng, row.lat]);
      if (metres > maxMetres) continue;
      if (!best || metres < best.metres) best = { name: row.name, typeId: def.id, metres };
    }
  }
  return best;
}

const EXACT_NAME_M = 1500;
const NEAR_NAME_M = 25_000;

/** The destination for a pin dropped at `point`, named after the closest map name. */
export function pinDestination(index: MapLabelIndex | null, point: LngLat): Destination {
  const [lng, lat] = point;
  const hit = index ? nearestMapLabel(index, lng, lat, NEAR_NAME_M) : null;
  const name = !hit ? 'Pinned location' : hit.metres <= EXACT_NAME_M ? hit.name : `Near ${hit.name}`;
  return {
    id: `pin-${lng.toFixed(5)},${lat.toFixed(5)}`,
    name,
    kind: 'pin',
    lng,
    lat,
    klass: 'Pin on the map',
  };
}
