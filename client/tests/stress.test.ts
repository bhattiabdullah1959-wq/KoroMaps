import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildGraph, MAX_ROUTE_STOPS, route, routeVia, type RoadFeature, type RouteResult,
} from '../src/data/network.ts';
import { buildFastGraph, routeFastVia } from '../src/data/fastgraph.ts';
import { formatDuration, metresBetween, type LngLat } from '../src/data/geo.ts';
import { planFuel, type Car, type FuelFile, type Station } from '../src/data/fuel.ts';
import { planTransit, planTransitVia, toTransitNetwork, type TransitFile } from '../src/data/transit.ts';
import { buildInviteLink, decodeInvite, encodeInvite, type DriveInvite } from '../src/data/invite.ts';

const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`../public/fixtures/${name}`, import.meta.url), 'utf8'));
const ORIGIN: LngLat = [144.969, -37.8165];

function way(osm_id: number, coords: LngLat[], props: Partial<RoadFeature['properties']> = {}): RoadFeature {
  return {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: coords },
    properties: { osm_id, highway: 'residential', class: 'local', oneway: false, ...props },
  };
}

test('multi-stop route keeps the chosen order: synthetic road and compact graph', () => {
  const A: LngLat = [144.94, -37.8];
  const B: LngLat = [144.95, -37.8];
  const C: LngLat = [144.96, -37.8];
  const D: LngLat = [144.97, -37.8];
  const E: LngLat = [144.98, -37.8];
  const graph = buildGraph([
    way(1, [A, B]), way(2, [B, C]), way(3, [C, D]), way(4, [D, E]),
  ]);
  const forward = routeVia(graph, A, [B, D], E);
  const direct = route(graph, A, E);
  const reversed = routeVia(graph, A, [D, B], E);
  assert.ok(forward && direct && reversed);
  assert.ok(Math.abs(forward.distanceM - direct.distanceM) < 1, 'stops on the way add no distance');
  assert.ok(reversed.distanceM > direct.distanceM * 1.5, 'a stop behind the car forces a real backtrack');
  const order = ['A', 'B', 'C', 'D', 'E'];
  const names = new Map<string, string>([[A.join(), 'A'], [B.join(), 'B'], [C.join(), 'C'], [D.join(), 'D'], [E.join(), 'E']]);
  const forwardOrder = forward.coordinates.map((c) => names.get(c.join())).filter(Boolean);
  assert.deepEqual(forwardOrder, order, 'forward stops are visited A, B, C, D, E');
  const reversedOrder = reversed.coordinates.map((c) => names.get(c.join())).filter(Boolean);
  assert.deepEqual(reversedOrder, ['A', 'B', 'C', 'D', 'C', 'B', 'C', 'D', 'E'], 'the reversed route goes through D before B');

  // The compact graph used by bikes and walkers obeys the same ordered route rule.
  const fast = buildFastGraph([
    way(11, [A, B], { offroad: true }), way(12, [B, C]), way(13, [C, D]), way(14, [D, E]),
  ], { twoWay: true });
  const opts = { profile: 'walk' as const, fixedSpeedKph: 5 };
  const fastForward = routeFastVia(fast, A, [B, D], E, opts);
  assert.ok(fastForward);
  assert.ok(Math.abs(fastForward.durationS - (fastForward.distanceM / (5 / 3.6))) < 1);
  const fastReversed = routeFastVia(fast, A, [D, B], E, opts);
  assert.ok(fastReversed && fastReversed.distanceM > fastForward.distanceM * 1.5);
  const fastNames = fastForward.coordinates.map((c) => names.get(c.join())).filter(Boolean);
  assert.deepEqual(fastNames, order, 'walk route follows the stops in order');
});

