/**
 * 4WD tracks, fire trails and unsealed roads from OpenStreetMap, built by
 * `scripts/fetch-victoria-4wd.py` into `victoria-4wd.json`.
 *
 * Every way carries a difficulty grade (1 easiest to 5 hardest, 0 unrated), a surface
 * bucket, and flags for 4WD-only, seasonal closure, public closure and gates. The same
 * data draws the track layer on the map and checks planned drives: when a car route
 * follows a rough track, `assessRouteTracks` says how many metres and how hard, so a
 * standard SUV is not sent up a track it cannot handle.
 *
 * Data: © OpenStreetMap contributors, ODbL 1.0.
 */
import type { Feature, LineString, Point } from 'geojson';
import { appUrl } from './base.ts';
import { metresBetween, type LngLat } from './geo.ts';
import { decodePolyline } from './trails.ts';
import type { RoadClassSpan } from './network.ts';

export type Track4wdFile = {
  format: 'koro-4wd-1';
  licence: string;
  attribution: string;
  source: string;
  retrieved: string;
  note?: string;
  bbox: number[];
  surfaces: string[];
  names: string[];
  /** [polyline, grade, surfaceCode, flags, nameSlot] */
  ways: [string, number, number, number, number][];
  /** [lng, lat, gateKind, nameSlot] */
  gates: [number, number, number, number][];
};

/** Flag bits written by the fetch script. */
export const FOUR_WD_ONLY = 1;
export const SEASONAL = 2;
export const CLOSED = 4;
export const GATED = 8;

export type TrackInfo = {
  grade: number;
  surface: string;
  fourWd: boolean;
  seasonal: boolean;
  closed: boolean;
  gated: boolean;
  name?: string;
};

export type TrackLine = Feature<LineString, TrackInfo>;
export type TrackGate = Feature<Point, { kind: number; name?: string }>;

export type TrackIndex = {
  /** Degrees per grid cell. */
  cell: number;
  cells: Map<string, number[]>;
  coords: LngLat[][];
  info: TrackInfo[];
  /** minLng, minLat, maxLng, maxLat per way. */
  bbox: Float64Array;
};

export type Tracks4wd = {
  file: Track4wdFile;
  lines: TrackLine[];
  gates: TrackGate[];
  index: TrackIndex;
  attribution: string;
};

/** Names shown in the layer legend and in route warnings. Index = grade code. */
export const TRACK_GRADE_LABEL: Record<number, string> = {
  0: 'Unrated track',
  1: 'Grade 1 · easy, 2WD',
  2: 'Grade 2 · unsealed, 2WD in dry',
  3: 'Grade 3 · 4WD recommended',
  4: 'Grade 4 · 4WD only',
  5: 'Grade 5 · difficult, 4WD only',
};

/** Short label for one track in a warning list. */
export function trackGradeShort(grade: number): string {
  if (grade <= 0) return 'unrated track';
  return `grade ${grade} track`;
}

/** True for surfaces that can bog or spin a standard car. */
export function isSoftSurface(surface: string): boolean {
  return surface === 'mud' || surface === 'sand' || surface === 'rock';
}

const CELL_DEG = 0.05;
const MATCH_TOLERANCE_M = 20;
const SUBSTEP_M = 25;
/** A track counts only when it runs within this many degrees of the road direction. */
const MAX_ALIGN_DEG = 30;
/** A drive with less than this on a hazard is not counted (junction touches). */
const MIN_HAZARD_M = 25;

function cellKey(cx: number, cy: number): string {
  return `${cx}:${cy}`;
}

