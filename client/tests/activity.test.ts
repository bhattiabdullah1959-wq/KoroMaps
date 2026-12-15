import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGraph, route, type RoadFeature } from '../src/data/network.ts';
import { ACTIVITIES, activityProfile, isActivity } from '../src/data/activity.ts';

const way = (osm_id: number, cls: string, highway: string, coords: [number, number][], maxspeed: string): RoadFeature => ({
  type: 'Feature',
  properties: { osm_id, class: cls, highway, maxspeed, oneway: false },
  geometry: { type: 'LineString', coordinates: coords },
});

// A (west) to D (east) has two ways through: a straight motorway and a longer
// quiet street that bows north. The motorway is quicker; the street is shorter
// only when motorways are left out... no, it is always longer: it is the only
// legal choice for bikes and walkers.
const A: [number, number] = [144.9, -37.8];
const M: [number, number] = [144.915, -37.8];
const D: [number, number] = [144.93, -37.8];
const S: [number, number] = [144.915, -37.78];
const mixed = buildGraph([
  way(1, 'motorway', 'motorway', [A, M, D], '100'),
  way(2, 'residential', 'residential', [A, S], '40'),
  way(3, 'residential', 'residential', [S, D], '40'),
]);
const motorwayOnly = buildGraph([way(1, 'motorway', 'motorway', [A, M, D], '100')]);

test('the activity list covers driving, mountain biking, road biking, walking and public transport', () => {
  assert.deepEqual(ACTIVITIES.map((a) => a.id), ['car', 'mtb', 'roadbike', 'walk', 'pt']);
  assert.equal(activityProfile('car').avgKph, null);
  assert.equal(activityProfile('car').allowMotorways, true);
  assert.equal(activityProfile('mtb').avgKph, 16);
  assert.equal(activityProfile('mtb').allowMotorways, false);
  assert.equal(activityProfile('roadbike').avgKph, 22);
  assert.equal(activityProfile('walk').avgKph, 5);
  assert.equal(activityProfile('pt').label, 'Public transport');
  assert.equal(activityProfile('pt').avgKph, null);
  assert.equal(activityProfile('pt').usesFuel, false);
  assert.ok(ACTIVITIES.filter((a) => a.id !== 'car').every((a) => !a.allowMotorways && !a.usesFuel));
  assert.equal(isActivity('mtb'), true);
  assert.equal(isActivity('pt'), true);
  assert.equal(isActivity('scooter'), false);
  assert.equal(activityProfile('nope' as never).id, 'car', 'unknown ids fall back to driving');
});

test('by car the route takes the faster motorway, as before', () => {
  const car = route(mixed, A, D);
  assert.ok(car);
  assert.ok(car.freewayM > 2500, `expected the motorway, got ${Math.round(car.freewayM)} m of freeway`);
  assert.ok(car.speedLimits.length > 0);
  assert.ok(car.durationS < 200);
});

test('mountain biking, road biking and walking leave motorways out and use their own pace', () => {
  const car = route(mixed, A, D)!;
  const mtb = route(mixed, A, D, { noMotorways: true, fixedSpeedKph: 16 })!;
  const road = route(mixed, A, D, { noMotorways: true, fixedSpeedKph: 22 })!;
  const walk = route(mixed, A, D, { noMotorways: true, fixedSpeedKph: 5 })!;
  for (const r of [mtb, road, walk]) {
    assert.equal(r.freewayM, 0, 'no motorway metres');
    assert.deepEqual(r.speedLimits, [], 'speed limits do not apply to a fixed-pace trip');
    assert.ok(r.distanceM > car.distanceM + 500, 'the quiet street is longer than the motorway');
  }
  const mps = (kph: number) => kph / 3.6;
  assert.ok(Math.abs(mtb.durationS - mtb.distanceM / mps(16)) < 1, 'mountain bike time is distance over 16 km/h');
  assert.ok(Math.abs(road.durationS - road.distanceM / mps(22)) < 1, 'road bike time is distance over 22 km/h');
  assert.ok(Math.abs(walk.durationS - walk.distanceM / mps(5)) < 1, 'walking time is distance over 5 km/h');
  assert.ok(walk.durationS > mtb.durationS && mtb.durationS > road.durationS, 'walk slower than mountain bike, slower than road bike');
  assert.ok(road.durationS > car.durationS, 'the bike detour takes longer than driving');
  // Same line either way: the street detour bends north through S.
  assert.ok(mtb.coordinates.some((c) => Math.abs(c[1] - S[1]) < 1e-6), 'the bike route goes through the street node');
});

test('a place reachable only by motorway has no bike or walking route', () => {
  assert.ok(route(motorwayOnly, A, D), 'cars can still drive it');
  assert.equal(route(motorwayOnly, A, D, { noMotorways: true, fixedSpeedKph: 16 }), null);
  assert.equal(route(motorwayOnly, A, D, { noMotorways: true, fixedSpeedKph: 5 }), null);
});
