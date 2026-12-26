import type { StyleSpecification } from 'maplibre-gl';
import type { Feature, FeatureCollection, LineString } from 'geojson';
import type { RoadFeature } from '../data/network';
import { appUrl } from '../data/base.ts';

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
  /** State and territory border lines outside Victoria (Australia outline). */
  border: string;
  park: string;
  /** Built-up land (residential, commercial, industrial) in the PMTiles basemap. */
  urban: string;
  /** River and canal lines in the PMTiles basemap. */
  river: string;
  road: Record<RoadClass, string>;
  casing: Record<RoadClass, string>;
  route: string;
  routeCasing: string;
  accent: string;
  /** Off-road cycleways, paths and footpaths; tracks (unpaved) get their own duller tone. */
  trail: string;
  track: string;
  /** Contour lines: thin lines and the thicker index lines. */
  contour: string;
  contourIndex: string;
  /** A GPS track being recorded or shown from the saved list. */
  record: string;
  recordCasing: string;
  /** 4WD track colours by difficulty grade code (0 unrated, 1 easiest .. 5 hardest). */
  trackGrade: [string, string, string, string, string, string];
  /** Track closed to public vehicles. */
  trackClosed: string;
  /** Dashes over 4WD-only tracks, seasonal dots and gate outlines. */
  trackMark: string;
  trackSeasonal: string;
};

export const MAP_PALETTES: Record<MapTheme, MapPalette> = {
  light: {
    ground: '#F2EFE7',
    water: '#BBD9F2',
    border: '#CDC2AE',
    park: '#CFE3C2',
    urban: '#E7E1D3',
    river: '#8FBCE0',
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
    contour: '#A57B52',
    contourIndex: '#7A5633',
    record: '#E8590C',
    recordCasing: '#FFFFFF',
    trackGrade: ['#9C8F79', '#3F8F4F', '#B58A2B', '#DE7B1C', '#CF3B2D', '#7E1B1B'],
    trackClosed: '#8C8C8C',
    trackMark: '#3A2E22',
    trackSeasonal: '#D98E00',
  },
  dark: {
    ground: '#0E141B',
    water: '#12314D',
    border: '#2B3A4C',
    park: '#143122',
    urban: '#18212D',
    river: '#1E4A6B',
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
    contour: '#8C7A64',
    contourIndex: '#B39A7C',
    record: '#FF9B4A',
    recordCasing: '#0E141B',
    trackGrade: ['#9C8F79', '#6FBF7B', '#D9B25A', '#FF9B4A', '#FF6B5E', '#E04848'],
    trackClosed: '#7C8590',
    trackMark: '#0E141B',
    trackSeasonal: '#FFC22E',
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
      track: { type: 'geojson', data: EMPTY },
      // Coast, land and state borders for the rest of Australia (Natural Earth, public
      // domain). The basemap layers read it; empty when the file cannot be loaded.
      australia: {
        type: 'geojson',
        data: appUrl('/fixtures/australia-outline.json'),
        attribution: 'Coast and borders: Natural Earth (public domain)',
      },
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
      // A recorded GPS track (or a saved one shown from the list) sits above the route
      // so it stays visible while driving or walking the same way.
      {
        id: 'track-casing',
        type: 'line',
        source: 'track',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': colours.recordCasing,
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 7, 16, 14] as never,
        },
      },
      {
        id: 'track-line',
        type: 'line',
        source: 'track',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': colours.record,
          'line-width': ['interpolate', ['linear'], ['zoom'], 10, 4, 16, 8] as never,
        },
      },
    ],
  };
}

/**
 * Recovers the layer id suffix from a road class name. Kept tiny so the theme
 * repaint does not need to rebuild the style or reload the fixture.
 */
