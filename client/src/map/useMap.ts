import { useCallback, useEffect, useRef, useState } from 'react';
import { Map as MLMap, addProtocol, setWorkerUrl } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { Feature, FeatureCollection, LineString } from 'geojson';
import {
  applyMapTheme, basemapLayers, BASEMAP_BASE_MAX_ZOOM, BASEMAP_LAYER_IDS, BASEMAP_PROTOCOL, BASEMAP_ROADS_MAX_ZOOM,
  BASEMAP_TILES_URL, buildStyle, highwayLayers, HILLSHADE_LAYER_ID, terrainLayers, tracks4wdLayers, trailLayers,
  type MapTheme,
} from './style';
import { loadPmtiles, type PmtilesArchive } from './pmtiles';
import { metresBetween, scaleBar, type LngLat } from '../data/geo';
import { labelCandidates, type MapLabelIndex } from '../data/mapLabels';
import type { RoadFeature } from '../data/network';
import type { StopType } from '../data/group';
import { applyLabelPositions, keepShownFirst, labelHitsBox, labelsOverlap, projectLabel, repositionLabels, roadLabelEnd, type LabelBox, type StreetLabel } from './labels';
import { deviceMapPixelRatio } from './perf';
import { activeRegion } from '../data/region';

if (import.meta.env.PROD) {
  // MapLibre resolves its parser worker next to its own module. In a built app
  // that is the bundle's folder, so hand it the worker file Vite copied instead.
  setWorkerUrl(maplibreWorkerUrl);
}

export type { StreetLabel };
export type StopLabel = { id: string; x: number; y: number; index: number };
export type FriendLabel = { id: string; name: string; x: number; y: number; detail?: string; sos?: boolean; cached?: boolean };
export type GroupStopLabel = { id: string; type: StopType; x: number; y: number };
// Shared empty lists let a camera frame skip React updates when there are no pins to move.
const EMPTY_STOPS: StopLabel[] = [];
const EMPTY_WAYPOINTS: StopLabel[] = [];
const EMPTY_FRIENDS: FriendLabel[] = [];
const EMPTY_GROUP_STOPS: GroupStopLabel[] = [];
export type { RoadFeature };

/** A friend's live or last known position to draw on the map. */
export type FriendPin = { id: string; name: string; lng: number; lat: number; detail?: string; sos?: boolean; cached?: boolean };
/** A stop the group accepted, already snapped onto the route. */
export type GroupStopPin = { id: string; type: StopType; lng: number; lat: number };

export type MapOverlay = {
  route: LngLat[] | null;
  stops: { id: string; lng: number; lat: number }[];
  /** Ordered intermediate stops on the route. */
  waypoints?: { id: string; lng: number; lat: number }[];
  destination: LngLat | null;
  /** Height in px of the sheet that covers the bottom of the map, so the route fits above it. */
  bottomPad?: number;
  /** Height in px of the top controls (search bar, chips, hints), so map names stay below them. */
  topPad?: number;
  friends?: FriendPin[];
  groupStops?: GroupStopPin[];
  /** Where a new stop request would land while picking a spot for it. */
  draft?: LngLat | null;
  /** Where the device is in free mode: the "me" dot follows it instead of the city centre. */
  me?: LngLat | null;
  /** Accuracy radius in metres of the fix behind `me`; sizes the soft halo so a vague fix looks vague. */
  meAccuracy?: number | null;
  /** Where the route starts when that is not the device position (a chosen place or the fallback). */
  origin?: LngLat | null;
  /**
   * Live guidance: the driver's position. The map centres on it, turns so the
   * direction of travel is up when a heading is known, and the "me" dot follows
   * it instead of sitting at the city centre. Null (or absent) is free mode.
   */
  follow?: { lng: number; lat: number; heading?: number | null; zoom?: number } | null;
  /** A GPS track being recorded, or a saved track shown from the list. */
  track?: LngLat[] | null;
  /** Id of the saved track shown on the map; when it changes the map fits that track. */
  trackView?: string | null;
  /** A pin dropped by one click on an unnamed spot that waits for a double click to plan a route there. */
  pendingPin?: LngLat | null;
};

export const NO_OVERLAY: MapOverlay = {
  route: null, stops: [], waypoints: [], destination: null, pendingPin: null, bottomPad: 0, topPad: 0, friends: [], groupStops: [], draft: null, follow: null, track: null, trackView: null, me: null, meAccuracy: null, origin: null,
};

const CENTRE: [number, number] = activeRegion.origin;
const ZOOM = 14.4;
/**
 * The home view: the whole active region with a small margin (Victoria, or the ACT
 * pack). The map opens on it, and the compass and the recentre button both return to
 * it (north up).
 */
export const HOME_BOUNDS: [[number, number], [number, number]] = activeRegion.homeBounds;
/** Below this zoom the CBD street labels are hidden; they would pile up on the state view. */
const LABEL_MIN_ZOOM = 10.5;
const LABEL_CLASSES = ['motorway', 'primary', 'secondary'];
const MAX_LABELS = 7;
const MIN_LABEL_GAP_PX = 96; // declutter: no two street names closer than this on screen

/**
 * Street names are drawn as DOM labels projected from the fixture geometry.
 * The production map draws labels from tile glyphs; this exists only because the
 * dev fixture has geometry but no glyph PBF. It never ships.
 */
