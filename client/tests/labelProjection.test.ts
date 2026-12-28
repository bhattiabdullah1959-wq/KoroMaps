import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyLabelPositions, keepShownFirst, labelHitsBox, labelTransform, labelsOverlap, projectLabel, repositionLabels, roadDirectionEnd, roadLabelEnd, type StreetLabel } from '../src/map/labels.ts';

/** A small fake map projector: world metres, zoom scale, pan offset and clockwise screen rotation. */
function fakeMap(scale = 1, offsetX = 0, offsetY = 0, rotationDeg = 0) {
  const r = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  // One degree of longitude is shorter than one degree of latitude at -37 degrees.
  const cosLat = Math.cos((-37 * Math.PI) / 180);
  return {
    project([lng, lat]: [number, number]) {
      // Around the test point (144, -37); north is up on screen (smaller y).
      const wx = (lng - 144) * 1000 * cosLat;
      const wy = -(lat + 37) * 1000;
      return {
        x: (wx * cos - wy * sin) * scale + offsetX,
        y: (wx * sin + wy * cos) * scale + offsetY,
      };
    },
  };
}

function roadLabel(angle: number): StreetLabel {
  const end = roadDirectionEnd(144, -37, angle);
  return { id: 1, kind: 'road', name: 'Test Road', x: 0, y: 0, angle: 0, lng: 144, lat: -37, lng2: end[0], lat2: end[1] };
}

test('road names turn to match the projected road direction and stay upright', () => {
  const map = fakeMap();
  assert.ok(Math.abs(projectLabel(map, roadLabel(0)).angle) < 0.01, 'east road is horizontal');
  assert.ok(Math.abs(projectLabel(map, roadLabel(90)).angle + 90) < 0.01, 'north road reads bottom to top');
  assert.ok(Math.abs(projectLabel(map, roadLabel(45)).angle + 45) < 0.01, 'north-east road slopes up to the right');
  assert.ok(Math.abs(projectLabel(map, roadLabel(135)).angle - 45) < 0.01, 'north-west road slopes up to the left');
  assert.ok(Math.abs(projectLabel(map, roadLabel(170)).angle - 10) < 0.01, 'west road stays upright');
  // A road label row from the fixture gives the same direction through roadLabelEnd.
  const end = roadLabelEnd({ lng: 144, lat: -37, angle: 60 });
  assert.ok(end[0] > 144 && end[1] > -37, '60 degree road heads north-east');
});

test('a road name turns with the map heading so it stays on the road', () => {
  const flat = projectLabel(fakeMap(), roadLabel(0));
  const turned = projectLabel(fakeMap(1, 0, 0, 90), roadLabel(0));
  assert.ok(Math.abs(flat.angle) < 0.01);
  assert.ok(Math.abs(turned.angle - 90) < 0.01, 'a clockwise turn carries the east road text down the screen');
});

test('zooming and panning moves each shown name with its anchor instead of leaving it behind', () => {
  const label = { id: 7, kind: 'city' as const, name: 'Ballarat', x: 0, y: 0, angle: 0, lng: 143.85, lat: -37.56 };
  const before = projectLabel(fakeMap(1), label);
  const zoomed = fakeMap(2, 40, 25);
  const expected = zoomed.project([label.lng, label.lat]);
  const after = projectLabel(zoomed, before);
  assert.ok(Math.abs(after.x - expected.x) < 0.001 && Math.abs(after.y - expected.y) < 0.001);
  assert.notEqual(after.x, before.x);
  assert.notEqual(after.y, before.y);
  assert.equal(after.lng, label.lng, 'the geographic anchor is kept');
  assert.equal(after.name, label.name);
});