type PaintProp = 'background-color' | 'line-color' | 'fill-color' | 'circle-color' | 'circle-stroke-color';
/** Paint entries for the PMTiles basemap layers, repainted with the theme like the rest. */
function basemapPaints(): { id: string; prop: PaintProp; colour: (p: MapPalette) => unknown }[] {
  return [
    { id: 'australia-sea', prop: 'fill-color', colour: (p) => p.water },
    { id: 'australia-land', prop: 'fill-color', colour: (p) => p.ground },
    { id: 'australia-ground', prop: 'fill-color', colour: (p) => p.ground },
    { id: 'australia-borders', prop: 'line-color', colour: (p) => p.border },
    { id: 'basemap-water', prop: 'fill-color', colour: (p) => p.water },
    { id: 'basemap-parks', prop: 'fill-color', colour: (p) => p.park },
    { id: 'basemap-urban', prop: 'fill-color', colour: (p) => p.urban },
    { id: 'basemap-rivers', prop: 'line-color', colour: (p) => p.river },
    { id: 'basemap-streams', prop: 'line-color', colour: (p) => p.river },
    { id: 'basemap-road-residential-casing', prop: 'line-color', colour: (p) => p.casing.local },
    { id: 'basemap-road-residential', prop: 'line-color', colour: (p) => p.road.local },
    { id: 'basemap-road-secondary-casing', prop: 'line-color', colour: (p) => p.casing.secondary },
    { id: 'basemap-road-secondary', prop: 'line-color', colour: (p) => p.road.secondary },
    { id: 'basemap-road-primary-casing', prop: 'line-color', colour: (p) => p.casing.primary },
    { id: 'basemap-road-primary', prop: 'line-color', colour: (p) => p.road.primary },
    { id: 'basemap-road-motorway-casing', prop: 'line-color', colour: (p) => p.casing.motorway },
    { id: 'basemap-road-motorway', prop: 'line-color', colour: (p) => p.road.motorway },
  ];
}

const LAYER_PAINTS: { id: string; prop: PaintProp; colour: (p: MapPalette) => unknown }[] = [
  { id: 'ground', prop: 'background-color', colour: (p) => p.ground },
  ...ROAD_LAYERS.flatMap(([cls]) => [
    { id: `casing-${cls}`, prop: 'line-color' as const, colour: (p: MapPalette) => p.casing[cls] },
    { id: `road-${cls}`, prop: 'line-color' as const, colour: (p: MapPalette) => p.road[cls] },
  ]),
  { id: 'route-casing', prop: 'line-color', colour: (p) => p.routeCasing },
  { id: 'route-line', prop: 'line-color', colour: (p) => p.route },
  ...basemapPaints(),
  { id: 'highway-primary-casing', prop: 'line-color', colour: (p) => p.casing.primary },
  { id: 'highway-primary', prop: 'line-color', colour: (p) => p.road.primary },
  { id: 'highway-motorway-casing', prop: 'line-color', colour: (p) => p.casing.motorway },
  { id: 'highway-motorway', prop: 'line-color', colour: (p) => p.road.motorway },
  { id: 'trail-track', prop: 'line-color', colour: (p) => p.track },
  { id: 'trail-offroad', prop: 'line-color', colour: (p) => p.trail },
  { id: 'contour-line', prop: 'line-color', colour: (p) => p.contour },
  { id: 'contour-index', prop: 'line-color', colour: (p) => p.contourIndex },
  { id: 'track-casing', prop: 'line-color', colour: (p) => p.recordCasing },
  { id: 'track-line', prop: 'line-color', colour: (p) => p.record },
  { id: 'tracks4wd-line', prop: 'line-color', colour: (p) => trackGradeColour(p) },
  { id: 'tracks4wd-closed', prop: 'line-color', colour: (p) => p.trackClosed },
  { id: 'tracks4wd-seasonal', prop: 'line-color', colour: (p) => p.trackSeasonal },
  { id: 'tracks4wd-only', prop: 'line-color', colour: (p) => p.trackMark },
  { id: 'tracks4wd-gate', prop: 'circle-color', colour: (p) => gateColour(p) },
  { id: 'tracks4wd-gate', prop: 'circle-stroke-color', colour: (p) => p.trackMark },
];

