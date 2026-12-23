import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  fold, isCarSearch, isElectricVehicle, isPlugInVehicle, searchVehicles, vehicleTitle, type Vehicle, type VehicleFile,
} from '../src/data/cars.ts';
import { isDestinationSearch, placeKindLabel, rankDestinations, toStreets, type Town, type TrailHead } from '../src/data/streets.ts';

const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`../public/fixtures/${name}`, import.meta.url), 'utf8'));

const catalogue = fixture('vehicles.json') as VehicleFile;

test('the car catalogue has real Australian models and fuel figures', () => {
  assert.ok(catalogue.vehicles.length > 22_000);
  assert.ok(catalogue.licence.includes('CC BY'));
  assert.ok(catalogue.vehicles.every((v) => v.l100 > 0 && v.year >= 1990 && v.year <= 2026));
  assert.ok(catalogue.vehicles.every((v) => ['U91', 'P95', 'P98', 'DSL', 'LPG', 'EV'].includes(v.fuel)));
  assert.ok(catalogue.vehicles.some((v) => v.make === 'Toyota' && v.model.toLowerCase().includes('hilux')));
  assert.ok(catalogue.vehicles.some((v) => v.make === 'Ford' && v.model.toLowerCase().includes('falcon')));
  // The guide does not carry tank capacity; the garage asks the driver.
  assert.ok(!('tankL' in catalogue.vehicles[0]));
  // Every car has its own id. Cars from 1990 to 2003 come from the older Fuel
  // Consumption Guide database; 2004 to 2026 come from the Green Vehicle Guide API.
  assert.equal(new Set(catalogue.vehicles.map((v) => v.id)).size, catalogue.vehicles.length);
  const older = catalogue.vehicles.filter((v) => v.year <= 2003);
  assert.ok(older.length > 8_000);
  assert.ok(older.every((v) => /^fcg-\d+$/.test(v.id)));
  assert.ok(catalogue.vehicles.filter((v) => v.year >= 2004).every((v) => /^\d+$/.test(v.id)));
  assert.ok(older.some((v) => v.make === 'Holden' && v.year === 1990 && v.model.includes('VN Commodore')));
  assert.ok(older.some((v) => v.fuel === 'LPG') && older.some((v) => v.fuel === 'DSL'));
  // 1990 Holden VN Commodore Berlina wagon: 12 L/100 km city, 8 highway.
  // Older combined figure = 55% city + 45% highway = 10.2 L/100 km.
  const vn = older.find((v) => v.id === 'fcg-1475');
  assert.ok(vn);
  assert.equal(vn.l100, 10.2);
  assert.equal(vehicleTitle(vn), '1990 Holden VN Commodore Berlina Man. Wagon 4dr');
  // 1998 Toyota Hilux with no highway figure uses its published city figure.
  const hilux = older.find((v) => v.id === 'fcg-5809');
  assert.ok(hilux && hilux.year === 1998 && hilux.l100 === 10.5);
});

test('search finds a model by make, model, year or trim', () => {
  const hilux = searchVehicles(catalogue.vehicles, 'hilux');
  assert.ok(hilux.length > 0);
  assert.ok(hilux.every((v) => fold(`${v.make} ${v.model}`).includes('hilux')));
  assert.ok(hilux[0].year >= hilux[hilux.length - 1].year, 'newest first among equal matches');

  const specific = searchVehicles(catalogue.vehicles, '2015 corolla');
  assert.ok(specific.length > 0);
  assert.ok(specific.every((v) => v.year === 2015 && fold(`${v.make} ${v.model}`).includes('corolla')));

  assert.equal(searchVehicles(catalogue.vehicles, 'x').length, 0, 'one letter is not a search');
  // Two typed characters that fold to fewer than two letters are not a search either.
  for (const q of ['a-', '!!', '🚗🚗', 'e-', ' - ']) {
    assert.equal(isCarSearch(q), false, `"${q}" should not count as a search`);
    assert.equal(searchVehicles(catalogue.vehicles, q).length, 0);
  }
  assert.equal(isCarSearch('is-'), true);
  assert.equal(isCarSearch('2015 corolla'), true);
  assert.equal(searchVehicles(catalogue.vehicles, 'zzzznotacar').length, 0);
  assert.ok(searchVehicles(catalogue.vehicles, 'toyota').length <= 30);
  assert.ok(vehicleTitle(hilux[0]).includes('Toyota'));
});