test('short walk and ride routes follow the path, never a straight off-road shortcut', () => {
  const A: LngLat = [144.9, -37.8];
  const N: LngLat = [144.905, -37.795];
  const C: LngLat = [144.91, -37.8];
  // One path bends through N: about 1.4 km of path versus 880 m straight across.
  const graph = buildGraph([way(1, [A, N, C], { highway: 'path', class: 'local', offroad: true })]);
  const opts = { profile: 'walk' as const, fixedSpeedKph: 5 };
  for (const from of [A, [144.901, -37.8] as LngLat]) {
    const r = route(graph, from, C, opts);
    assert.ok(r, 'a walk route exists');
    assert.ok(r.distanceM > 1300, `walking follows the bent path, got ${Math.round(r.distanceM)} m`);
    assert.ok(r.coordinates.some((c) => c[0] === N[0] && c[1] === N[1]), 'the path bends through N');
  }
  const fast = buildFastGraph([way(1, [A, N, C], { highway: 'path', offroad: true })], { twoWay: true });
  for (const profile of ['walk', 'mtb', 'roadbike'] as const) {
    const r = routeFastVia(fast, A, [], C, { profile, fixedSpeedKph: profile === 'walk' ? 5 : profile === 'mtb' ? 16 : 22 });
    assert.ok(r, `${profile} route exists`);
    assert.ok(r.distanceM > 1300, `${profile} follows the path, got ${Math.round(r.distanceM)} m`);
    assert.ok(r.coordinates.some((c) => c[0] === N[0] && c[1] === N[1]), `${profile} route bends through N`);
  }
});

test('multi-stop car route across Victoria sums each leg and keeps every stop in order', () => {
  const mel = fixture('melbourne.geojson').features as RoadFeature[];
  const hw = fixture('victoria-highways.geojson').features as RoadFeature[];
  const towns = fixture('victoria-towns.geojson').features as {
    geometry: { coordinates: LngLat }; properties: { name: string };
  }[];
  const graph = buildGraph([...mel, ...hw]);
  const town = (name: string): LngLat => {
    const found = towns.find((t) => t.properties.name === name);
    assert.ok(found, `${name} is in the town list`);
    return found.geometry.coordinates;
  };
  const viaNames = ['Geelong', 'Ballarat', 'Bendigo', 'Shepparton', 'Healesville'];
  const via = viaNames.map(town);
  const destination = town('Melton');
  const combined = routeVia(graph, ORIGIN, via, destination);
  assert.ok(combined, 'the multi-stop car route is found');

  const points = [ORIGIN, ...via, destination];
  const parts: RouteResult[] = [];
  for (let i = 1; i < points.length; i++) {
    const part = route(graph, points[i - 1], points[i]);
    assert.ok(part, `leg ${i} to ${viaNames[i - 1] ?? 'Melton'} routes`);
    parts.push(part);
  }
  const sum = (pick: (r: RouteResult) => number) => parts.reduce((total, part) => total + pick(part), 0);
  assert.ok(Math.abs(combined.distanceM - sum((r) => r.distanceM)) < 0.01, 'distance is the sum of each leg');
  assert.ok(Math.abs(combined.durationS - sum((r) => r.durationS)) < 0.01, 'time is the sum of each leg');
  assert.ok(Math.abs(combined.freewayM - sum((r) => r.freewayM)) < 0.01);
  assert.ok(Math.abs(combined.offroadM - sum((r) => r.offroadM)) < 0.01);
  assert.ok(combined.distanceM > 400_000, `the order makes a long loop, got ${Math.round(combined.distanceM / 1000)} km`);
  assert.ok(combined.coordinates.every((c) => Number.isFinite(c[0]) && Number.isFinite(c[1]) && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90));
  const speeds = combined.speedLimits.map((l) => l.kph);
  assert.deepEqual(speeds, [...speeds].sort((a, b) => a - b), 'speed limits stay lowest first');
  assert.equal(new Set(speeds).size, speeds.length, 'each speed limit appears once');
  for (const kph of speeds) {
    const expected = parts.reduce((total, part) => total + (part.speedLimits.find((l) => l.kph === kph)?.metres ?? 0), 0);
    const actual = combined.speedLimits.find((l) => l.kph === kph)?.metres ?? 0;
    assert.ok(Math.abs(actual - expected) < 0.01, `${kph} km/h metres merge across legs`);
  }

  // Every waypoint appears along the route in the chosen order (the approach leg adds
  // the exact town point whenever it is more than 15 m from a road node).
  let cursor = 0;
  for (let i = 0; i < via.length; i++) {
    const stop = via[i];
    let found = -1;
    for (let j = cursor; j < combined.coordinates.length; j++) {
      if (metresBetween(combined.coordinates[j], stop) <= 20) { found = j; break; }
    }
    assert.ok(found >= 0, `stop ${viaNames[i]} appears in the route after the earlier stops`);
    cursor = found + 1;
  }
});

