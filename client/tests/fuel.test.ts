import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  acceptedFuelCodes, carFigureNote, effectiveL100, fuelAlertToOpen, fuelRequirement, fullTankRangeM, isLateNightArrival, isOlderTest, l100IsUser, litresFor, loadPct, nextFuelStopAhead, OLDER_TEST_LAST_YEAR, planFuel, RESERVE_FRACTION, stationsOnRoute, type Car, type FuelFile, type FuelStop, type Station,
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
  return { coordinates, distanceM: metresBetween(start, end), durationS: 0, freewayM: 0, speedLimits: [], speedLimitSpans: [], laneSpans: [], roadClassSpans: [] };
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
  // It arrives at the stop with 45 - 250 * 0.09 = 22.5 L, so it buys only the 15.75 L the
  // rest of the drive needs (31.5 L) plus the 6.75 L reserve, less the 22.5 L still in the tank.
  assert.ok(Math.abs(stop.arriveFuelL - 22.5) < 0.5);
  assert.ok(Math.abs(stop.fillL - 15.75) < 0.5);
  assert.ok(Math.abs(stop.costAud - 28.35) < 1);
  // One fill finishes the drive and the car arrives with the reserve, not more.
  assert.ok(Math.abs(stop.arriveFuelL + stop.fillL - (350 * 0.09 + 6.75)) < 0.05);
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

test('a drive beyond one tank waits until the reserve to refuel, not at every cheap station early on', () => {
  const r = straightRoute(900); // range 500 km, safe range 425 km
  const stations = [
    stationOn(900, 50, 150), // cheapest, but only 50 km along
    stationOn(900, 100, 160),
    stationOn(900, 150, 170),
    stationOn(900, 300, 180),
    stationOn(900, 450, 190), // first station at the reserve: 45 - 450 * 0.09 = 4.5 L left
    stationOn(900, 600, 160), // fills to finish after the stop at 450 km
    stationOn(900, 750, 175),
  ];
  const plan = planFuel(r, car(), stations);
  assert.equal(plan.failure, null);
  assert.deepEqual(plan.stops.map((s) => s.station.name), ['Station 450 km', 'Station 600 km']);
});

test('with only early stations in reach it fills at the furthest one, not the cheapest', () => {
  const r = straightRoute(900); // range 500 km, safe range 425 km
  const stations = [
    stationOn(900, 100, 150), // cheap, but early
    stationOn(900, 300, 180), // furthest reachable station, before the reserve
    stationOn(900, 650, 170),
    stationOn(900, 750, 160),
  ];
  const plan = planFuel(r, car(), stations);
  assert.equal(plan.failure, null);
  assert.deepEqual(plan.stops.map((s) => s.station.name), ['Station 300 km', 'Station 750 km']);
});

test('a region with no price list says so and never invents stops or gaps', () => {
  const note = 'Fuel prices in Koro Maps cover Victoria only, so fuel stops cannot be planned for drives in New South Wales.';
  const stations = [stationOn(900, 100, 150), stationOn(900, 300, 160)];
  const shortRoute = straightRoute(300);
  const short = planFuel(shortRoute, car(), stations, null, 2000, null, note);
  assert.equal(short.needsStop, false);
  assert.equal(short.failure, null);
  assert.equal(short.cheapest, null);
  assert.equal(short.stationCount, 0);
  assert.equal(short.gaps.length, 0);
  assert.ok(Math.abs((short.arriveFuelL ?? 0) - (45 - (shortRoute.distanceM / 1000) * 0.09)) < 1e-6, 'fuel left on arrival is still worked out');
  const long = planFuel(straightRoute(900), car(), stations, null, 2000, null, note);
  assert.equal(long.needsStop, true);
  assert.equal(long.failure, note);
  assert.equal(long.stops.length, 0);
  assert.equal(long.cheapest, null);
  assert.equal(long.gaps.length, 0);
  assert.equal(long.noReturn, null);
  assert.equal(long.stationCount, 0);
});

