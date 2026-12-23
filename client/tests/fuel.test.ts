import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  batteryRangeM, carFigureNote, CHARGE_RESERVE_SHARE, CHARGE_TO_SHARE, DEFAULT_ELECTRICITY_CENTS, EV_FUEL, fuelAlertToOpen,
  fullTankRangeM, isElectricCar, isOlderTest, isPlugInHybrid, l100IsUser, litresFor, loadElectricityPriceCents, OLDER_TEST_LAST_YEAR,
  planCharging, planFuel, pointAlongRoute, stationsOnRoute, type Car, type FuelFile, type Station,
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

const evCar = (over: Partial<Car> = {}): Car => ({
  id: 'ev-test', year: 2024, make: 'Testia', model: 'Volt', variant: '', fuel: EV_FUEL, l100: 15, hybrid: false, tankL: 60, energy: 'electric', ...over,
});

const phevCar = (over: Partial<Car> = {}): Car => ({
  id: 'phev-test', year: 2024, make: 'Testia', model: 'Plug', variant: '', fuel: 'U91', l100: 6, hybrid: true, tankL: 40,
  energy: 'phev', kwh100: 15, batteryKwh: 12, ...over,
});

test('an electric car measures range in kWh and battery size, not litres', () => {
  const ev = evCar();
  assert.equal(isElectricCar(ev), true);
  assert.equal(isPlugInHybrid(ev), false);
  assert.equal(batteryRangeM(ev), 400_000, '60 kWh / 15 kWh per 100 km = 400 km');
  assert.equal(fullTankRangeM(ev), 400_000);
  assert.equal(fullTankRangeM(evCar({ tankL: 0 })), 0);
  assert.equal(loadElectricityPriceCents(), DEFAULT_ELECTRICITY_CENTS, '30 c/kWh when the driver has not set one');
});

test('a trip inside one charge plans no stop and costs electricity at the driver price', () => {
  const ev = evCar();
  const r = straightRoute(300); // 0.9 * 400 km = 360 km reachable on one charge
  const charge = planCharging(r, ev, 30);
  assert.equal(charge.needsStop, false);
  assert.equal(charge.stops.length, 0);
  assert.equal(charge.failure, null);
  assert.ok(Math.abs(charge.tripKwh - 45) < 0.2);

  const plan = planFuel(r, ev, []); // no stations: an EV does not need any
  assert.equal(plan.needsStop, false);
  assert.equal(plan.fuelCode, EV_FUEL);
  assert.equal(plan.fuelLabel, 'Electric');
  assert.equal(plan.cheapest, null);
  assert.equal(plan.stationCount, 0);
  assert.ok(plan.tripCostAud !== null && Math.abs(plan.tripCostAud - 13.5) < 0.1, '45 kWh at 30 c/kWh = $13.50');
});

test('a trip beyond one charge adds estimated stops on the route line, with no invented charger name', () => {
  const ev = evCar();
  const r = straightRoute(600);
  const charge = planCharging(r, ev, 30);
  assert.equal(charge.needsStop, true);
  assert.equal(charge.failure, null);
  assert.equal(charge.stops.length, 1, '360 km on the first charge, then 240 km left is inside the 280 km leg');
  const stop = charge.stops[0];
  assert.equal(stop.station.name, 'Charge stop 1 (estimated)');
  assert.ok(stop.station.name.includes('estimated'), 'a stop must never read as a real charger');
  assert.ok(Math.abs(stop.alongM - (1 - CHARGE_RESERVE_SHARE) * 400_000) < 200);
  assert.ok(Math.abs(stop.fillL - (CHARGE_TO_SHARE - CHARGE_RESERVE_SHARE) * 60) < 0.001, 'charges 10% to 80% = 42 kWh');
  assert.ok(Math.abs(stop.arriveFuelL - CHARGE_RESERVE_SHARE * 60) < 0.001, 'arrives with the 10% reserve');
  assert.ok(Math.abs(stop.costAud - 12.6) < 0.001, '42 kWh at 30 c/kWh = $12.60');
  const [a, b] = r.coordinates;
  assert.ok(stop.station.lng > a[0] && stop.station.lng < b[0], 'the stop sits on the route, not at an invented place');
  assert.ok(Math.abs(stop.station.lat - a[1]) < 1e-6);

  // The same plan comes back through planFuel for the drive sheet and the map pins.
  const plan = planFuel(r, ev, [stationOn(600, 100, 150)]);
  assert.equal(plan.needsStop, true);
  assert.equal(plan.failure, null);
  assert.equal(plan.stops.length, 1);
  assert.equal(plan.stops[0].station.name, 'Charge stop 1 (estimated)');
  assert.equal(plan.chargePriceCents, DEFAULT_ELECTRICITY_CENTS);
});

