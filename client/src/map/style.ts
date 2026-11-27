import type { StyleSpecification } from 'maplibre-gl';
import type { Feature, FeatureCollection, LineString } from 'geojson';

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
} as const;

const ROAD_LAYERS = [
  ['motorway', 8, 1.5],
  ['primary', 6, 1.2],
  ['secondary', 4.5, 1],
  ['tertiary', 3.5, 0.8],
  ['local', 2, 0.5],
] as const;

/**
 * The fixture is passed in rather than fetched by MapLibre: the app already
 * fetches it once for search, so inlining avoids a second 390 KB download and
 * keeps the map and the index on exactly the same snapshot of the data.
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
    ],
  };
}
