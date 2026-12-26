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
