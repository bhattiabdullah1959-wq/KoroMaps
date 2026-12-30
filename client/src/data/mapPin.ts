/**
 * A pin dropped on the map (outside the group-stop picking mode): a destination at
 * any tapped point. The name comes from the closest map name: the name itself when
 * the tap is within 1.5 km, "Near <name>" within 25 km, else "Pinned location".
 */
import { metresBetween, type LngLat } from './geo.ts';
import { REGIONS, activeRegion, placeStateLabel } from './region.ts';
import type { MapLabelIndex, MapLabelKind } from './mapLabels.ts';
import type { Destination } from './streets.ts';

/**
 * Rough box around the roads Koro Maps has for the active region, with a little margin
 * for towns on the border (such as Albury, Moama, Yarrawonga and Mildura for Victoria).
 * A route to a point outside it is refused instead of snapping to the nearest road of
 * another region.
 */
export const ROAD_COVERAGE = REGIONS.vic.box;

/** True when a point lies inside the active region's road coverage box. */
export function insideRoadCoverage(p: { lng: number; lat: number }): boolean {
  const box = activeRegion.box;
  return p.lng >= box.west && p.lng <= box.east && p.lat >= box.south && p.lat <= box.north;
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

/** Half the width of the widest hint pill ("Double-click to add this stop"). */
const HINT_HALF_W = 100;
/** How far above the pin tip the hint pill sits, and how tall it is. */
const HINT_ABOVE = 52;
const HINT_HEIGHT = 22;
/** Gap kept between the hint pill and the screen edges and the overlays it must clear. */
const HINT_GAP = 4;

/** A box on the screen that the hint pill must stay clear of, in window px. */
export type HintBlock = { left: number; top: number; right: number; bottom: number };

/** Half the width and the height of the pin head drawn above the pin tip. */
const HINT_PIN_HALF_W = 19;
const HINT_PIN_H = 47.5;

/**
 * Where the hint pill of the pending pin goes so it stays readable: centred above the pin
 * tip, kept inside the left and right screen edges with a small gap, moved below the pin
 * tip when the header at the top of the map would cover it, and shifted sideways when an
 * overlay drawn over the map (a block: the map tools, the Data pill, a bottom bar block, an
 * open sheet) would cover it. `pillWidth` is the measured width of the pill; without it the
 * widest pill is assumed. When neither side of the pin is free (a pin in the thin strip of
 * map between the header and an open plan sheet) the pill sits in the strip just under the
 * header, beside the pin head when there is room and over its top otherwise, and `top` then
 * gives the pill's top offset in px from the pin tip. Returns the pill's centre offset in px
 * from the pin tip, whether it goes below the pin, and `top` when the pill is placed freely.
 */
export function pendingHintPlacement(
  pin: { x: number; y: number },
  bounds: { width: number; headerBottom: number; pillWidth?: number; blocks?: HintBlock[] },
): { left: number; below: boolean; top?: number } {
  const blocks = bounds.blocks ?? [];
  const half = Math.min((bounds.pillWidth ?? HINT_HALF_W * 2) / 2, bounds.width / 2);
  const minX = half + HINT_GAP;
  const maxX = Math.max(minX, bounds.width - half - HINT_GAP);
  const fit = (x: number) => Math.min(Math.max(x, minX), maxX);
  // True when a pill centred at `centre` with its top at `top` touches none of `avoid`.
  const clear = (centre: number, top: number, avoid: HintBlock[]) =>
    !avoid.some((b) => centre - half < b.right + HINT_GAP && centre + half > b.left - HINT_GAP
      && top < b.bottom + HINT_GAP && top + HINT_HEIGHT > b.top - HINT_GAP);
  // The centre closest to the pin that keeps the pill clear of the blocks (and any `extra`
  // boxes) in the band at `top`, or null when the band is under the header or covered.
  const centreIn = (top: number, extra: HintBlock[] = []): number | null => {
    if (top < bounds.headerBottom + HINT_GAP) return null;
    const avoid = extra.length > 0 ? [...blocks, ...extra] : blocks;
    const starts = [fit(pin.x), minX, maxX];
    for (const b of avoid) {
      if (top >= b.bottom + HINT_GAP || top + HINT_HEIGHT <= b.top - HINT_GAP) continue;
      starts.push(b.left - HINT_GAP - half, b.right + HINT_GAP + half);
    }
    let best: number | null = null;
    for (const start of starts) {
      const c = fit(start);
      if (clear(c, top, avoid) && (best === null || Math.abs(c - pin.x) < Math.abs(best - pin.x))) best = c;
    }
    return best;
  };
  const above = pin.y - HINT_ABOVE - HINT_HEIGHT;
  const below = pin.y + 10;
  const preferBelow = above < bounds.headerBottom + 4;
  // Try the preferred side of the pin first, then the other side.
  const tops = preferBelow ? [below, above] : [above, below];
  for (const top of tops) {
    const centre = centreIn(top);
    if (centre !== null) return { left: centre - pin.x, below: top === below };
  }
  // Neither side of the pin is free: sit in the strip just under the header, beside the pin
  // head if there is room for it, otherwise over its top. This keeps the pill readable
  // above an open plan sheet, which covers all of the map below the pin.
  const bandTop = bounds.headerBottom + HINT_GAP;
  const head: HintBlock = {
    left: pin.x - HINT_PIN_HALF_W, top: pin.y - HINT_PIN_H, right: pin.x + HINT_PIN_HALF_W, bottom: pin.y,
  };
  const bandCentre = centreIn(bandTop, [head]) ?? centreIn(bandTop);
  if (bandCentre !== null) return { left: bandCentre - pin.x, below: false, top: bandTop - pin.y };
  return { left: fit(pin.x) - pin.x, below: preferBelow };
}

/**
 * The place name kinds a tap plans a route to at once: towns and places, not roads.
 * Cities, towns and suburbs become town destinations; parks, water, peaks and the rest
 * become places ("poi") with the kind named before the state.
 */
const PLACE_PIN_KINDS: Partial<Record<MapLabelKind, { kind: 'town' | 'poi'; klass: string }>> = {
  city: { kind: 'town', klass: 'city' },
  town: { kind: 'town', klass: 'town' },
  suburb: { kind: 'town', klass: 'suburb' },
  park: { kind: 'poi', klass: 'Park' },
  water: { kind: 'poi', klass: 'Water' },
  river: { kind: 'poi', klass: 'River' },
  waterfall: { kind: 'poi', klass: 'Waterfall' },
  peak: { kind: 'poi', klass: 'Peak' },
  shopping: { kind: 'poi', klass: 'Shopping centre' },
  poi: { kind: 'poi', klass: 'Place' },
  fuel: { kind: 'poi', klass: 'Fuel' },
};

/**
 * The destination for a named place tapped on the map, at the place's own map anchor.
 * Null for a road name or any other kind: a tap there drops a pin instead of planning.
 */
export function placeDestination(label: { name: string; kind: MapLabelKind; lng: number; lat: number }): Destination | null {
  const def = PLACE_PIN_KINDS[label.kind];
  if (!def || !label.name) return null;
  return {
    id: `place-${label.lng.toFixed(5)},${label.lat.toFixed(5)}`,
    name: label.name,
    kind: def.kind,
    lng: label.lng,
    lat: label.lat,
    klass: def.kind === 'poi' ? `${def.klass}, ${placeStateLabel(label.lng, label.lat)}` : def.klass,
  };
}
