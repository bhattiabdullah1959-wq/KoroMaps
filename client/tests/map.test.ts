import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compassAngle, formatDistance, isUsableLocationFix, scaleBar } from '../src/data/geo.ts';
import { SAVED_PLACES_KEY, loadPlaces, parsePlaces, savePlaces, type SavedPlaces } from '../src/data/savedPlaces.ts';
import type { Destination } from '../src/data/streets.ts';

test('the scale bar picks a round 1-2-5 length that fits its width', () => {
  // At the city zoom one pixel is about 2.86 m: 200 m fits in 70 px, 500 m would need 175 px.
  const city = scaleBar(2.86, 96);
  assert.equal(city.metres, 200);
  assert.equal(city.label, '200 m');
  assert.equal(city.width, 70);

  const wide = scaleBar(120, 96);
  assert.equal(wide.metres, 10_000);
  assert.equal(wide.label, '10 km');
  assert.equal(wide.width, 83);

  const close = scaleBar(0.5, 96);
  assert.equal(close.metres, 20);
  assert.equal(close.label, '20 m');
  assert.equal(close.width, 40);

  assert.deepEqual(scaleBar(0), { metres: 0, width: 0, label: '' });
  assert.deepEqual(scaleBar(Number.NaN), { metres: 0, width: 0, label: '' });
});

test('a browser fix is used as your position at any accuracy', () => {
  assert.equal(isUsableLocationFix(-37.8136, 144.9631, 5), true);
  assert.equal(isUsableLocationFix(-37.8136, 144.9631, 1200), true, 'a Wi-Fi fix 1.2 km wide is still used');
  assert.equal(isUsableLocationFix(-37.8136, 144.9631, 9000), true);
  assert.equal(isUsableLocationFix(-37.8136, 144.9631, null), true, 'a browser that omits accuracy is trusted');
  assert.equal(isUsableLocationFix(-37.8136, 144.9631), true);
  assert.equal(isUsableLocationFix(Number.NaN, 144.9631, 10), false);
  assert.equal(isUsableLocationFix(-37.8136, Number.POSITIVE_INFINITY, 10), false);
  assert.equal(isUsableLocationFix(-37.8136, 144.9631, Number.NaN), false);
  assert.equal(isUsableLocationFix(0, 0, 10), false, 'an empty fix is not a place');
  assert.equal(isUsableLocationFix(95, 144.9631, 10), false);
  assert.equal(isUsableLocationFix(-37.8136, 181, 10), false);
});

test('distance text never drops below a value it has already shown', () => {
  assert.equal(formatDistance(0), '0 m');
  assert.equal(formatDistance(5), '10 m');
  assert.equal(formatDistance(850), '850 m');
  assert.equal(formatDistance(944), '940 m');
  // 945 to 999 m used to jump from "950 m" down to "0.9 km" and back to "1.0 km".
  assert.equal(formatDistance(945), '950 m');
  assert.equal(formatDistance(949), '950 m');
  assert.equal(formatDistance(950), '950 m');
  assert.equal(formatDistance(955), '960 m');
  assert.equal(formatDistance(994), '990 m');
  assert.equal(formatDistance(995), '1.0 km');
  assert.equal(formatDistance(1000), '1.0 km');
  assert.equal(formatDistance(12_400), '12.4 km');
  assert.equal(formatDistance(548_000), '548 km');
});

test('the compass needle points north against the map bearing', () => {
  assert.equal(compassAngle(0), 0);
  assert.equal(compassAngle(90), 270, 'turned 90° clockwise, north is 90° left');
  assert.equal(compassAngle(270), 90);
  assert.equal(compassAngle(360), 0);
  assert.equal(compassAngle(-45), 45);
});

test('Home and Work are saved on the device and malformed copies are dropped', () => {
  const home: Destination = {
    id: 'address-144.96000,-37.81000,12', name: '12 Collins Street', kind: 'address',
    lng: 144.96, lat: -37.81, klass: 'Melbourne 3000', distance: 1234,
  };
  const places: SavedPlaces = { home, work: null };
  assert.deepEqual(parsePlaces(JSON.stringify(places)), places);
  assert.deepEqual(parsePlaces(null), { home: null, work: null });
  assert.deepEqual(parsePlaces('not json'), { home: null, work: null });
  assert.deepEqual(parsePlaces('{"home":{"name":"x"},"work":42}'), { home: null, work: null });

  const data = new Map<string, string>();
  const store = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  };
  assert.deepEqual(loadPlaces(store), { home: null, work: null });
  savePlaces(places, store);
  assert.ok(data.get(SAVED_PLACES_KEY)?.includes('12 Collins Street'));
  assert.deepEqual(loadPlaces(store), places);
  assert.deepEqual(loadPlaces(null), { home: null, work: null });
});