test('repositionLabels keeps the same names and order and avoids new work when nothing moved', () => {
  const labels = [
    { id: 1, kind: 'city' as const, name: 'Ballarat', x: 0, y: 0, angle: 0, lng: 143.85, lat: -37.56 },
    { ...roadLabel(30), id: 2 },
  ];
  const firstMap = fakeMap(1);
  const placed = repositionLabels(firstMap, labels);
  assert.deepEqual(placed.map((l) => l.id), [1, 2]);
  assert.equal(repositionLabels(firstMap, placed), placed, 'no change returns the same list');
  const zoomed = repositionLabels(fakeMap(2, 10, 20), placed);
  assert.deepEqual(zoomed.map((l) => l.name), ['Ballarat', 'Test Road']);
  assert.notEqual(zoomed[0].x, placed[0].x);
  assert.ok(Math.abs(zoomed[1].angle - placed[1].angle) < 0.01, 'zoom does not change the road angle');
});

test('names stay off the floating map controls on the right', () => {
  const layersButton = { x: 322, y: 254, w: 52, h: 52 };
  // A horizontal road name whose right end would run under the Map layers button.
  assert.equal(labelHitsBox({ name: 'Russell Street', kind: 'road', x: 286, y: 255, angle: 0 }, layersButton), true);
  // A vertical road name that crosses the zoom pill column.
  assert.equal(labelHitsBox({ name: 'Spring Street', kind: 'road', x: 340, y: 180, angle: -90 }, { x: 322, y: 140, w: 52, h: 104 }), true);
  // A place name under the All Victoria pill.
  assert.equal(labelHitsBox({ name: 'Alexandra Gardens', kind: 'park', x: 315, y: 421, angle: 0 }, { x: 260, y: 378, w: 114, h: 40 }), true);
  // A name in the clear middle-left of the map stays.
  assert.equal(labelHitsBox({ name: 'Sunday Market', kind: 'shopping', x: 141, y: 460, angle: 0 }, layersButton), false);
  assert.equal(labelHitsBox({ name: 'Federation Wharf', kind: 'poi', x: 200, y: 314, angle: 0 }, layersButton), false);
  // A turned road name that reaches down to the scale bar in the bottom-left corner.
  const scaleBar = { x: 16, y: 324, w: 116, h: 22 };
  assert.equal(labelHitsBox({ name: 'Spencer Street', kind: 'road', x: 61, y: 280, angle: -68 }, scaleBar), true);
  // A name above the bottom row stays.
  assert.equal(labelHitsBox({ name: 'Sunday Market', kind: 'shopping', x: 313, y: 292, angle: 0 }, scaleBar), false);
  // The top header (search bar, chips and hint) is one clear zone 302 px tall on a phone.
  const header = { x: 0, y: 0, w: 390, h: 302 };
  assert.equal(labelHitsBox({ name: 'ACMI', kind: 'poi', x: 194, y: 205, angle: 0 }, header), true, 'a place name between the chips');
  assert.equal(labelHitsBox({ name: 'Swanston Street', kind: 'road', x: 95, y: 272, angle: 70 }, header), true, 'a turned road name behind the hint');
  // A turned name anchored below the header can still reach up into it.
  assert.equal(labelHitsBox({ name: 'Swanston Street', kind: 'road', x: 95, y: 330, angle: 70 }, header), true);
  // A name below the header stays.
  assert.equal(labelHitsBox({ name: 'Sunday Market', kind: 'shopping', x: 141, y: 464, angle: 0 }, header), false);
  // An open drive plan (sheet) on a 1280 x 800 desktop starts at y 320, with a floating Start button above it.
  const sheet = { x: 0, y: 320, w: 1280, h: 480 };
  const startButton = { x: 582, y: 254, w: 117, h: 52 };
  // A turned road name anchored above the sheet can still reach down into its top edge.
  assert.equal(labelHitsBox({ name: 'Queen Street', kind: 'road', x: 184, y: 280, angle: 70 }, sheet), true);
  assert.equal(labelHitsBox({ name: 'Queen Street', kind: 'road', x: 184, y: 280, angle: 70 }, startButton), false);
  // A place name under the Start button.
  assert.equal(labelHitsBox({ name: 'Australian Museum of Performing Arts', kind: 'poi', x: 660, y: 285, angle: 0 }, startButton), true);
  // A name above the Start button stays.
  assert.equal(labelHitsBox({ name: 'ACMI', kind: 'poi', x: 638, y: 213, angle: 0 }, startButton), false);
  assert.equal(labelHitsBox({ name: 'ACMI', kind: 'poi', x: 638, y: 213, angle: 0 }, sheet), false);
});