function collectLabels(map: MLMap, features: RoadFeature[]): StreetLabel[] {
  const picked = new Map<string, StreetLabel>();
  const placed: { x: number; y: number }[] = [];
  for (const f of features) {
    const props = f.properties as Record<string, string | undefined>;
    const name = props.name;
    const klass = props.class;
    if (!name || !klass || !LABEL_CLASSES.includes(klass) || picked.has(name)) continue;
    const coords = f.geometry.coordinates;
    if (coords.length < 2) continue;
    const i = Math.floor(coords.length / 2);
    const anchor = coords[i] as [number, number];
    const next = coords[i + 1 < coords.length ? i + 1 : i - 1] as [number, number];
    const label = projectLabel(map, {
      id: Number(props.osm_id ?? picked.size),
      kind: 'road',
      name,
      x: 0,
      y: 0,
      angle: 0,
      lng: anchor[0],
      lat: anchor[1],
      lng2: next[0],
      lat2: next[1],
    });
    // keep names off the search bar and off the screen edges, so none is clipped
    const w = map.getCanvas().clientWidth;
    const h = map.getCanvas().clientHeight;
    if (label.x < 64 || label.x > w - 64 || label.y < 132 || label.y > h - 96) continue;
    if (placed.some((p) => Math.hypot(p.x - label.x, p.y - label.y) < MIN_LABEL_GAP_PX)) continue;
    placed.push({ x: label.x, y: label.y });
    picked.set(name, label);
    if (picked.size >= MAX_LABELS) break;
  }
  return [...picked.values()];
}

const MAX_MAP_LABELS = 24;

/**
 * Picks the names shown in the current view: screen bounds and the clear map area
 * around the top controls and the open sheet, then declutters by type priority.
 * Higher-priority names (cities, reservoirs, shopping centres, waterfalls, peaks)
 * win over local road names when space is tight.
 */
function collectMapLabels(map: MLMap, index: MapLabelIndex, current: MapOverlay, avoid: LabelBox[] = [], shown: StreetLabel[] = []): StreetLabel[] {
  const zoom = map.getZoom();
  const bounds = map.getBounds();
  const candidates = labelCandidates(index, zoom, {
    west: bounds.getWest(), south: bounds.getSouth(), east: bounds.getEast(), north: bounds.getNorth(),
  });
  if (candidates.length === 0) return [];
  const canvas = map.getCanvas();
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  // Keep names clear of the measured top controls (search bar, chips and hints) and the
  // controls or open sheet below.
  const topPad = Math.min(h * 0.55, Math.max(116, (current.topPad ?? 0) + 16));
  const bottomPad = Math.max(92, (current.bottomPad ?? 0) + 24);
  const cx = w / 2;
  const cy = (topPad + Math.max(topPad, h - bottomPad)) / 2;
  const projected: { id: number; name: string; kind: string; row: (typeof candidates)[number]['row']; def: (typeof candidates)[number]['def']; x: number; y: number; dist: number }[] = [];
  for (const c of candidates) {
    const p = map.project([c.row.lng, c.row.lat]);
    if (p.x < 48 || p.x > w - 48 || p.y < topPad || p.y > h - bottomPad) continue;
    projected.push({ id: c.row.id, name: c.row.name, kind: c.def.kind, row: c.row, def: c.def, x: p.x, y: p.y, dist: Math.hypot(p.x - cx, p.y - cy) });
  }
  projected.sort((a, b) => b.def.priority - a.def.priority || a.dist - b.dist);
  // Names already on screen win their spots over new ones, so stopping a pan or zoom does
  // not swap the names the driver is reading for a fresh set.
  const ordered = keepShownFirst(projected, shown);
  const placed: { x: number; y: number; gap: number }[] = [];
  const seenNames = new Set<string>();
  const out: StreetLabel[] = [];
  for (const c of ordered) {
    if (out.length >= MAX_MAP_LABELS) break;
    // Show each road name and each place name once, so two segments of the same road
    // cannot land side by side and overlap after the map settles.
    const key = `${c.def.kind === 'road' ? 'road' : 'place'}:${c.row.name.toLowerCase()}`;
    if (seenNames.has(key)) continue;
    const gap = Math.max(c.def.gap, 80);
    const roadEnd = c.def.kind === 'road' ? roadLabelEnd(c.row) : null;
    const label = projectLabel(map, {
      id: c.row.id,
      kind: c.def.kind,
      name: c.row.name,
      x: c.x,
      y: c.y,
      angle: roadEnd ? 0 : c.row.angle,
      lng: c.row.lng,
      lat: c.row.lat,
      ...(roadEnd ? { lng2: roadEnd[0], lat2: roadEnd[1] } : {}),
    });
    // Keep the name off the controls and open panels over the map (search bar, chips,
    // hint, open sheet or results list, Start button, compass, zoom, layers, record, All
    // Victoria, scale bar and bottom buttons), so nothing covers part of a name.
    if (avoid.some((box) => labelHitsBox(label, box))) continue;
    // Keep two names from sharing screen space: compare the screen box of each name
    // (from its length, kind and angle), not only the distance between anchors below.
    if (out.some((other) => labelsOverlap(label, other))) continue;
    seenNames.add(key);
    if (placed.some((p) => Math.hypot(p.x - c.x, p.y - c.y) < (p.gap + gap) / 2)) continue;
    placed.push({ x: c.x, y: c.y, gap });
    out.push(label);
  }
  return out;
}