test('garage search finds cars by fuel type as well as make, model and year', () => {
  const diesel = searchVehicles(catalogue.vehicles, 'diesel');
  assert.equal(diesel.length, 30);
  assert.ok(diesel.every((v) => v.fuel === 'DSL'));
  const dieselCar = catalogue.vehicles.find(
    (v) => v.fuel === 'DSL' && !fold(`${v.year} ${v.make} ${v.model} ${v.variant}`).includes('diesel'),
  );
  assert.ok(dieselCar, 'some diesel cars do not have Diesel in their name');
  const foundDiesel = searchVehicles(catalogue.vehicles, `${dieselCar.year} ${dieselCar.make} ${dieselCar.model} diesel`, 500);
  assert.ok(foundDiesel.some((v) => v.id === dieselCar.id), 'a diesel car without Diesel in its name is found by fuel');

  const hybrid = searchVehicles(catalogue.vehicles, 'hybrid');
  assert.ok(hybrid.some((v) => v.hybrid), 'hybrids are found');
  const hybridCar = catalogue.vehicles.find(
    (v) => v.hybrid && !fold(`${v.year} ${v.make} ${v.model} ${v.variant}`).includes('hybrid'),
  );
  assert.ok(hybridCar, 'some hybrids do not have Hybrid in their name');
  const foundHybrid = searchVehicles(catalogue.vehicles, `${hybridCar.year} ${hybridCar.make} ${hybridCar.model} hybrid`, 500);
  assert.ok(foundHybrid.some((v) => v.id === hybridCar.id));

  const petrol = searchVehicles(catalogue.vehicles, 'petrol');
  assert.equal(petrol.length, 30);
  assert.ok(petrol.every((v) => ['U91', 'P95', 'P98'].includes(v.fuel)));
  const lpg = searchVehicles(catalogue.vehicles, 'lpg');
  assert.ok(lpg.length > 0 && lpg.every((v) => v.fuel === 'LPG'));
  const unleaded = searchVehicles(catalogue.vehicles, 'unleaded');
  assert.ok(unleaded.length > 0 && unleaded.every((v) => v.fuel === 'U91'));
});

test('garage search finds 1990s and 2000s cars by year and model', () => {
  const falcon95 = searchVehicles(catalogue.vehicles, '1995 falcon');
  assert.ok(falcon95.length > 0);
  assert.ok(falcon95.every((v) => v.year === 1995 && fold(`${v.make} ${v.model}`).includes('falcon')));
  assert.ok(falcon95.some((v) => v.id.startsWith('fcg-')));

  const commodore90 = searchVehicles(catalogue.vehicles, '1990 vn commodore berlina', 50);
  assert.ok(commodore90.length > 0);
  assert.ok(commodore90.every((v) => v.year === 1990 && v.model.toLowerCase().includes('commodore')));
  assert.ok(commodore90.some((v) => v.id === 'fcg-1475'));

  const hilux98 = searchVehicles(catalogue.vehicles, 'hilux 1998');
  assert.ok(hilux98.length > 0);
  assert.ok(hilux98.every((v) => v.year === 1998 && v.model.toLowerCase().includes('hilux')));

  const lpg03 = searchVehicles(catalogue.vehicles, '2003 falcon lpg');
  assert.ok(lpg03.length > 0);
  assert.ok(lpg03.every((v) => v.year === 2003 && v.fuel === 'LPG'));

  // The older source has no 1991 model year rows; such a search finds nothing.
  assert.equal(searchVehicles(catalogue.vehicles, '1991 falcon').length, 0);
});

// The committed fixture was built before electric and plug-in cars were kept, so the
// catalogue tests above only see the liquid-fuel rows. These records match what
// scripts/fetch-vehicles.py now writes for an EV and a plug-in hybrid.
const ev: Vehicle = {
  id: 'ev-1', year: 2024, make: 'Testia', model: 'Volt', variant: 'Long Range',
  fuel: 'EV', l100: 15.0, hybrid: false, energy: 'electric', electricRangeKm: 450,
};
const phev: Vehicle = {
  id: 'phev-1', year: 2024, make: 'Testia', model: 'Hybrid', variant: 'Plug-in',
  fuel: 'U91', l100: 5.5, hybrid: true, energy: 'phev', kwh100: 17.0, batteryKwh: 12.0, electricRangeKm: 70,
};
const hybrid: Vehicle = { id: 'h-1', year: 2022, make: 'Testia', model: 'Prius', variant: 'Hybrid', fuel: 'U91', l100: 4.2, hybrid: true };
const petrol: Vehicle = { id: 'p-1', year: 2020, make: 'Testia', model: 'Sedan', variant: '', fuel: 'U91', l100: 8.0, hybrid: false };

