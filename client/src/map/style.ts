import type { StyleSpecification } from 'maplibre-gl';
import type { Feature, FeatureCollection, LineString } from 'geojson';
import type { RoadFeature } from '../data/network';

/**
 * Map colours are deliberately NOT in tokens.json: they are map terrain, not UI
 * chrome. Two palettes follow the app theme:
 *  - "Koro Maps Daylight" (light): a sunlit paper map with white streets, warm yellow
 *    through-roads and orange motorways, so the cobalt route and the red
 *    destination pin are the only loud things on it.
 *  - Night: the same hues dimmed onto a deep slate ground; the route turns a
 *    brighter blue so it stays the loudest line on the map.
 */
export type MapTheme = 'light' | 'dark';

type RoadClass = 'motorway' | 'primary' | 'secondary' | 'tertiary' | 'local';

export type MapPalette = {
  ground: string;
  water: string;
  park: string;
  road: Record<RoadClass, string>;
  casing: Record<RoadClass, string>;
  route: string;
  routeCasing: string;
  accent: string;
  /** Off-road cycleways, paths and footpaths; tracks (unpaved) get their own duller tone. */
  trail: string;
  track: string;
};

export const MAP_PALETTES: Record<MapTheme, MapPalette> = {
  light: {
    ground: '#F2EFE7',
    water: '#BBD9F2',
    park: '#CFE3C2',
    road: {
      motorway: '#FFC65C',
      primary: '#FFE08A',
      secondary: '#FFFFFF',
      tertiary: '#FFFFFF',
      local: '#FFFFFF',
    },
    casing: {
      motorway: '#DFA23C',
      primary: '#DDBB62',
      secondary: '#D2CAB9',
      tertiary: '#D2CAB9',
      local: '#D2CAB9',
    },
    // The route is tokens.css --route; stops are --accent.
    route: '#1565D8',
    routeCasing: '#0E4FB5',
    accent: '#FFC22E',
    trail: '#2E8B57',
    track: '#8A6A3B',
  },
  dark: {
    ground: '#0E141B',
    water: '#12314D',
    park: '#143122',
    road: {
      motorway: '#D99A3C',
      primary: '#A88B45',
      secondary: '#3D4C5E',
      tertiary: '#3D4C5E',
      local: '#3D4C5E',
    },
    casing: {
      motorway: '#6E4A1B',
      primary: '#5C4C26',
      secondary: '#232F3D',
      tertiary: '#232F3D',
      local: '#232F3D',
    },
    route: '#5AA2FF',
    routeCasing: '#194A94',
    accent: '#FFC22E',
    trail: '#4FAE7B',
    track: '#A88B5E',
  },
};

const TRAIL_OFFROAD = ['cycleway', 'path', 'footway', 'steps', 'bridleway', 'pedestrian'];

/** The daylight palette, kept for callers that only need the default colours. */
export const MAP_COLOURS = MAP_PALETTES.light;

const ROAD_LAYERS = [
  ['motorway', 8, 1.4],
  ['primary', 6, 1.2],
  ['secondary', 4.5, 1],
  ['tertiary', 3.5, 0.9],
  ['local', 2.6, 0.8],
] as const;

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

/**
 * The fixture is passed in rather than fetched by MapLibre: the app already
 * fetches it once for search, so inlining avoids a second 390 KB download and
 * keeps the map and the index on exactly the same snapshot of the data.
 *
 * Route and the town-highway layer start empty and are filled in through
 * `setData`/`addSource`, so the style is built once and the map is never torn
 * down when a drive is planned. A theme change repaints the layers in place
 * with `applyMapTheme`.
 */
export function buildStyle(
  features: Feature<LineString, Record<string, unknown>>[],
  theme: MapTheme = 'light',
): StyleSpecification {
  const data: FeatureCollection = { type: 'FeatureCollection', features };
  const colours = MAP_PALETTES[theme];
  return {
    version: 8,
    name: `michi-${theme}-fixture`,
    sources: {
      osm: {
        type: 'geojson',
        data,
        attribution: '© OpenStreetMap contributors',
      },
      route: { type: 'geojson', data: EMPTY },
    },
    layers: [
      { id: 'ground', type: 'background', paint: { 'background-color': colours.ground } },
      // Casing first, then fill, so junctions join cleanly instead of showing seams.
      ...ROAD_LAYERS.flatMap(([cls, width, extra]) => [
        {
          id: `casing-${cls}`,
          type: 'line' as const,
          source: 'osm',
          filter: ['==', ['get', 'class'], cls] as never,
          layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
          paint: {
            'line-color': colours.casing[cls],
            'line-width': width + extra * 2,
          },
        },
        {
          id: `road-${cls}`,
          type: 'line' as const,
          source: 'osm',
          filter: ['==', ['get', 'class'], cls] as never,
          layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
          paint: {
            'line-color': colours.road[cls],
            'line-width': ['interpolate', ['linear'], ['zoom'], 11, width * 0.55, 16, width] as never,
          },
        },
      ]),
      {
        id: 'route-casing',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': colours.routeCasing, 'line-width': 10.5 },
      },
      {
        id: 'route-line',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': colours.route, 'line-width': 6.5 },
      },
    ],
  };
}