function collectStops(map: MLMap, stops: MapOverlay['stops']): StopLabel[] {
  return stops.map((stop, index) => {
    const p = map.project([stop.lng, stop.lat]);
    return { id: stop.id, x: p.x, y: p.y, index: index + 1 };
  });
}

function collectFriends(map: MLMap, friends: FriendPin[] = []): FriendLabel[] {
  return friends.map((friend) => {
    const p = map.project([friend.lng, friend.lat]);
    return { id: friend.id, name: friend.name, x: p.x, y: p.y, detail: friend.detail, sos: friend.sos, cached: friend.cached };
  });
}

function collectGroupStops(map: MLMap, stops: GroupStopPin[] = []): GroupStopLabel[] {
  return stops.map((stop) => {
    const p = map.project([stop.lng, stop.lat]);
    return { id: stop.id, type: stop.type, x: p.x, y: p.y };
  });
}

/** Screen rectangles of floating controls and open panels that are on screen and have a size. */
function keepClearBoxes(els: Iterable<HTMLElement>): LabelBox[] {
  const boxes: LabelBox[] = [];
  for (const el of els) {
    if (el.offsetParent === null) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    boxes.push({ x: r.left, y: r.top, w: r.width, h: r.height });
  }
  return boxes;
}

function emptyCollection(): FeatureCollection {
  return { type: 'FeatureCollection', features: [] };
}

