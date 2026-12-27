import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildGraph, buildGraphChunked, carReachability, nearestNode, parseTurnLanes, projectOntoRoute, route, routeVia, type RoadFeature, type RoadProps,
} from '../src/data/network.ts';
import { formatSpeedLimits, metresBetween, type LngLat } from '../src/data/geo.ts';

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

test('a route reports the road group of every stretch in order, and combined routes move them along', () => {
  const a: LngLat = [144.96, -37.8];
  const b: LngLat = [144.96, -37.79];
  const c: LngLat = [144.99, -37.79];
  const d: LngLat = [144.99, -37.78];
  const graph = buildGraph([
    way(40, [a, b], { highway: 'residential', class: 'residential' }),
    way(41, [b, c], { highway: 'primary', class: 'primary' }),
    way(42, [c, d], { highway: 'tertiary', class: 'tertiary' }),
  ]);
  const r = route(graph, a, d);
  assert.ok(r);
  assert.deepEqual(r.roadClassSpans.map((s) => s.roadClass), ['minor', 'main', 'collector']);
  const total = r.roadClassSpans[r.roadClassSpans.length - 1].toM;
  assert.ok(Math.abs(total - r.distanceM) < 1, `spans cover the whole route: ${total} vs ${r.distanceM}`);
  for (let i = 0; i < r.roadClassSpans.length; i++) {
    assert.equal(r.roadClassSpans[i].fromM, i === 0 ? 0 : r.roadClassSpans[i - 1].toM, 'each span starts where the last one ends');
  }
  const leg = route(graph, c, d);
  assert.ok(leg);
  const joined = routeVia(graph, a, [c], d, {});
  assert.ok(joined);
  const legStart = joined.roadClassSpans.find((s) => s.roadClass === 'collector');
  const legSpan = leg.roadClassSpans[0];
  assert.ok(legStart && legSpan);
  assert.ok(Math.abs(legStart.toM - legSpan.toM - legStart.fromM + legSpan.fromM) < 1, 'the last leg keeps its own length');
  assert.ok(joined.roadClassSpans.length <= 4, 'neighbouring spans of the same group are merged');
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

test('a suburban destination is reached along residential streets, not a straight hop from the main road', () => {
  const start: LngLat = [144.965, -37.8];
  const junction: LngLat = [144.97, -37.8];
  const corner: LngLat = [144.97, -37.795];
  const home: LngLat = [144.98, -37.795];
  const same = (a: LngLat, b: LngLat) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;
  // The main road runs along the south edge of the block. One residential street leaves it
  // at the junction, runs north to the corner and then east along the block to the house.
  const main = way(40, [start, junction, [145.0, -37.8]], { highway: 'primary', class: 'primary', maxspeed: '60' });
  const street = way(41, [junction, corner, home], { highway: 'residential', class: 'residential' });

  const withStreets = route(buildGraph([main, street]), start, home);
  assert.ok(withStreets, 'the destination routes when residential streets are in the graph');
  assert.ok(withStreets.coordinates.some((c) => same(c, corner)), 'the car turns at the residential corner');
  assert.ok(same(withStreets.coordinates[withStreets.coordinates.length - 1], home), 'it ends at the house');
  // About 440 m along the main road, 555 m up the street and 880 m along it: about 1.9 km.
  assert.ok(withStreets.distanceM > 1700 && withStreets.distanceM < 2100, `follows the streets, got ${Math.round(withStreets.distanceM)} m`);
  assert.deepEqual(withStreets.speedLimits.map((l) => l.kph), [50, 60], 'the residential street uses the 50 km/h default');

  // Without the residential street the same trip jumps straight across the block from the
  // main road at the junction: the old behaviour that made the last stretch a straight line.
  const hop = route(buildGraph([main]), start, home);
  assert.ok(hop, 'the main-road-only graph still reaches the point by its straight approach');
  assert.ok(!hop.coordinates.some((c) => same(c, corner)), 'no residential corner without the street');
  const lastOnRoad = hop.coordinates[hop.coordinates.length - 2];
  assert.ok(lastOnRoad && same(lastOnRoad, junction), 'the hop starts at the junction on the main road');
  // The straight hop from the junction to the house is about 1.04 km across the block.
  assert.ok(hop.distanceM > 1400, `the straight approach is long, got ${Math.round(hop.distanceM)} m`);
  assert.ok(hop.distanceM < withStreets.distanceM, 'driving the streets is a shorter road distance than the diagonal hop in this block');
});

test('a one-way residential street is followed one way and driven around the other way', () => {
  const a: LngLat = [144.96, -37.8];
  const b: LngLat = [144.97, -37.8];
  const up1: LngLat = [144.96, -37.79];
  const up2: LngLat = [144.97, -37.79];
  const graph = buildGraph([
    way(50, [a, b], { highway: 'residential', class: 'residential', oneway: true }),
    way(51, [a, up1], { highway: 'residential', class: 'residential' }),
    way(52, [up1, up2], { highway: 'residential', class: 'residential' }),
    way(53, [up2, b], { highway: 'residential', class: 'residential' }),
  ]);
  const forward = route(graph, a, b);
  assert.ok(forward);
  assert.ok(forward.distanceM < 1000, `forward is the direct one-way street, got ${Math.round(forward.distanceM)} m`);
  const backward = route(graph, b, a);
  assert.ok(backward);
  assert.ok(backward.distanceM > 2800, `backward must go around the block, got ${Math.round(backward.distanceM)} m`);
  assert.deepEqual([...new Set([...(forward.speedLimits ?? []), ...(backward.speedLimits ?? [])].map((l) => l.kph))], [50], 'every residential street runs at the 50 km/h default');
});

test('prefer back roads keeps the car on the residential street instead of weaving onto the motorway', () => {
  const a: LngLat = [144.96, -37.8];
  const b: LngLat = [144.99, -37.8];
  const m1: LngLat = [144.96, -37.797];
  const m2: LngLat = [144.99, -37.797];
  // Residential direct: about 2.64 km at 50 km/h, roughly 190 s. Motorway detour: 333 m of
  // primary at 50 each end plus 2.64 km at 100, about 143 s, so it wins without the penalty.
  // With the back-roads penalty (x4 on motorway time) the motorway detour is slower and the
  // residential street is taken.
  const graph = buildGraph([
    way(60, [a, b], { highway: 'residential', class: 'residential' }),
    way(61, [a, m1], { highway: 'primary', class: 'primary', maxspeed: '50' }),
    way(62, [m1, m2], { highway: 'motorway', class: 'motorway', oneway: true, maxspeed: '100' }),
    way(63, [m2, b], { highway: 'primary', class: 'primary', maxspeed: '50' }),
  ]);
  const fastest = route(graph, a, b);
  const back = route(graph, a, b, { freewayPenalty: 4 });
  assert.ok(fastest && back);
  assert.ok(fastest.freewayM > 1000, 'the fastest route takes the motorway');
  assert.equal(back.freewayM, 0, 'the back-roads route avoids the motorway');
  assert.ok(back.distanceM > 2500 && back.distanceM < 2800, `the back road is the residential street, got ${Math.round(back.distanceM)} m`);
  assert.deepEqual(back.speedLimits.map((l) => l.kph), [50]);
  assert.equal(back.coordinates.length, 2, 'the back road runs straight from a to b with no detour');
});

test('a residential street with no highway tag still gets the 50 km/h default, and a signed limit wins', () => {
  const p: LngLat = [144.96, -37.8];
  const q: LngLat = [144.97, -37.8];
  const byClass = route(buildGraph([way(70, [p, q], { highway: undefined, class: 'residential' })]), p, q);
  assert.ok(byClass);
  assert.deepEqual(byClass.speedLimits.map((l) => l.kph), [50], 'class residential defaults to 50 km/h');
  const signed = route(buildGraph([way(71, [p, q], { highway: 'residential', class: 'residential', maxspeed: '40' })]), p, q);
  assert.ok(signed);
  assert.deepEqual(signed.speedLimits.map((l) => l.kph), [40], 'a signed 40 km/h limit is kept over the default');
});

test('the route keeps posted speed-limit stretches for guidance and leaves unsigned roads out', () => {
  const p: LngLat = [144.96, -37.8];
  const q: LngLat = [144.965, -37.8];
  const r: LngLat = [144.97, -37.8];
  const pq = metresBetween(p, q);
  const qr = metresBetween(q, r);
  // Signed 40 km/h from p to q, signed 60 km/h from q to r.
  const both = buildGraph([
    way(72, [p, q], { highway: 'residential', class: 'residential', maxspeed: '40' }),
    way(73, [q, r], { highway: 'residential', class: 'residential', maxspeed: '60' }),
  ]);
  const res = route(both, p, r);
  assert.ok(res);
  assert.deepEqual(res.speedLimitSpans.map((s) => s.kph), [40, 60], 'one stretch per signed road, in route order');
  assert.ok(Math.abs(res.speedLimitSpans[0].fromM) < 3, `the first stretch starts at the start, got ${res.speedLimitSpans[0].fromM}`);
  assert.ok(Math.abs(res.speedLimitSpans[0].toM - pq) < 3, `the 40 km/h stretch ends at q, got ${res.speedLimitSpans[0].toM} vs ${pq}`);
  assert.ok(Math.abs(res.speedLimitSpans[1].fromM - pq) < 3, 'the 60 km/h stretch starts at q');
  assert.ok(Math.abs(res.speedLimitSpans[1].toM - (pq + qr)) < 3, 'the 60 km/h stretch ends at the destination');
  // A multi-stop route moves the second leg's stretches along by the first leg's distance.
  const via = routeVia(both, p, [q], r);
  assert.ok(via);
  assert.deepEqual(via.speedLimitSpans.map((s) => s.kph), [40, 60]);
  assert.ok(Math.abs(via.speedLimitSpans[1].fromM - pq) < 6, 'the second leg starts where the first ended');
  // An unsigned road (class default only) adds no stretch: guidance shows nothing there.
  const mixedGraph = buildGraph([
    way(74, [p, q], { highway: 'residential', class: 'residential', maxspeed: '40' }),
    way(75, [q, r], { highway: 'residential', class: 'residential' }),
  ]);
  const mixed = route(mixedGraph, p, r);
  assert.ok(mixed);
  assert.deepEqual(mixed.speedLimits.map((l) => l.kph), [40, 50], 'the drive summary still lists both limits');
  assert.equal(mixed.speedLimitSpans.length, 1, 'only the tagged maxspeed road gets a stretch');
  assert.equal(mixed.speedLimitSpans[0].kph, 40);
});

test('prefer main roads keeps to the arterial when a local street is a little faster', () => {
  const a: LngLat = [144.96, -37.8];
  const b: LngLat = [144.96, -37.79];
  const m1: LngLat = [144.961, -37.8];
  const m2: LngLat = [144.961, -37.79];
  // Local street straight up: about 1.11 km at 50 km/h, roughly 80 s. Main-road detour:
  // two 88 m links plus the same 1.11 km on primary roads at 50 km/h, roughly 93 s.
  // Fastest takes the local street. Prefer main roads charges the local street x2, so the
  // main-road detour wins, and the time it reports is the real time, not the weighted one.
  const graph = buildGraph([
    way(80, [a, b], { highway: 'residential', class: 'residential', maxspeed: '50' }),
    way(81, [a, m1], { highway: 'primary', class: 'primary', maxspeed: '50' }),
    way(82, [m1, m2], { highway: 'primary', class: 'primary', maxspeed: '50' }),
    way(83, [m2, b], { highway: 'primary', class: 'primary', maxspeed: '50' }),
  ]);
  const fastest = route(graph, a, b);
  const main = route(graph, a, b, { preferMain: true });
  assert.ok(fastest && main);
  assert.equal(fastest.coordinates.length, 2, 'the fastest route is the straight local street');
  assert.ok(main.coordinates.length > 2, 'the main-road route goes out to the arterial and back');
  assert.ok(main.distanceM > fastest.distanceM + 100, 'the main-road route is longer in metres');
  const pace = 50 / 3.6;
  assert.ok(Math.abs(main.durationS - main.distanceM / pace) < 1, 'the reported time is real time, not the weighted cost');
  assert.ok(Math.abs(fastest.durationS - fastest.distanceM / pace) < 1);
  assert.deepEqual(main.speedLimits.map((l) => l.kph), [50], 'every road on the main-road route runs at 50 km/h');
});

test('the scenic option picks a twisty road over a straight one', () => {
  const a: LngLat = [144.96, -37.8];
  const b: LngLat = [144.99, -37.8];
  // Straight primary road at 100 km/h.
  const straight = way(200, [a, b], { highway: 'primary', class: 'primary', maxspeed: '100' });
  // Twisting 60 km/h road between the same points: eight short zig-zag legs.
  const zig: LngLat[] = [a];
  for (let i = 1; i < 8; i++) zig.push([144.96 + 0.00375 * i, -37.8 + (i % 2 === 1 ? 0.0025 : -0.0025)]);
  zig.push(b);
  const twisty = way(201, zig, { highway: 'secondary', class: 'secondary', maxspeed: '60' });
  const graph = buildGraph([straight, twisty]);
  const fastest = route(graph, a, b);
  const scenic = route(graph, a, b, { scenic: true });
  assert.ok(fastest && scenic);
  assert.ok(fastest.durationS < scenic.durationS, 'the straight road is faster in real time');
  assert.deepEqual(fastest.speedLimits.map((l) => l.kph), [100], 'fastest takes the straight road');
  assert.deepEqual(scenic.speedLimits.map((l) => l.kph), [60], 'scenic takes the twisting road');
  // A motorway on the straight line is avoided even more: freeway penalty plus the scenic penalty.
  const freeway = way(202, [a, b], { highway: 'motorway', class: 'motorway', oneway: true, maxspeed: '100' });
  const g2 = buildGraph([freeway, twisty]);
  const withPenalty = route(g2, a, b, { freewayPenalty: 4, scenic: true });
  assert.ok(withPenalty && withPenalty.freewayM === 0, 'scenic leaves the motorway out when a twisting road exists');
});

test('the scenic option adds a bonus for a climbing road when heights are known', () => {
  const a: LngLat = [144.96, -37.8];
  const b: LngLat = [144.99, -37.8];
  const zig = (dy: number): LngLat[] => {
    const out: LngLat[] = [a];
    for (let i = 1; i < 8; i++) out.push([144.96 + 0.00375 * i, -37.8 + (i % 2 === 1 ? dy : -dy)]);
    out.push(b);
    return out;
  };
  // Road A bends ±0.0008 degrees, road B bends ±0.0012 degrees. B wins on bends alone.
  const roadA = way(300, zig(0.0008), { highway: 'secondary', class: 'secondary', maxspeed: '60' });
  const roadB = way(301, zig(0.0012), { highway: 'secondary', class: 'secondary', maxspeed: '60' });
  const graph = buildGraph([roadA, roadB]);
  const flat = route(graph, a, b, { scenic: true });
  assert.ok(flat);
  const usesB = flat.coordinates.some((c) => Math.abs(c[1] - (-37.8 + 0.0012)) < 5e-5);
  assert.ok(usesB, 'without heights the road with more bends wins');
  // Now give road A's high points a height of 300 m: A climbs and gets the scenic climbing bonus.
  const heights = (lng: number, lat: number): number | null => {
    void lng;
    return Math.abs(lat - (-37.8 + 0.0008)) < 5e-5 ? 300 : 0;
  };
  const hill = route(graph, a, b, { scenic: true, elevation: heights });
  assert.ok(hill);
  const usesA = hill.coordinates.some((c) => Math.abs(c[1] - (-37.8 + 0.0008)) < 5e-5);
  assert.ok(usesA, 'with heights the climbing road wins');
  // A null height is ignored: the route falls back to bends and the flat result stands.
  const unknown = route(graph, a, b, { scenic: true, elevation: () => null });
  assert.ok(unknown);
  assert.ok(unknown.coordinates.some((c) => Math.abs(c[1] - (-37.8 + 0.0012)) < 5e-5));
});

test('the chunked graph build gives the same graph and routes as the single-step build', async () => {
  const mel = fixture('melbourne.geojson').features as RoadFeature[];
  const one = buildGraph(mel, { twoWay: true });
  const chunked = await buildGraphChunked(mel, { twoWay: true }, 40);
  assert.equal(chunked.keys.length, one.keys.length);
  assert.equal(chunked.adjacency.size, one.adjacency.size);
  const from: LngLat = [144.9631, -37.8136];
  const to: LngLat = [144.969, -37.8165];
  const a = route(one, from, to);
  const b = route(chunked, from, to);
  assert.ok(a && b);
  assert.equal(b.distanceM, a.distanceM);
  assert.equal(b.durationS, a.durationS);
  assert.equal(b.coordinates.length, a.coordinates.length);
});

test('turn lanes come from OpenStreetMap turn:lanes, left to right, only where tagged', () => {
  const p: LngLat = [144.96, -37.8];
  const q: LngLat = [144.965, -37.8];
  const r: LngLat = [144.97, -37.8];
  const pq = metresBetween(p, q);
  // A three-lane road east: left lane turns left, middle goes straight, right lane goes straight or right.
  const graph = buildGraph([
    way(90, [p, q], { highway: 'primary', class: 'primary', turnLanes: 'left|through|through;right' }),
    way(91, [q, r], { highway: 'primary', class: 'primary' }),
  ]);
  const lanes = route(graph, p, r);
  assert.ok(lanes);
  assert.equal(lanes.laneSpans.length, 1, 'only the tagged road has lanes; the untagged road after it does not');
  assert.deepEqual(lanes.laneSpans[0].lanes, [['left'], ['through'], ['through', 'right']]);
  assert.ok(Math.abs(lanes.laneSpans[0].fromM) < 3 && Math.abs(lanes.laneSpans[0].toM - pq) < 3, `the lanes cover the tagged road up to its end, got ${lanes.laneSpans[0].fromM} to ${lanes.laneSpans[0].toM} vs ${pq}`);
  // A road split over two edges with the same tag is one span.
  const mid: LngLat = [144.9625, -37.8];
  const split = buildGraph([way(92, [p, mid, q], { highway: 'primary', class: 'primary', turnLanes: 'left|right' })]);
  const one = route(split, p, q);
  assert.ok(one);
  assert.equal(one.laneSpans.length, 1, 'neighbouring edges of one road make one span');
  assert.ok(Math.abs(one.laneSpans[0].toM - one.distanceM) < 3);
  // A route with no turn:lanes anywhere reports no lane spans.
  const plain = route(buildGraph([way(93, [p, q])]), p, q);
  assert.ok(plain);
  assert.deepEqual(plain.laneSpans, []);
});

test('turn lanes follow the direction of travel and ignore unknown words', () => {
  const p: LngLat = [144.96, -37.8];
  const m: LngLat = [144.965, -37.8];
  const q: LngLat = [144.97, -37.8];
  // Two-way road: forward lanes are turn:lanes, reverse lanes are turn:lanes:backward.
  const both = buildGraph([
    way(94, [p, q], { highway: 'primary', class: 'primary', turnLanes: 'left|through', turnLanesBackward: 'through|right', maxspeed: '50' }),
  ]);
  const fwd = route(both, p, q);
  assert.ok(fwd);
  assert.deepEqual(fwd.laneSpans.map((s) => s.lanes), [[['left'], ['through']]]);
  const back = route(both, q, p);
  assert.ok(back);
  assert.deepEqual(back.laneSpans.map((s) => s.lanes), [[['through'], ['right']]]);
  // A oneway=-1 road keeps its travel lanes on the backward side; the car driving that way sees them.
  const reversed = buildGraph([
    way(95, [p, q], { highway: 'primary', class: 'primary', oneway: true, reversed: true, turnLanesBackward: 'left;through|right' }),
  ]);
  const rev = route(reversed, q, p);
  assert.ok(rev);
  assert.deepEqual(rev.laneSpans.map((s) => s.lanes), [[['left', 'through'], ['right']]]);
  assert.equal(route(reversed, p, q), null, 'a one-way road has no car route the other way');
  // Unknown words are dropped; an empty or none lane stays a plain lane.
  assert.deepEqual(parseTurnLanes('left|none|banana;through;right'), [['left'], [], ['through', 'right']]);
  assert.equal(parseTurnLanes('through'), null, 'one lane is not a strip');
  assert.equal(parseTurnLanes('banana|sauce'), null, 'no known turn word: no strip');
  assert.equal(parseTurnLanes(null), null);
  assert.equal(parseTurnLanes('left|right|left|right|left|right|left|right|left'), null, 'more than eight lanes is not a strip');
  // A multi-stop route moves the second leg's lanes along by the first leg's distance.
  const pm = metresBetween(p, m);
  const legs = buildGraph([
    way(96, [p, m], { highway: 'primary', class: 'primary', turnLanes: 'left|right' }),
    way(97, [m, q], { highway: 'primary', class: 'primary', turnLanes: 'through|through' }),
  ]);
  const via = routeVia(legs, p, [m], q);
  assert.ok(via);
  assert.deepEqual(via.laneSpans.map((s) => s.lanes), [[['left'], ['right']], [['through'], ['through']]]);
  assert.ok(Math.abs(via.laneSpans[1].fromM - pm) < 6, 'the second leg starts where the first ended');
});
