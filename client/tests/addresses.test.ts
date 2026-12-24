import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { foldWords, parseAddressIndex, searchAddresses } from '../src/data/addresses.ts';
import { alreadyOnDriveText, findOnDrive, rankDestinations, toStreets, type Destination, type Town } from '../src/data/streets.ts';

const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`../public/fixtures/${name}`, import.meta.url), 'utf8'));

const gz = readFileSync(new URL('../public/fixtures/victoria-addresses.bin.gz', import.meta.url));
const index = parseAddressIndex(new Uint8Array(gunzipSync(gz)));
const origin: [number, number] = [144.969, -37.8165];

test('the address fixture covers Victoria, with licence and a compact row table', () => {
  assert.ok(index.count > 2_000_000, `the fixture has ${index.count} addresses`);
  assert.ok(index.licence.includes('ODbL'));
  assert.ok(index.attribution.includes('OpenStreetMap'));
  assert.ok(index.streets.length > 50_000);
  assert.ok(index.places.length > 1_000);
  assert.equal(index.starts.length, index.streets.length + 1);
  assert.equal(index.starts[0], 0);
  assert.ok(index.starts[index.streets.length] === index.body.byteLength);
});

test('an address with house number, street and suburb is found, and street types can be abbreviated', () => {
  const full = searchAddresses(index, '265 union street brunswick west', origin);
  assert.ok(full.length > 0, '265 Union Street Brunswick West is found');
  assert.equal(full[0].house, '265');
  assert.equal(full[0].street, 'Union Street');
  assert.equal(full[0].locality, 'Brunswick West');
  assert.equal(full[0].postcode, '3055');
  assert.ok(full[0].exactHouse);
  assert.equal(full[0].exactWords, false, 'the suburb was part of the query');
  assert.ok(Math.abs(full[0].lat - -37.7717) < 0.001 && Math.abs(full[0].lng - 144.9391) < 0.001);

  const short = searchAddresses(index, '265 union st', origin);
  assert.ok(short.length > 0);
  assert.equal(short[0].house, '265');
  assert.equal(short[0].street, 'Union Street');
  assert.ok(short[0].exactHouse && short[0].exactWords);

  const range = searchAddresses(index, '27-31 melville road', origin);
  assert.ok(range.length > 0);
  assert.equal(range[0].house, '27-31');
  assert.equal(range[0].street, 'Melville Road');
  assert.equal(range[0].locality, 'Brunswick West');
  assert.equal(range[0].exactHouse, true, 'a hyphenated range stays one house number');
});

test('address search ranks an exact house number first and accepts a postcode', () => {
  const collins = searchAddresses(index, '12 collins street melbourne', origin);
  assert.ok(collins.length > 0);
  assert.equal(collins[0].house, '12');
  assert.equal(collins[0].street, 'Collins Street');
  assert.equal(collins[0].locality, 'Melbourne');
  assert.equal(collins[0].postcode, '3000');
  assert.equal(collins[0].exactHouse, true);

  const swanston = searchAddresses(index, '123 swanston street', origin);
  assert.ok(swanston.length > 0);
  assert.equal(swanston[0].house, '123');
  assert.equal(swanston[0].street, 'Swanston Street');
  assert.equal(swanston[0].locality, 'Melbourne', 'the nearest 123 Swanston Street comes first');

  // Partial house numbers may add a letter (12A) but never a digit (120).
  assert.ok(swanston.every((h) => h.house !== '1230'));
  assert.equal(searchAddresses(index, '12a', origin).length, 0, 'a number alone is not enough');
  assert.ok(foldWords('St Kilda Rd').join(' ') === 'street kilda road');
});

test('address search handles postcodes, punctuation, very long input and empty or emoji queries', () => {
  const withPostcode = searchAddresses(index, '12 collins street melbourne 3000', origin);
  assert.ok(withPostcode.length > 0);
  assert.equal(withPostcode[0].house, '12');
  assert.equal(withPostcode[0].street, 'Collins Street');
  assert.equal(withPostcode[0].postcode, '3000');
  assert.ok(searchAddresses(index, '12, collins st., melbourne', origin).some((h) => h.house === '12' && h.street === 'Collins Street'));
  assert.equal(searchAddresses(index, '', origin).length, 0);
  assert.equal(searchAddresses(index, '   ', origin).length, 0);
  assert.equal(searchAddresses(index, '😀😀', origin).length, 0);
  assert.equal(searchAddresses(index, '1234567890', origin).length, 0);
  assert.equal(searchAddresses(index, '12 ' + 'a'.repeat(5000), origin).length, 0, 'a 5,000-character input is rejected safely');
  assert.equal(searchAddresses(index, 'a'.repeat(5000), origin).length, 0);
});

