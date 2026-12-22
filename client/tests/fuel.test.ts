import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  carFigureNote, fuelAlertToOpen, fullTankRangeM, isOlderTest, l100IsUser, litresFor, OLDER_TEST_LAST_YEAR, planFuel, stationsOnRoute, type Car, type FuelFile, type Station,
} from '../src/data/fuel.ts';
import { buildGraph, route, type RoadFeature } from '../src/data/network.ts';
import { metresBetween, type LngLat } from '../src/data/geo.ts';

const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`../public/fixtures/${name}`, import.meta.url), 'utf8'));

const car = (over: Partial<Car> = {}): Car => ({
  id: 'test-car', year: 2015, make: 'Test', model: 'Hatch', variant: '', fuel: 'P95', l100: 9, hybrid: false, tankL: 45, ...over,
});

/** A straight route due east from the CBD, with `km` total length. */
function straightRoute(km: number) {
  const start: LngLat = [144.969, -37.8165];
  const metres = km * 1000;
  const perDegree = 111_320 * Math.cos((start[1] * Math.PI) / 180);
  const end: LngLat = [start[0] + metres / perDegree, start[1]];
  const coordinates: LngLat[] = [start, end];
  return { coordinates, distanceM: metresBetween(start, end), durationS: 0, freewayM: 0, speedLimits: [] };
}

function stationOn(routeKm: number, alongKm: number, price: number, fuel: Record<string, number> = { P95: price }): Station {
  const r = straightRoute(routeKm);
  const [a, b] = r.coordinates;
  const t = alongKm / routeKm;
  return {
    id: `s-${alongKm}-${price}`,
    name: `Station ${alongKm} km`,
    brand: 'Test',
    address: `${alongKm} km Road`,
    lng: a[0] + (b[0] - a[0]) * t,
    lat: a[1] + (b[1] - a[1]) * t,
    prices: fuel,
  };
}

test('cars up to 2003 use the older test label and 2004 and newer do not', () => {
  assert.equal(OLDER_TEST_LAST_YEAR, 2003);
  assert.equal(isOlderTest(1990), true);
  assert.equal(isOlderTest(2003), true);
  assert.equal(isOlderTest(2004), false);
  assert.equal(isOlderTest(2026), false);
});

test('a car figure is marked older test, your figure, or neither', () => {
  assert.equal(carFigureNote({ year: 2003, l100: 10.2 }), ' (older test)');
  assert.equal(carFigureNote({ year: 2004, l100: 8 }), '');
  assert.equal(carFigureNote({ year: 2003, l100: 10.2, officialL100: 10.2 }), ' (older test)');
  assert.equal(carFigureNote({ year: 2003, l100: 12, officialL100: 10.2 }), ' (your figure)');
  assert.equal(carFigureNote({ year: 2006, l100: 9.5, officialL100: 8 }), ' (your figure)');
  assert.equal(carFigureNote({ year: 2020, l100: 6.5, custom: true }), ' (your figure)');
  assert.equal(l100IsUser({ l100: 8, officialL100: 8.04 }), false);
  assert.equal(l100IsUser({ l100: 8.1, officialL100: 8 }), true);
});

test('a full tank goes tank / (L/100 km) * 100 km', () => {
  assert.equal(fullTankRangeM(car({ tankL: 50, l100: 8 })), 625_000);
  assert.equal(litresFor(250_000, 8), 20);
  assert.equal(fullTankRangeM(car({ tankL: 0 })), 0);
});

test('a trip inside one tank needs no stop', () => {
  const r = straightRoute(200);
  const plan = planFuel(r, car(), [stationOn(200, 100, 190)]);
  assert.equal(plan.needsStop, false);
  assert.equal(plan.stops.length, 0);
  assert.equal(plan.failure, null);
  assert.ok(Math.abs(plan.tripFuelL - 18) < 0.05);
  assert.ok(plan.tripCostAud !== null && Math.abs(plan.tripCostAud - 34.2) < 0.05);
});

test('a trip beyond the range picks the cheapest reachable station selling the car fuel', () => {
  const r = straightRoute(600); // 45 L at 9 L/100 km = 500 km on a full tank
  const stations = [
    stationOn(600, 100, 200),
    stationOn(600, 250, 180),
    stationOn(600, 400, 220),
    stationOn(600, 550, 150), // cheapest, but 550 km is beyond the 500 km range
    stationOn(600, 120, 120, { DSL: 120 }), // cheap diesel; the car takes P95
  ];
  const plan = planFuel(r, car(), stations, { P95: 'Premium 95' });
  assert.equal(plan.needsStop, true);
  assert.equal(plan.failure, null);
  assert.equal(plan.stops.length, 1);
  const stop = plan.stops[0];
  assert.equal(stop.station.name, 'Station 250 km');
  assert.equal(stop.price, 180);
  assert.ok(stop.fillL > 0 && stop.fillL <= 45);
  // It arrives at the stop with 45 - 250 * 0.09 = 22.5 L and buys up to the full 45 L to finish.
  assert.ok(Math.abs(stop.arriveFuelL - 22.5) < 0.5);
  assert.ok(Math.abs(stop.fillL - 22.5) < 0.5);
  assert.ok(Math.abs(stop.costAud - 40.5) < 1);
  // The cheapest station on the route is reported for the cost estimate, even though it is out of reach.
  assert.equal(plan.cheapest?.station.name, 'Station 550 km');
});

