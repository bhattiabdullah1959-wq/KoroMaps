/**
 * Terrain for Koro Maps: a compact elevation grid, contour lines and a hillshade
 * picture of Victoria, built by `scripts/build-victoria-elevation.py` from the Mapzen
 * terrain tiles (Terrarium PNG, zoom 10).
 *
 *  - `victoria-elevation.json` + `victoria-elevation.bin.gz`: int16 metres on a regular
 *    lng/lat grid (spacing 0.0025 degrees, about 250 m), row 0 at the north edge.
 *    Used for the climb, descent and steepness of a route and the elevation readout.
 *  - `victoria-contours.json`: contour lines every 100 m, index lines every 500 m,
 *    stored as encoded polylines.
 *  - `victoria-hillshade.png`: shaded relief in Web Mercator over the state.
 *
 * Terrain: Mapzen terrain tiles (SRTM, ASTER GDEM, GMTED2010 and other open sources),
 * Amazon Open Data — https://registry.opendata.aws/terrain-tiles/
 */
import type { Feature, LineString } from 'geojson';
import { appUrl } from './base.ts';
import { activeRegion } from './region.ts';
import { metresBetween, type LngLat } from './geo.ts';
import { decodePolyline } from './trails.ts';

export type ElevationMeta = {
  format: 'koro-elevation-1';
  licence: string;
  attribution: string;
  source: string;
  retrieved: string;
  bbox: [number, number, number, number];
  cols: number;
  rows: number;
  /** Degrees between grid posts (same for lng and lat). */
  spacing: number;
  encoding: 'int16le';
  scale: number;
  nodata: number;
  data: string;
  min: number;
  max: number;
  note?: string;
};

export type ElevationGrid = {
  meta: ElevationMeta;
  /** Metres, row-major from north to south, west to east. */
  values: Int16Array;
};

/** Reads the little-endian int16 grid. Pure, so tests can build one by hand. */
export function decodeElevationGrid(meta: ElevationMeta, raw: ArrayBuffer | Uint8Array): ElevationGrid {
  const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
  const count = meta.cols * meta.rows;
  if (bytes.byteLength < count * 2) throw new Error('elevation grid is shorter than its header says');
  const view = new DataView(bytes.buffer, bytes.byteOffset, count * 2);
  const values = new Int16Array(count);
  for (let i = 0; i < count; i++) values[i] = view.getInt16(i * 2, true);
  return { meta, values };
}

/** Grid post elevations around a point, clamped to the grid. Null outside the box. */
function post(grid: ElevationGrid, col: number, row: number): number {
  const { cols, rows, nodata } = grid.meta;
  const c = col < 0 ? 0 : col >= cols ? cols - 1 : col;
  const r = row < 0 ? 0 : row >= rows ? rows - 1 : row;
  const v = grid.values[r * cols + c];
  return v === nodata ? Number.NaN : v;
}

/**
 * Elevation in metres at a point, bilinearly interpolated. Sea cells (clamped to
 * -100 m by the builder) and anything below sea level read 0. Null outside the grid.
 */
export function elevationAt(grid: ElevationGrid, lng: number, lat: number): number | null {
  const { bbox, cols, rows, spacing } = grid.meta;
  const [west, south, east, north] = bbox;
  // A tiny margin so points on the edge (after floating-point rounding) still read the edge value.
  const eps = 1e-9;
  if (lng < west - eps || lng > east + eps || lat < south - eps || lat > north + eps) return null;
  const fx = (lng - west) / spacing;
  const fy = (north - lat) / spacing;
  if (fx < -eps || fy < -eps || fx > cols - 1 + eps || fy > rows - 1 + eps) return null;
  const c0 = Math.min(cols - 2, Math.max(0, Math.floor(fx)));
  const r0 = Math.min(rows - 2, Math.max(0, Math.floor(fy)));
  const tx = Math.min(1, Math.max(0, fx - c0));
  const ty = Math.min(1, Math.max(0, fy - r0));
  const e00 = post(grid, c0, r0);
  const e10 = post(grid, c0 + 1, r0);
  const e01 = post(grid, c0, r0 + 1);
  const e11 = post(grid, c0 + 1, r0 + 1);
  if (Number.isNaN(e00) || Number.isNaN(e10) || Number.isNaN(e01) || Number.isNaN(e11)) return null;
  const top = e00 + (e10 - e00) * tx;
  const bottom = e01 + (e11 - e01) * tx;
  const value = top + (bottom - top) * ty;
  return Math.max(0, value);
}

/** Resamples a line every `stepM` metres, always including both ends. */
export function sampleLine(coords: LngLat[], stepM: number): LngLat[] {
  const out: LngLat[] = [];
  if (coords.length === 0) return out;
  out.push(coords[0]);
  let carry = 0;
  for (let i = 0; i + 1 < coords.length; i++) {
    const a = coords[i];
    const b = coords[i + 1];
    const len = metresBetween(a, b);
    if (len <= 0) continue;
    let pos = stepM - carry;
    while (pos <= len) {
      const t = pos / len;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      pos += stepM;
    }
    carry = (carry + len) % stepM;
  }
  const last = coords[coords.length - 1];
  const tail = out[out.length - 1];
  if (tail[0] !== last[0] || tail[1] !== last[1]) out.push(last);
  return out;
}

export type RouteElevation = {
  distanceM: number;
  gainM: number;
  lossM: number;
  minM: number;
  maxM: number;
  startM: number;
  endM: number;
  /** Steepest sustained gradient in percent (between samples about 50 m apart). */
  maxGradePct: number;
};

const CLIMB_GATE_M = 3;
const GRADE_STEP_M = 50;