/**
 * Recovers the layer id suffix from a road class name. Kept tiny so the theme
 * repaint does not need to rebuild the style or reload the fixture.
 */
const LAYER_PAINTS: { id: string; prop: 'background-color' | 'line-color'; colour: (p: MapPalette) => string }[] = [
  { id: 'ground', prop: 'background-color', colour: (p) => p.ground },
  ...ROAD_LAYERS.flatMap(([cls]) => [
    { id: `casing-${cls}`, prop: 'line-color' as const, colour: (p: MapPalette) => p.casing[cls] },
    { id: `road-${cls}`, prop: 'line-color' as const, colour: (p: MapPalette) => p.road[cls] },
  ]),
  { id: 'route-casing', prop: 'line-color', colour: (p) => p.routeCasing },
  { id: 'route-line', prop: 'line-color', colour: (p) => p.route },
  { id: 'highway-primary-casing', prop: 'line-color', colour: (p) => p.casing.primary },
  { id: 'highway-primary', prop: 'line-color', colour: (p) => p.road.primary },
  { id: 'highway-motorway-casing', prop: 'line-color', colour: (p) => p.casing.motorway },
  { id: 'highway-motorway', prop: 'line-color', colour: (p) => p.road.motorway },
  { id: 'trail-track', prop: 'line-color', colour: (p) => p.track },
  { id: 'trail-offroad', prop: 'line-color', colour: (p) => p.trail },
];

/** Repaints every map layer in place for the chosen theme (light or dark). */
export function applyMapTheme(map: {
  getLayer: (id: string) => unknown;
  setPaintProperty: (layer: string, name: string, value: unknown) => unknown;
}, theme: MapTheme): void {
  const colours = MAP_PALETTES[theme];
  for (const layer of LAYER_PAINTS) {
    if (!map.getLayer(layer.id)) continue;
    try {
      map.setPaintProperty(layer.id, layer.prop, layer.colour(colours));
    } catch {
      // A layer that is still loading is repainted by the next theme change.
    }
  }
}

/**
 * Long-distance layer: Victoria's motorways and main roads. Added lazily only
 * when a drive leaves the CBD, because it is about 80,000 ways of geometry.
 * Secondary and connector roads stay in the routing graph only; the map draws
 * the motorway and primary classes. Each drawn class gets a casing under its
 * fill so the lines read the same as the CBD grid.
 */
export function highwayLayers(theme: MapTheme = 'light'): NonNullable<StyleSpecification['layers']> {
  const colours = MAP_PALETTES[theme];
  return [
    {
      id: 'highway-primary-casing',
      type: 'line',
      source: 'highways',
      filter: ['==', ['get', 'class'], 'primary'] as never,
      layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
      paint: {
        'line-color': colours.casing.primary,
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.4, 12, 4.4, 15, 6.4] as never,
      },
    },
    {
      id: 'highway-primary',
      type: 'line',
      source: 'highways',
      filter: ['==', ['get', 'class'], 'primary'] as never,
      layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
      paint: {
        'line-color': colours.road.primary,
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.8, 12, 3.2, 15, 4.8] as never,
      },
    },
    {
      id: 'highway-motorway-casing',
      type: 'line',
      source: 'highways',
      filter: ['==', ['get', 'class'], 'motorway'] as never,
      layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
      paint: {
        'line-color': colours.casing.motorway,
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 2, 12, 6, 15, 8.4] as never,
      },
    },
    {
      id: 'highway-motorway',
      type: 'line',
      source: 'highways',
      filter: ['==', ['get', 'class'], 'motorway'] as never,
      layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
      paint: {
        'line-color': colours.road.motorway,
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.2, 12, 4.6, 15, 6.8] as never,
      },
    },
  ];
}

/**
 * Trail and path layer: cycleways, paths, shared footways, steps, bridleways and
 * tracks from the OpenStreetMap active-travel fixture. Shown from zoom 9 inward,
 * because from further out they are a green haze rather than useful lines.
 */
export function trailLayers(theme: MapTheme = 'light'): NonNullable<StyleSpecification['layers']> {
  const colours = MAP_PALETTES[theme];
  return [
    {
      id: 'trail-track',
      type: 'line',
      source: 'trails',
      filter: ['==', ['get', 'trail'], 'track'] as never,
      minzoom: 9,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': colours.track,
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.7, 13, 1.5, 16, 2.6] as never,
      },
    },
    {
      id: 'trail-offroad',
      type: 'line',
      source: 'trails',
      filter: ['match', ['get', 'trail'], TRAIL_OFFROAD, true, false] as never,
      minzoom: 9,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': colours.trail,
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.9, 13, 2, 16, 3.4] as never,
      },
    },
  ];
}

/** The fixtures are plain JSON; this narrows a fetched road FeatureCollection to the typed ways. */
export type FixtureRoads = RoadFeature[];