test('the stop limit: 20 ordered stops across Victoria still route and stay finite', () => {
  assert.equal(MAX_ROUTE_STOPS, 20);
  const mel = fixture('melbourne.geojson').features as RoadFeature[];
  const hw = fixture('victoria-highways.geojson').features as RoadFeature[];
  const towns = fixture('victoria-towns.geojson').features as {
    geometry: { coordinates: LngLat }; properties: { name: string };
  }[];
  const graph = buildGraph([...mel, ...hw]);
  const names = [
    'Geelong', 'Ballarat', 'Bendigo', 'Shepparton', 'Wodonga', 'Sale', 'Traralgon', 'Warragul',
    'Leongatha', 'Wonthaggi', 'Cowes', 'Horsham', 'Ararat', 'Stawell', 'Hamilton', 'Portland',
    'Warrnambool', 'Colac', 'Mildura', 'Swan Hill',
  ];
  assert.equal(names.length, MAX_ROUTE_STOPS);
  const via = names.map((name) => {
    const found = towns.find((t) => t.properties.name === name);
    assert.ok(found, `${name} is in the town list`);
    return found.geometry.coordinates;
  });
  const combined = routeVia(graph, ORIGIN, via, ORIGIN);
  assert.ok(combined, 'all 20 stops plus the return home route by car');
  assert.ok(combined.distanceM > 2_500_000, `a 20-stop Victorian loop is over 2,500 km, got ${Math.round(combined.distanceM / 1000)} km`);
  assert.ok(combined.durationS > 20 * 3600, 'the loop is a multi-day drive');
  assert.ok(combined.coordinates.length > 200);
  assert.ok(combined.coordinates.every((c) => Number.isFinite(c[0]) && Number.isFinite(c[1])));
  assert.ok(Number.isFinite(combined.distanceM) && Number.isFinite(combined.durationS));
  assert.ok(combined.speedLimits.every((l) => l.kph > 0 && l.metres > 0 && Number.isFinite(l.metres)));
});

test('zero-length routes are zero, and repeated consecutive stops add nothing', () => {
  const mel = fixture('melbourne.geojson').features as RoadFeature[];
  const hw = fixture('victoria-highways.geojson').features as RoadFeature[];
  const graph = buildGraph([...mel, ...hw]);
  const same = route(graph, ORIGIN, ORIGIN);
  assert.ok(same);
  assert.equal(same.distanceM, 0);
  assert.equal(same.durationS, 0);
  assert.deepEqual(same.coordinates, [ORIGIN]);
  assert.deepEqual(same.speedLimits, []);
  assert.equal(formatDuration(0), '0 min');

  const ballarat = fixture('victoria-towns.geojson').features.find(
    (t: { properties: { name: string } }) => t.properties.name === 'Ballarat',
  ).geometry.coordinates as LngLat;
  const once = route(graph, ORIGIN, ballarat);
  const repeated = routeVia(graph, ORIGIN, [ballarat, ballarat, ballarat], ballarat);
  assert.ok(once && repeated);
  assert.ok(Math.abs(repeated.distanceM - once.distanceM) < 0.01, 'duplicate stops do not add distance');
  assert.ok(Math.abs(repeated.durationS - once.durationS) < 0.01, 'duplicate stops do not add time');
  assert.ok(repeated.coordinates.every((c) => Number.isFinite(c[0]) && Number.isFinite(c[1])));
  for (let i = 1; i < repeated.coordinates.length; i++) {
    assert.notDeepEqual(repeated.coordinates[i], repeated.coordinates[i - 1], 'no duplicate consecutive point');
  }
});