export function useMap(
  container: React.RefObject<HTMLDivElement | null>,
  features: RoadFeature[],
  overlay: MapOverlay = NO_OVERLAY,
  onMapClick?: (lngLat: LngLat, at?: { x: number; y: number }) => void,
  theme: MapTheme = 'light',
  mapLabels: MapLabelIndex | null = null,
  labelsLayerRef?: React.RefObject<HTMLDivElement | null>,
) {
  const themeRef = useRef<MapTheme>(theme);
  themeRef.current = theme;
  const mapRef = useRef<MLMap | null>(null);
  const featuresRef = useRef<RoadFeature[]>(features);
  featuresRef.current = features;
  const mapLabelsRef = useRef<MapLabelIndex | null>(mapLabels);
  mapLabelsRef.current = mapLabels;
  const overlayRef = useRef<MapOverlay>(overlay);
  overlayRef.current = overlay;
  const clickRef = useRef(onMapClick);
  clickRef.current = onMapClick;

  const [labels, setLabels] = useState<StreetLabel[]>([]);
  /** The same shown labels, readable during camera frames that move them without a React render. */
  const shownLabelsRef = useRef<StreetLabel[]>([]);
  const [stops, setStops] = useState<StopLabel[]>([]);
  const [waypoints, setWaypoints] = useState<StopLabel[]>([]);
  const [friends, setFriends] = useState<FriendLabel[]>([]);
  const [groupStops, setGroupStops] = useState<GroupStopLabel[]>([]);
  const [draftPin, setDraftPin] = useState<{ x: number; y: number } | null>(null);
  const [me, setMe] = useState<{ x: number; y: number; r: number } | null>(null);
  const [startPin, setStartPin] = useState<{ x: number; y: number } | null>(null);
  const [destPin, setDestPin] = useState<{ x: number; y: number } | null>(null);
  const [pendingPin, setPendingPin] = useState<{ x: number; y: number } | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [panned, setPanned] = useState(false);
  const [bearing, setBearing] = useState(0);
  const [scale, setScale] = useState<{ width: number; label: string } | null>(null);
  // The device dot spot chosen by the last locate, so the zoom buttons can keep it still.
  const locatedRef = useRef<{ lng: number; lat: number; offsetY: number } | null>(null);
  // True while the map is being dragged, pinched, wheeled or eased: place names stay put.
  const movingRef = useRef(false);
  // Bounding box of the route last fitted, so the camera can come back to it when the plan closes.
  const lastRouteBoxRef = useRef<[number, number, number, number] | null>(null);

  const refresh = useCallback((updateLabels = true) => {
    const map = mapRef.current;
    if (!map) return;
    const current = overlayRef.current;
    const labelIndex = mapLabelsRef.current;
    // The controls and open panels over the map (siblings of the map: the top header with
    // the search bar, chips and hint, the live guidance bar or pick footer, any open sheet
    // or search results list, the Start button, the right-hand tool column, the scale bar
    // and the bottom buttons) are measured now, so names are kept clear of them even while
    // a sheet opens or closes, the header grows, or the screen turns to landscape.
    const screen = container.current?.parentElement;
    const avoid = keepClearBoxes(
      screen
        ? screen.querySelectorAll<HTMLElement>(
          'header.top, .nav-bar, .pickfoot, .sheet, .results, .nav-start, .map-tools, .bottom__left > *, .bottom__actions > *',
        )
        : [],
    );
    // Place names keep their geographic anchors and move with the camera on every frame,
    // so each name stays on its road while zooming, panning or turning. The same names are
    // kept through a gesture; the set is chosen again only when the camera stops.
    if (updateLabels && !movingRef.current) {
      // Until the state-wide labels file is ready (or if it fails to load), fall back to the
      // Melbourne CBD road fixture so the map still has street names in the city centre.
      const next = labelIndex
        ? collectMapLabels(map, labelIndex, current, avoid, shownLabelsRef.current)
        : map.getZoom() < LABEL_MIN_ZOOM ? [] : collectLabels(map, featuresRef.current);
      shownLabelsRef.current = next;
      setLabels(next);
    } else {
      // A camera frame moves the names already on the page in place, with transforms.
      // No label selection and no React state change happens until the map stops.
      const prev = shownLabelsRef.current;
      if (prev.length > 0) {
        const next = repositionLabels(map, prev);
        if (next !== prev) {
          shownLabelsRef.current = next;
          applyLabelPositions(labelsLayerRef?.current ?? null, next);
        }
      }
    }
    if (current.stops.length > 0) setStops(collectStops(map, current.stops));
    else setStops(EMPTY_STOPS);
    if ((current.waypoints ?? []).length > 0) setWaypoints(collectStops(map, current.waypoints ?? []));
    else setWaypoints(EMPTY_WAYPOINTS);
    if ((current.friends ?? []).length > 0) setFriends(collectFriends(map, current.friends));
    else setFriends(EMPTY_FRIENDS);
    if ((current.groupStops ?? []).length > 0) setGroupStops(collectGroupStops(map, current.groupStops));
    else setGroupStops(EMPTY_GROUP_STOPS);
    const draft = current.draft;
    setDraftPin(draft ? map.project(draft) : null);
    const centre = map.getCenter();
    const a = map.project(centre);
    const b = map.unproject([a.x + 100, a.y]);
    const metresPerPx = metresBetween([centre.lng, centre.lat], [b.lng, b.lat]) / 100;
    // Live guidance follows the driver; in free mode the dot sits at the device position
    // (and is hidden when the browser has no location). The soft halo is as wide as the
    // fix's accuracy on the ground (22 px at least, 240 px at most), so a vague Wi-Fi
    // fix looks vague and a precise GPS fix looks tight.
    const position: LngLat | null = current.follow
      ? [current.follow.lng, current.follow.lat]
      : current.me ?? null;
    let meR = 22;
    const meAcc = current.follow ? null : current.meAccuracy ?? null;
    if (meAcc != null && Number.isFinite(meAcc) && meAcc > 0 && metresPerPx > 0) {
      meR = Math.min(240, Math.max(22, meAcc / metresPerPx));
    }
    if (position) {
      const p = map.project(position);
      setMe({ x: p.x, y: p.y, r: meR });
    } else {
      setMe(null);
    }
    const origin = current.origin ?? null;
    setStartPin(origin ? map.project(origin) : null);
    const dest = current.destination;
    setDestPin(dest ? map.project(dest) : null);
    const pending = current.pendingPin ?? null;
    setPendingPin(pending ? map.project(pending) : null);
    const bar = scaleBar(metresPerPx, 96);
    const nextScale = bar.width > 0 ? { width: bar.width, label: bar.label } : null;
    setScale((prev) => {
      if (prev && nextScale && prev.width === nextScale.width && prev.label === nextScale.label) return prev;
      return nextScale;
    });
    setBearing(map.getBearing());
  }, []);

  const ready = features.length > 0;
  const followLng = overlay.follow?.lng ?? null;
  const followLat = overlay.follow?.lat ?? null;
  const followHeading = overlay.follow?.heading ?? null;
  const followZoom = overlay.follow?.zoom ?? 16;
  const following = followLng != null && followLat != null;

  useEffect(() => {
    if (!container.current || !ready) return;
    const map = new MLMap({
      container: container.current,
      style: buildStyle(featuresRef.current, themeRef.current),
      // Draw fewer pixels on a phone (2x/3x screens), so each gesture frame is cheaper.
      pixelRatio: deviceMapPixelRatio(),
      center: CENTRE,
      zoom: ZOOM,
      // Always boot north-up (0 degrees, flat); nothing turns the map until a route follows a heading.
      bearing: 0,
      pitch: 0,
      attributionControl: false,
      fadeDuration: 0,
      dragRotate: true,
      touchPitch: false,
      pitchWithRotate: false,
      // A double click (or double tap) on an unnamed spot plans a route there, so it must not zoom.
      doubleClickZoom: false,
    });
    mapRef.current = map;
    // Open on the whole of Victoria, north-up; the map fits the window, so phones and desktops both see the state.
    map.fitBounds(HOME_BOUNDS, { padding: 24, bearing: 0, duration: 0 });
    if (import.meta.env.DEV) (window as unknown as { __michiMap?: MLMap }).__michiMap = map;

    map.on('error', (e) => console.error('[maplibre]', e.error?.message ?? e));
    map.on('load', () => { setLoaded(true); refresh(); });
    // Pins, the blue dot, the scale and place names are DOM elements projected from the
    // map camera. Keep them in step with every camera frame (drag, pinch, wheel, ease or
    // heading turn), so they stay on the map while it moves. The label set is chosen again
    // after a short quiet spell; labels already shown are repositioned on every frame.
    // A finger or mouse being down holds the label set, and after it lifts the app waits
    // for the map to be quiet, so a glide or inertia after release does not reselect early.
    const canvas = map.getCanvas();
    const pointers = new Set<number>();
    let stillTimer: ReturnType<typeof setTimeout> | null = null;
    const clearStill = () => {
      if (stillTimer) {
        clearTimeout(stillTimer);
        stillTimer = null;
      }
    };
    const scheduleLabels = () => {
      clearStill();
      stillTimer = setTimeout(() => {
        stillTimer = null;
        if (pointers.size > 0) return;
        movingRef.current = false;
        refresh();
      }, 140);
    };
    const onPointerDown = (e: PointerEvent) => {
      pointers.add(e.pointerId);
      movingRef.current = true;
      clearStill();
    };
    const onPointerUp = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId)) return;
      if (pointers.size === 0) scheduleLabels();
    };
    const onBlur = () => {
      if (pointers.size === 0) return;
      pointers.clear();
      scheduleLabels();
    };
    canvas.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    window.addEventListener('blur', onBlur);
    map.on('movestart', () => {
      movingRef.current = true;
      clearStill();
    });
    let frame = 0;
    const onMove = () => {
      movingRef.current = true;
      clearStill();
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        refresh(false);
      });
    };
    map.on('move', onMove);
    map.on('moveend', () => {
      if (pointers.size === 0) scheduleLabels();
    });
    map.on('rotate', () => setBearing(map.getBearing()));
    map.on('dragstart', () => {
      setPanned(true);
      // Dragging away ends the "follow the device" state until the locate button is pressed again.
      locatedRef.current = null;
    });
    map.on('dragend', () => {
      if (pointers.size === 0) scheduleLabels();
    });
    map.on('resize', () => refresh());
    map.on('click', (e) => {
      // The click position in window pixels, so a tap on a shown place name can be told from a tap on open ground.
      const ev = e.originalEvent as { clientX?: number; clientY?: number } | undefined;
      const rect = container.current?.getBoundingClientRect();
      const at = typeof ev?.clientX === 'number' && typeof ev?.clientY === 'number'
        ? { x: ev.clientX, y: ev.clientY }
        : rect ? { x: rect.left + e.point.x, y: rect.top + e.point.y } : undefined;
      clickRef.current?.([e.lngLat.lng, e.lngLat.lat], at);
    });

    // Sheets, search results and the quick suggestions appear and disappear as children
    // of the map screen without a camera move or an overlay change. Watch for those
    // panel changes (and for their lists growing or shrinking) and choose the names
    // again shortly after, so no panel cuts or hides a part of a name.
    const screenEl = container.current?.parentElement ?? null;
    let panelTimer: ReturnType<typeof setTimeout> | null = null;
    const panelObserver = screenEl
      ? new MutationObserver((records) => {
          const layer = labelsLayerRef?.current ?? null;
          const relevant = records.some((r) => {
            const t = r.target as Node;
            if (layer && (t === layer || layer.contains(t))) return false;
            return !(t instanceof Element && t.closest('.maplibregl-map'));
          });
          if (!relevant) return;
          if (panelTimer) clearTimeout(panelTimer);
          panelTimer = setTimeout(() => {
            panelTimer = null;
            if (pointers.size === 0) refresh();
          }, 80);
        })
      : null;
    if (screenEl && panelObserver) panelObserver.observe(screenEl, { childList: true, subtree: true });

    return () => {
      if (frame) cancelAnimationFrame(frame);
      clearStill();
      if (panelTimer) clearTimeout(panelTimer);
      panelObserver?.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('blur', onBlur);
      map.remove();
      mapRef.current = null;
    };
  }, [container, ready, refresh]);

  useEffect(() => {
    if (loaded) refresh();
  }, [features, mapLabels, overlay.stops, overlay.waypoints, overlay.friends, overlay.groupStops, overlay.draft, overlay.destination, overlay.pendingPin, overlay.me, overlay.meAccuracy, overlay.origin, overlay.bottomPad, overlay.topPad, followLng, followLat, loaded, refresh]);

  // After the locate button centres the map on the device, a better fix glides the map to
  // the new position, so the dot stays in view instead of sliding off screen.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    const loc = locatedRef.current;
    if (!loc || !overlay.me || overlay.follow) return;
    const [lng, lat] = overlay.me;
    if (metresBetween([loc.lng, loc.lat], [lng, lat]) >= 1) {
      map.easeTo({ center: [lng, lat], offset: [0, loc.offsetY], duration: 300 });
    }
    loc.lng = lng;
    loc.lat = lat;
  }, [overlay.me, overlay.follow, loaded]);

  // Live guidance camera: centre on the driver and turn so their heading is up.
  // An ease, not a jump, so each GPS fix glides instead of flickering.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded || followLng == null || followLat == null) return;
    setPanned(false);
    map.easeTo({
      center: [followLng, followLat],
      ...(followHeading != null && Number.isFinite(followHeading) ? { bearing: followHeading } : {}),
      zoom: Math.max(map.getZoom(), followZoom),
      duration: 650,
    });
  }, [followLng, followLat, followHeading, followZoom, loaded]);

  // Theme change: repaint the existing layers in place; no style reload, so the
  // route, fitted bounds and pins stay exactly where they are.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    applyMapTheme(map, theme);
  }, [theme, loaded]);

  // Route line: one setData each time the plan changes. The destination pin,
  // friends, group stops and the draft stop are DOM elements projected here.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    const routeSource = map.getSource('route') as { setData?: (data: FeatureCollection) => void } | undefined;
    const routeData: FeatureCollection = overlay.route
      ? {
          type: 'FeatureCollection',
          features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: overlay.route } }],
        }
      : emptyCollection();
    routeSource?.setData?.(routeData);

    // While following, the camera belongs to the driver; fitting the whole route would
    // pull it off the car at every recalculation.
    if (overlay.route && overlay.route.length > 1 && !following) {
      let minLng = Infinity;
      let maxLng = -Infinity;
      let minLat = Infinity;
      let maxLat = -Infinity;
      for (const c of overlay.route) {
        if (c[0] < minLng) minLng = c[0];
        if (c[0] > maxLng) maxLng = c[0];
        if (c[1] < minLat) minLat = c[1];
        if (c[1] > maxLat) maxLat = c[1];
      }
      const h = map.getContainer().clientHeight;
      const bottom = overlay.bottomPad && overlay.bottomPad > 0
        ? Math.min(overlay.bottomPad + 12, Math.max(120, h - 200))
        : Math.round(Math.max(h * 0.5, 220));
      map.fitBounds([[minLng, minLat], [maxLng, maxLat]], {
        padding: { top: 96, bottom, left: 28, right: 28 },
        maxZoom: 15.5,
        duration: 0,
      });
      lastRouteBoxRef.current = [minLng, minLat, maxLng, maxLat];
    } else if (!overlay.route && overlay.destination) {
      // A new plan is still being worked out: the box of the old route no longer applies.
      lastRouteBoxRef.current = null;
    } else if (!overlay.route && !overlay.destination && !following && lastRouteBoxRef.current) {
      // The plan closed and its route and pin are gone. The camera was left below the route,
      // because the fit above had to keep the route clear of the drive sheet. Move back to the
      // middle of the route area at the same zoom, so the map shows that place again and not
      // the empty land or sea south of it.
      const [minLng, minLat, maxLng, maxLat] = lastRouteBoxRef.current;
      lastRouteBoxRef.current = null;
      map.easeTo({ center: [(minLng + maxLng) / 2, (minLat + maxLat) / 2], duration: 300 });
    }
  }, [overlay.route, overlay.bottomPad, overlay.destination, following, loaded]);

  // Recorded GPS track: one setData each time a point is added or a saved track is shown.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    const source = map.getSource('track') as { setData?: (data: FeatureCollection) => void } | undefined;
    const data: FeatureCollection = overlay.track && overlay.track.length > 1
      ? {
          type: 'FeatureCollection',
          features: [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: overlay.track } }],
        }
      : emptyCollection();
    source?.setData?.(data);
  }, [overlay.track, loaded]);

  // Showing a saved track brings it into view: the camera fits the whole line below the
  // header and inside the free map. The map gives the track id only while the Tracks
  // sheet is closed, so the fit runs as that sheet closes; opening another sheet later,
  // or a running recording, never moves the camera.
  const lastTrackViewRef = useRef<string | null>(null);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loaded) return;
    const view = overlay.trackView ?? null;
    const prev = lastTrackViewRef.current;
    lastTrackViewRef.current = view;
    if (!view || prev === view || !overlay.track || overlay.track.length < 2) return;
    let minLng = Infinity;
    let maxLng = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    for (const c of overlay.track) {
      if (c[0] < minLng) minLng = c[0];
      if (c[0] > maxLng) maxLng = c[0];
      if (c[1] < minLat) minLat = c[1];
      if (c[1] > maxLat) maxLat = c[1];
    }
    const w = map.getContainer().clientWidth;
    const h = map.getContainer().clientHeight;
    // The header height changes with the sheet (its chips row comes back on close), and
    // the measured state lands a frame later; read the header as it now stands.
    const header = document.querySelector('header.top');
    const headerH = header ? Math.ceil(header.getBoundingClientRect().height) : (overlay.topPad ?? 0);
    const top = Math.min(Math.max(96, headerH + 6), Math.round(h * 0.5));
    // The controls that float over the map stay where they are and can cover the line,
    // so measure them as they now stand: the Data pill on the left, the map tools on
    // the right, and the bottom bar. The sheet is closed here, so the tools are shown.
    const shown = (selector: string) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return null;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? r : null;
    };
    const pill = shown('.data-status');
    const left = pill && pill.left < w / 2 ? Math.max(28, Math.ceil(pill.right + 10)) : 28;
    const tools = shown('.map-tools');
    const right = tools && tools.left > w / 2 ? Math.max(28, Math.ceil(w - tools.left + 10)) : 28;
    const bar = shown('.bottom');
    const bottom = overlay.bottomPad && overlay.bottomPad > 0
      ? Math.min(overlay.bottomPad + 12, Math.max(120, h - 200))
      : bar ? Math.max(24, Math.ceil(h - bar.top + 10)) : 24;
    map.fitBounds([[minLng, minLat], [maxLng, maxLat]], {
      padding: { top, bottom, left, right },
      maxZoom: 16,
      duration: 0,
    });
  }, [overlay.trackView, overlay.bottomPad, overlay.topPad, overlay.track, loaded]);

  /** Shows the whole of Victoria, north-up (the state view). */
  const recentre = useCallback(() => {
    locatedRef.current = null;
    mapRef.current?.fitBounds(HOME_BOUNDS, { padding: 24, bearing: 0, duration: 0 });
    setBearing(0);
    setPanned(false);
  }, []);

  /**
   * Centres and zooms on the device position in free mode, north-up. `offsetY` moves
   * the dot away from the exact centre (positive is down) so it sits in the clear map
   * area between the top chips and the bottom controls. When the browser has no
   * position it falls back to the whole-state view, north-up.
   */
  const locateMe = useCallback((offsetY = 0) => {
    const map = mapRef.current;
    if (!map) return;
    const current = overlayRef.current;
    const position: LngLat | null = current.follow
      ? [current.follow.lng, current.follow.lat]
      : current.me ?? null;
    if (!position) {
      locatedRef.current = null;
      map.fitBounds(HOME_BOUNDS, { padding: 24, bearing: 0, duration: 0 });
      setBearing(0);
      setPanned(false);
      return;
    }
    locatedRef.current = { lng: position[0], lat: position[1], offsetY };
    setPanned(false);
    map.easeTo({
      center: position,
      zoom: Math.max(map.getZoom(), ZOOM),
      bearing: 0,
      pitch: 0,
      offset: [0, offsetY],
      duration: 450,
    });
  }, []);

  /** Puts north back at the top of the map and puts the tilt flat again. */
  const resetNorth = useCallback(() => {
    mapRef.current?.jumpTo({ bearing: 0, pitch: 0 });
    setBearing(0);
  }, []);

  /**
   * Zooms one step. Right after locate the dot sits low in the clear map band; zooming
   * around the screen centre would push it under the bottom bar and then off screen, so
   * in that state the zoom is centred on the dot and it stays where it is.
   */
  const zoomStep = useCallback((delta: number) => {
    const map = mapRef.current;
    if (!map) return;
    const current = overlayRef.current;
    const position: LngLat | null = current.follow
      ? [current.follow.lng, current.follow.lat]
      : current.me ?? null;
    if (position) {
      const p = map.project(position);
      const box = map.getContainer();
      const located = locatedRef.current;
      const onScreen = p.x >= 0 && p.x <= box.clientWidth && p.y >= 0 && p.y <= box.clientHeight;
      const atLocatedSpot = located != null && located.offsetY !== 0
        && Math.abs(p.x - box.clientWidth / 2) < 16
        && Math.abs(p.y - (box.clientHeight / 2 + located.offsetY)) < 16;
      if (onScreen && atLocatedSpot) {
        map.easeTo({ zoom: map.getZoom() + delta, around: position, duration: 0 });
        return;
      }
    }
    map.jumpTo({ zoom: map.getZoom() + delta });
  }, []);

  const zoomIn = useCallback(() => zoomStep(1), [zoomStep]);

  const zoomOut = useCallback(() => zoomStep(-1), [zoomStep]);

  return {
    labels, stops, waypoints, friends, groupStops, draftPin, me, startPin, destPin, pendingPin, loaded, panned, bearing, scale,
    recentre, locateMe, resetNorth, zoomIn, zoomOut, mapRef,
  };
}

