import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAP_PALETTES, applyMapTheme, highwayLayers, type MapTheme } from '../src/map/style.ts';

const HIGHWAY_IDS = [
  'highway-local-casing',
  'highway-local',
  'highway-secondary-casing',
  'highway-secondary',
  'highway-primary-casing',
  'highway-primary',
  'highway-motorway-casing',
  'highway-motorway',
];

test('the state-wide road layer draws every road class, in order, from the highways source', () => {
  const layers = highwayLayers('light') as unknown as { id: string; source: string; filter: unknown[]; minzoom?: number }[];
  assert.deepEqual(layers.map((l) => l.id), HIGHWAY_IDS);
  assert.ok(layers.every((l) => l.source === 'highways'), 'all from the highways source');
  const classes = layers.map((l) => l.filter[2]);
  assert.deepEqual(classes, [
    'residential', 'residential', 'secondary', 'secondary', 'primary', 'primary', 'motorway', 'motorway',
  ]);
  const minzoom = Object.fromEntries(layers.map((l) => [l.id, l.minzoom]));
  assert.equal(minzoom['highway-local'], 12, 'local streets only when zoomed in');
  assert.equal(minzoom['highway-secondary'], 6, 'secondary roads from the state view in');
  assert.equal(minzoom['highway-primary'], undefined, 'primary roads at every zoom');
  assert.equal(minzoom['highway-motorway'], undefined, 'motorways at every zoom');
});

test('the highway layers repaint with the theme', () => {
  const calls: { id: string; prop: string; value: unknown }[] = [];
  const fake = {
    getLayer: (id: string) => (HIGHWAY_IDS.includes(id) ? { id } : undefined),
    setPaintProperty: (id: string, prop: string, value: unknown) => { calls.push({ id, prop, value }); },
  };
  for (const theme of ['light', 'dark'] as MapTheme[]) {
    calls.length = 0;
    applyMapTheme(fake, theme);
    const byId = Object.fromEntries(calls.map((c) => [c.id, c.value]));
    assert.equal(byId['highway-local'], MAP_PALETTES[theme].road.local);
    assert.equal(byId['highway-local-casing'], MAP_PALETTES[theme].casing.local);
    assert.equal(byId['highway-secondary'], MAP_PALETTES[theme].road.secondary);
    assert.equal(byId['highway-secondary-casing'], MAP_PALETTES[theme].casing.secondary);
    assert.equal(byId['highway-primary'], MAP_PALETTES[theme].road.primary);
    assert.equal(byId['highway-motorway'], MAP_PALETTES[theme].road.motorway);
  }
  assert.notEqual(MAP_PALETTES.dark.road.local, MAP_PALETTES.light.road.local);
});