/** Turns the fixture into map lines, gate points and a grid index for route checks. Pure. */
export function decodeTracks4wd(file: Track4wdFile): Tracks4wd {
  const lines: TrackLine[] = [];
  const coords: LngLat[][] = [];
  const info: TrackInfo[] = [];
  const cells = new Map<string, number[]>();
  const bbox = new Float64Array(file.ways.length * 4);
  for (let i = 0; i < file.ways.length; i++) {
    const [polyline, grade, surfaceCode, flags, nameSlot] = file.ways[i];
    const points = decodePolyline(polyline);
    if (points.length < 2) continue;
    const name = nameSlot > 0 ? file.names[nameSlot] : undefined;
    const props: TrackInfo = {
      grade,
      surface: file.surfaces[surfaceCode] ?? 'unknown',
      fourWd: (flags & FOUR_WD_ONLY) !== 0,
      seasonal: (flags & SEASONAL) !== 0,
      closed: (flags & CLOSED) !== 0,
      gated: (flags & GATED) !== 0,
      ...(name ? { name } : {}),
    };
    lines.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: points }, properties: props });
    const idx = info.length;
    coords.push(points);
    info.push(props);
    let minLng = Infinity;
    let minLat = Infinity;
    let maxLng = -Infinity;
    let maxLat = -Infinity;
    for (const [lng, lat] of points) {
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
    bbox[idx * 4] = minLng;
    bbox[idx * 4 + 1] = minLat;
    bbox[idx * 4 + 2] = maxLng;
    bbox[idx * 4 + 3] = maxLat;
    const x0 = Math.floor(minLng / CELL_DEG);
    const x1 = Math.floor(maxLng / CELL_DEG);
    const y0 = Math.floor(minLat / CELL_DEG);
    const y1 = Math.floor(maxLat / CELL_DEG);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const key = cellKey(cx, cy);
        const list = cells.get(key);
        if (list) list.push(idx);
        else cells.set(key, [idx]);
      }
    }
  }
  const gates: TrackGate[] = file.gates.map(([lng, lat, kind, nameSlot]) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [lng, lat] },
    properties: { kind, ...(nameSlot > 0 ? { name: file.names[nameSlot] } : {}) },
  }));
  return {
    file,
    lines,
    gates,
    index: { cell: CELL_DEG, cells, coords, info, bbox },
    attribution: `${file.attribution} (${file.licence})`,
  };
}

export type TrackAssessment = {
  /** Metres of the route that run along tracks of each grade (index 0..5). */
  byGrade: number[];
  /** Metres that run along 4WD-only tracks. */
  fourWdM: number;
  /** Metres on seasonally closed tracks. */
  seasonalM: number;
  /** Metres on tracks closed to the public. */
  closedM: number;
  /** Metres on mud, sand or rock. */
  softM: number;
  /** Metres on tracks with a gate. */
  gatedM: number;
  /** Metres on any track of grade 3 or worse, 4WD-only, closed or unrated. */
  roughM: number;
  /** Metres on any 4WD fixture track at all. */
  trackM: number;
  /** Highest grade code met on the route (0 when none were rated). */
  worstGrade: number;
  /** clear: sealed or good unsealed roads only. caution: check before you go. unsuitable: not for a standard SUV. */
  verdict: 'clear' | 'caution' | 'unsuitable';
  /** Tracks met on the route, largest share first. */
  tracks: { name: string; grade: number; surface: string; metres: number }[];
};

export type TrackWarning = {
  level: 'danger' | 'warn';
  title: string;
  detail: string;
};

function kmText(metres: number): string {
  return metres >= 1000 ? `${(metres / 1000).toFixed(1)} km` : `${Math.round(metres)} m`;
}

/** Distance in metres from point p to segment a-b, on a local flat projection. */
export function pointSegmentMetres(p: LngLat, a: LngLat, b: LngLat): number {
  const kx = Math.cos((p[1] * Math.PI) / 180) * 111_320;
  const ky = 110_540;
  const ax = (a[0] - p[0]) * kx;
  const ay = (a[1] - p[1]) * ky;
  const bx = (b[0] - p[0]) * kx;
  const by = (b[1] - p[1]) * ky;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const x = ax + t * dx;
  const y = ay + t * dy;
  return Math.hypot(x, y);
}

/** Nearest track on the grid to a point, within the match tolerance. */
function nearestTrack(index: TrackIndex, point: LngLat): { way: number; dist: number; a: LngLat; b: LngLat } | null {
  const cx = Math.floor(point[0] / index.cell);
  const cy = Math.floor(point[1] / index.cell);
  let bestWay = -1;
  let best = MATCH_TOLERANCE_M;
  let bestA: LngLat = [0, 0];
  let bestB: LngLat = [0, 0];
  for (let ox = -1; ox <= 1; ox++) {
    for (let oy = -1; oy <= 1; oy++) {
      const list = index.cells.get(cellKey(cx + ox, cy + oy));
      if (!list) continue;
      for (const way of list) {
        const b = way * 4;
        if (
          point[0] < index.bbox[b] - 0.0004 ||
          point[0] > index.bbox[b + 2] + 0.0004 ||
          point[1] < index.bbox[b + 1] - 0.0004 ||
          point[1] > index.bbox[b + 3] + 0.0004
        ) continue;
        const pts = index.coords[way];
        for (let i = 0; i + 1 < pts.length; i++) {
          const d = pointSegmentMetres(point, pts[i], pts[i + 1]);
          if (d <= best) {
            best = d;
            bestWay = way;
            bestA = pts[i];
            bestB = pts[i + 1];
          }
        }
      }
    }
  }
  return bestWay >= 0 ? { way: bestWay, dist: best, a: bestA, b: bestB } : null;
}