/**
 * Adds the cycleway, path and track layer to a loaded map, under the route.
 * Called once when the trail fixture has been fetched for a ride or walk.
 */
export function showTrails(map: MLMap, lines: TrailLineLike[], theme: MapTheme = 'light') {
  if (map.getSource('trails')) {
    const source = map.getSource('trails') as unknown as { setData?: (data: FeatureCollection) => void };
    source.setData?.({ type: 'FeatureCollection', features: lines as unknown as Feature<LineString>[] });
    return;
  }
  map.addSource('trails', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: lines as unknown as Feature<LineString>[] },
  });
  const before = map.getLayer('route-casing') ? 'route-casing' : undefined;
  for (const layer of trailLayers(theme)) {
    map.addLayer(layer, before);
  }
}

export type TrailLineLike = Feature<LineString, { trail: string; rough: boolean; name?: string }>;

export type ContourLineLike = Feature<LineString, { e: number; i: boolean }>;
export type Track4wdLineLike = Feature<LineString, Record<string, unknown>>;
export type Track4wdGateLike = Feature<Point, Record<string, unknown>>;

// ---- PMTiles basemap (whole-state water, parks, urban areas, rivers and roads) ----

let basemapProtocolAdded = false;
let basemapArchiveUrl: string | null = null;
let basemapArchive: Promise<PmtilesArchive> | null = null;
const EMPTY_TILE = new ArrayBuffer(0);

