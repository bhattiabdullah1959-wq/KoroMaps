import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { MAP_LABEL_TYPES, labelCandidates, mergeMapLabelIndexes, parseMapLabelIndex } from '../src/data/mapLabels.ts';

const fixture = {
  v: 1,
  licence: 'ODbL 1.0',
  attribution: '© OpenStreetMap contributors',
  types: MAP_LABEL_TYPES.map((t) => t.id),
  names: ['Ballarat', 'Lake Wendouree', 'Agnes Falls', 'Mount Hotham', 'Stockland Wendouree', 'Sturt Street', 'Wendouree'],
  labels: [
    [0, 0, 143.8503, -37.5622, 0],
    [4, 1, 143.8385, -37.5509],
    [8, 2, 146.3721, -38.6426],
    [9, 3, 147.1322, -36.9753],
    [12, 4, 143.8422, -37.5565],
    [15, 5, 143.849, -37.561, 27],
    [2, 6, 143.846, -37.559],
    [15, 5, 200, -37.561, 27],
  ],
};

test('the label fixture is parsed into sorted per-type lists', () => {
  const idx = parseMapLabelIndex(fixture);
  assert.equal(idx.count, 7, 'the out-of-range row is dropped');
  const primaryIdx = MAP_LABEL_TYPES.findIndex((t) => t.id === 'primary');
  assert.equal(idx.byType[primaryIdx].length, 1);
  assert.equal(idx.byType[primaryIdx][0].angle, 27);
  const cityIdx = MAP_LABEL_TYPES.findIndex((t) => t.id === 'city');
  assert.equal(idx.byType[cityIdx][0].name, 'Ballarat');
  const waterfallIdx = MAP_LABEL_TYPES.findIndex((t) => t.id === 'waterfall');
  assert.equal(idx.byType[waterfallIdx][0].name, 'Agnes Falls');
});

test('labels appear only at their zoom and inside the view', () => {
  const idx = parseMapLabelIndex(fixture);
  const ballarat = { west: 143.7, south: -37.7, east: 144.0, north: -37.4 };
  const state = { west: 140.6, south: -39.35, east: 150.45, north: -33.8 };
  const city = MAP_LABEL_TYPES.findIndex((t) => t.id === 'city');
  const local = MAP_LABEL_TYPES.findIndex((t) => t.id === 'local');

  // Whole-state view: cities only (local roads and shopping centres are zoomed out).
  const far = labelCandidates(idx, 6, state).map((c) => c.row.name);
  assert.deepEqual(far, ['Ballarat']);

  // Ballarat at zoom 14: city, lake, shopping centre, street and suburb; not the far waterfall or peak.
  const near = labelCandidates(idx, 14, ballarat).map((c) => c.row.name).sort();
  assert.deepEqual(near, ['Ballarat', 'Lake Wendouree', 'Stockland Wendouree', 'Sturt Street', 'Wendouree']);

  // Zoom 13 hides local roads and shopping centres whose minimum zoom is higher; the main road stays.
  const mid = labelCandidates(idx, 13, ballarat).map((c) => c.row.name).sort();
  assert.deepEqual(mid, ['Ballarat', 'Lake Wendouree', 'Sturt Street', 'Wendouree']);

  // Bounds only return points inside the rectangle.
  assert.equal(labelCandidates(idx, 14, ballarat).some((c) => c.def.id === 'waterfall'), false);
  assert.equal(labelCandidates(idx, 14, state).some((c) => c.row.type === city && c.row.name === 'Ballarat'), true);
  assert.equal(labelCandidates(idx, 14, ballarat).some((c) => c.def.kind === 'road'), true);
});

test('Australia-wide major names merge with the Victorian names and use their own zooms', () => {
  const vic = parseMapLabelIndex(fixture);
  const au = parseMapLabelIndex({
    v: 1,
    licence: 'ODbL 1.0',
    attribution: '© OpenStreetMap contributors',
    types: ['au_capital', 'au_city', 'au_town', 'au_landmark', 'au_park'],
    names: ['Sydney', 'Newcastle', 'Broken Hill', 'Sydney Opera House', 'Kosciuszko National Park'],
    labels: [
      [0, 0, 151.21, -33.87],
      [1, 1, 151.78, -32.93],
      [2, 2, 141.46, -31.96],
      [3, 3, 151.215, -33.857],
      [4, 4, 148.26, -36.45],
    ],
  });
  const merged = mergeMapLabelIndexes(vic, au);
  const all = { west: 110, south: -45, east: 160, north: -8 };
  const nsw = { west: 147, south: -37.5, east: 152, north: -30 };

  // Whole-Australia view: only capitals.
  assert.deepEqual(labelCandidates(merged, 3, all).map((c) => c.row.name), ['Sydney']);
  // Zoomed to one state: capital, other cities, landmarks and parks; towns wait for a closer view.
  assert.deepEqual(
    labelCandidates(merged, 5, nsw).map((c) => c.row.name).sort(),
    ['Kosciuszko National Park', 'Newcastle', 'Sydney', 'Sydney Opera House'],
  );
  // Victorian detail stays: Ballarat is a Victorian city name at zoom 6.
  assert.ok(labelCandidates(merged, 6, { west: 140.6, south: -39.35, east: 150.45, north: -33.8 }).some((c) => c.row.name === 'Ballarat'));
  // Types are unique and rows renumbered.
  assert.equal(new Set(merged.types.map((t) => t.id)).size, merged.types.length);
  assert.equal(merged.count, vic.count + au.count);
});