test('a long electric drive chains charge stops and stays inside each leg', () => {
  const r = straightRoute(1200);
  const charge = planCharging(r, evCar(), 45);
  assert.equal(charge.failure, null);
  assert.deepEqual(charge.stops.map((s) => Math.round(s.alongM / 1000)), [360, 640, 920]);
  let position = 0;
  let share = 1;
  for (const stop of charge.stops) {
    assert.ok(stop.alongM - position <= (share - CHARGE_RESERVE_SHARE) * 400_000 + 200, 'the leg is inside the usable range');
    assert.ok(Math.abs(stop.costAud - (stop.fillL * 45) / 100) < 1e-9);
    position = stop.alongM;
    share = CHARGE_TO_SHARE;
  }
  assert.ok(1200_000 - position <= (share - CHARGE_RESERVE_SHARE) * 400_000 + 200, 'the last leg reaches the destination');
});

test('an electric car with no usable range fails plainly instead of inventing stops', () => {
  const r = straightRoute(100);
  const charge = planCharging(r, evCar({ l100: 0 }), 30);
  assert.equal(charge.needsStop, true);
  assert.equal(charge.stops.length, 0);
  assert.ok(charge.failure && charge.failure.includes('full charge'));
  const plan = planFuel(r, evCar({ tankL: 0 }), []);
  assert.equal(plan.stops.length, 0);
  assert.ok(plan.failure);
});

test('a plug-in hybrid uses its battery range first and then plans fuel as usual', () => {
  const phev = phevCar();
  assert.equal(isElectricCar(phev), false);
  assert.equal(isPlugInHybrid(phev), true);
  // 12 kWh / 15 kWh per 100 km = 80 km electric, then 40 L / 6 L per 100 km = 666.7 km on fuel.
  assert.ok(Math.abs(batteryRangeM(phev) - 80_000) < 1);
  assert.ok(Math.abs(fullTankRangeM(phev) - (80_000 + (40 / 6) * 100 * 1000)) < 1);

  const short = straightRoute(200);
  const shortPlan = planFuel(short, phev, []);
  assert.equal(shortPlan.needsStop, false);
  assert.equal(shortPlan.failure, null);
  assert.equal(shortPlan.electricRangeM, 80_000);
  assert.ok(Math.abs((shortPlan.electricKwh ?? 0) - 12) < 0.01, 'the 80 km electric leg uses the 12 kWh battery');
  assert.ok(Math.abs(shortPlan.tripFuelL - 7.2) < 0.05, 'the remaining 120 km uses 7.2 L');

  const long = straightRoute(900); // electric 80 km + 666.7 km on fuel = 746.7 km < 900 km
  const stations = [stationOn(900, 600, 180, { U91: 180 }), stationOn(900, 500, 170, { U91: 170 })];
  const longPlan = planFuel(long, phev, stations);
  assert.equal(longPlan.needsStop, true);
  assert.equal(longPlan.failure, null);
  assert.ok(longPlan.stops.length >= 1);
  assert.ok(
    Math.abs(longPlan.tripFuelL - litresFor(long.distanceM - 80_000, 6)) < 0.01,
    'fuel is counted for the drive after the electric leg',
  );
  for (const stop of longPlan.stops) {
    assert.ok(stop.alongM > 80_000, 'no fuel stop inside the electric leg');
  }
});

test('a point along the route is interpolated on the right segment', () => {
  const line: LngLat[] = [[144.96, -37.81], [144.97, -37.81], [144.97, -37.82]];
  const first = pointAlongRoute(line, 0);
  assert.deepEqual(first, line[0]);
  const quarter = pointAlongRoute(line, 400); // the first segment is about 880 m long here
  assert.ok(quarter && quarter[0] > line[0][0] && quarter[0] < line[1][0] && Math.abs(quarter[1] - (-37.81)) < 1e-9);
  assert.deepEqual(pointAlongRoute(line, 1e9), line[line.length - 1], 'past the end clamps to the destination');
  assert.equal(pointAlongRoute([], 10), null);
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
