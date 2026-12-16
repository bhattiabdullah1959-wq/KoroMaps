import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildGraph, carReachability, nearestNode, projectOntoRoute, route, type RoadFeature, type RoadProps,
} from '../src/data/network.ts';
import { formatSpeedLimits, type LngLat } from '../src/data/geo.ts';

const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`../public/fixtures/${name}`, import.meta.url), 'utf8'));

function way(osm_id: number, coords: LngLat[], props: Partial<RoadProps> = {}): RoadFeature {
  return {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: coords },
    properties: { osm_id, highway: 'residential', class: 'local', oneway: false, ...props },
  };
}

test('the fastest route takes the motorway; the back-roads option takes the slower way', () => {
  // Direct road: 3 km at 30 km/h, about 6 minutes. Motorway detour: 1.1 km at 60, 2.6 km
  // at 100 and 1.1 km at 60, under 4 minutes. The back-roads penalty (x4 on freeway time)
  // makes the motorway detour slower than the direct road, so the direct road wins.
  const a: LngLat = [144.96, -37.8];
  const b: LngLat = [144.99, -37.8];
  const m1: LngLat = [144.96, -37.79];
  const m2: LngLat = [144.99, -37.79];
  const features: RoadFeature[] = [
    way(1, [a, b], { highway: 'residential', class: 'local', maxspeed: '30' }),
    way(2, [a, m1], { highway: 'primary', class: 'primary', maxspeed: '60' }),
    way(3, [m1, m2], { highway: 'motorway', class: 'motorway', oneway: true, maxspeed: '100' }),
    way(4, [m2, b], { highway: 'primary', class: 'primary', maxspeed: '60' }),
  ];
  const graph = buildGraph(features);
  const fastest = route(graph, a, b);
  const back = route(graph, a, b, { freewayPenalty: 4 });
  assert.ok(fastest && back);
  assert.ok(fastest.freewayM > 0, 'the fastest route should use the motorway');
  assert.equal(back.freewayM, 0, 'the back-roads option should avoid the motorway');
  assert.ok(back.durationS > fastest.durationS);
  assert.deepEqual(fastest.speedLimits.map((l) => l.kph), [60, 100], 'the motorway route runs at 60 and 100');
  assert.deepEqual(back.speedLimits.map((l) => l.kph), [30], 'the back road runs at 30');
});

test('a route reports the speed limits it uses, lowest first, with the metres under each', () => {
  const a: LngLat = [144.96, -37.8];
  const b: LngLat = [144.96, -37.79];
  const c: LngLat = [144.99, -37.79];
  const graph = buildGraph([
    way(30, [a, b], { maxspeed: '50' }),
    way(31, [b, c], { highway: 'primary', class: 'primary', maxspeed: '80' }),
  ]);
  const r = route(graph, a, c);
  assert.ok(r);
  assert.deepEqual(r.speedLimits.map((l) => l.kph), [50, 80]);
  const total = r.speedLimits.reduce((sum, l) => sum + l.metres, 0);
  assert.ok(Math.abs(total - r.distanceM) < 30, `every road metre is counted under one limit, got ${total} vs ${r.distanceM}`);
  assert.equal(formatSpeedLimits(r.speedLimits), '50, 80 km/h');
  assert.equal(formatSpeedLimits([]), 'Not known');
});

test('a oneway road cannot be driven backwards', () => {
  const start: LngLat = [144.96, -37.8];
  const end: LngLat = [144.98, -37.8];
  const graph = buildGraph([
    way(10, [start, end], { oneway: true, maxspeed: '50' }),
    way(11, [start, [144.96, -37.79]], { maxspeed: '50' }),
    way(12, [[144.96, -37.79], [144.98, -37.79], end], { maxspeed: '50' }),
  ]);
  const forward = route(graph, start, end);
  assert.ok(forward);
  assert.ok(forward.distanceM < 2200, 'forward is the direct oneway');
  const backward = route(graph, end, start);
  assert.ok(backward);
  assert.ok(backward.distanceM > 2200, 'backward has to go around the oneway');
});

test('a way is added once even when the fixtures overlap', () => {
  const start: LngLat = [144.96, -37.8];
  const end: LngLat = [144.97, -37.8];
  const single = buildGraph([way(20, [start, end])]);
  const doubled = buildGraph([way(20, [start, end]), way(20, [start, end])]);
  assert.deepEqual([...doubled.keys].sort(), [...single.keys].sort());
  const edges = doubled.adjacency.get(nearestNode(doubled, start) as string) ?? [];
  assert.equal(edges.length, 1);
});

test('projectOntoRoute gives the distance off the route and the distance along it', () => {
  const line: LngLat[] = [[144.96, -37.8], [144.97, -37.8], [144.98, -37.8]];
  const onLine = projectOntoRoute(line, [144.97, -37.8]);
  assert.ok(onLine);
  assert.ok(onLine.offRouteM < 1);
  // Two 0.01 degree steps of longitude at this latitude: about 879 m each, 1.76 km total.
  assert.ok(Math.abs(onLine.alongM - 879) < 25, `about 879 m along the line, got ${onLine.alongM}`);
  const off = projectOntoRoute(line, [144.97, -37.801]);
  assert.ok(off);
  assert.ok(Math.abs(off.offRouteM - 111) < 15, 'about 111 m off the route');
});

