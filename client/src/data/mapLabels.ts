/**
 * Names drawn on the map: towns, reservoirs and other water, rivers, creeks,
 * waterfalls, mountains, parks, reserves, shopping centres, visitor places and
 * roads, from OpenStreetMap (ODbL 1.0).
 *
 * Two sets of fixtures hold compact label anchors:
 *   victoria-labels.json.gz       the detailed Victorian names
 *   australia-places.json.gz,     major names for the rest of Australia:
 *   australia-parks.json.gz,      capitals, cities, towns, parks and landmarks
 *   australia-landmarks.json.gz
 *   australia-fuel.json.gz        petrol stations (pumps) across Australia
 * Each row is [type index, name index, longitude, latitude, angle?].
 * `angle` is present on road labels only (degrees, 0-180). The map client sets
 * the zoom range, priority and spacing of each type, so the files fit a phone
 * and a large screen.
 */
import { appUrl } from './base.ts';

export type MapLabelKind =
  | 'city' | 'town' | 'suburb'
  | 'water' | 'river' | 'waterfall' | 'peak'
  | 'park' | 'shopping' | 'poi' | 'fuel' | 'road';

export type MapLabelType = {
  /** Name used by the fixture's `types` list. */
  id: string;
  /** CSS class suffix and drawing style. */
  kind: MapLabelKind;
  /** First zoom at which the label may appear. */
  minZoom: number;
  /** Higher wins when labels compete for the same screen space. */
  priority: number;
  /** Smallest distance in CSS px from another label. */
  gap: number;
};

/**
 * Label types in fixture order. Keep this order in step with
 * scripts/build-victoria-labels.py. Zoom limits are tuned for a phone map:
 * cities show on the whole-state view, suburbs and local roads only up close.
 */
export const MAP_LABEL_TYPES: MapLabelType[] = [
  { id: 'city', kind: 'city', minZoom: 4.5, priority: 100, gap: 154 },
  { id: 'town', kind: 'town', minZoom: 8.2, priority: 92, gap: 136 },
  { id: 'suburb', kind: 'suburb', minZoom: 11.5, priority: 58, gap: 122 },
  { id: 'village', kind: 'suburb', minZoom: 12.5, priority: 44, gap: 112 },
  { id: 'water', kind: 'water', minZoom: 9.5, priority: 96, gap: 146 },
  { id: 'pond', kind: 'water', minZoom: 12.5, priority: 52, gap: 116 },
  { id: 'river', kind: 'river', minZoom: 10.5, priority: 66, gap: 114 },
  { id: 'stream', kind: 'river', minZoom: 13.5, priority: 34, gap: 98 },
  { id: 'waterfall', kind: 'waterfall', minZoom: 11.5, priority: 89, gap: 126 },
  { id: 'peak', kind: 'peak', minZoom: 10, priority: 86, gap: 124 },
  { id: 'national_park', kind: 'park', minZoom: 8.5, priority: 82, gap: 164 },
  { id: 'park', kind: 'park', minZoom: 12.5, priority: 50, gap: 120 },
  { id: 'shopping', kind: 'shopping', minZoom: 13.5, priority: 93, gap: 134 },
  { id: 'poi', kind: 'poi', minZoom: 14, priority: 60, gap: 114 },
  { id: 'motorway', kind: 'road', minZoom: 9.5, priority: 72, gap: 106 },
  { id: 'primary', kind: 'road', minZoom: 10.5, priority: 64, gap: 100 },
  { id: 'secondary', kind: 'road', minZoom: 12, priority: 48, gap: 92 },
  { id: 'local', kind: 'road', minZoom: 14.2, priority: 32, gap: 80 },
  // Major names for the rest of Australia (from the australia-*.json.gz fixtures). The
  // capital cities appear once the whole continent fits on screen; other cities,
  // landmarks and parks join as the user zooms in; towns only for a regional view.
  { id: 'au_capital', kind: 'city', minZoom: 2.6, priority: 100, gap: 88 },
  { id: 'au_city', kind: 'city', minZoom: 4.6, priority: 96, gap: 96 },
  { id: 'au_town', kind: 'town', minZoom: 7.8, priority: 80, gap: 112 },
  { id: 'au_landmark', kind: 'poi', minZoom: 4.8, priority: 84, gap: 96 },
  { id: 'au_park', kind: 'park', minZoom: 4.2, priority: 82, gap: 104 },
  // Petrol pumps across Australia (and the rest of Victoria): shown when zoomed in to a town.
  { id: 'au_fuel', kind: 'fuel', minZoom: 11.2, priority: 70, gap: 96 },
];

export type MapLabelRow = {
  /** Unique id within the loaded index. */
  id: number;
  /** Position in `MapLabelIndex.types`. */
  type: number;
  name: string;
  lng: number;
  lat: number;
  /** Road text angle in degrees (0 for places). */
  angle: number;
};

export type MapLabelIndex = {
  types: MapLabelType[];
  /** One list per type, sorted by latitude for fast screen queries. */
  byType: MapLabelRow[][];
  count: number;
  licence: string;
  attribution: string;
};

export type MapLabelCandidate = { row: MapLabelRow; def: MapLabelType };

export const MAP_LABEL_FIXTURE = '/fixtures/victoria-labels.json.gz';
export const AUSTRALIA_LABEL_FIXTURES = [
  '/fixtures/australia-places.json.gz',
  '/fixtures/australia-parks.json.gz',
  '/fixtures/australia-landmarks.json.gz',
  '/fixtures/australia-fuel.json.gz',
];