function straightRoute(km: number): RouteResult {
  const metres = km * 1000;
  const perDegree = 111_320 * Math.cos((ORIGIN[1] * Math.PI) / 180);
  const end: LngLat = [ORIGIN[0] + metres / perDegree, ORIGIN[1]];
  return { coordinates: [ORIGIN, end], distanceM: metresBetween(ORIGIN, end), durationS: 0, freewayM: 0, offroadM: 0, speedLimits: [], speedLimitSpans: [], laneSpans: [], roadClassSpans: [] };
}

function stationOn(routeKm: number, alongKm: number, price = 180): Station {
  const r = straightRoute(routeKm);
  const [a, b] = r.coordinates;
  const t = alongKm / routeKm;
  return {
    id: `s-${alongKm}`, name: `Station ${alongKm} km`, brand: 'Test', address: `${alongKm} km Road`,
    lng: a[0] + (b[0] - a[0]) * t, lat: a[1], prices: { P95: price },
  };
}

test('fuel stops: a very small tank on a long drive completes more than 32 fills', () => {
  const car: Car = { id: 'tiny', year: 2015, make: 'Test', model: 'Mini', variant: '', fuel: 'P95', l100: 20, hybrid: false, tankL: 5 };
  const r = straightRoute(900); // 5 L at 20 L/100 km is a 25 km range: about 44 fills are needed.
  const stations = Array.from({ length: 90 }, (_, i) => stationOn(900, (i + 1) * 10));
  const plan = planFuel(r, car, stations, { P95: 'Premium 95' });
  assert.equal(plan.failure, null, plan.failure ?? '');
  assert.equal(plan.needsStop, true);
  assert.ok(plan.stops.length > 32, `expected more than 32 fills, got ${plan.stops.length}`);
  let position = 0;
  let fuel = car.tankL;
  const perMetre = car.l100 / 100 / 1000;
  for (const stop of plan.stops) {
    assert.ok(stop.alongM > position + 100, 'each stop moves forward');
    assert.ok(stop.alongM <= position + fuel / perMetre + 1, 'each stop is within reach of the fuel left');
    assert.ok(stop.fillL > 0 && stop.fillL <= car.tankL + 1e-9);
    fuel = stop.arriveFuelL + stop.fillL;
    position = stop.alongM;
  }
  assert.ok(position >= 870_000, `the last stop is near the end, got ${Math.round(position / 1000)} km`);
  assert.ok(fuel >= (r.distanceM - position) * perMetre - 1e-6, 'the last fill reaches the destination');
  assert.ok(plan.stops.every((s) => Number.isFinite(s.costAud) && s.costAud >= 0));
});