test('the same address from an address point and a building outline shows one row, with the postcode', () => {
  const found = searchAddresses(index, '100 springvale road', origin, 12);
  assert.ok(found.length > 0);
  const keys = found.map((h) => `${h.house} ${h.street} ${h.locality}`.toLowerCase());
  assert.equal(new Set(keys).size, keys.length, `one row per address: ${keys.join(', ')}`);
  const glen = found.find((h) => h.locality === 'Glen Waverley' && h.house === '100');
  assert.ok(glen, '100 Springvale Road Glen Waverley is still found');
  assert.equal(glen.postcode, '3150');
});

test('address results mix into destination search only when the query has a number', () => {
  const roads = fixture('melbourne.geojson');
  const streets = toStreets(roads);
  const towns = fixture('victoria-towns.geojson').features.map(
    (f: { id: number; geometry: { coordinates: [number, number] }; properties: { name: string; place: string } }): Town => ({
      id: Number(f.id), name: f.properties.name, place: f.properties.place,
      lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
    }),
  );

  const withNumber = rankDestinations(streets, towns, '265 union street brunswick west', origin, 7, [], index);
  assert.ok(withNumber.length > 0);
  assert.equal(withNumber[0].kind, 'address');
  assert.equal(withNumber[0].name, '265 Union Street');
  assert.equal(withNumber[0].klass, 'Brunswick West 3055');
  assert.ok((withNumber[0].distance ?? 0) > 0);

  const noNumber = rankDestinations(streets, towns, 'werribee', origin, 7, [], index);
  assert.equal(noNumber[0].name, 'Werribee');
  assert.ok(noNumber.every((d) => d.kind !== 'address'), 'a name without a number does not list addresses');
});

test('address search finds street names with an apostrophe typed without it or with a space', () => {
  for (const q of ['12 abeckett street coburg', "12 a'beckett street coburg", '12 a\u2019beckett street coburg', '12 a beckett street coburg']) {
    const hits = searchAddresses(index, q, origin);
    assert.ok(hits.length > 0, `"${q}" finds an address`);
    assert.equal(hits[0].house, '12');
    assert.equal(hits[0].street, "A'Beckett Street");
    assert.equal(hits[0].locality, 'Coburg');
  }
  const oConnor = searchAddresses(index, '12 oconnor street', origin);
  assert.ok(oConnor.length > 0, '"12 oconnor street" finds an address');
  assert.equal(oConnor[0].house, '12');
  assert.equal(oConnor[0].street, "O'Connor Street");
  const cross = searchAddresses(index, '12 crosss road traralgon', origin);
  assert.ok(cross.some((h) => h.street === "Cross's Road" && h.locality === 'Traralgon'));
  assert.ok(foldWords("O'Brien Road").join(' ') === 'obrien road');
  assert.ok(foldWords('Flat Track\u2019n').join(' ') === 'flat trackn');

  // House-number suggestions in destination search also find the address without the apostrophe.
  const streets = toStreets(fixture('melbourne.geojson'));
  const dest = rankDestinations(streets, [], '12 abeckett street coburg', origin, 7, [], index);
  assert.equal(dest[0]?.kind, 'address');
  assert.equal(dest[0]?.name, "12 A'Beckett Street");
  assert.equal(dest[0]?.klass, 'Coburg');
});

test('a place already on the drive cannot be added as a stop again', () => {
  const place = (id: string, name: string, lng: number, lat: number): Destination => ({
    id, name, kind: 'town', lng, lat, klass: 'city',
  });
  const ballarat = place('town-1', 'Ballarat', 143.85, -37.56);
  const geelong = place('town-2', 'Geelong', 144.36, -38.15);
  const bendigo = place('town-3', 'Bendigo', 144.28, -36.76);

  // The destination itself cannot become a stop.
  assert.deepEqual(findOnDrive(ballarat, [], ballarat), { kind: 'destination' });
  assert.equal(alreadyOnDriveText(ballarat, { kind: 'destination' }), 'Ballarat is already the destination.');
  // An earlier stop cannot be added twice; the message names its number.
  assert.deepEqual(findOnDrive(ballarat, [geelong, bendigo], geelong), { kind: 'stop', index: 0 });
  assert.deepEqual(findOnDrive(ballarat, [geelong, bendigo], bendigo), { kind: 'stop', index: 1 });
  assert.equal(alreadyOnDriveText(bendigo, { kind: 'stop', index: 1 }), 'Bendigo is already stop 2.');
  // A new place is accepted.
  assert.equal(findOnDrive(ballarat, [geelong], bendigo), null);
  // Same coordinates under another id (for example a stop from an invite link): still the same place.
  const geelongCopy = place('invite-stop-0-144.36,-38.15', 'Geelong', 144.3600001, -38.1500001);
  assert.deepEqual(findOnDrive(ballarat, [geelong], geelongCopy), { kind: 'stop', index: 0 });
  const ballaratCopy = place('invite-143.85,-37.56', 'Ballarat', 143.8500001, -37.5600001);
  assert.deepEqual(findOnDrive(ballarat, [geelong], ballaratCopy), { kind: 'destination' });
});
