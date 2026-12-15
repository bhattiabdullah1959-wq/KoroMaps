import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fold, searchVehicles, vehicleTitle, type VehicleFile } from '../src/data/cars.ts';
import { placeKindLabel, rankDestinations, toStreets, type Town } from '../src/data/streets.ts';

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
});
