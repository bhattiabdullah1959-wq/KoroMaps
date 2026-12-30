import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMapLabelIndex } from '../src/data/mapLabels.ts';
import { insideRoadCoverage, nearestMapLabel, pendingHintPlacement, pinDestination, placeDestination } from '../src/data/mapPin.ts';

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

test('a tapped place name is a place destination; a road name or an empty name is not', () => {
  const town = placeDestination({ name: 'Ballarat', kind: 'town', lng: 143.86, lat: -37.56 });
  assert.deepEqual(town && { name: town.name, kind: town.kind, klass: town.klass, lng: town.lng, lat: town.lat }, { name: 'Ballarat', kind: 'town', klass: 'town', lng: 143.86, lat: -37.56 });
  assert.equal(placeDestination({ name: 'Melbourne', kind: 'city', lng: 144.96, lat: -37.81 })?.klass, 'city');
  assert.equal(placeDestination({ name: 'Werribee', kind: 'suburb', lng: 144.66, lat: -37.9 })?.kind, 'town');
  const park = placeDestination({ name: 'Grampians National Park', kind: 'park', lng: 142.4, lat: -37.2 });
  assert.equal(park?.kind, 'poi');
  assert.equal(park?.klass, 'Park, Victoria');
  assert.equal(placeDestination({ name: 'Lake Eildon', kind: 'water', lng: 145.9, lat: -37.2 })?.klass, 'Water, Victoria');
  // A road name never plans a route by itself; a tap there drops a pin instead.
  assert.equal(placeDestination({ name: 'Sturt Street', kind: 'road', lng: 143.85, lat: -37.56 }), null);
  assert.equal(placeDestination({ name: '', kind: 'town', lng: 143.86, lat: -37.56 }), null);
});

test('the pending pin hint stays clear of the header and the screen edges', () => {
  // Centred above the pin in the open middle of the map.
  assert.deepEqual(pendingHintPlacement({ x: 195, y: 420 }, { width: 390, headerBottom: 68 }), { left: 0, below: false });
  // Near the top the header would cover the pill, so it moves below the pin tip.
  assert.deepEqual(pendingHintPlacement({ x: 120, y: 104 }, { width: 390, headerBottom: 68 }), { left: 0, below: true });
  // A tall header (no sheet open) moves it below from further down; just under that it stays above.
  assert.equal(pendingHintPlacement({ x: 195, y: 360 }, { width: 390, headerBottom: 302 }).below, true);
  assert.equal(pendingHintPlacement({ x: 195, y: 400 }, { width: 390, headerBottom: 302 }).below, false);
  // Near the left and right edges the pill moves in from the edge, with a 4 px gap.
  assert.deepEqual(pendingHintPlacement({ x: 60, y: 200 }, { width: 390, headerBottom: 68 }), { left: 44, below: false });
  assert.deepEqual(pendingHintPlacement({ x: 350, y: 200 }, { width: 390, headerBottom: 68 }), { left: -64, below: false });
});

test('the pending pin hint stays clear of the map overlays', () => {
  // A 128 px pill at 320 px wide, with the map tools column on the right (x 219 to 304).
  const tools = { left: 219, top: 78, right: 304, bottom: 334 };
  assert.deepEqual(
    pendingHintPlacement({ x: 316, y: 250 }, { width: 320, headerBottom: 122, pillWidth: 128, blocks: [tools] }),
    { left: -165, below: false },
  );
  // The Data pill on the left (x 16 to 160, y 313 to 365): the pill moves to its right.
  const data = { left: 16, top: 313, right: 160, bottom: 365 };
  assert.deepEqual(
    pendingHintPlacement({ x: 160, y: 380 }, { width: 320, headerBottom: 122, pillWidth: 128, blocks: [data] }),
    { left: 68, below: false },
  );
  // Just under the header near the left edge the pill goes below the pin tip.
  const left = pendingHintPlacement({ x: 12, y: 130 }, { width: 320, headerBottom: 122, pillWidth: 128, blocks: [tools] });
  assert.deepEqual(left, { left: 56, below: true });
  // The pill stays inside the screen edges even when every side is blocked.
  const covered = { left: 0, top: 0, right: 320, bottom: 480 };
  const none = pendingHintPlacement({ x: 160, y: 250 }, { width: 320, headerBottom: 122, pillWidth: 128, blocks: [covered] });
  assert.deepEqual(none, { left: 0, below: false });
});

test('the pending pin hint stays readable in the strip of map above an open plan sheet', () => {
  // 320 x 480 with the drive plan open: header to y 68, sheet from y 140, a 72 px map strip.
  const sheet = { left: 0, top: 140, right: 320, bottom: 480 };
  const b = { width: 320, headerBottom: 68, pillWidth: 157, blocks: [sheet] };
  // A pin low in the strip has no room above (header) or below (sheet): the pill sits
  // just under the header, beside the pin head when there is room beside it.
  assert.deepEqual(pendingHintPlacement({ x: 24, y: 126 }, b), { left: 101.5, below: false, top: -54 });
  assert.deepEqual(pendingHintPlacement({ x: 300, y: 126 }, b), { left: -101.5, below: false, top: -54 });
  // Mid-screen there is no room beside the pin head; the pill sits over its top.
  assert.deepEqual(pendingHintPlacement({ x: 160, y: 126 }, b), { left: 0, below: false, top: -54 });
  // Higher in the strip there is room below the pin tip, above the sheet.
  assert.deepEqual(pendingHintPlacement({ x: 160, y: 104 }, b), { left: 0, below: true });
  // Just below that the pill would pass under the sheet, so it moves under the header.
  assert.deepEqual(pendingHintPlacement({ x: 160, y: 105 }, b), { left: 0, below: false, top: -33 });
});

test('routes are planned only inside the Victorian road coverage box', () => {
  assert.equal(insideRoadCoverage({ lng: 144.2794, lat: -36.757 }), true, 'Bendigo');
  assert.equal(insideRoadCoverage({ lng: 144.96, lat: -37.81 }), true, 'Melbourne');
  assert.equal(insideRoadCoverage({ lng: 146.91, lat: -36.08 }), true, 'Albury, on the border');
  assert.equal(insideRoadCoverage({ lng: 151.21, lat: -33.87 }), false, 'Sydney');
  assert.equal(insideRoadCoverage({ lng: 115.86, lat: -31.95 }), false, 'Perth');
  assert.equal(insideRoadCoverage({ lng: 147.33, lat: -42.88 }), false, 'Hobart');
});
