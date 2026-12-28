/**
 * Placement and screen projection for DOM map names.
 *
 * Every shown name keeps its geographic anchor (and, for a road, a second point
 * along the road). While the camera moves, the same names are moved to their new
 * screen spots from those anchors instead of being selected again. That keeps each
 * name on its road during a zoom, pan or rotation, without changing the label set
 * halfway through a gesture.
 */
import type { MapLabelKind, MapLabelRow } from '../data/mapLabels.ts';

export type StreetLabel = {
  id: number;
  kind: MapLabelKind;
  name: string;
  x: number;
  y: number;
  /** Screen text angle in degrees, kept between -90 and 90 so text is never upside down. */
  angle: number;
  /** Geographic anchor of the name. */
  lng: number;
  lat: number;
  /** Second point along a road, used to keep the text angle on the road in every view. */
  lng2?: number;
  lat2?: number;
};

/** A screen rectangle (CSS px, from getBoundingClientRect) that names must stay clear of. */
export type LabelBox = { x: number; y: number; w: number; h: number };

type Projector = {
  project(point: [number, number]): { x: number; y: number };
};

const METRES_PER_DEG_LAT = 111_320;
const ROAD_DIRECTION_M = 20;

/** A point `metres` along a road that leaves (lng, lat) at `angleDeg` (0 east, 90 north). */
export function roadDirectionEnd(lng: number, lat: number, angleDeg: number, metres = ROAD_DIRECTION_M): [number, number] {
  const rad = (angleDeg * Math.PI) / 180;
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const dLat = (Math.sin(rad) * metres) / METRES_PER_DEG_LAT;
  const dLng = (Math.cos(rad) * metres) / (METRES_PER_DEG_LAT * cosLat);
  return [lng + dLng, lat + dLat];
}

/** The second geographic point for a road label row. */
export function roadLabelEnd(row: Pick<MapLabelRow, 'lng' | 'lat' | 'angle'>): [number, number] {
  return roadDirectionEnd(row.lng, row.lat, row.angle);
}

function uprightAngle(degrees: number): number {
  if (degrees > 90) return degrees - 180;
  if (degrees < -90) return degrees + 180;
  return degrees;
}

/**
 * Projects one label to the current screen. Road text is turned to match the
 * projected anchor and second point, so the name stays on the road during a zoom,
 * pan or heading rotation. Returns the same object when nothing moved.
 */
export function projectLabel(map: Projector, label: StreetLabel): StreetLabel {
  const p = map.project([label.lng, label.lat]);
  let angle = label.angle;
  if (label.lng2 != null && label.lat2 != null) {
    const q = map.project([label.lng2, label.lat2]);
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    if (Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6) {
      angle = uprightAngle((Math.atan2(dy, dx) * 180) / Math.PI);
    }
  }
  if (
    Math.abs(p.x - label.x) < 0.01
    && Math.abs(p.y - label.y) < 0.01
    && Math.abs(angle - label.angle) < 0.01
  ) {
    return label;
  }
  return { ...label, x: p.x, y: p.y, angle };
}

/** Rough screen half-size of a name at its angle, so it can be kept off floating controls. */
export function labelHalfExtent(label: Pick<StreetLabel, 'name' | 'kind' | 'angle'>): { hw: number; hh: number } {
  const charW = label.kind === 'road' ? 8 : label.kind === 'city' ? 10 : 7.5;
  const w = Math.max(24, label.name.length * charW + 8);
  const h = label.kind === 'city' ? 24 : 22;
  const rad = (label.angle * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  return { hw: (w * c + h * s) / 2, hh: (w * s + h * c) / 2 };
}

/** True when a name's box touches a control rectangle (with a little air). */
export function labelHitsBox(
  label: Pick<StreetLabel, 'x' | 'y' | 'name' | 'kind' | 'angle'>,
  box: LabelBox,
  margin = 4,
): boolean {
  const { hw, hh } = labelHalfExtent(label);
  return (
    label.x + hw + margin > box.x
    && label.x - hw - margin < box.x + box.w
    && label.y + hh + margin > box.y
    && label.y - hh - margin < box.y + box.h
  );
}

/** True when the screen boxes of two names touch (with a little air). */
export function labelsOverlap(
  a: Pick<StreetLabel, 'x' | 'y' | 'name' | 'kind' | 'angle'>,
  b: Pick<StreetLabel, 'x' | 'y' | 'name' | 'kind' | 'angle'>,
  margin = 2,
): boolean {
  const ea = labelHalfExtent(a);
  const eb = labelHalfExtent(b);
  return a.x + ea.hw + margin > b.x - eb.hw
    && a.x - ea.hw - margin < b.x + eb.hw
    && a.y + ea.hh + margin > b.y - eb.hh
    && a.y - ea.hh - margin < b.y + eb.hh;
}

/**
 * Puts names already on screen first, in their shown order, so the declutter pass after a
 * pan or zoom keeps them on their roads and only fills empty spots with new names.
 * A shown name is skipped when it is no longer a candidate or its row changed.
 */
export function keepShownFirst<T extends { id: number; name: string; kind: string }>(
  ordered: T[],
  shown: Pick<StreetLabel, 'id' | 'name' | 'kind'>[],
): T[] {
  if (shown.length === 0 || ordered.length === 0) return ordered;
  const byId = new Map<number, T>();
  for (const c of ordered) byId.set(c.id, c);
  const first: T[] = [];
  const taken = new Set<number>();
  for (const s of shown) {
    const c = byId.get(s.id);
    if (!c || c.name !== s.name || c.kind !== s.kind) continue;
    first.push(c);
    taken.add(c.id);
  }
  if (first.length === 0) return ordered;
  return [...first, ...ordered.filter((c) => !taken.has(c.id))];
}

/** Moves a list of shown labels to the camera's current view without reselecting them. */
export function repositionLabels(map: Projector, labels: StreetLabel[]): StreetLabel[] {
  if (labels.length === 0) return labels;
  let changed = false;
  const next = labels.map((label) => {
    const moved = projectLabel(map, label);
    if (moved !== label) changed = true;
    return moved;
  });
  return changed ? next : labels;
}

/** CSS transform that places a label at its screen spot and turns it, without changing left/top. */
export function labelTransform(label: Pick<StreetLabel, 'x' | 'y' | 'angle'>): string {
  return `translate3d(${label.x}px, ${label.y}px, 0) translate(-50%, -50%) rotate(${label.angle}deg)`;
}

/**
 * Moves the label elements already in the page to their new screen spots. This
 * changes only `transform`, so the browser does not redo layout for each name on
 * every camera frame, and no React render is needed while the map moves.
 */
export function applyLabelPositions(layer: HTMLElement | null | undefined, labels: StreetLabel[]): void {
  if (!layer || labels.length === 0) return;
  const byId = new Map<string, StreetLabel>();
  for (const label of labels) byId.set(String(label.id), label);
  for (const child of Array.from(layer.children)) {
    const el = child as HTMLElement;
    const id = el.dataset.labelId;
    const label = id ? byId.get(id) : undefined;
    if (label) el.style.transform = labelTransform(label);
  }
}