test('the real fixtures: the CBD and Victoria route to Mildura and Geelong', () => {
  const mel = fixture('melbourne.geojson').features as RoadFeature[];
  const hw = fixture('victoria-highways.geojson').features as RoadFeature[];
  const towns = fixture('victoria-towns.geojson').features as {
    geometry: { coordinates: LngLat };
    properties: { name: string; place: string };
  }[];
  const graph = buildGraph([...mel, ...hw]);
  const origin: LngLat = [144.969, -37.8165];
  assert.ok(towns.length > 1000, `the place list has ${towns.length} places`);
  assert.ok(towns.some((t) => t.properties.name === 'Werribee' && t.properties.place === 'suburb'));
  assert.ok(towns.some((t) => t.properties.name === 'Melton South' && t.properties.place === 'suburb'));
  assert.ok(towns.some((t) => t.properties.name === 'Queenscliff' && t.properties.place === 'suburb'));
  assert.ok(towns.some((t) => t.properties.place === 'village'));
  const town = (name: string) => {
    const found = towns.find((t) => t.properties.name === name);
    assert.ok(found, `${name} is in the towns fixture`);
    return found.geometry.coordinates;
  };

  const mildura = route(graph, origin, town('Mildura'));
  assert.ok(mildura, 'Mildura is reachable');
  assert.ok(mildura.distanceM > 500_000 && mildura.distanceM < 650_000, `the road distance is ${mildura.distanceM}`);
  assert.ok(mildura.durationS > 4 * 3600, 'the drive is hours, not minutes');
  assert.ok(mildura.freewayM > 0);
  assert.ok(mildura.coordinates.length > 50, 'the route follows the road geometry');
  assert.ok(mildura.speedLimits.length >= 5, `Mildura uses ${mildura.speedLimits.length} speed limits`);
  assert.ok(mildura.speedLimits.some((l) => l.kph >= 100), 'the motorway brings a 100 km/h or higher limit');
  for (let i = 1; i < mildura.speedLimits.length; i++) {
    assert.ok(mildura.speedLimits[i].kph > mildura.speedLimits[i - 1].kph, 'lowest first');
  }
  assert.ok(mildura.speedLimits.every((l) => l.metres >= 50 && l.kph > 0 && l.kph <= 130));

  const geelong = route(graph, origin, town('Geelong'));
  assert.ok(geelong);
  assert.ok(geelong.distanceM > 60_000 && geelong.distanceM < 95_000);
  assert.ok(geelong.distanceM < mildura.distanceM);

  // Melton sits beside the M8. The nearest node to the town is on the opposite carriageway,
  // so the car route must weigh the nearest nodes on both sides instead of passing the exits,
  // driving on to Ballarat and coming back (that was 250 km).
  const melton = route(graph, origin, town('Melton'));
  assert.ok(melton, 'Melton is reachable by car');
  assert.ok(melton.distanceM > 35_000 && melton.distanceM < 60_000, `the road distance is ${melton.distanceM}`);
  assert.ok(melton.durationS < 50 * 60, `the drive takes ${Math.round(melton.durationS / 60)} min`);
  assert.ok(melton.freewayM > 20_000, 'the drive uses the M8');
  const meltonBack = route(graph, town('Melton'), origin);
  assert.ok(meltonBack && meltonBack.distanceM < 60_000, 'the trip back to the city is just as direct');

  // The denser road fixture reaches towns that used to detour on the north or fail to route:
  // Ballarat was 216 km via Daylesford and is now 113 km down the M8.
  const ballarat = route(graph, origin, town('Ballarat'));
  assert.ok(ballarat, 'Ballarat is reachable by car');
  assert.ok(ballarat.distanceM > 100_000 && ballarat.distanceM < 130_000, `Ballarat is about 113 km, got ${ballarat.distanceM}`);
  assert.ok(ballarat.durationS < 95 * 60, `Ballarat takes ${Math.round(ballarat.durationS / 60)} min`);
  assert.ok(ballarat.freewayM > 80_000, 'the drive to Ballarat follows the M8');
  const distances: [string, number, number][] = [
    ['Daylesford', 100_000, 135_000],
    ['Mansfield', 150_000, 210_000],
    ['Corryong', 390_000, 480_000],
    ['Wallan', 35_000, 70_000],
    ['Queenscliff', 90_000, 125_000],
    ['Melton South', 30_000, 60_000],
  ];
  for (const [name, low, high] of distances) {
    const r = route(graph, origin, town(name));
    assert.ok(r, `${name} is reachable by car`);
    assert.ok(r.distanceM > low && r.distanceM < high, `${name} is ${Math.round(r.distanceM / 1000)} km, expected ${low / 1000}-${high / 1000} km`);
  }

  // Every place in the local list has a car route from the city origin. One-pass reachability
  // uses the same start nodes, end nodes and allowed edges as route(), so it proves the same
  // thing as calling route() for all 1,188 places, without a minute of repeated searches.
  const reach = carReachability(graph, origin);
  const unreachable = towns
    .filter((t) => !reach.canReach(t.geometry.coordinates))
    .map((t) => t.properties.name);
  assert.ok(towns.length > 1_000, `the place list has ${towns.length} places`);
  assert.deepEqual(unreachable, [], 'every place in the local list has a car route');
  for (const name of ['Ballarat', 'Melton', 'Mildura', 'Queenscliff']) {
    assert.ok(route(graph, origin, town(name)), `${name} routes by car`);
    assert.ok(reach.canReach(town(name)), `${name} is in the one-pass reachable set`);
  }

  // A CBD street is reachable on the CBD fixture alone.
  const cbd = buildGraph(mel);
  const swanston = mel.find((f) => f.properties.name === 'Swanston Street');
  assert.ok(swanston);
  const mid = swanston.geometry.coordinates[Math.floor(swanston.geometry.coordinates.length / 2)];
  assert.ok(mid);
  const short = route(cbd, origin, mid);
  assert.ok(short);
  assert.ok(short.distanceM > 200 && short.distanceM < 5000);
});
