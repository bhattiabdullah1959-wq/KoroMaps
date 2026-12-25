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
  // Two rules joined by a comma instead of a semicolon (as two stations write it).
  const commaRules = 'Mo-Fr 05:00-22:00, Sa-Su 06:00-21:00';
  assert.equal(isOpenAt(commaRules, at(0, 21, 30)), true, 'Wednesday 21:30');
  assert.equal(isOpenAt(commaRules, at(5, 20, 30)), true, 'Saturday 20:30');
  assert.equal(isOpenAt(commaRules, at(5, 21, 30)), false, 'Saturday 21:30 closed');
  assert.equal(isOpenAt(commaRules, at(6, 6, 30)), true, 'Sunday 06:30');
});

test('opening hours: public holiday and date rules, with sunset spans from the station position', () => {
  // Mon 28 Dec 2026 is a listed Victorian public holiday (the extra Boxing Day day).
  const phOff = 'Mo-Sa 07:00-19:00; PH off';
  assert.equal(isOpenAt(phOff, at(0, 10)), false, 'closed on the listed public holiday');
  assert.equal(isOpenAt(phOff, at(1, 10)), true, 'open on Tuesday');
  const phHours = 'Mo-Su 07:00-19:00; PH 10:00-14:00';
  assert.equal(isOpenAt(phHours, at(0, 9)), false, 'PH hours apply instead on the holiday');
  assert.equal(isOpenAt(phHours, at(0, 12)), true);
  assert.equal(isOpenAt(phHours, at(0, 15)), false);
  // A rule with PH and a weekday ("PH,Su 08:00-20:00") covers that weekday on normal
  // days and every public holiday, as three stations in the real data write it.
  const mixed = 'Mo-Sa 07:00-20:00; PH,Su 08:00-20:00';
  assert.equal(isOpenAt(mixed, at(0, 7, 30)), false, 'holiday Monday: the PH rule gives 08:00 open');
  assert.equal(isOpenAt(mixed, at(0, 9)), true, 'holiday Monday 09:00');
  assert.equal(isOpenAt(mixed, at(6, 7, 30)), false, 'normal Sunday opens at 08:00');
  assert.equal(isOpenAt(mixed, at(6, 9)), true, 'normal Sunday 09:00');
  assert.equal(isOpenAt('PH,Mo-Su 07:00-22:00', at(0, 21)), true, 'PH joined to every day');
  // A public holiday after the built-in list ends must not be guessed: null when an
  // "off" holiday rule decides the day, the weekday rule otherwise.
  const late = 'Mo-Su 07:00-19:00; PH off';
  assert.equal(isOpenAt(late, new Date(2028, 0, 3, 12, 0)), null);
  assert.equal(isOpenAt('Mo-Su 07:00-19:00; PH off', new Date(2028, 0, 3, 21, 0)), false);
  // Date rules: a single day, a range across New Year, and a date with its own hours.
  const xmas = 'Mo-Su 06:00-22:00; Dec 25 off';
  assert.equal(isOpenAt(xmas, new Date(2026, 11, 25, 12, 0)), false, 'Christmas Day off');
  assert.equal(isOpenAt(xmas, new Date(2026, 11, 26, 12, 0)), true);
  const newYear = 'Mo-Su 06:00-22:00; Dec 30-Jan 2 off';
  assert.equal(isOpenAt(newYear, new Date(2027, 0, 1, 12, 0)), false, 'inside the range across the year end');
  assert.equal(isOpenAt(newYear, new Date(2027, 0, 2, 12, 0)), false, 'last day of the range');
  assert.equal(isOpenAt(newYear, new Date(2027, 0, 3, 12, 0)), true, 'after the range');
  const dateHours = 'Mo-Su 06:00-22:00; Dec 24 08:00-12:00, 16:00-20:00';
  assert.equal(isOpenAt(dateHours, new Date(2026, 11, 24, 10, 0)), true, 'date rule adds the morning');
  assert.equal(isOpenAt(dateHours, new Date(2026, 11, 24, 14, 0)), true, 'usual hours still count (subset)');
  // Sunrise and sunset at Melbourne (about 05:55 and 20:40 in December): give the
  // instant in UTC so the test does not depend on the machine's time zone. Noon in
  // Melbourne is 01:00 UTC; 1 am in Melbourne is 14:00 UTC.
  const melb = { lat: -37.8136, lng: 144.9631 };
  const sun = 'sunrise-sunset';
  assert.equal(isOpenAt(sun, new Date(Date.UTC(2026, 11, 15, 1, 0)), melb), true, 'open at noon in Melbourne');
  assert.equal(isOpenAt(sun, new Date(Date.UTC(2026, 11, 15, 14, 0)), melb), false, 'closed at 1 am in Melbourne');
  assert.equal(isOpenAt(sun, new Date(Date.UTC(2026, 11, 15, 1, 0))), null, 'no place: sunrise and sunset not known');
  // Daylight with an offset on each end: one hour before sunrise to one hour after sunset.
  const wide = 'sunrise-01:00-sunset+01:00';
  assert.equal(isOpenAt(wide, new Date(Date.UTC(2026, 11, 15, 1, 0)), melb), true, 'open at noon in Melbourne');
  assert.equal(isOpenAt(wide, new Date(Date.UTC(2026, 11, 15, 14, 0)), melb), false, 'closed at 1 am in Melbourne');
});

test('opening hours: text outside the simple forms is not guessed', () => {
  assert.equal(isOpenAt('', at(0, 12)), null);
  assert.equal(isOpenAt('by appointment', at(0, 12)), null);
  assert.equal(isOpenAt('Mo-Fr 09:00-17:00; Sa sunrise-sunset', at(2, 10)), true, 'the readable rule still counts');
  assert.equal(isOpenAt('Mo-Fr 09:00-17:00; Sa sunrise-sunset', at(5, 10)), false, 'Saturday falls on the readable weekday rule (closed)');
  assert.equal(isOpenAt('24/7; Dec 25 off', at(0, 12)), true, 'a date that does not match is ignored');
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