/** Angle in degrees (0 to 90) between the road direction a-b and the track direction c-d. */
function alignGapDeg(a: LngLat, b: LngLat, c: LngLat, d: LngLat): number {
  const kx = Math.cos((((a[1] + c[1]) / 2) * Math.PI) / 180) * 111_320;
  const ky = 110_540;
  const road = Math.atan2((b[0] - a[0]) * kx, (b[1] - a[1]) * ky);
  const track = Math.atan2((d[0] - c[0]) * kx, (d[1] - c[1]) * ky);
  let diff = Math.abs(road - track) % Math.PI;
  if (diff > Math.PI / 2) diff = Math.PI - diff;
  return (diff * 180) / Math.PI;
}

/** True when the route metre lies on a road that is not a main road. Routes with no road spans count every metre. */
function onLocalRoad(spans: RoadClassSpan[] | undefined, m: number): boolean {
  if (!spans || spans.length === 0) return true;
  for (const span of spans) {
    if (m >= span.fromM && m < span.toM) return span.roadClass !== 'main';
  }
  return false;
}

/**
 * Checks a planned drive against the 4WD track fixture. Each piece of the route is
 * matched to the nearest track within 20 m that runs in the same direction as the
 * road (within 30 degrees); the route length is counted once, under the track it
 * lies on. A track that crosses the road or passes it at a steep angle is left out,
 * so a freeway crossing a fire track is not reported as using it. Pieces on main
 * roads (motorways and arterials) are left out too: a 4WD track way is never the
 * same road as a highway, so only a stretch on a local or unclassified road can
 * match a track way.
 */
export function assessRouteTracks(index: TrackIndex, route: LngLat[], roadClassSpans?: RoadClassSpan[]): TrackAssessment {
  const byGrade = [0, 0, 0, 0, 0, 0];
  const share = new Map<number, number>();
  let fourWdM = 0;
  let seasonalM = 0;
  let closedM = 0;
  let softM = 0;
  let gatedM = 0;
  let roughM = 0;
  let trackM = 0;
  let worstGrade = 0;
  let atM = 0;
  for (let i = 0; i + 1 < route.length; i++) {
    const a = route[i];
    const b = route[i + 1];
    const len = metresBetween(a, b);
    if (len <= 0) continue;
    const pieces = Math.max(1, Math.ceil(len / SUBSTEP_M));
    const pieceLen = len / pieces;
    for (let k = 0; k < pieces; k++) {
      const t = (k + 0.5) / pieces;
      if (!onLocalRoad(roadClassSpans, atM + k * pieceLen + pieceLen / 2)) continue;
      const mid: LngLat = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const hit = nearestTrack(index, mid);
      if (!hit || alignGapDeg(a, b, hit.a, hit.b) > MAX_ALIGN_DEG) continue;
      const info = index.info[hit.way];
      trackM += pieceLen;
      share.set(hit.way, (share.get(hit.way) ?? 0) + pieceLen);
      const grade = info.grade >= 1 && info.grade <= 5 ? info.grade : 0;
      byGrade[grade] += pieceLen;
      if (grade > worstGrade) worstGrade = grade;
      if (info.fourWd) fourWdM += pieceLen;
      if (info.seasonal) seasonalM += pieceLen;
      if (info.closed) closedM += pieceLen;
      if (info.gated) gatedM += pieceLen;
      if (isSoftSurface(info.surface)) softM += pieceLen;
      if (grade === 0 || grade >= 3 || info.fourWd || info.closed) roughM += pieceLen;
    }
    atM += len;
  }
  const tracks = [...share.entries()]
    .map(([way, metres]) => {
      const info = index.info[way];
      return { name: info.name ?? 'Unnamed track', grade: info.grade, surface: info.surface, metres };
    })
    .sort((a, b) => b.metres - a.metres)
    .slice(0, 4);
  let verdict: TrackAssessment['verdict'] = 'clear';
  if (closedM >= MIN_HAZARD_M || byGrade[4] + byGrade[5] >= MIN_HAZARD_M || fourWdM >= MIN_HAZARD_M) {
    verdict = 'unsuitable';
  } else if (
    byGrade[3] >= MIN_HAZARD_M ||
    byGrade[0] >= MIN_HAZARD_M ||
    seasonalM >= MIN_HAZARD_M ||
    gatedM >= MIN_HAZARD_M ||
    softM >= MIN_HAZARD_M
  ) {
    verdict = 'caution';
  }
  return {
    byGrade, fourWdM, seasonalM, closedM, softM, gatedM, roughM, trackM, worstGrade, verdict, tracks,
  };
}

