import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMapLabelIndex } from '../src/data/mapLabels.ts';
import { insideRoadCoverage, nearestMapLabel, pinDestination } from '../src/data/mapPin.ts';

const doc = {
  v: 1,
  licence: 'ODbL 1.0',
  attribution: '© OpenStreetMap contributors',
  types: ['au_capital', 'au_fuel', 'primary'],
  names: ['Sydney', 'Dubbo', 'Ampol Parkes', 'George Street'],
  labels: [
    [0, 0, 151.2093, -33.8688],
    [0, 1, 148.6011, -32.2569],
    [1, 2, 148.174, -33.137],
    // A road name right at the Sydney point must not name a pin.
    [2, 3, 151.2093, -33.8688, 45],
  ],
};

test('a pin takes the name of the closest place, or says it is near one', () => {
  const idx = parseMapLabelIndex(doc);
  // Tapped within 1.5 km of Sydney: the pin is called Sydney.
  const exact = pinDestination(idx, [151.21, -33.869]);
  assert.equal(exact.name, 'Sydney');
  assert.equal(exact.kind, 'pin');
  assert.equal(exact.klass, 'Pin on the map');
  assert.equal(exact.lng, 151.21);
  assert.equal(exact.lat, -33.869);
  assert.ok(exact.id.startsWith('pin-'));
  // Tapped about 12 km from Sydney (and far from everything else): "Near Sydney".
  const near = pinDestination(idx, [151.32, -33.87]);
  assert.equal(near.name, 'Near Sydney');
  // A fuel pump names a pin tapped on it.
  assert.equal(pinDestination(idx, [148.175, -33.1375]).name, 'Ampol Parkes');
  // Far from every map name: a plain pinned location.
  assert.equal(pinDestination(idx, [115.86, -31.95]).name, 'Pinned location');
  // No label index yet: still a pin.
  assert.equal(pinDestination(null, [144.96, -37.81]).name, 'Pinned location');
  // The road name at the same spot is never the pin name.
  assert.equal(nearestMapLabel(idx, 151.2093, -33.8688, 100)?.name, 'Sydney');
});

test('nearestMapLabel finds the closest name inside the radius only', () => {
  const idx = parseMapLabelIndex(doc);
  assert.equal(nearestMapLabel(idx, 148.6, -32.257, 5000)?.name, 'Dubbo');
  assert.equal(nearestMapLabel(idx, 148.6, -32.257, 5000)?.typeId, 'au_capital');
  assert.equal(nearestMapLabel(idx, 148.6, -32.257, 10), null);
  assert.equal(nearestMapLabel(idx, 0, 0, 100_000), null, 'open ocean has no name');
});

test('routes are planned only inside the Victorian road coverage box', () => {
  assert.equal(insideRoadCoverage({ lng: 144.2794, lat: -36.757 }), true, 'Bendigo');
  assert.equal(insideRoadCoverage({ lng: 144.96, lat: -37.81 }), true, 'Melbourne');
  assert.equal(insideRoadCoverage({ lng: 146.91, lat: -36.08 }), true, 'Albury, on the border');
  assert.equal(insideRoadCoverage({ lng: 151.21, lat: -33.87 }), false, 'Sydney');
  assert.equal(insideRoadCoverage({ lng: 115.86, lat: -31.95 }), false, 'Perth');
  assert.equal(insideRoadCoverage({ lng: 147.33, lat: -42.88 }), false, 'Hobart');
});