/**
 * Climb, descent, high point and steepest gradient of a route. Elevation is sampled
 * every ~50 m from the grid; rises and drops under 3 m are ignored so grid noise does
 * not add up. Null when the route has no grid coverage.
 */
export function routeElevation(grid: ElevationGrid, coords: LngLat[], stepM = GRADE_STEP_M): RouteElevation | null {
  const pts = sampleLine(coords, stepM);
  if (pts.length < 2) return null;
  const eles: number[] = [];
  for (const p of pts) {
    const e = elevationAt(grid, p[0], p[1]);
    if (e !== null) eles.push(e);
  }
  if (eles.length < 2) return null;
  let gainM = 0;
  let lossM = 0;
  let ref = eles[0];
  let minM = eles[0];
  let maxM = eles[0];
  for (const e of eles) {
    if (e < minM) minM = e;
    if (e > maxM) maxM = e;
    if (e - ref >= CLIMB_GATE_M) {
      gainM += e - ref;
      ref = e;
    } else if (ref - e >= CLIMB_GATE_M) {
      lossM += ref - e;
      ref = e;
    }
  }
  let maxGradePct = 0;
  for (let i = 0; i + 1 < eles.length; i++) {
    const d = metresBetween(pts[i], pts[i + 1]);
    if (d < 10) continue;
    const g = (Math.abs(eles[i + 1] - eles[i]) / d) * 100;
    if (g > maxGradePct) maxGradePct = g;
  }
  const distanceM = pts.reduce((sum, p, i) => (i === 0 ? 0 : sum + metresBetween(pts[i - 1], p)), 0);
  return {
    distanceM,
    gainM: Math.round(gainM),
    lossM: Math.round(lossM),
    minM: Math.round(minM),
    maxM: Math.round(maxM),
    startM: Math.round(eles[0]),
    endM: Math.round(eles[eles.length - 1]),
    maxGradePct: Math.round(maxGradePct * 10) / 10,
  };
}

/** How many metres climbed per kilometre, for comparing how grueling two routes are. */
export function climbPerKm(r: RouteElevation): number {
  return r.distanceM > 0 ? Math.round((r.gainM / r.distanceM) * 1000) : 0;
}

export type ContourFile = {
  format: 'koro-contours-1';
  licence: string;
  attribution: string;
  source: string;
  retrieved: string;
  bbox: number[];
  interval: number;
  index: number;
  levels: number[];
  /** [polyline, levelIndex] */
  ways: [string, number][];
};

export type ContourLine = Feature<LineString, { e: number; i: boolean }>;

export type Contours = {
  lines: ContourLine[];
  interval: number;
  indexEvery: number;
  attribution: string;
};

/** Turns contour polylines into map lines with their elevation and index flag. Pure. */
export function decodeContours(file: ContourFile): Contours {
  const lines: ContourLine[] = [];
  for (const [polyline, levelIndex] of file.ways) {
    const e = file.levels[levelIndex];
    if (e === undefined) continue;
    const coordinates = decodePolyline(polyline);
    if (coordinates.length < 2) continue;
    lines.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates },
      properties: { e, i: file.index > 0 && e % file.index === 0 },
    });
  }
  return {
    lines,
    interval: file.interval,
    indexEvery: file.index,
    attribution: `${file.attribution} (${file.licence})`,
  };
}

/** Shaded relief picture and the four corners of its Web Mercator bounding box. */
export const HILLSHADE = {
  url: appUrl('/fixtures/victoria-hillshade.png'),
  coordinates: [
    [140.95, -33.98],
    [150.1, -33.98],
    [150.1, -39.2],
    [140.95, -39.2],
  ] as [number, number][],
  attribution: 'Terrain: Mapzen terrain tiles (SRTM, ASTER GDEM, GMTED2010 and other open sources), Amazon Open Data',
};

let gridCache: Promise<ElevationGrid> | null = null;
let contoursCache: Promise<Contours> | null = null;

/** Fetches and decodes the elevation grid once per page. */
export function loadElevationGrid(): Promise<ElevationGrid> {
  gridCache ??= fetch(appUrl('/fixtures/victoria-elevation.json'))
    .then((r) => {
      if (!r.ok) throw new Error(`elevation header ${r.status}`);
      return r.json() as Promise<ElevationMeta>;
    })
    .then(async (meta) => {
      // The header names the grid file with the region's own prefix (victoria-elevation.bin.gz,
      // act-elevation.bin.gz, tas-elevation.bin.gz); each pack keeps it in its own folder.
      const name = meta.data.startsWith(activeRegion.prefix) ? meta.data : `${activeRegion.prefix}${meta.data.replace(/^victoria-/, '')}`;
      const r = await fetch(appUrl(`/fixtures/${activeRegion.dir}${name}`));
      if (!r.ok || !r.body) throw new Error(`elevation grid ${r.status}`);
      const stream = r.body.pipeThrough(new DecompressionStream('gzip'));
      const raw = await new Response(stream).arrayBuffer();
      return decodeElevationGrid(meta, raw);
    });
  gridCache.catch(() => { gridCache = null; });
  return gridCache;
}

/** Fetches and decodes the contour lines once per page. */
export function loadContours(): Promise<Contours> {
  contoursCache ??= fetch(appUrl('/fixtures/victoria-contours.json'))
    .then((r) => {
      if (!r.ok) throw new Error(`contours ${r.status}`);
      return r.json() as Promise<ContourFile>;
    })
    .then(decodeContours);
  contoursCache.catch(() => { contoursCache = null; });
  return contoursCache;
}

/** Elevation of the map centre for a panel readout; null when unknown. */
export function centreElevation(grid: ElevationGrid | null, centre: { lng: number; lat: number } | null): number | null {
  if (!grid || !centre) return null;
  const e = elevationAt(grid, centre.lng, centre.lat);
  return e === null ? null : Math.round(e);
}