/**
 * Registers the `koro-pmtiles://` protocol once per page. The handler reads z, x and y
 * from the end of the request URL and returns the raw MVT tile (or an empty tile when
 * the archive has none, for example over the sea at a road-only zoom).
 */
function ensureBasemapProtocol(url: string): void {
  if (basemapArchiveUrl !== url) {
    basemapArchiveUrl = url;
    basemapArchive = null;
  }
  if (basemapProtocolAdded) return;
  basemapProtocolAdded = true;
  addProtocol(BASEMAP_PROTOCOL, async (params) => {
    const match = /(\d+)\/(\d+)\/(\d+)(?:\.[a-z0-9]+)?$/i.exec(params.url ?? '');
    if (!match || !basemapArchiveUrl) return { data: EMPTY_TILE };
    const archive = await loadBasemap(basemapArchiveUrl);
    const tile = await archive.tile(Number(match[1]), Number(match[2]), Number(match[3]));
    if (!tile || tile.byteLength === 0) return { data: EMPTY_TILE };
    return { data: tile.buffer.slice(tile.byteOffset, tile.byteOffset + tile.byteLength) as ArrayBuffer };
  });
}

/** Fetches the PMTiles basemap archive once (the whole file stays in memory). */
export function loadBasemap(url: string): Promise<PmtilesArchive> {
  ensureBasemapProtocol(url);
  if (!basemapArchive) {
    basemapArchive = loadPmtiles(url);
    basemapArchive.catch(() => { basemapArchive = null; });
  }
  return basemapArchive;
}