function searchFleet(query: string, limit = 30): Vehicle[] {
  return searchVehicles([ev, phev, hybrid, petrol], query, limit);
}

test('electric and plug-in cars are found by electric, EV, plug-in and PHEV', () => {
  assert.equal(isElectricVehicle(ev), true);
  assert.equal(isElectricVehicle(phev), false);
  assert.equal(isPlugInVehicle(phev), true);
  assert.equal(isPlugInVehicle(hybrid), false);

  const electric = searchFleet('electric');
  assert.ok(electric.some((v) => v.id === 'ev-1'), 'an EV is found by "electric"');
  assert.ok(electric.some((v) => v.id === 'phev-1'), 'a plug-in hybrid is found by "electric"');
  assert.ok(!electric.some((v) => v.id === 'p-1'), 'a petrol car is not an electric match');

  assert.deepEqual(searchFleet('ev').map((v) => v.id).includes('ev-1'), true, 'an EV is found by "ev"');
  const plugin = searchFleet('plug-in');
  assert.deepEqual(plugin.map((v) => v.id), ['phev-1'], 'plug-in finds the plug-in hybrid');
  assert.deepEqual(searchFleet('phev').map((v) => v.id), ['phev-1'], 'phev finds the plug-in hybrid');
  const hybrids = searchFleet('hybrid');
  assert.ok(hybrids.some((v) => v.id === 'h-1'), 'an ordinary hybrid is still found');
  assert.ok(hybrids.some((v) => v.id === 'phev-1'), 'a plug-in hybrid is a hybrid too');
  assert.ok(!hybrids.some((v) => v.id === 'ev-1'), 'a battery car is not a hybrid');
  const diesel = searchVehicles([petrol, { ...ev, id: 'ev-2' }], 'diesel');
  assert.equal(diesel.length, 0);
  assert.equal(vehicleTitle(ev), '2024 Testia Volt Long Range');
});

test('destination search folds case, accents and punctuation and mixes streets with towns', () => {
  const roads = fixture('melbourne.geojson');
  const streets = toStreets(roads);
  const towns = fixture('victoria-towns.geojson').features.map(
    (f: { id: number; geometry: { coordinates: [number, number] }; properties: { name: string; place: string } }): Town => ({
      id: Number(f.id), name: f.properties.name, place: f.properties.place,
      lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
    }),
  );
  const origin: [number, number] = [144.969, -37.8165];
  const bendigo = rankDestinations(streets, towns, 'BENDIGO', origin);
  assert.ok(bendigo.length > 0);
  assert.equal(bendigo[0].name, 'Bendigo');
  assert.equal(bendigo[0].kind, 'town');

  const stKilda = rankDestinations(streets, towns, 'st kilda', origin);
  assert.ok(stKilda.some((d) => d.name.toLowerCase().includes('st kilda')), 'punctuation is folded');

  const werribee = rankDestinations(streets, towns, 'werribee', origin);
  assert.equal(werribee[0].name, 'Werribee');
  assert.equal(werribee[0].klass, 'suburb');
  assert.equal(placeKindLabel('city'), 'City');
  assert.equal(placeKindLabel('suburb'), 'Suburb');
  assert.equal(placeKindLabel('village'), 'Village');
  assert.equal(placeKindLabel('town'), 'Town');

  const swan = rankDestinations(streets, towns, 'swanston', origin);
  assert.equal(swan[0].name, 'Swanston Street');
  assert.equal(swan[0].kind, 'street');

  assert.equal(rankDestinations(streets, towns, 'b', origin).length, 0, 'one letter returns nothing');
  // Two typed characters that fold to fewer than two letters are not a search either.
  for (const q of ['a-', 'e-', '1-', '!!', '--', '🚗🚗', ' - ']) {
    assert.equal(isDestinationSearch(q), false, `"${q}" should not count as a search`);
    assert.equal(rankDestinations(streets, towns, q, origin).length, 0, `"${q}" should find nothing`);
  }
  assert.equal(isDestinationSearch('st'), true);
  assert.equal(isDestinationSearch('is-'), true);
  assert.equal(isDestinationSearch('12'), true);
  assert.equal(isDestinationSearch('Ballarat'), true);
});

