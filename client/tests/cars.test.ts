import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fold, isCarSearch, searchVehicles, vehicleTitle, type VehicleFile } from '../src/data/cars.ts';
import { isDestinationSearch, placeKindLabel, rankDestinations, toStreets, type Town, type TrailHead } from '../src/data/streets.ts';

const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`../public/fixtures/${name}`, import.meta.url), 'utf8'));

const catalogue = fixture('vehicles.json') as VehicleFile;

test('the car catalogue has real Australian models and fuel figures', () => {
  assert.ok(catalogue.vehicles.length > 10_000);
  assert.ok(catalogue.licence.includes('CC BY'));
  assert.ok(catalogue.vehicles.every((v) => v.l100 > 0 && v.year >= 2004 && v.year <= 2026));
  assert.ok(catalogue.vehicles.every((v) => ['U91', 'P95', 'P98', 'DSL', 'LPG'].includes(v.fuel)));
  assert.ok(catalogue.vehicles.some((v) => v.make === 'Toyota' && v.model.toLowerCase().includes('hilux')));
  assert.ok(catalogue.vehicles.some((v) => v.make === 'Ford' && v.model.toLowerCase().includes('falcon')));
  // The guide does not carry tank capacity; the garage asks the driver.
  assert.ok(!('tankL' in catalogue.vehicles[0]));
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