/**
 * Adds the PMTiles vector basemap to a loaded map: two vector sources on the same
 * archive (base layers to zoom 10, roads to zoom 12) and their layers under the
 * hillshade and roads. Safe to call more than once.
 */
export function showBasemap(map: MLMap, theme: MapTheme = 'light'): void {
  if (map.getSource('basemap')) return;
  const attribution = '© OpenStreetMap contributors (ODbL); terrain: Mapzen terrain tiles';
  map.addSource('basemap', {
    type: 'vector',
    tiles: [BASEMAP_TILES_URL],
    minzoom: 0,
    maxzoom: BASEMAP_BASE_MAX_ZOOM,
    attribution,
  });
  map.addSource('basemap-roads', {
    type: 'vector',
    tiles: [BASEMAP_TILES_URL],
    minzoom: 0,
    maxzoom: BASEMAP_ROADS_MAX_ZOOM,
  });
  const before = map.getLayer(HILLSHADE_LAYER_ID)
    ? HILLSHADE_LAYER_ID
    : (map.getLayer('casing-motorway') ? 'casing-motorway' : undefined);
  for (const layer of basemapLayers(theme)) map.addLayer(layer, before);
}

/** Layer ids of the basemap group, for tests and visibility checks. */
export { BASEMAP_LAYER_IDS };

