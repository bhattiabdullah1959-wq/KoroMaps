import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOpenAt, matchStationHours } from '../src/data/hours.ts';
import { parsePoiIndex } from '../src/data/pois.ts';

// Local times, Monday 28 December 2026 is day 0.
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, 28 + day, hour, minute);

test('opening hours: 24/7, day ranges, times, overnight spans and days off', () => {
  assert.equal(isOpenAt('24/7', at(2, 3)), true);
  assert.equal(isOpenAt('24 hours', at(0, 0)), true);
  assert.equal(isOpenAt('Mo-Su 00:00-24:00', at(6, 23, 59)), true);
  assert.equal(isOpenAt('24/7; PH off', at(2, 12)), true, 'public holiday rules are ignored');
  const shop = 'Mo-Fr 06:00-22:00; Sa-Su 07:00-21:00';
  assert.equal(isOpenAt(shop, at(2, 10)), true, 'Wednesday mid-morning');
  assert.equal(isOpenAt(shop, at(2, 5, 59)), false, 'Wednesday before opening');
  assert.equal(isOpenAt(shop, at(2, 22)), false, 'Wednesday at closing time');
  assert.equal(isOpenAt(shop, at(5, 20)), true, 'Saturday evening');
  assert.equal(isOpenAt(shop, at(6, 21)), false, 'Sunday at closing time');
  // A fuel station open through the night: 22:00 to 06:00 next day.
  const night = 'Mo-Su 22:00-06:00';
  assert.equal(isOpenAt(night, at(0, 23)), true, 'Monday night');
  assert.equal(isOpenAt(night, at(1, 5)), true, 'Tuesday early morning counts from Monday');
  assert.equal(isOpenAt(night, at(1, 6)), false, 'closes at 06:00');
  assert.equal(isOpenAt(night, at(1, 12)), false, 'Tuesday midday');
  // A day off closes the day even when a range covers it.
  assert.equal(isOpenAt('Mo-Sa 07:00-19:00; Su off', at(6, 10)), false);
  assert.equal(isOpenAt('Mo-Sa 07:00-19:00; Su off', at(5, 12)), true);
  // Two spans in one day.
  assert.equal(isOpenAt('Mo-Fr 06:00-12:00,13:00-18:00', at(0, 12, 30)), false);
  assert.equal(isOpenAt('Mo-Fr 06:00-12:00,13:00-18:00', at(0, 13)), true);
  // Times without a day apply every day.
  assert.equal(isOpenAt('06:00-22:00', at(4, 21, 59)), true);
  assert.equal(isOpenAt('06:00-22:00', at(4, 22)), false);
});

test('opening hours: text outside the simple forms is not guessed', () => {
  assert.equal(isOpenAt('', at(0, 12)), null);
  assert.equal(isOpenAt('sunrise-sunset', at(0, 12)), null);
  assert.equal(isOpenAt('by appointment', at(0, 12)), null);
  assert.equal(isOpenAt('Mo-Fr 09:00-17:00; Sa sunrise-sunset', at(2, 10)), true, 'the readable rule still counts');
  assert.equal(isOpenAt('Mo-Fr 09:00-17:00; Sa sunrise-sunset', at(5, 10)), false, 'Saturday falls on the readable weekday rule (closed)');
  assert.equal(isOpenAt('24/7; Dec 25 off', at(0, 12)), true, 'a month rule is ignored');
});

test('fuel stations are paired with the opening hours of the OSM place at the same site', () => {
  const index = parsePoiIndex({
    v: 1, cats: ['Petrol station', 'Supermarket'],
    pois: [
      ['Station A', '', 0, 'Town', -37.8, 144.96, '24/7'],
      ['Station B', '', 0, 'Town', -37.9, 144.96, 'Mo-Fr 06:00-21:00'],
      ['Station C', '', 0, 'Town', -37.7, 144.96],
      ['Corner Store', '', 1, 'Town', -37.81, 144.96, 'Mo-Su 07:00-22:00'],
    ],
  });
  assert.equal(index.places.find((p) => p.name === 'Station A')?.oh, '24/7');
  assert.equal(index.places.find((p) => p.name === 'Station C')?.oh, '');
  const hours = matchStationHours(index, [
    { id: 'a', lng: 144.9601, lat: -37.8001 }, // about 15 m from Station A
    { id: 'b', lng: 144.96, lat: -37.9005 }, // about 55 m from Station B
    { id: 'c', lng: 144.96, lat: -37.705 }, // 550 m from Station C: too far, none
    { id: 'd', lng: 144.9602, lat: -37.8101 }, // about 20 m from the supermarket by the fuel station
  ]);
  assert.equal(hours.get('a'), '24/7');
  assert.equal(hours.get('b'), 'Mo-Fr 06:00-21:00');
  assert.equal(hours.has('c'), false);
  assert.equal(hours.get('d'), 'Mo-Su 07:00-22:00');
});