/** Sentences for the drive sheet. Empty when the route only uses sealed or good unsealed roads. */
export function trackWarnings(a: TrackAssessment): TrackWarning[] {
  const out: TrackWarning[] = [];
  const hard = a.byGrade[4] + a.byGrade[5];
  if (a.closedM >= MIN_HAZARD_M) {
    out.push({
      level: 'danger',
      title: 'Not suitable for a standard SUV',
      detail: `This route uses ${kmText(a.closedM)} of track that is closed to public vehicles. Check before you drive it.`,
    });
  }
  if (hard >= MIN_HAZARD_M) {
    out.push({
      level: 'danger',
      title: `4WD only: ${kmText(hard)} of grade ${a.byGrade[5] >= a.byGrade[4] && a.byGrade[5] > 0 ? 5 : 4} track`,
      detail: 'A standard SUV or AWD should not drive this track. It needs low range, clearance and recovery gear, and it may be closed or damaged.',
    });
  }
  if (a.fourWdM >= MIN_HAZARD_M) {
    out.push({
      level: 'danger',
      title: `4WD only: ${kmText(a.fourWdM)} tagged 4WD-only`,
      detail: 'OpenStreetMap marks this track as 4WD only. Do not take a standard SUV or AWD onto it.',
    });
  }
  if (a.byGrade[3] >= MIN_HAZARD_M) {
    out.push({
      level: 'warn',
      title: `Includes ${kmText(a.byGrade[3])} of grade 3 track`,
      detail: 'Grade 3 is rough or steep in places. 4WD is recommended; a standard SUV may struggle, especially when wet.',
    });
  }
  if (a.byGrade[0] >= MIN_HAZARD_M) {
    out.push({
      level: 'warn',
      title: `Includes ${kmText(a.byGrade[0])} of unrated track`,
      detail: 'OpenStreetMap has no grade or surface for this track. Check it locally before you commit to it.',
    });
  }
  if (a.seasonalM >= MIN_HAZARD_M) {
    out.push({
      level: 'warn',
      title: 'Seasonal closure on this route',
      detail: `${kmText(a.seasonalM)} of this route lies on a track that closes seasonally. Check the gate dates with the land manager.`,
    });
  }
  if (a.gatedM >= MIN_HAZARD_M) {
    out.push({
      level: 'warn',
      title: 'Gated track on this route',
      detail: `${kmText(a.gatedM)} of this route passes a gate. It may be locked.`,
    });
  }
  if (a.softM >= MIN_HAZARD_M) {
    out.push({
      level: 'warn',
      title: `Mud, sand or rock on ${kmText(a.softM)} of this route`,
      detail: 'Soft or rocky surfaces need clearance and the right tyres, and they get much harder after rain.',
    });
  }
  return out;
}

let cache: Promise<Tracks4wd> | null = null;

/** Loads and decodes the 4WD track fixture once per page. */
export function loadTracks4wd(): Promise<Tracks4wd> {
  cache ??= fetch(appUrl('/fixtures/victoria-4wd.json'))
    .then((r) => {
      if (!r.ok) throw new Error(`4WD tracks ${r.status}`);
      return r.json() as Promise<Track4wdFile>;
    })
    .then(decodeTracks4wd);
  cache.catch(() => { cache = null; });
  return cache;
}