/** Reads the fixture JSON strictly enough to trust every row; bad rows are left out. */
export function parseMapLabelIndex(doc: unknown): MapLabelIndex {
  if (!doc || typeof doc !== 'object') throw new Error('label fixture is not an object');
  const d = doc as {
    v?: unknown; types?: unknown; names?: unknown; labels?: unknown;
    licence?: unknown; attribution?: unknown;
  };
  if (d.v !== 1 || !Array.isArray(d.types) || !Array.isArray(d.names) || !Array.isArray(d.labels)) {
    throw new Error('label fixture has an unknown layout');
  }
  const fixtureToType = new Map<number, number>();
  const types: MapLabelType[] = [];
  d.types.forEach((rawName, fixtureIdx) => {
    const def = MAP_LABEL_TYPES.find((t) => t.id === rawName);
    if (!def) return;
    fixtureToType.set(fixtureIdx, types.length);
    types.push(def);
  });
  const names = d.names;
  const byType: MapLabelRow[][] = types.map(() => []);
  let count = 0;
  for (const raw of d.labels) {
    if (!Array.isArray(raw) || raw.length < 4 || raw.length > 5) continue;
    const [fixtureType, nameIdx, lng, lat, angle] = raw as [unknown, unknown, unknown, unknown, unknown];
    if (typeof fixtureType !== 'number' || typeof nameIdx !== 'number') continue;
    if (typeof lng !== 'number' || typeof lat !== 'number' || !Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    const type = fixtureToType.get(fixtureType);
    if (type === undefined) continue;
    const name = typeof names[nameIdx as number] === 'string' ? (names[nameIdx as number] as string) : '';
    if (!name) continue;
    const angleDeg = typeof angle === 'number' && Number.isFinite(angle) ? angle : 0;
    byType[type].push({ id: count++, type, name, lng, lat, angle: angleDeg });
  }
  for (const list of byType) list.sort((a, b) => a.lat - b.lat || a.lng - b.lng);
  if (count === 0) throw new Error('label fixture has no labels');
  return {
    types,
    byType,
    count,
    licence: typeof d.licence === 'string' ? d.licence : '',
    attribution: typeof d.attribution === 'string' ? d.attribution : '',
  };
}

function lowerBoundLat(rows: MapLabelRow[], lat: number): number {
  let lo = 0;
  let hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (rows[mid].lat < lat) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function upperBoundLat(rows: MapLabelRow[], lat: number): number {
  let lo = 0;
  let hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (rows[mid].lat <= lat) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export type LabelBounds = { west: number; south: number; east: number; north: number };

/** Labels of every type visible at `zoom` whose anchor lies inside `bounds`. */
export function labelCandidates(index: MapLabelIndex, zoom: number, bounds: LabelBounds): MapLabelCandidate[] {
  const out: MapLabelCandidate[] = [];
  for (let type = 0; type < index.types.length; type++) {
    const def = index.types[type];
    if (zoom < def.minZoom) continue;
    const rows = index.byType[type];
    if (rows.length === 0) continue;
    const lo = lowerBoundLat(rows, bounds.south);
    const hi = upperBoundLat(rows, bounds.north);
    for (let i = lo; i < hi; i++) {
      const row = rows[i];
      if (row.lng < bounds.west || row.lng > bounds.east) continue;
      out.push({ row, def });
    }
  }
  return out;
}

/** Joins two label indexes into one: types keep the MAP_LABEL_TYPES order, rows are renumbered. */
export function mergeMapLabelIndexes(a: MapLabelIndex, b: MapLabelIndex): MapLabelIndex {
  const present = new Set<string>([...a.types, ...b.types].map((t) => t.id));
  const types = MAP_LABEL_TYPES.filter((t) => present.has(t.id));
  const dest = new Map(types.map((t, i) => [t.id, i]));
  const byType: MapLabelRow[][] = types.map(() => []);
  let count = 0;
  for (const src of [a, b]) {
    for (let t = 0; t < src.types.length; t++) {
      const to = dest.get(src.types[t].id);
      if (to === undefined) continue;
      for (const row of src.byType[t]) byType[to].push({ ...row, id: count++, type: to });
    }
  }
  for (const list of byType) list.sort((x, y) => x.lat - y.lat || x.lng - y.lng);
  return {
    types,
    byType,
    count,
    licence: a.licence || b.licence,
    attribution: a.attribution || b.attribution,
  };
}

let cache: Promise<MapLabelIndex> | null = null;

/** Gzipped label fixture: decompressed in the browser while it is read. */
async function loadGzipLabelIndex(url: string): Promise<MapLabelIndex> {
  const r = await fetch(appUrl(url));
  if (!r.ok) throw new Error(`labels ${r.status}`);
  if (!r.body) throw new Error('label fixture has no body');
  const stream = r.body.pipeThrough(new DecompressionStream('gzip'));
  return parseMapLabelIndex(await new Response(stream).json());
}

/**
 * Loads the label fixtures on first use: the Victorian names, plus the major
 * names of the rest of Australia. If an Australia file cannot be loaded the
 * rest still work.
 */
export function loadMapLabelIndex(): Promise<MapLabelIndex> {
  cache ??= Promise.all([
    loadGzipLabelIndex(MAP_LABEL_FIXTURE),
    ...AUSTRALIA_LABEL_FIXTURES.map((url) => loadGzipLabelIndex(url).catch(() => null)),
  ])
    .then(([victoria, ...australia]) => {
      let merged = victoria;
      for (const extra of australia) if (extra) merged = mergeMapLabelIndexes(merged, extra);
      return merged;
    })
    .catch((err) => {
      cache = null;
      throw err;
    });
  return cache;
}