test('fuel stops: no tiny top-up stop at the cheap stations near the start', () => {
  // Ballarat-style drive: 113 km with a 5 L tank at 10 L/100 km (50 km range) and
  // stations at 8.4 km (cheapest), 8.6 km (slightly dearer), 43.9 km and 77.9 km.
  // Since the rule of 28 December 2026 (commit 4c0268a) the plan waits until the fuel
  // left is at the reserve before filling, so the 8.4 and 8.6 km stations are not used.
  const car: Car = { id: 'small', year: 2020, make: 'Test', model: 'Small', variant: '', fuel: 'P95', l100: 10, hybrid: false, tankL: 5 };
  const r = straightRoute(113);
  const stations = [
    stationOn(113, 8.4, 179.3), stationOn(113, 8.6, 179.5),
    stationOn(113, 43.9, 183.9), stationOn(113, 77.9, 198.9),
  ];
  const plan = planFuel(r, car, stations, { P95: 'Premium 95' });
  assert.equal(plan.failure, null, plan.failure ?? '');
  const shown = plan.stops.map((s) => `${Math.round(s.alongM / 1000)} km: ${s.fillL.toFixed(2)} L`).join(', ');
  assert.ok(plan.stops.every((s) => s.fillL >= 0.5), `every stop puts in a real amount: ${shown}`);
  assert.ok(!plan.stops.some((s) => s.station.name === 'Station 8.6 km'), `the 8.6 km station is skipped: ${shown}`);
  assert.deepEqual(plan.stops.map((s) => Math.round(s.alongM / 1000)), [44, 78], shown);
});

test('fuel stops: a gap with no reachable station fails cleanly, never with a partial list', () => {
  const car: Car = { id: 'tiny', year: 2015, make: 'Test', model: 'Mini', variant: '', fuel: 'P95', l100: 20, hybrid: false, tankL: 5 };
  const r = straightRoute(900);
  // Stations exist up to 500 km; the fuel left at the last one cannot cross the next 25 km without one.
  const stations = Array.from({ length: 51 }, (_, i) => stationOn(900, i * 10)).filter((s) => {
    const p = s.name.match(/\d+/)?.[0] ?? '0';
    return Number(p) <= 500;
  });
  const plan = planFuel(r, car, stations, { P95: 'Premium 95' });
  assert.equal(plan.needsStop, true);
  assert.equal(plan.stops.length, 0, 'a failed plan shows no stops');
  assert.ok(plan.failure && plan.failure.includes('within reach of the fuel left'), plan.failure ?? 'no failure text');
});

test('multi-stop route with the real fuel list plans valid stops across the whole drive', () => {
  const mel = fixture('melbourne.geojson').features as RoadFeature[];
  const hw = fixture('victoria-highways.geojson').features as RoadFeature[];
  const towns = fixture('victoria-towns.geojson').features as {
    geometry: { coordinates: LngLat }; properties: { name: string };
  }[];
  const fuel = fixture('fuel-prices.json') as FuelFile;
  const graph = buildGraph([...mel, ...hw]);
  const town = (name: string) => towns.find((t) => t.properties.name === name)!.geometry.coordinates;
  const r = routeVia(graph, ORIGIN, [town('Geelong'), town('Ballarat')], town('Mildura'));
  assert.ok(r, 'Geelong -> Ballarat -> Mildura routes');
  const car: Car = { id: 'small', year: 2018, make: 'Test', model: 'Small', variant: '', fuel: 'P95', l100: 10, hybrid: false, tankL: 35 };
  const plan = planFuel(r, car, fuel.stations, fuel.fuelTypes);
  assert.equal(plan.failure, null, plan.failure ?? '');
  assert.equal(plan.needsStop, true);
  assert.ok(plan.stops.length >= 1, `a 35 L tank needs at least one fill, got ${plan.stops.length}`);
  let last = -1;
  for (const stop of plan.stops) {
    assert.ok(stop.alongM > last, 'stops run forward along the multi-stop route');
    assert.ok(stop.alongM <= r.distanceM);
    assert.ok(stop.station.prices[stop.fuelCode] === stop.price, `stop price is the price of the chosen grade ${stop.fuelCode}`);
    assert.ok(plan.fuelCodes.includes(stop.fuelCode));
    last = stop.alongM;
  }
});