/** Line colour by 4WD grade code, used by the map layer and repainted on a theme change. */
function trackGradeColour(p: MapPalette): unknown {
  return [
    'match', ['get', 'grade'],
    0, p.trackGrade[0],
    1, p.trackGrade[1],
    2, p.trackGrade[2],
    3, p.trackGrade[3],
    4, p.trackGrade[4],
    5, p.trackGrade[5],
    p.trackGrade[0],
  ];
}

/** Gate dot colour: 0 plain gate, 1 locked or private, 2 seasonal. */
function gateColour(p: MapPalette): unknown {
  return ['match', ['get', 'kind'], 1, p.trackGrade[4], 2, p.trackSeasonal, p.recordCasing];
}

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
 * Long-distance layer for the route view: Victoria's motorways and primary roads
 * from the `highways` fixture. The whole map already comes from the PMTiles
 * basemap (`basemapLayers`); this layer only adds the two main classes once the
 * road fixture is in memory for a long route, so it stays light.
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

/** Custom MapLibre protocol that serves tiles from the PMTiles basemap archive. */
export const BASEMAP_PROTOCOL = 'koro-pmtiles';
/** Tiles URL template; the protocol handler reads z, x and y from the end of the URL. */
export const BASEMAP_TILES_URL = `${BASEMAP_PROTOCOL}://basemap/{z}/{x}/{y}`;
/** Highest zoom stored in the basemap archive; MapLibre overzooms above it. */
export const BASEMAP_BASE_MAX_ZOOM = 10;
export const BASEMAP_ROADS_MAX_ZOOM = 12;
export const BASEMAP_LAYER_IDS = [
  'australia-sea',
  'australia-land',
  'australia-ground',
  'australia-borders',
  'basemap-water',
  'basemap-parks',
  'basemap-urban',
  'basemap-rivers',
  'basemap-streams',
  'basemap-road-residential-casing',
  'basemap-road-residential',
  'basemap-road-secondary-casing',
  'basemap-road-secondary',
  'basemap-road-primary-casing',
  'basemap-road-primary',
  'basemap-road-motorway-casing',
  'basemap-road-motorway',
] as const;

/**
 * The whole-state basemap from the PMTiles vector tiles: water (sea, bays, lakes),
 * parks and forests (down to 2 ha), built-up areas, rivers and streams, and roads in
 * four classes. Zoom 0-10 tiles hold water, parks, urban areas, rivers and streams
 * (streams only at zoom 10); zoom 11-12 tiles hold roads only, so the page uses two
 * vector sources on the same archive. Draw order is bottom to top: water, parks,
 * urban, rivers, streams (from map zoom 12), then local streets (from zoom 11),
 * secondary, primary and motorways. Each road class has a casing under its fill.
 */
