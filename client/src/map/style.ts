import type { StyleSpecification } from 'maplibre-gl';
import type { Feature, FeatureCollection, LineString } from 'geojson';
import type { RoadFeature } from '../data/network';

/**
 * Map colours are deliberately NOT in tokens.json: they are map terrain, not UI
 * chrome. They are derived from the same asphalt family as --bg so the map and
 * the surrounding surface read as one material (see DESIGN.md, "Direction").
 * Road greys step up with road class so a motorway reads as a motorway at a glance.
 */
export const MAP_COLOURS = {
  ground: '#0B0E0F',
  water: '#0D1A20',
  park: '#101A16',
  casing: '#000000',
  // Local streets are deliberately still the dimmest, but they have to be
  // visible at a glance: a driver needs to see the grid, not hunt for it.
  road: {
    motorway: '#414F56',
    primary: '#35434A',
    secondary: '#2B373C',
    tertiary: '#232E32',
    local: '#1D262A',
  },
  // The route is tokens.css --route (#6FD3FF); stops are --accent (#FFD24A).
  route: '#6FD3FF',
  accent: '#FFD24A',
} as const;

const ROAD_LAYERS = [
  ['motorway', 8, 1.5],
  ['primary', 6, 1.2],
  ['secondary', 4.5, 1],
  ['tertiary', 3.5, 0.8],
  ['local', 2, 0.5],
] as const;

const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

/**
 * The fixture is passed in rather than fetched by MapLibre: the app already
 * fetches it once for search, so inlining avoids a second 390 KB download and
 * keeps the map and the index on exactly the same snapshot of the data.
 *
 * Route, destination and the town-highway layer start empty and are filled in
 * through `setData`/`addSource`, so the style is built once and the map is never
 * torn down when a drive is planned.
 */
export function buildStyle(features: Feature<LineString, Record<string, unknown>>[]): StyleSpecification {
  const data: FeatureCollection = { type: 'FeatureCollection', features };
  return {
    version: 8,
    name: 'michi-dark-fixture',
    sources: {
      osm: {
        type: 'geojson',
        data,
        attribution: '© OpenStreetMap contributors',
      },
      route: { type: 'geojson', data: EMPTY },
      destination: { type: 'geojson', data: EMPTY },
    },
    layers: [
      { id: 'ground', type: 'background', paint: { 'background-color': MAP_COLOURS.ground } },
      // Casing first, then fill, so junctions join cleanly instead of showing seams.
      ...ROAD_LAYERS.flatMap(([cls, width, casing]) => [
        {
          id: `casing-${cls}`,
          type: 'line' as const,
          source: 'osm',
          filter: ['==', ['get', 'class'], cls] as never,
          layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const },
          paint: {
            'line-color': MAP_COLOURS.casing,
            'line-width': width + casing * 2,
            'line-opacity': 0.45,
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
            'line-width': ['interpolate', ['linear'], ['zoom'], 11, width * 0.5, 16, width] as never,
          },
        },
      ]),
      {
        id: 'route-casing',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': MAP_COLOURS.casing, 'line-width': 11, 'line-opacity': 0.55 },
      },
      {
        id: 'route-line',
        type: 'line',
        source: 'route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': MAP_COLOURS.route, 'line-width': 6 },
      },
      {
        id: 'destination-dot',
        type: 'circle',
        source: 'destination',
        paint: {
          'circle-radius': 8,
          'circle-color': MAP_COLOURS.route,
          'circle-stroke-color': MAP_COLOURS.ground,
          'circle-stroke-width': 2.5,
        },
      },
    ],
  };
}

/**
 * Long-distance layer: Victoria's motorways and trunk roads. Added lazily only
 * when a drive leaves the CBD, because it is 29,000 ways of geometry.
 */
export function highwayLayers(): NonNullable<StyleSpecification['layers']> {
  return [
    {
      id: 'highway-primary',
      type: 'line',
      source: 'highways',
      filter: ['==', ['get', 'class'], 'primary'] as never,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': MAP_COLOURS.road.secondary,
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.8, 12, 3.2, 15, 5] as never,
      },
    },
    {
      id: 'highway-motorway',
      type: 'line',
      source: 'highways',
      filter: ['==', ['get', 'class'], 'motorway'] as never,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': MAP_COLOURS.road.primary,
        'line-width': ['interpolate', ['linear'], ['zoom'], 5, 1.2, 12, 4.5, 15, 6.5] as never,
      },
    },
  ];
}

/** The fixtures are plain JSON; this narrows a fetched road FeatureCollection to the typed ways. */
export type FixtureRoads = RoadFeature[];