test('a malformed or empty label fixture is rejected', () => {
  assert.throws(() => parseMapLabelIndex(null));
  assert.throws(() => parseMapLabelIndex({ v: 2, types: [], names: [], labels: [] }));
  assert.throws(() => parseMapLabelIndex({ v: 1, types: ['city'], names: ['X'], labels: [] }));
});

test('the real label fixture names water, waterfalls, peaks, shops and roads', () => {
  const raw = readFileSync(new URL('../public/fixtures/victoria-labels.json.gz', import.meta.url));
  const idx = parseMapLabelIndex(JSON.parse(gunzipSync(raw).toString('utf8')));
  assert.ok(idx.count > 300_000, `only ${idx.count} labels`);
  const has = (typeId: string, name: string): boolean => {
    const t = idx.types.findIndex((d) => d.id === typeId);
    return t >= 0 && idx.byType[t].some((row) => row.name === name);
  };
  assert.ok(has('water', 'Lake Wendouree'), 'Lake Wendouree is a reservoir beside the suburb of the same name');
  assert.ok(has('water', 'Lake Eildon'));
  assert.ok(has('water', 'Cardinia Reservoir'));
  assert.ok(has('waterfall', 'Lal Lal Falls'));
  assert.ok(has('peak', 'Mount Hotham'));
  assert.ok(has('shopping', 'Stockland Wendouree'));
  assert.ok(has('primary', 'Skipton Street'));
  assert.ok(has('local', 'Windermere Street'));
  assert.ok(has('national_park', 'Grampians (Gariwerd) National Park'));
  // The whole-state view on a phone is MapLibre zoom 4.6: big cities must be named there.
  const home = labelCandidates(idx, 4.6, { west: 140.6, south: -39.35, east: 150.45, north: -33.8 });
  const homeNames = home.map((c) => c.row.name);
  assert.ok(homeNames.includes('Melbourne') && homeNames.includes('Ballarat'), `home names: ${homeNames.join(', ')}`);
  assert.equal(home.every((c) => c.def.id === 'city'), true, 'only cities appear on the whole-state view');
});

test('the Australia fixtures name every capital, famous landmarks and major parks', () => {
  const parts = ['australia-places.json.gz', 'australia-parks.json.gz', 'australia-landmarks.json.gz']
    .map((file) => {
      const raw = readFileSync(new URL(`../public/fixtures/${file}`, import.meta.url));
      return parseMapLabelIndex(JSON.parse(gunzipSync(raw).toString('utf8')));
    });
  const idx = mergeMapLabelIndexes(mergeMapLabelIndexes(parts[0], parts[1]), parts[2]);
  const namesOf = (typeId: string): string[] => {
    const t = idx.types.findIndex((d) => d.id === typeId);
    return t >= 0 ? idx.byType[t].map((r) => r.name) : [];
  };
  const caps = namesOf('au_capital');
  for (const city of ['Sydney', 'Melbourne', 'Brisbane', 'Perth', 'Adelaide', 'Hobart', 'Darwin', 'Canberra']) {
    assert.ok(caps.includes(city), `capital ${city}`);
  }
  assert.equal(caps.length, 8, `capital rows: ${caps.join(', ')}`);
  const landmarks = namesOf('au_landmark');
  for (const name of ['Sydney Opera House', 'Sydney Harbour Bridge', 'Bondi Beach', 'Great Barrier Reef', 'Blue Mountains']) {
    assert.ok(landmarks.includes(name), `landmark ${name}`);
  }
  const parks = namesOf('au_park');
  for (const name of ['Kakadu National Park', 'Daintree National Park', 'Kosciuszko National Park', 'Blue Mountains National Park']) {
    assert.ok(parks.includes(name), `park ${name}`);
  }
  // One row per place name for capitals, cities and towns.
  for (const typeId of ['au_capital', 'au_city', 'au_town']) {
    const list = namesOf(typeId);
    assert.equal(new Set(list).size, list.length, `duplicate names in ${typeId}`);
  }
  assert.ok(idx.count > 3200, `only ${idx.count} labels`);
});