test('two names never share screen space', () => {
  // Seen on a landscape phone (844 x 390) after zoom out: these two names met at their corner.
  const arena = { name: 'Margaret Court Arena', kind: 'poi' as const, x: 591, y: 262, angle: 0 };
  const avenue = { name: 'Linlithgow Avenue', kind: 'road' as const, x: 477, y: 292, angle: -14 };
  assert.equal(labelsOverlap(arena, avenue), true);
  assert.equal(labelsOverlap(avenue, arena), true, 'the check works in either order');
  // Two names well apart stay.
  assert.equal(labelsOverlap({ name: 'Sunday Market', kind: 'shopping', x: 368, y: 244, angle: 0 }, { name: 'Yarra River', kind: 'river', x: 211, y: 238, angle: 0 }), false);
  // A turned name that runs into a straight one.
  assert.equal(labelsOverlap({ name: 'Queen Street', kind: 'road', x: 93, y: 204, angle: 70 }, { name: 'City Library', kind: 'poi', x: 120, y: 196, angle: 0 }), true);
});

test('names already on screen stay first when the map settles', () => {
  const sorted = [
    { id: 1, name: 'Melbourne', kind: 'city' },
    { id: 2, name: 'Kmart', kind: 'poi' },
    { id: 3, name: 'Cathedral Arcade', kind: 'poi' },
    { id: 4, name: 'Bourke Street', kind: 'road' },
    { id: 5, name: 'Southgate', kind: 'shopping' },
  ];
  // Three names were on screen before the drag; they keep their spots and order first.
  const shown = [
    { id: 4, name: 'Bourke Street', kind: 'road' as const },
    { id: 2, name: 'Kmart', kind: 'poi' as const },
    { id: 3, name: 'Cathedral Arcade', kind: 'poi' as const },
  ];
  assert.deepEqual(keepShownFirst(sorted, shown).map((c) => c.name), [
    'Bourke Street', 'Kmart', 'Cathedral Arcade', 'Melbourne', 'Southgate',
  ]);
  // A shown name that left the view, or whose row now holds another name, is ignored.
  const stale = [
    { id: 99, name: 'Gone', kind: 'poi' as const },
    { id: 5, name: 'Old Name', kind: 'shopping' as const },
    { id: 1, name: 'Melbourne', kind: 'poi' as const },
  ];
  assert.equal(keepShownFirst(sorted, stale), sorted, 'nothing to keep returns the list unchanged');
  assert.equal(keepShownFirst(sorted, []), sorted, 'no shown names returns the list unchanged');
  assert.deepEqual(keepShownFirst([], shown), [], 'no candidates returns an empty list');
});

test('labels move with a transform and in-place element updates instead of left/top', () => {
  assert.equal(
    labelTransform({ x: 12.5, y: 80, angle: -20 }),
    'translate3d(12.5px, 80px, 0) translate(-50%, -50%) rotate(-20deg)',
  );
  const first = { dataset: { labelId: '1' }, style: { transform: 'old' } };
  const second = { dataset: { labelId: '2' }, style: { transform: 'old' } };
  const other = { dataset: { labelId: '9' }, style: { transform: 'untouched' } };
  const layer = { children: [first, second, other] } as unknown as HTMLElement;
  applyLabelPositions(layer, [
    { id: 1, kind: 'road', name: 'Test Road', x: 10, y: 20, angle: 15, lng: 144, lat: -37 },
  ]);
  assert.equal(first.style.transform, 'translate3d(10px, 20px, 0) translate(-50%, -50%) rotate(15deg)');
  assert.equal(second.style.transform, 'old', 'a label not in the new list is left alone');
  assert.equal(other.style.transform, 'untouched', 'an unrelated child is left alone');
  applyLabelPositions(null, []);
});