function transitNetwork(opts: {
  stops: [number, number][];
  routes: [string, string, string][];
  patterns: { route: number; stops: [number, number][]; wd?: number[] }[];
}) {
  const file: TransitFile = {
    format: 'michi-transit-1', source: 'test', licence: 'CC-BY-4.0', attribution: 'test feed', sourceUrl: '',
    exported: '20261211', validFrom: '20261209', validTo: '20270314',
    days: { wd: '20261215', sat: '20261219', sun: '20261220' },
    names: ['', ...opts.stops.map((_, i) => `Stop ${i}`)],
    routes: opts.routes.map((r) => [r[0], r[1], r[2], '']),
    stops: opts.stops.map((s, i) => [i + 1, s[1], s[0]]),
    patterns: opts.patterns.map((p) => [p.route, 0, p.stops, p.wd ?? [], [], []]),
  };
  return toTransitNetwork(file);
}

const weekday = (minutes: number) => ({ minutes, dayIndex: 0 as const, ymd: '20261215', weekday: 1 });

test('public transport with stops plans each leg in order and crosses midnight correctly', () => {
  const S0: [number, number] = [144.96, -37.81];
  const S1: [number, number] = [144.98, -37.81];
  const S2: [number, number] = [144.9805, -37.81];
  const S3: [number, number] = [145.02, -37.81];
  const net = transitNetwork({
    stops: [S0, S1, S2, S3],
    routes: [['1', 'Night train', 'train'], ['2', 'Early bus', 'bus']],
    patterns: [
      // Train leaves at 23:50 (1430) and arrives just after midnight (1440).
      { route: 0, stops: [[0, 0], [1, 10]], wd: [1430] },
      // Bus leaves at 00:30 the next local day (30 after midnight).
      { route: 1, stops: [[2, 0], [3, 10]], wd: [30] },
    ],
  });
  const res = planTransitVia(
    net, [144.9603, -37.81], [S1], [145.0197, -37.81], weekday(23 * 60 + 45),
    'Home', 'Your start', ['Station'],
  );
  assert.ok(res.ok, res.ok ? '' : res.error);
  const plan = res.plan;
  assert.equal(plan.rides, 2);
  assert.equal(plan.walkOnly, false);
  assert.equal(plan.startMin, 1425);
  assert.ok(plan.arriveMin > 1440, `the arrival is after midnight, got ${plan.arriveMin}`);
  assert.equal(Math.round(plan.totalS), Math.round((plan.arriveMin - 1425) * 60));
  const rides = plan.legs.filter((l) => l.kind === 'ride');
  assert.equal(rides.length, 2);
  assert.equal(rides[0].kind === 'ride' && rides[0].route.short, '1');
  assert.equal(rides[1].kind === 'ride' && rides[1].route.short, '2');
  assert.ok(rides[0].departMin === 1430 && rides[0].arriveMin === 1440);
  assert.equal(rides[1].departMin, 30, 'the second ride waits for the next day');
  assert.equal(rides[1].arriveMin, 40);
  assert.ok(plan.coordinates.length >= 4);
  assert.ok(plan.coordinates.every((c) => Number.isFinite(c[0]) && Number.isFinite(c[1])));

  // A waypoint with no stop within reach fails and names the stop.
  const failed = planTransitVia(
    net, [144.9603, -37.81], [[146.5, -36.5]], [145.0197, -37.81], weekday(9 * 60),
    'Home', 'Your start', ['Nowhere'],
  );
  assert.equal(failed.ok, false);
  if (!failed.ok) assert.match(failed.error, /Could not plan the stop at Nowhere/);

  // When the last leg (the stop to the destination) has no service, the error names both
  // ends of that leg and does not call the destination a stop.
  const lastLeg = planTransitVia(
    net, [144.9603, -37.81], [S1], [145.1, -37.81], weekday(23 * 60 + 45),
    'Home', 'Your start', ['Station'],
  );
  assert.equal(lastLeg.ok, false);
  if (!lastLeg.ok) {
    assert.match(lastLeg.error, /^Could not plan the trip from Station to Home\. /);
    assert.doesNotMatch(lastLeg.error, /stop at Home/);
  }

  // With no waypoints the helper is exactly the single-trip planner.
  const dayNet = transitNetwork({
    stops: [S0, S1], routes: [['3', 'Day train', 'train']],
    patterns: [{ route: 0, stops: [[0, 0], [1, 10]], wd: [600] }],
  });
  const single = planTransit(dayNet, [144.9603, -37.81], [144.9797, -37.81], weekday(9 * 60), 'Home');
  const viaNone = planTransitVia(dayNet, [144.9603, -37.81], [], [144.9797, -37.81], weekday(9 * 60), 'Home');
  assert.ok(single.ok && viaNone.ok);
  assert.equal(viaNone.plan.arriveMin, single.plan.arriveMin);
  assert.equal(viaNone.plan.rides, single.plan.rides);
});