test('no published price near the route means no stop is invented', () => {
  const r = straightRoute(600);
  const plan = planFuel(r, car(), [stationOn(600, 100, 120, { DSL: 120 }), stationOn(600, 200, 0)]);
  assert.equal(plan.needsStop, true);
  assert.equal(plan.stops.length, 0);
  assert.ok(plan.failure && plan.failure.includes('95 or 98 petrol'));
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

test('a minimum octane locks petrol cars to higher grades only', () => {
  assert.deepEqual(acceptedFuelCodes({ fuel: 'U91' }), ['U91', 'E10', 'P95', 'P98']);
  assert.deepEqual(acceptedFuelCodes({ fuel: 'P95' }), ['P95', 'P98']);
  assert.deepEqual(acceptedFuelCodes({ fuel: 'P98' }), ['P98']);
  assert.deepEqual(acceptedFuelCodes({ fuel: 'U91', minOctane: 98 }), ['P98']);
  assert.deepEqual(acceptedFuelCodes({ fuel: 'U91', minOctane: 95 }), ['P95', 'P98']);
  assert.deepEqual(acceptedFuelCodes({ fuel: 'DSL' }), ['DSL', 'PDSL']);
  assert.deepEqual(acceptedFuelCodes({ fuel: 'DSL', premiumDiesel: true }), ['PDSL']);
  assert.equal(fuelRequirement({ fuel: 'P98' }), 'Premium 98');

  // The route is 300 km; the car (45 L at 9 L/100 km) needs a stop. A 98-only car must skip
  // the cheap stations that sell only 91/E10 and 95, and stop at the P98 station.
  const r = straightRoute(300); // needs one stop: 300 km * 0.09 = 27 L < 45? No: covered, so use 600 km
  const r600 = straightRoute(600);
  const stations = [
    stationOn(600, 100, 150, { U91: 150, E10: 148 }), // cheap, no 98
    stationOn(600, 200, 170, { P95: 170 }), // mid, only 95
    stationOn(600, 300, 205, { P98: 205 }), // the only P98 station
    stationOn(600, 420, 199, { P98: 199 }),
  ];
  const p98 = planFuel(r600, car({ fuel: 'U91', minOctane: 98 }), stations);
  assert.equal(p98.failure, null);
  assert.deepEqual(p98.fuelCodes, ['P98']);
  assert.equal(p98.fuelLabel, 'Premium 98');
  assert.ok(p98.stops.length >= 1);
  for (const stop of p98.stops) assert.equal(stop.fuelCode, 'P98');
  assert.equal(p98.cheapest?.station.name, 'Station 420 km');
  // The same car without the lock can use the cheap 91/E10 station first.
  const open = planFuel(r600, car({ fuel: 'U91' }), stations);
  assert.equal(open.failure, null);
  assert.ok(open.stops.length >= 1);
  assert.ok(open.stops[0].fuelCode === 'E10' || open.stops[0].fuelCode === 'U91' || open.stops[0].fuelCode === 'P95');
  void r;
});

test('a premium-diesel car only plans stops at PDSL pumps', () => {
  const r = straightRoute(600);
  const stations = [
    stationOn(600, 150, 160, { DSL: 160 }),
    stationOn(600, 300, 190, { DSL: 180, PDSL: 190 }),
  ];
  const plan = planFuel(r, car({ fuel: 'DSL', premiumDiesel: true }), stations);
  assert.equal(plan.failure, null);
  assert.equal(plan.fuelLabel, 'Premium diesel');
  assert.ok(plan.stops.length >= 1);
  for (const s of plan.stops) {
    assert.equal(s.fuelCode, 'PDSL');
    assert.equal(s.station.name, 'Station 300 km');
  }
});

test('chosen brands limit the stations the plan may use', () => {
  const r = straightRoute(600);
  const stations = [
    { ...stationOn(600, 150, 150), brand: 'Ampol' },
    { ...stationOn(600, 300, 190), brand: 'BP' },
  ];
  const bpOnly = planFuel(r, car({ brands: ['BP'] }), stations);
  assert.equal(bpOnly.failure, null);
  assert.equal(bpOnly.stationCount, 1);
  assert.ok(bpOnly.stops.length >= 1);
  assert.ok(bpOnly.stops.every((s) => s.station.brand === 'BP'));
  assert.equal(bpOnly.cheapest?.station.name, 'Station 300 km');
  // With only Ampol stations allowed, the plan fails and says why rather than picking BP.
  const none = planFuel(r, car({ brands: ['Ampol', 'Shell'] }), [stations[1]]);
  assert.equal(none.needsStop, true);
  assert.equal(none.stops.length, 0);
  assert.ok(none.failure && none.failure.includes('Ampol, Shell'));
});

test('roof load and towing raise fuel use and shorten the range', () => {
  const base = car({ l100: 10, tankL: 60 }); // 600 km range
  assert.equal(loadPct(base), 0);
  assert.equal(effectiveL100(base), 10);
  assert.equal(fullTankRangeM(base), 600_000);
  const camper = car({ l100: 10, tankL: 60, load: 'camper' }); // +25% -> 12.5 L/100 km
  assert.equal(loadPct(camper), 25);
  assert.ok(Math.abs(effectiveL100(camper) - 12.5) < 1e-9);
  assert.equal(fullTankRangeM(camper), 480_000);
  const r = straightRoute(300);
  const plan = planFuel(r, camper, [stationOn(300, 100, 190)]);
  // 300 km at 12.5 L/100 km uses 37.5 L, not 30 L.
  assert.ok(Math.abs(plan.tripFuelL - 37.5) < 0.1);
  const heavy = planFuel(straightRoute(500), camper, []); // 500 km > 480 km range
  assert.equal(heavy.needsStop, true);
  assert.equal(heavy.failure !== null, true);
});

test('a reserve of 15% of the tank is kept and short arrivals are flagged', () => {
  assert.equal(RESERVE_FRACTION, 0.15);
  // 480 km at 9 L/100 km uses 43.2 L of a 45 L tank: covered, but 1.8 L left is below the 6.75 L reserve.
  const tight = planFuel(straightRoute(480), car(), [stationOn(480, 100, 190)]);
  assert.equal(tight.needsStop, false);
  assert.ok(Math.abs((tight.arriveFuelL ?? 0) - (45 - tight.tripFuelL)) < 1e-6);
  assert.ok(Math.abs((tight.arriveFuelL ?? 0) - 1.8) < 0.1);
  assert.ok(Math.abs(tight.reserveL - 6.75) < 0.01);
  assert.equal(tight.belowReserve, true);
  assert.ok(Math.abs(tight.safeRangeM - 425_000) < 1000, `safe range ${tight.safeRangeM}`);
  // 400 km leaves 9 L: above the reserve.
  const easy = planFuel(straightRoute(400), car(), [stationOn(400, 100, 190)]);
  assert.equal(easy.needsStop, false);
  assert.equal(easy.belowReserve, false);
  // A planned stop buys only what the rest of the drive needs on top of the fuel left, so
  // the 600 km drive arrives with the 6.75 L reserve, not with fuel carried from the stop.
  const planned = planFuel(straightRoute(600), car(), [stationOn(600, 250, 180)]);
  assert.equal(planned.failure, null);
  assert.equal(planned.belowReserve, false);
  assert.ok(Math.abs((planned.arriveFuelL ?? 0) - planned.reserveL) < 0.05, `arrive ${planned.arriveFuelL}`);
  assert.ok((planned.arriveFuelL ?? 0) >= planned.reserveL - 0.05);
});

test('point of no return: gaps longer than the safe range are flagged', () => {
  // 800 km with stations at 100 km and 600 km: the 500 km stretch between them is longer
  // than the 425 km safe range (45 L tank, 9 L/100 km, 15% reserve).
  const r = straightRoute(800);
  const plan = planFuel(r, car(), [stationOn(800, 100, 180), stationOn(800, 600, 185)]);
  assert.equal(plan.gaps.length, 1);
  const gap = plan.gaps[0];
  assert.equal(gap.from, 'Station 100 km');
  assert.equal(gap.to, 'Station 600 km');
  assert.ok(Math.abs(gap.lengthM - 500_000) < 1000);
  assert.equal(plan.noReturn?.nextName, 'Station 600 km');
  assert.equal(plan.noReturn?.nextAtM, gap.toM);
  assert.ok(Math.abs((plan.noReturn?.atM ?? 0) - gap.fromM - plan.safeRangeM) < 1, `at ${plan.noReturn?.atM}`);
  // A 700 km drive with stations at 150, 300 and 500 km has no gap over 425 km.
  const fine = planFuel(straightRoute(700), car(), [stationOn(700, 150, 180), stationOn(700, 300, 180), stationOn(700, 500, 180)]);
  assert.equal(fine.gaps.length, 0);
  assert.equal(fine.noReturn, null);
  // No station at all: the whole drive is one gap from the start to the finish.
  const empty = planFuel(straightRoute(600), car(), []);
  assert.equal(empty.gaps.length, 1);
  assert.equal(empty.gaps[0].from, 'the start');
  assert.equal(empty.gaps[0].to, 'the finish');
  assert.ok(Math.abs((empty.noReturn?.atM ?? 0) - empty.safeRangeM) < 1);
});

test('a station closed when the drive arrives is left out of the stops and listed as closed', () => {
  // 600 km drive, 6 hours: leave Monday 10:00; 300 km is reached at 13:00, 450 km at 14:30.
  const r = { ...straightRoute(600), durationS: 6 * 3600 };
  const cheap = stationOn(600, 300, 150);
  const late = stationOn(600, 450, 190);
  const hours = { departMs: new Date(2026, 11, 28, 10, 0).getTime(), stationHours: new Map([
    [cheap.id, 'Mo-Fr 06:00-12:00'], // shut at 13:00
    [late.id, 'Mo-Su 06:00-22:00'], // open at 14:30
  ]) };
  const plan = planFuel(r, car(), [cheap, late], null, 2000, hours);
  assert.equal(plan.failure, null);
  assert.equal(plan.stops.length, 1);
  assert.equal(plan.stops[0].station.id, late.id, 'the open station is used');
  assert.equal(plan.stops[0].open, true);
  assert.equal(plan.stops[0].arriveMs, hours.departMs + 4.5 * 3600 * 1000, 'arrival time is proportional to the distance along the drive');
  assert.deepEqual(plan.closed.map((c) => c.station.id), [cheap.id]);
  assert.equal(plan.closed[0].open, false);
  assert.equal(plan.cheapest?.station.id, late.id, 'a closed station is not called the cheapest');
  // Without hours the cheaper station at 300 km is the stop, and nothing is marked closed.
  const blind = planFuel(r, car(), [cheap, late]);
  assert.equal(blind.stops[0].station.id, cheap.id);
  assert.equal(blind.closed.length, 0);
  assert.equal(blind.stops[0].open, null);
  // When every station is closed at arrival the plan says so and stops empty.
  const allClosed = planFuel(r, car(), [cheap], null, 2000, hours);
  assert.equal(allClosed.stops.length, 0);
  assert.match(allClosed.failure ?? '', /closed when you arrive/);
  assert.equal(allClosed.closed.length, 1);
});

test('untagged stations reached between 22:00 and 06:00 are listed as late-night stops', () => {
  const at = (hour: number, minute = 0) => new Date(2026, 11, 28, hour, minute).getTime();
  assert.equal(isLateNightArrival(at(22)), true, '22:00 is late night');
  assert.equal(isLateNightArrival(at(23)), true);
  assert.equal(isLateNightArrival(at(0)), true, 'midnight is late night');
  assert.equal(isLateNightArrival(at(5, 30)), true);
  assert.equal(isLateNightArrival(at(6)), false, '06:00 is daytime');
  assert.equal(isLateNightArrival(at(14)), false);
  assert.equal(isLateNightArrival(null), false, 'no arrival time means no late-night claim');

  // 600 km drive, 6 hours: the station at 300 km is reached 3 hours after departure.
  const r = { ...straightRoute(600), durationS: 6 * 3600 };
  const untagged = stationOn(600, 300, 150);
  const late = (departMs: number, station = untagged) => planFuel(r, car(), [station], null, 2000, {
    departMs,
    stationHours: new Map<string, string>(),
  });

  const at23 = late(at(20));
  assert.equal(at23.failure, null);
  assert.deepEqual(at23.lateUntagged.map((s) => s.station.id), [untagged.id]);
  assert.equal(at23.stops[0].station.id, untagged.id, 'an untagged late-night stop is still planned');
  assert.equal(at23.stops[0].open, null);
  assert.equal(at23.stops[0].arriveMs, at(23));

  const at0530 = late(at(2, 30));
  assert.deepEqual(at0530.lateUntagged.map((s) => s.station.id), [untagged.id]);

  assert.deepEqual(late(at(8)).lateUntagged, [], '14:00 is daytime');
  assert.deepEqual(late(at(3)).lateUntagged, [], '06:00 is the end of the window');

  const taggedOpen = planFuel(r, car(), [untagged], null, 2000, {
    departMs: at(20),
    stationHours: new Map([[untagged.id, 'Mo-Su 00:00-23:59']]),
  });
  assert.equal(taggedOpen.stops[0].open, true);
  assert.deepEqual(taggedOpen.lateUntagged, [], 'a station tagged open is not untagged');
  const taggedClosed = planFuel(r, car(), [untagged], null, 2000, {
    departMs: at(20),
    stationHours: new Map([[untagged.id, 'Mo-Su 06:00-22:00']]),
  });
  assert.equal(taggedClosed.stops.length, 0);
  assert.equal(taggedClosed.closed.length, 1);
  assert.deepEqual(taggedClosed.lateUntagged, [], 'a station tagged closed is not untagged');
});

test('guidance names the next planned fuel stop ahead and skips stops already passed', () => {
  const stop = (id: string, alongM: number): FuelStop => ({
    station: { id, name: `Station ${id}`, brand: 'Test', address: 'Road', lng: 144.9, lat: -37.8, prices: { P95: 200 } },
    price: 200, fuelCode: 'P95', offRouteM: 120, alongM, open: null, arriveMs: null, arriveFuelL: 10, fillL: 30, costAud: 60,
  });
  const stops = [stop('a', 50_000), stop('b', 120_000), stop('c', 200_000)];
  const first = nextFuelStopAhead(stops, 0);
  assert.deepEqual([first?.number, first?.stop.station.id, first?.aheadM], [1, 'a', 50_000]);
  const second = nextFuelStopAhead(stops, 60_000);
  assert.deepEqual([second?.number, second?.stop.station.id, second?.aheadM], [2, 'b', 60_000]);
  assert.equal(nextFuelStopAhead(stops, 120_000)?.stop.station.id, 'c', 'a stop the car is at is no longer ahead');
  assert.equal(nextFuelStopAhead(stops, 200_000), null, 'no stop left after the last one');
  assert.equal(nextFuelStopAhead([], 0), null);
});