export function basemapLayers(theme: MapTheme = 'light'): NonNullable<StyleSpecification['layers']> {
  const colours = MAP_PALETTES[theme];
  const road = (
    cls: 'residential' | 'secondary' | 'primary' | 'motorway',
    key: 'local' | 'secondary' | 'primary' | 'motorway',
    kind: 'casing' | 'road',
    minzoom: number,
    stops: [number, number][],
  ) => ({
    id: `basemap-road-${cls}${kind === 'casing' ? '-casing' : ''}`,
    type: 'line' as const,
    source: 'basemap-roads',
    'source-layer': 'roads',
    filter: ['==', ['get', 'class'], cls] as never,
    minzoom,
    layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
    paint: {
      'line-color': kind === 'casing' ? colours.casing[key] : colours.road[key],
      'line-width': ['interpolate', ['linear'], ['zoom'], ...stops.flat()] as never,
    },
  });
  return [
    // The rest of Australia, under the Victorian basemap: the sea in the water colour,
    // Natural Earth land polygons (Australia and its neighbours) in the land colour, the
    // Victoria basemap rectangle in the land colour so the coarser outline never shows
    // through the detailed Victorian coast, and the state and territory borders outside
    // that rectangle.
    {
      id: 'australia-sea',
      type: 'fill',
      source: 'australia',
      filter: ['==', ['get', 'kind'], 'sea'] as never,
      paint: { 'fill-color': colours.water, 'fill-antialias': false },
    },
    {
      id: 'australia-land',
      type: 'fill',
      source: 'australia',
      filter: ['==', ['get', 'kind'], 'land'] as never,
      paint: { 'fill-color': colours.ground, 'fill-antialias': true },
    },
    {
      id: 'australia-ground',
      type: 'fill',
      source: 'australia',
      filter: ['==', ['get', 'kind'], 'ground'] as never,
      paint: { 'fill-color': colours.ground, 'fill-antialias': true },
    },
    {
      id: 'australia-borders',
      type: 'line',
      source: 'australia',
      filter: ['==', ['get', 'kind'], 'border'] as never,
      layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
      paint: {
        'line-color': colours.border,
        'line-width': ['interpolate', ['linear'], ['zoom'], 3, 0.5, 6, 0.9, 10, 1.4] as never,
        'line-dasharray': [2.2, 1.6],
      },
    },
    {
      id: 'basemap-water',
      type: 'fill',
      source: 'basemap',
      'source-layer': 'water',
      paint: { 'fill-color': colours.water, 'fill-antialias': true },
    },
    {
      id: 'basemap-parks',
      type: 'fill',
      source: 'basemap',
      'source-layer': 'parks',
      paint: { 'fill-color': colours.park, 'fill-opacity': 0.9 },
    },
    {
      id: 'basemap-urban',
      type: 'fill',
      source: 'basemap',
      'source-layer': 'urban',
      paint: { 'fill-color': colours.urban, 'fill-opacity': 0.9 },
    },
    {
      id: 'basemap-rivers',
      type: 'line',
      source: 'basemap',
      'source-layer': 'rivers',
      filter: ['==', ['get', 'class'], 'river'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': colours.river,
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.3, 10, 0.9, 14, 1.8] as never,
      },
    } as never,
    {
      id: 'basemap-streams',
      type: 'line',
      source: 'basemap',
      'source-layer': 'rivers',
      filter: ['==', ['get', 'class'], 'stream'],
      minzoom: 12,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': colours.river,
        'line-opacity': 0.6,
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.4, 14, 1.2, 17, 2.2] as never,
      },
    } as never,
    road('residential', 'local', 'casing', 11, [[11, 1], [13, 2.4], [16, 4.4]]),
    road('residential', 'local', 'road', 11, [[11, 0.4], [13, 1.4], [16, 2.8]]),
    road('secondary', 'secondary', 'casing', 6, [[6, 0.8], [10, 1.6], [13, 3.2], [16, 4.8]]),
    road('secondary', 'secondary', 'road', 6, [[6, 0.4], [10, 0.9], [13, 1.8], [16, 3]]),
    road('primary', 'primary', 'casing', 4, [[4, 1], [9, 2.6], [12, 4.4], [15, 6.4]]),
    road('primary', 'primary', 'road', 4, [[4, 0.5], [9, 1.5], [12, 3.2], [15, 4.8]]),
    road('motorway', 'motorway', 'casing', 4, [[4, 1.4], [9, 3.6], [12, 6], [15, 8.4]]),
    road('motorway', 'motorway', 'road', 4, [[4, 0.8], [9, 2.4], [12, 4.6], [15, 6.8]]),
  ] as NonNullable<StyleSpecification['layers']>;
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

/** Layer ids of the terrain group, so the app can switch each part on and off. */
export const HILLSHADE_LAYER_ID = 'hillshade-layer';
export const CONTOUR_LAYER_IDS = ['contour-line', 'contour-index'] as const;
export const TRACKS4WD_LAYER_IDS = [
  'tracks4wd-line',
  'tracks4wd-closed',
  'tracks4wd-seasonal',
  'tracks4wd-only',
  'tracks4wd-gate',
] as const;

export type TerrainLayerOptions = {
  /** When false only the hillshade layer is returned (contours load separately). */
  contours?: boolean;
  hillshade?: boolean;
};

