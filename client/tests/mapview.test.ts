import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BASEMAP_LAYER_IDS, MAP_PALETTES, applyMapTheme, basemapLayers, highwayLayers, type MapTheme,
} from '../src/map/style.ts';

const HIGHWAY_IDS = ['highway-primary-casing', 'highway-primary', 'highway-motorway-casing', 'highway-motorway'];

test('the route-view road layer draws only the primary and motorway classes from the highways source', () => {
  const layers = highwayLayers('light') as unknown as { id: string; source: string; filter: unknown[] }[];
  assert.deepEqual(layers.map((l) => l.id), HIGHWAY_IDS);
  assert.ok(layers.every((l) => l.source === 'highways'), 'all from the highways source');
  assert.deepEqual(layers.map((l) => l.filter[2]), ['primary', 'primary', 'motorway', 'motorway']);
});

test('the PMTiles basemap layers cover water, parks, urban areas, rivers, streams and four road classes', () => {
  const layers = basemapLayers('light') as unknown as {
    id: string; type: string; source: string; 'source-layer'?: string; filter?: unknown[]; minzoom?: number;
  }[];
  assert.deepEqual(layers.map((l) => l.id), [...BASEMAP_LAYER_IDS]);
  assert.equal(layers.length, 17);
  const byId = Object.fromEntries(layers.map((l) => [l.id, l]));
  // Australia outline: sea, land and state borders in the rest of Australia, under the basemap.
  assert.equal(byId['australia-sea'].source, 'australia');
  assert.equal(byId['australia-sea'].type, 'fill');
  assert.deepEqual(byId['australia-sea'].filter, ['==', ['get', 'kind'], 'sea']);
  assert.ok(layers.indexOf(byId['australia-sea']) < layers.indexOf(byId['australia-land']), 'sea under land');
  assert.equal(byId['australia-land'].source, 'australia');
  assert.equal(byId['australia-land'].type, 'fill');
  assert.deepEqual(byId['australia-land'].filter, ['==', ['get', 'kind'], 'land']);
  assert.equal(byId['australia-ground'].source, 'australia');
  assert.deepEqual(byId['australia-ground'].filter, ['==', ['get', 'kind'], 'ground']);
  assert.equal(byId['australia-borders'].source, 'australia');
  assert.equal(byId['australia-borders'].type, 'line');
  assert.deepEqual(byId['australia-borders'].filter, ['==', ['get', 'kind'], 'border']);
  assert.ok(layers.indexOf(byId['australia-land']) < layers.indexOf(byId['australia-ground']));
  assert.ok(layers.indexOf(byId['australia-ground']) < layers.indexOf(byId['australia-borders']));
  assert.ok(layers.indexOf(byId['australia-borders']) < layers.indexOf(byId['basemap-water']));
  assert.equal(byId['basemap-water'].source, 'basemap');
  assert.equal(byId['basemap-water']['source-layer'], 'water');
  assert.equal(byId['basemap-water'].type, 'fill');
  assert.equal(byId['basemap-parks']['source-layer'], 'parks');
  assert.equal(byId['basemap-urban']['source-layer'], 'urban');
  assert.equal(byId['basemap-rivers']['source-layer'], 'rivers');
  assert.equal(byId['basemap-rivers'].type, 'line');
  assert.deepEqual(byId['basemap-rivers'].filter, ['==', ['get', 'class'], 'river']);
  assert.equal(byId['basemap-streams']['source-layer'], 'rivers');
  assert.equal(byId['basemap-streams'].type, 'line');
  assert.deepEqual(byId['basemap-streams'].filter, ['==', ['get', 'class'], 'stream']);
  assert.equal(byId['basemap-streams'].minzoom, 12, 'creeks only when zoomed in');
  const roadLayers = layers.filter((l) => l.source === 'basemap-roads');
  assert.equal(roadLayers.length, 8, 'casing and fill for four road classes');
  assert.ok(roadLayers.every((l) => l['source-layer'] === 'roads'));
  assert.deepEqual(
    roadLayers.map((l) => l.filter?.[2]),
    ['residential', 'residential', 'secondary', 'secondary', 'primary', 'primary', 'motorway', 'motorway'],
  );
  assert.equal(byId['basemap-road-residential'].minzoom, 11, 'local streets only when zoomed in');
  assert.equal(byId['basemap-road-secondary'].minzoom, 6, 'secondary roads from the state view in');
  assert.equal(byId['basemap-road-primary'].minzoom, 4);
  assert.equal(byId['basemap-road-motorway'].minzoom, 4);
  // Draw order: basemap polygons first, roads last.
  assert.ok(layers.indexOf(byId['basemap-water']) < layers.indexOf(byId['basemap-road-motorway']));
});

test('the basemap and highway layers repaint with the theme', () => {
  const allIds = [...HIGHWAY_IDS, ...BASEMAP_LAYER_IDS];
  const calls: { id: string; prop: string; value: unknown }[] = [];
  const fake = {
    getLayer: (id: string) => (allIds.includes(id) ? { id } : undefined),
    setPaintProperty: (id: string, prop: string, value: unknown) => { calls.push({ id, prop, value }); },
  };
  for (const theme of ['light', 'dark'] as MapTheme[]) {
    calls.length = 0;
    applyMapTheme(fake, theme);
    const byId = Object.fromEntries(calls.map((c) => [c.id, c.value]));
    const propById = Object.fromEntries(calls.map((c) => [c.id, c.prop]));
    assert.equal(propById['australia-sea'], 'fill-color');
    assert.equal(byId['australia-sea'], MAP_PALETTES[theme].water);
    assert.equal(propById['australia-land'], 'fill-color');
    assert.equal(byId['australia-land'], MAP_PALETTES[theme].ground);
    assert.equal(byId['australia-ground'], MAP_PALETTES[theme].ground);
    assert.equal(propById['australia-borders'], 'line-color');
    assert.equal(byId['australia-borders'], MAP_PALETTES[theme].border);
    assert.equal(propById['basemap-water'], 'fill-color');
    assert.equal(byId['basemap-water'], MAP_PALETTES[theme].water);
    assert.equal(byId['basemap-parks'], MAP_PALETTES[theme].park);
    assert.equal(byId['basemap-urban'], MAP_PALETTES[theme].urban);
    assert.equal(byId['basemap-rivers'], MAP_PALETTES[theme].river);
    assert.equal(byId['basemap-streams'], MAP_PALETTES[theme].river);
    assert.equal(byId['basemap-road-residential'], MAP_PALETTES[theme].road.local);
    assert.equal(byId['basemap-road-residential-casing'], MAP_PALETTES[theme].casing.local);
    assert.equal(byId['basemap-road-secondary'], MAP_PALETTES[theme].road.secondary);
    assert.equal(byId['basemap-road-primary'], MAP_PALETTES[theme].road.primary);
    assert.equal(byId['basemap-road-motorway'], MAP_PALETTES[theme].road.motorway);
    assert.equal(byId['highway-primary'], MAP_PALETTES[theme].road.primary);
    assert.equal(byId['highway-motorway'], MAP_PALETTES[theme].road.motorway);
  }
  assert.notEqual(MAP_PALETTES.dark.water, MAP_PALETTES.light.water);
  assert.notEqual(MAP_PALETTES.dark.urban, MAP_PALETTES.light.urban);
});