test('long drives chain stops and never pick a station beyond the fuel left', () => {
  const r = straightRoute(900); // range 500 km at 45 L / 9 L/100 km
  const stations = [
    stationOn(900, 150, 190),
    stationOn(900, 300, 170),
    stationOn(900, 450, 180),
    stationOn(900, 600, 160),
    stationOn(900, 750, 175),
  ];
  const plan = planFuel(r, car(), stations);
  assert.equal(plan.needsStop, true);
  assert.equal(plan.failure, null);
  assert.ok(plan.stops.length >= 1);
  let position = 0;
  let fuel = 45;
  for (const stop of plan.stops) {
    const reach = position + (fuel / 9) * 100 * 1000;
    assert.ok(stop.alongM <= reach + 200, `stop at ${stop.alongM} m is inside the reach ${reach} m`);
    assert.ok(stop.station.prices.P95 === stop.price);
    fuel = stop.arriveFuelL + stop.fillL;
    position = stop.alongM;
  }
  assert.ok(fuel >= ((900_000 - position) / 1000) * 0.09 - 0.2, 'the plan reaches the destination');
});

test('it does not top up a few litres early when one later station can finish the drive', () => {
  const r = straightRoute(600); // range 500 km
  const plan = planFuel(r, car(), [
    stationOn(600, 50, 150), // cheapest and reachable, but a full tank here cannot finish (550 km left)
    stationOn(600, 250, 180), // one fill here finishes (350 km left)
  ]);
  assert.equal(plan.failure, null);
  assert.equal(plan.stops.length, 1);
  assert.equal(plan.stops[0].station.name, 'Station 250 km');
});

test('no published price near the route means no stop is invented', () => {
  const r = straightRoute(600);
  const plan = planFuel(r, car(), [stationOn(600, 100, 120, { DSL: 120 }), stationOn(600, 200, 0)]);
  assert.equal(plan.needsStop, true);
  assert.equal(plan.stops.length, 0);
  assert.ok(plan.failure && plan.failure.includes('Premium 95'));
  assert.equal(plan.cheapest, null);
  assert.equal(plan.tripCostAud, null);
});

test('stations beyond reach produce a failure, not a stop at an unreachable pump', () => {
  const r = straightRoute(600);
  // The only station selling P95 is at 560 km, past the 500 km range.
  const plan = planFuel(r, car(), [stationOn(600, 560, 150)]);
  assert.equal(plan.needsStop, true);
  assert.equal(plan.stops.length, 0);
  assert.ok(plan.failure && plan.failure.includes('within reach of the fuel left'));
});

test('stationsOnRoute keeps stations within the off-route limit and sorts them by distance along', () => {
  const r = straightRoute(20);
  const near = stationOn(20, 10, 190);
  const far = { ...stationOn(20, 15, 190), lat: -37.85 }; // about 3.7 km off the line
  const list = stationsOnRoute(r, [far, near], 'P95');
  assert.equal(list.length, 1);
  assert.equal(list[0].station.name, 'Station 10 km');
  assert.ok(list[0].offRouteM < 5);
  assert.ok(Math.abs(list[0].alongM - 10_000) < 200);
});

test('the real fixtures: Mildura on 45 L needs a real Victorian P95 stop', () => {
  const mel = fixture('melbourne.geojson').features as RoadFeature[];
  const hw = fixture('victoria-highways.geojson').features as RoadFeature[];
  const fuel = fixture('fuel-prices.json') as FuelFile;
  const towns = fixture('victoria-towns.geojson').features as { geometry: { coordinates: LngLat }; properties: { name: string } }[];
  const graph = buildGraph([...mel, ...hw]);
  const mildura = towns.find((t) => t.properties.name === 'Mildura');
  assert.ok(mildura);
  const r = route(graph, [144.969, -37.8165], mildura.geometry.coordinates);
  assert.ok(r);
  const plan = planFuel(r, car(), fuel.stations, fuel.fuelTypes);
  assert.equal(plan.needsStop, true);
  assert.equal(plan.failure, null);
  assert.ok(plan.stops.length >= 1);
  for (const stop of plan.stops) {
    assert.equal(typeof stop.station.prices.P95, 'number');
    assert.ok(stop.station.lat < -33.9 && stop.station.lat > -39.3, 'the stop is a Victorian station');
    assert.ok(plan.rangeM > 400_000);
  }
  assert.ok(fuel.stations.every((s) => s.prices && Object.keys(s.prices).length > 0));
});

test('an answered fuel popup does not come back after a reconnect', () => {
  const key = 'town-ballarat|143.86,-37.56|f|car-1|5';
  assert.deepEqual(fuelAlertToOpen(null, key), { alertedKey: key, open: true }, 'first time: open');
  assert.deepEqual(fuelAlertToOpen(key, key), { alertedKey: key, open: false }, 'already shown: stay closed');
  assert.deepEqual(fuelAlertToOpen(key, null), { alertedKey: key, open: false }, 'car hidden for a moment while the account check runs: closed, key kept');
  assert.deepEqual(fuelAlertToOpen(key, key), { alertedKey: key, open: false }, 'key back after reconnect: still closed');
  assert.deepEqual(fuelAlertToOpen(key, ''), { alertedKey: key, open: false }, 'an empty key is no key');
  const newCar = 'town-ballarat|143.86,-37.56|f|car-2|60';
  assert.deepEqual(fuelAlertToOpen(key, newCar), { alertedKey: newCar, open: true }, 'a different car opens it again');
  assert.deepEqual(fuelAlertToOpen(null, null), { alertedKey: null, open: false }, 'no plan: closed');
});