test('multi-stop invite links carry stops in order and reject malformed stop lists', () => {
  const invite: DriveInvite = {
    name: 'Mildura', kind: 'town', lng: 142.15891, lat: -34.19527, avoidFreeways: false, klass: 'city',
    room: 'k3j9x2m8q1ab',
    stops: [
      { name: 'Geelong', kind: 'town', lng: 144.35982, lat: -38.14932, klass: 'city' },
      { name: '12 Collins Street', kind: 'address', lng: 144.96, lat: -37.81, klass: 'Melbourne 3000' },
      { name: 'Main Yarra Trail', kind: 'trail', lng: 145.02, lat: -37.82, klass: 'cycleway' },
    ],
  };
  const back = decodeInvite(encodeInvite(invite));
  assert.deepEqual(back, invite, 'stops keep their order, kind and class');
  const link = buildInviteLink('https://michi.example/', invite);
  assert.ok(link.length < 1200, `three stops keep the link short, got ${link.length}`);

  const many: DriveInvite = {
    ...invite,
    stops: Array.from({ length: MAX_ROUTE_STOPS }, (_, i) => ({
      name: `Town ${i + 1}`, kind: 'town' as const, lng: 144 + i * 0.05, lat: -37 - i * 0.01,
    })),
  };
  const manyLink = buildInviteLink('https://michi.example/', many);
  assert.equal(decodeInvite(encodeInvite(many))?.stops?.length, MAX_ROUTE_STOPS);
  assert.ok(manyLink.length < 4000, `20 stops stay under 4000 characters, got ${manyLink.length}`);

  const b64 = (payload: unknown[]) => btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const base = [4, 'Mildura', 't', 142.15, -34.19, 0, '', '', ''];
  assert.equal(decodeInvite(b64([...base, 'not an array'])), null);
  assert.equal(decodeInvite(b64([...base, [[...many.stops!, ...many.stops!].map((s) => [s.name, 't', s.lng, s.lat, ''])]])), null);
  assert.equal(decodeInvite(b64([...base, [[['', 't', 144, -37, '']]]])), null, 'empty stop name');
  assert.equal(decodeInvite(b64([...base, [[['X', 'x', 144, -37, '']]]])), null, 'bad stop kind');
  assert.equal(decodeInvite(b64([...base, [[['X', 't', 200, -37, '']]]])), null, 'out-of-range stop longitude');
  assert.equal(decodeInvite(b64([...base, [[['X', 't', 144, -37, 'k'.repeat(25)]]]])), null, 'long stop class');
  assert.equal(decodeInvite(b64([...base, Array.from({ length: MAX_ROUTE_STOPS + 1 }, () => ['X', 't', 144, -37, ''])])), null, 'too many stops');
  assert.equal(decodeInvite(b64([...base, [['X', 't', 144, -37, ''], 'extra']])), null, 'extra stop field');
  assert.equal(decodeInvite(b64([4, 'X', 't', 144, -37, 0, '', '', ''])), null, 'wrong v4 length');
});