/**
 * Terrain layers: shaded relief under the roads, then contour lines (thin) and index
 * contours (thicker, every 500 m). Drawn under every road so streets stay readable.
 */
export function terrainLayers(theme: MapTheme = 'light', options: TerrainLayerOptions = {}): NonNullable<StyleSpecification['layers']> {
  const colours = MAP_PALETTES[theme];
  const { contours = true, hillshade = true } = options;
  const layers: NonNullable<StyleSpecification['layers']> = [];
  if (hillshade) {
    layers.push({
      id: HILLSHADE_LAYER_ID,
      type: 'raster',
      source: 'hillshade',
      paint: {
        'raster-opacity': 0.72,
        'raster-fade-duration': 0,
        'raster-resampling': 'linear',
      },
    });
  }
  if (contours) {
    layers.push(
      {
        id: 'contour-line',
        type: 'line',
        source: 'contours',
        filter: ['==', ['get', 'i'], false] as never,
        minzoom: 9,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': colours.contour,
          'line-opacity': 0.62,
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.4, 12, 0.7, 15, 1.1] as never,
        },
      },
      {
        id: 'contour-index',
        type: 'line',
        source: 'contours',
        filter: ['==', ['get', 'i'], true] as never,
        minzoom: 9,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': colours.contourIndex,
          'line-opacity': 0.85,
          'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.8, 12, 1.3, 15, 1.9] as never,
        },
      },
    );
  }
  return layers;
}

/**
 * 4WD track layers: colour by grade from zoom 10, dashed overlay on 4WD-only ways,
 * amber dots on seasonally closed ways, dashed grey for ways closed to the public, and
 * gate points (red locked, amber seasonal, pale plain).
 */
export function tracks4wdLayers(theme: MapTheme = 'light'): NonNullable<StyleSpecification['layers']> {
  const colours = MAP_PALETTES[theme];
  const width = ['interpolate', ['linear'], ['zoom'], 10, 1.1, 13, 2.2, 16, 3.6] as never;
  return [
    {
      id: 'tracks4wd-line',
      type: 'line',
      source: 'tracks4wd',
      filter: ['!=', ['get', 'closed'], true] as never,
      minzoom: 10,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': trackGradeColour(colours) as never,
        'line-opacity': 0.95,
        'line-width': width,
      },
    },
    {
      id: 'tracks4wd-closed',
      type: 'line',
      source: 'tracks4wd',
      filter: ['==', ['get', 'closed'], true] as never,
      minzoom: 10,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': colours.trackClosed,
        'line-opacity': 0.9,
        'line-width': width,
        'line-dasharray': [1.4, 1.6],
      },
    },
    {
      id: 'tracks4wd-seasonal',
      type: 'line',
      source: 'tracks4wd',
      filter: ['all', ['==', ['get', 'seasonal'], true], ['!=', ['get', 'closed'], true]] as never,
      minzoom: 10,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': colours.trackSeasonal,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.4, 13, 2.8, 16, 4.4] as never,
        'line-dasharray': [0.4, 2.2],
      },
    },
    {
      id: 'tracks4wd-only',
      type: 'line',
      source: 'tracks4wd',
      filter: ['all', ['==', ['get', 'fourWd'], true], ['!=', ['get', 'closed'], true]] as never,
      minzoom: 10,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': colours.trackMark,
        'line-opacity': 0.9,
        'line-width': width,
        'line-dasharray': [0.6, 1.8],
      },
    },
    {
      id: 'tracks4wd-gate',
      type: 'circle',
      source: 'tracks4wd-gates',
      minzoom: 10,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 2.2, 15, 5] as never,
        'circle-color': gateColour(colours) as never,
        'circle-stroke-color': colours.trackMark,
        'circle-stroke-width': 1.2,
      },
    },
  ];
}

/** The fixtures are plain JSON; this narrows a fetched road FeatureCollection to the typed ways. */
export type FixtureRoads = RoadFeature[];