test('an exact place name ranks above longer names that start with it', () => {
  const roads = fixture('melbourne.geojson');
  const streets = toStreets(roads);
  const towns = fixture('victoria-towns.geojson').features.map(
    (f: { id: number; geometry: { coordinates: [number, number] }; properties: { name: string; place: string } }): Town => ({
      id: Number(f.id), name: f.properties.name, place: f.properties.place,
      lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
    }),
  );
  const trailHeads = fixture('victoria-trail-heads.json').features.map(
    (f: { geometry: { coordinates: [number, number] }; properties: { name: string; kind: string; lengthM: number } }): TrailHead => ({
      name: f.properties.name, kind: f.properties.kind, lengthM: f.properties.lengthM,
      lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
    }),
  );
  const origin: [number, number] = [144.969, -37.8165];

  // Ballarat East is closer to Melbourne than Ballarat, and trails called "Werribee River Trail"
  // and "Bendigo Creek Trail" are closer than the towns; the exact place still comes first.
  const ballarat = rankDestinations(streets, towns, 'Ballarat', origin, 7, trailHeads);
  assert.equal(ballarat[0].name, 'Ballarat');
  assert.equal(ballarat[0].kind, 'town');
  assert.equal(ballarat[0].klass, 'city');
  assert.ok(ballarat.some((d) => d.name === 'Ballarat East'), 'the longer name still shows below it');

  const werribee = rankDestinations(streets, towns, 'werribee', origin, 7, trailHeads);
  assert.equal(werribee[0].name, 'Werribee');
  assert.equal(werribee[0].kind, 'town');
  assert.equal(werribee[0].klass, 'suburb');
  assert.ok(werribee.some((d) => d.name === 'Werribee River Trail'));

  const bendigo = rankDestinations(streets, towns, 'bendigo', origin, 7, trailHeads);
  assert.equal(bendigo[0].name, 'Bendigo');
  assert.equal(bendigo[0].klass, 'city');

  const melton = rankDestinations(streets, towns, 'melton', origin, 7, trailHeads);
  assert.equal(melton[0].name, 'Melton');
  assert.equal(melton[0].kind, 'town');

  const ballaratEast = rankDestinations(streets, towns, 'ballarat east', origin, 7, trailHeads);
  assert.equal(ballaratEast[0].name, 'Ballarat East');

  // Every place in the local list is itself the first result when its full name is searched.
  const missed: string[] = [];
  for (const t of towns) {
    const best = rankDestinations(streets, towns, t.name, origin, 7, trailHeads, null);
    if (best[0]?.name !== t.name || best[0]?.kind !== 'town') missed.push(t.name);
  }
  assert.deepEqual(missed, [], 'no place loses first place to another result with the same prefix');
});

test('destination search finds names with an apostrophe typed without it or with a space', () => {
  const streets = toStreets(fixture('melbourne.geojson'));
  const trailHeads = fixture('victoria-trail-heads.json').features.map(
    (f: { geometry: { coordinates: [number, number] }; properties: { name: string; kind: string; lengthM: number } }): TrailHead => ({
      name: f.properties.name, kind: f.properties.kind, lengthM: f.properties.lengthM,
      lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
    }),
  );
  const origin: [number, number] = [144.969, -37.8165];
  for (const q of ['abeckett', "a'beckett", 'a\u2019beckett', 'a beckett']) {
    assert.equal(rankDestinations(streets, [], q, origin)[0]?.name, "A'Beckett Street", `"${q}" finds A'Beckett Street`);
  }
  for (const q of ['ashbys', "ashby's", 'ashby\u2019s']) {
    assert.equal(rankDestinations(streets, [], q, origin, 7, trailHeads)[0]?.name, "Ashby's Track", `"${q}" finds Ashby's Track`);
  }
  for (const q of ['flat trackn', "flat track'n", 'flat track\u2019n', 'flat track n']) {
    assert.equal(rankDestinations(streets, [], q, origin, 7, trailHeads)[0]?.name, 'Flat Track\u2019n', `"${q}" finds Flat Track\u2019n`);
  }
  for (const q of ['oconnors', "o'connors", 'o connors', 'oconnors road']) {
    assert.equal(rankDestinations(streets, [], q, origin, 7, trailHeads)[0]?.name, "O'Connors Road", `"${q}" finds O'Connors Road`);
  }
  // A full stop is still folded to a space.
  assert.ok(rankDestinations(streets, [], 'st kilda', origin).some((d) => d.name.toLowerCase().includes('st kilda road')));
});