/**
 * Adds the terrain layers to a loaded map: the hillshade picture once, contour lines
 * when they have loaded, both under the roads. Called again when data arrives; an
 * existing source is updated in place, so the visible state is kept by the caller
 * with setLayerGroupVisible.
 */
export function showTerrain(
  map: MLMap,
  contours: ContourLineLike[] | null,
  theme: MapTheme,
  hillshade: { url: string; coordinates: [number, number][] },
): void {
  if (!map.getSource('hillshade')) {
    map.addSource('hillshade', {
      type: 'image',
      url: hillshade.url,
      coordinates: hillshade.coordinates,
    });
    const before = map.getLayer('casing-motorway') ? 'casing-motorway' : undefined;
    const [hillLayer] = terrainLayers(theme, { contours: false });
    if (hillLayer) map.addLayer(hillLayer, before);
  }
  if (!contours) return;
  if (map.getSource('contours')) {
    const source = map.getSource('contours') as unknown as { setData?: (data: FeatureCollection) => void };
    source.setData?.({ type: 'FeatureCollection', features: contours as unknown as Feature<LineString>[] });
    return;
  }
  map.addSource('contours', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: contours as unknown as Feature<LineString>[] },
    attribution: 'Contours: Mapzen terrain tiles',
  });
  const before = map.getLayer('casing-motorway') ? 'casing-motorway' : undefined;
  for (const layer of terrainLayers(theme, { hillshade: false })) {
    map.addLayer(layer, before);
  }
}

/**
 * Adds the 4WD track layer and gate points to a loaded map, under the route. Called
 * once when the track fixture has loaded; a second call updates the data in place.
 */
export function showTracks4wd(
  map: MLMap,
  lines: Track4wdLineLike[],
  gates: Track4wdGateLike[],
  theme: MapTheme = 'light',
): void {
  if (map.getSource('tracks4wd')) {
    const linesSource = map.getSource('tracks4wd') as unknown as { setData?: (data: FeatureCollection) => void };
    linesSource.setData?.({ type: 'FeatureCollection', features: lines as unknown as Feature<LineString>[] });
    const gateSource = map.getSource('tracks4wd-gates') as unknown as { setData?: (data: FeatureCollection) => void };
    gateSource.setData?.({ type: 'FeatureCollection', features: gates as unknown as Feature<Point>[] });
    return;
  }
  map.addSource('tracks4wd', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: lines as unknown as Feature<LineString>[] },
    attribution: '4WD tracks © OpenStreetMap contributors (ODbL)',
  });
  map.addSource('tracks4wd-gates', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: gates as unknown as Feature<Point>[] },
  });
  const before = map.getLayer('route-casing') ? 'route-casing' : undefined;
  for (const layer of tracks4wdLayers(theme)) map.addLayer(layer, before);
}

/** Shows or hides a group of layers that already exist on the map (missing ids are skipped). */
export function setLayerGroupVisible(map: MLMap, ids: readonly string[], visible: boolean): void {
  for (const id of ids) {
    if (!map.getLayer(id)) continue;
    try {
      map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
    } catch {
      // A layer still loading is set by the next call.
    }
  }
}

/**
 * Adds the state-wide motorway/trunk layer to a loaded map, under the route.
 * Called once when roads outside the CBD are first shown.
 */
export function showHighways(map: MLMap, features: RoadFeature[], theme: MapTheme = 'light') {
  if (map.getSource('highways')) {
    const source = map.getSource('highways') as unknown as { setData?: (data: FeatureCollection) => void };
    source.setData?.({ type: 'FeatureCollection', features: features as unknown as Feature<LineString>[] });
    return;
  }
  map.addSource('highways', {
    type: 'geojson',
    data: { type: 'FeatureCollection', features: features as unknown as Feature<LineString>[] },
  });
  const before = map.getLayer('route-casing') ? 'route-casing' : undefined;
  for (const layer of highwayLayers(theme)) {
    map.addLayer(layer, before);
  }
}
