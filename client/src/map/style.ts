import type { StyleSpecification } from 'maplibre-gl';
import type { Feature, FeatureCollection, LineString } from 'geojson';
import type { RoadFeature } from '../data/network';

/**
 * Map colours are deliberately NOT in tokens.json: they are map terrain, not UI
 * chrome. They follow DESIGN.md ("Michi Daylight"): a sunlit paper map with white
 * streets, warm yellow through-roads and orange motorways, so the cobalt route
 * and the red destination pin are the only loud things on it.
 */
export const MAP_COLOURS = {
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
  // The route is tokens.css --route (#1565D8); stops are --accent (#FFC22E).
  route: '#1565D8',
  routeCasing: '#0E4FB5',
  accent: '#FFC22E',
} as const;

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
 * down when a drive is planned.
 */
export function buildStyle(features: Feature<LineString, Record<string, unknown>>[]): StyleSpecification {
  const data: FeatureCollection = { type: 'FeatureCollection', features };
  return {
    version: 8,
    name: 'michi-day-fixture',
    sources: {
      osm: {
        type: 'geojson',
        data,
        attribution: '© OpenStreetMap contributors',
      },
      route: { type: 'geojson', data: EMPTY },
    },
    layers: [
      { id: 'ground', type: 'background', paint: { 'background-color': MAP_COLOURS.ground } },
      // Casing first, then fill, so junctions join cleanly instead of showing seams.
      ...ROAD_LAYERS.flatMap(([cls, width, extra]) => [
        {
          id: `casing-${cls}`,
          type: 'line' as const,
          source: 'osm',
          filter: ['==', ['get', 'class'], cls] as never,
          layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
          paint: {
            'line-color': MAP_COLOURS.casing[cls],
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
            'line-color': MAP_COLOURS.road[cls],
            'line-width': ['interpolate', ['linear'], ['zoom'], 11, width * 0.55, 16, width] as never,
          },
        },
      ]),
      {
        id: 'route-casing',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': MAP_COLOURS.routeCasing, 'line-width': 10.5 },
      },
      {
        id: 'route-line',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': MAP_COLOURS.route, 'line-width': 6.5 },
      },
    ],
  };
}

/**
 * Long-distance layer: Victoria's motorways and trunk roads. Added lazily only
 * when a drive leaves the CBD, because it is 29,000 ways of geometry. Each road
 * class gets a casing under its fill so the lines read the same as the CBD grid.
 */
export function highwayLayers(): NonNullable<StyleSpecification['layers']> {
  return [
    {
      id: 'highway-primary-casing',
      type: 'line',
      source: 'highways',
      filter: ['==', ['get', 'class'], 'primary'] as never,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': MAP_COLOURS.casing.primary,
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.4, 12, 4.4, 15, 6.4] as never,
      },
    },
    {
      id: 'highway-primary',
      type: 'line',
      source: 'highways',
      filter: ['==', ['get', 'class'], 'primary'] as never,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': MAP_COLOURS.road.primary,
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.8, 12, 3.2, 15, 4.8] as never,
      },
    },
    {
      id: 'highway-motorway-casing',
      type: 'line',
      source: 'highways',
      filter: ['==', ['get', 'class'], 'motorway'] as never,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': MAP_COLOURS.casing.motorway,
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 2, 12, 6, 15, 8.4] as never,
      },
    },
    {
      id: 'highway-motorway',
      type: 'line',
      source: 'highways',
      filter: ['==', ['get', 'class'], 'motorway'] as never,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': MAP_COLOURS.road.motorway,
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.2, 12, 4.6, 15, 6.8] as never,
      },
    },
  ];
}

/** The fixtures are plain JSON; this narrows a fetched road FeatureCollection to the typed ways. */
export type FixtureRoads = RoadFeature[];
