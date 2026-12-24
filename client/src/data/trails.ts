/**
 * The statewide riding and walking network from OpenStreetMap, built by
 * scripts/fetch-victoria-trails.py. One fixture holds everything a non-car
 * route can use: off-road trails (cycleways, paths, shared footways, steps,
 * bridleways, pedestrian streets), tracks, and the main roads that connect
 * them. It is fetched lazily the first time someone plans a ride or a walk
 * outside the CBD, and cached by the service worker for offline use.
 *
 * Ways are stored as encoded polylines with a kind index, flag bits and a name
 * slot. Decoding turns them back into the same RoadFeature shape the road
 * fixtures use, so buildGraph and route work unchanged.
 */
import type { Feature, LineString } from 'geojson';
import { appUrl } from './base.ts';
import type { LngLat } from './geo.ts';
import type { RoadFeature, RoadProps } from './network.ts';

export type TrailWay = [polyline: string, kind: number, flags: number, nameSlot: number];
export type TrailDestinationRow = [nameSlot: number, lng: number, lat: number, kind: number, lengthM: number];

export type TrailFile = {
  format: 'michi-trails-1';
  licence: string;
  attribution: string;
  source: string;
  retrieved: string;
  kinds: string[];
  names: string[];
  ways: TrailWay[];
  trails: TrailDestinationRow[];
};

export type TrailLineProps = { trail: string; rough: boolean; name?: string };
export type TrailLine = Feature<LineString, TrailLineProps>;

export type Trails = {
  /** Every way in the fixture, for the active-travel routing graph. */
  features: RoadFeature[];
  /** Off-road lines only (no connector roads), for the map layer. */
  lines: TrailLine[];
  file: TrailFile;
};

/** Flag bits written by the fetch script. */
const ROUGH = 1;
const NO_BIKE = 2;
const NO_WALK = 4;
const ONEWAY = 8;
const REVERSED = 16;

const ROAD_KINDS = new Set(['primary', 'secondary', 'tertiary', 'primary_link', 'secondary_link', 'tertiary_link', 'unclassified']);
const TRAIL_KINDS = new Set(['cycleway', 'path', 'footway', 'steps', 'bridleway', 'pedestrian', 'track']);

/** Decodes a Google-style polyline of [lng, lat] pairs at 5 decimal places. */
export function decodePolyline(text: string): LngLat[] {
  const out: LngLat[] = [];
  let index = 0;
  let lng = 0;
  let lat = 0;
  const next = (): number | null => {
    if (index >= text.length) return null;
    let result = 0;
    let shift = 0;
    let byte = 0;
    do {
      byte = text.charCodeAt(index++) - 63;
      if (byte < 0 || byte > 63) return null;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && shift <= 35);
    return (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
  };
  for (;;) {
    const dlng = next();
    if (dlng === null) break;
    const dlat = next();
    if (dlat === null) break;
    lng += dlng;
    lat += dlat;
    out.push([lng / 1e5, lat / 1e5]);
  }
  return out;
}

/** Turns the fixture into graph ways and map lines. Pure, so tests can call it directly. */
export function decodeTrails(file: TrailFile): Trails {
  const features: RoadFeature[] = [];
  const lines: TrailLine[] = [];
  const kinds = file.kinds;
  for (const [polyline, kindIndex, flags, nameSlot] of file.ways) {
    const highway = kinds[kindIndex];
    if (!highway) continue;
    const coordinates = decodePolyline(polyline);
    if (coordinates.length < 2) continue;
    const name = nameSlot > 0 ? file.names[nameSlot] : undefined;
    const isRoad = ROAD_KINDS.has(highway);
    const props: RoadProps = {
      highway,
      class: isRoad ? highway.replace('_link', '') : 'local',
      oneway: (flags & ONEWAY) !== 0,
      reversed: (flags & REVERSED) !== 0,
      rough: (flags & ROUGH) !== 0,
      noBike: (flags & NO_BIKE) !== 0,
      noWalk: (flags & NO_WALK) !== 0,
      ...(name ? { name } : {}),
      ...(TRAIL_KINDS.has(highway) ? { offroad: true } : {}),
    };
    features.push({ type: 'Feature', geometry: { type: 'LineString', coordinates }, properties: props });
    if (TRAIL_KINDS.has(highway)) {
      lines.push({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates },
        properties: { trail: highway, rough: props.rough === true, ...(name ? { name } : {}) },
      });
    }
  }
  return { features, lines, file };
}

let trailsCache: Promise<Trails> | null = null;

/** Loads and decodes the trail network once per page. */
export function loadTrails(): Promise<Trails> {
  trailsCache ??= fetch(appUrl('/fixtures/victoria-trails.json'))
    .then((r) => {
      if (!r.ok) throw new Error(`trails ${r.status}`);
      return r.json() as Promise<TrailFile>;
    })
    .then(decodeTrails);
  trailsCache.catch(() => { trailsCache = null; });
  return trailsCache;
}
