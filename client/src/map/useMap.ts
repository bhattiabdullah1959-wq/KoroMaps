import { useCallback, useEffect, useRef, useState } from 'react';
import { Map as MLMap } from 'maplibre-gl';
import type { Feature, LineString } from 'geojson';
import { buildStyle } from './style';

export type StreetLabel = { id: number; name: string; x: number; y: number; angle: number };
export type RoadFeature = Feature<LineString, Record<string, unknown>>;

const CENTRE: [number, number] = [144.969, -37.8165];
const ZOOM = 14.4;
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
    const a = map.project(coords[i] as [number, number]);
    const b = map.project(coords[Math.min(i + 1, coords.length - 1)] as [number, number]);
    const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    // keep names off the search bar and off the screen edges, so none is clipped
    const w = map.getCanvas().clientWidth;
    const h = map.getCanvas().clientHeight;
    if (a.x < 64 || a.x > w - 64 || a.y < 132 || a.y > h - 96) continue;
    if (placed.some((p) => Math.hypot(p.x - a.x, p.y - a.y) < MIN_LABEL_GAP_PX)) continue;
    placed.push({ x: a.x, y: a.y });
    picked.set(name, {
      id: Number(props.osm_id ?? picked.size),
      name,
      x: a.x,
      y: a.y,
      angle: angle > 90 || angle < -90 ? angle + 180 : angle,
    });
    if (picked.size >= MAX_LABELS) break;
  }
  return [...picked.values()];
}

export function useMap(container: React.RefObject<HTMLDivElement | null>, features: RoadFeature[]) {
  const mapRef = useRef<MLMap | null>(null);
  const featuresRef = useRef<RoadFeature[]>(features);
  featuresRef.current = features;

  const [labels, setLabels] = useState<StreetLabel[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [panned, setPanned] = useState(false);

  const refresh = useCallback(() => {
    const map = mapRef.current;
    if (map) setLabels(collectLabels(map, featuresRef.current));
  }, []);

  const ready = features.length > 0;

  useEffect(() => {
    if (!container.current || !ready) return;
    const map = new MLMap({
      container: container.current,
      style: buildStyle(featuresRef.current),
      center: CENTRE,
      zoom: ZOOM,
      attributionControl: false,
      fadeDuration: 0,
      dragRotate: false,
      pitchWithRotate: false,
    });
    mapRef.current = map;
    if (import.meta.env.DEV) (window as unknown as { __michiMap?: MLMap }).__michiMap = map;

    map.on('error', (e) => console.error('[maplibre]', e.error?.message ?? e));
    map.on('load', () => { setLoaded(true); refresh(); });
    map.on('moveend', refresh);
    map.on('dragstart', () => setPanned(true));

    return () => { map.remove(); mapRef.current = null; };
  }, [container, ready, refresh]);

  useEffect(() => {
    if (loaded) refresh();
  }, [features, loaded, refresh]);

  const recentre = useCallback(() => {
    mapRef.current?.jumpTo({ center: CENTRE, zoom: ZOOM });
    setPanned(false);
  }, []);

  return { labels, loaded, panned, recentre };
}
