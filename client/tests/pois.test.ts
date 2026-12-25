import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_POI_RESULTS, rankDestinations, type Town } from '../src/data/streets.ts';
import { parsePoiIndex, poiKlass, poiMatch } from '../src/data/pois.ts';
import { decodeInvite, encodeInvite, type DriveInvite } from '../src/data/invite.ts';
import { parsePlacesValue } from '../src/data/savedPlaces.ts';

const ORIGIN: [number, number] = [144.9631, -37.8136]; // Melbourne city

function fixture() {
  return {
    v: 1,
    licence: 'ODbL 1.0',
    attribution: '© OpenStreetMap contributors',
    count: 8,
    cats: ['Department store', 'Supermarket', 'Petrol station'],
    pois: [
      ['Kmart', '', 0, 'Mildura', -34.2078, 142.1402],
      ['Kmart', '', 0, 'Footscray', -37.801, 144.8973],
      ['K Hub', 'Kmart', 0, 'Leongatha', -38.4774, 145.944],
      ['Kmart', '', 0, 'Airport West', -37.727, 144.8077],
      ['Woolworths Metro', 'Woolworths', 1, 'Melbourne', -37.8118, 145.0112],
      ['Shell', 'Shell', 2, 'Carlton', -37.804, 144.966],
      ['Kmart Tyre & Auto', '', 0, 'Braybrook', -37.786, 144.852],
      ['Kmart', '', 0, 'Geelong', -38.149, 144.36],
    ],
  };
}

test('the shop fixture is read strictly and bad rows are left out', () => {
  const index = parsePoiIndex(fixture());
  assert.equal(index.count, 8);
  const kmart = index.places.find((p) => p.name === 'Kmart' && p.loc === 'Footscray');
  assert.ok(kmart);
  assert.equal(kmart.fn, 'kmart');
  assert.equal(kmart.fb, '');
  assert.equal(poiKlass(kmart), 'Department store, Footscray');
  // A brand that is not in the name shows in brackets and is searched too.
  const hub = index.places.find((p) => p.name === 'K Hub (Kmart)');
  assert.ok(hub);
  assert.equal(hub.brand, 'Kmart');
  assert.equal(hub.fb, 'kmart');
  assert.equal(poiMatch(hub, 'kmart')?.exact, true);
  // A brand already in the name is not repeated.
  const metro = index.places.find((p) => p.loc === 'Melbourne' && p.cat === 'Supermarket');
  assert.ok(metro);
  assert.equal(metro.name, 'Woolworths Metro');
  assert.equal(metro.fb, '');
  assert.equal(poiMatch(metro, 'woolworths')?.at, 0);
  // Bad rows and bad files are refused or skipped.
  const mixed = parsePoiIndex({
    v: 1, cats: ['Park'], pois: [
      ['Flagstaff Gardens', '', 0, 'Melbourne', -37.81, 144.95],
      ['No point', '', 0, '', 'x', 144.9],
      ['Wrong category', '', 9, '', -37.8, 144.9],
      ['', '', 0, '', -37.8, 144.9],
      'not a row',
    ],
  });
  assert.equal(mixed.count, 1);
  assert.equal(mixed.places[0].name, 'Flagstaff Gardens');
  assert.throws(() => parsePoiIndex(null), /not an object/);
  assert.throws(() => parsePoiIndex({ v: 2, cats: [], pois: [] }), /layout/);
  assert.throws(() => parsePoiIndex({ v: 1, cats: ['Park'], pois: [] }), /no places/);
});

test('every Kmart is listed, nearest first, including K Hub stores and beyond seven results', () => {
  const index = parsePoiIndex(fixture());
  const res = rankDestinations([], [], 'kmart', ORIGIN, 7, [], null, index);
  assert.deepEqual(
    res.map((d) => d.name),
    ['Kmart', 'Kmart Tyre & Auto', 'Kmart', 'Kmart', 'K Hub (Kmart)', 'Kmart'],
    'every Kmart name, the K Hub and the tyre shop, nearest first: Braybrook comes before Airport West',
  );
  assert.deepEqual(res.map((d) => d.klass), [
    'Department store, Footscray',
    'Department store, Braybrook',
    'Department store, Airport West',
    'Department store, Geelong',
    'Department store, Leongatha',
    'Department store, Mildura',
  ]);
  assert.ok(res.every((d) => d.kind === 'poi'));
  const metres = res.map((d) => d.distance ?? 0);
  assert.deepEqual(metres, [...metres].sort((a, b) => a - b), 'distances rise');
  // Not cut at the seven-place limit: twelve Kmarts come back.
  const many = parsePoiIndex({
    v: 1, cats: ['Department store'],
    pois: Array.from({ length: 12 }, (_, i) => ['Kmart', '', 0, `Town ${i}`, -37.9 + i * 0.05, 144.8 - i * 0.1]),
  });
  const all = rankDestinations([], [], 'kmart', ORIGIN, 7, [], null, many);
  assert.equal(all.length, 12);
  const d = all.map((x) => x.distance ?? 0);
  assert.deepEqual(d, [...d].sort((a, b) => a - b), 'nearest to farthest');
  // The cap still applies when a query matches more places than the list can show.
  const capped = rankDestinations([], [], 'kmart', ORIGIN, 7, [], null, many, 3);
  assert.equal(capped.length, 3);
  assert.ok(MAX_POI_RESULTS >= 100, 'the default cap leaves room for every Kmart');
});

test('a word that is only a category lists shops nearest first, not by where the word sits in the name', () => {
  const index = parsePoiIndex({
    v: 1, cats: ['Pharmacy', 'Supermarket'],
    pois: [
      ['Pharmacy', '', 0, 'Langwarrin', -38.15, 145.18],
      ['Pharmacy', '', 0, 'Coronet Bay', -38.45, 145.45],
      ['Pharmacy Neo', '', 0, 'Melbourne', -37.8118, 144.9631],
      ['Fresh Pharmacy', '', 0, 'Carlton', -37.804, 144.966],
      ['Supermarket', '', 1, 'Dandenong', -37.98, 145.21],
      ['KFL Supermarkets', '', 1, 'Kensington', -37.79, 144.93],
    ],
  });
  // Two shops named just "Pharmacy" are 42 km and 80 km out; the nearer names win.
  const ph = rankDestinations([], [], 'pharmacy', ORIGIN, 7, [], null, index);
  assert.deepEqual(ph.map((d) => d.klass), [
    'Pharmacy, Melbourne',
    'Pharmacy, Carlton',
    'Pharmacy, Langwarrin',
    'Pharmacy, Coronet Bay',
  ], 'nearest first whatever the name');
  const d = ph.map((x) => x.distance ?? 0);
  assert.deepEqual(d, [...d].sort((a, b) => a - b), 'distances rise even though the names differ in match quality');
  // "KFL Supermarkets" (Kensington, about 2 km) comes before "Supermarket" (Dandenong, about 30 km).
  const sup = rankDestinations([], [], 'supermarket', ORIGIN, 7, [], null, index);
  assert.deepEqual(sup.map((x) => x.name), ['KFL Supermarkets', 'Supermarket']);
});

test('the whole list is nearest first with only an exact town name on top, and "k hub" finds the K Hub stores alone', () => {
  const index = parsePoiIndex({
    v: 1, cats: ['Post office', 'Bank', 'Department store', 'Community centre'],
    pois: [
      ['Post Office', '', 0, 'Melbourne', -37.8136, 144.9631],
      ['Post Office', '', 0, 'Richmond', -37.818, 145.0],
      ['Bendigo Bank', '', 1, 'Melbourne', -37.8136, 144.9631],
      ['Bendigo Bank', '', 1, 'Carlton', -37.804, 144.966],
      ['K Hub', 'Kmart', 2, 'Woodend', -37.35, 144.53],
      ['K Hub', 'Kmart', 2, 'Seymour', -37.03, 145.14],
      ['Kensington Compost Hub', '', 3, 'Kensington', -37.79, 144.93],
    ],
  });
  // A track 76 km away comes after the post offices 0 m and 3 km away.
  const post = rankDestinations([], [], 'post office', ORIGIN, 7, [
    { name: 'Post Office Track', kind: 'Track · Victoria', lengthM: 5000, lng: 145.65, lat: -37.4 },
  ], null, index);
  assert.deepEqual(post.map((d) => d.name), ['Post Office', 'Post Office', 'Post Office Track']);
  assert.deepEqual(post.map((d) => d.kind), ['poi', 'poi', 'trail']);
  const pd = post.map((d) => d.distance ?? 0);
  assert.deepEqual(pd, [...pd].sort((a, b) => a - b), 'nearest first from the top');
  // Exact town name stays first; the banks below it are nearest first.
  const towns: Town[] = [{ id: 1, name: 'Bendigo', place: 'city', lng: 144.28, lat: -36.76 }];
  const bendigo = rankDestinations([], towns, 'bendigo', ORIGIN, 7, [], null, index);
  assert.deepEqual(bendigo.map((d) => d.name), ['Bendigo', 'Bendigo Bank', 'Bendigo Bank']);
  assert.equal(bendigo[0].kind, 'town');
  assert.ok((bendigo[1].distance ?? 0) < (bendigo[2].distance ?? 0), 'banks nearest first');
  // "k hub" finds the two K Hub stores and not "Kensington Compost Hub".
  const hub = rankDestinations([], [], 'k hub', ORIGIN, 7, [], null, index);
  assert.deepEqual(hub.map((d) => d.name), ['K Hub (Kmart)', 'K Hub (Kmart)']);
  assert.deepEqual(hub.map((d) => d.klass), ['Department store, Woodend', 'Department store, Seymour']);
  const compost = index.places.find((p) => p.name === 'Kensington Compost Hub');
  assert.ok(compost);
  assert.equal(poiMatch(compost, 'k hub'), null);
});

test('a town still comes first, a town name alone does not list every shop in it, and a name plus town finds the store', () => {
  const index = parsePoiIndex(fixture());
  const towns: Town[] = [{ id: 1, name: 'Melbourne', place: 'city', lng: 144.9631, lat: -37.8136 }];
  const res = rankDestinations([], towns, 'melbourne', ORIGIN, 7, [], null, index);
  assert.deepEqual(res.map((d) => d.name), ['Melbourne'], 'the town only: shops in Melbourne are not listed');
  assert.equal(res[0].kind, 'town');
  // "zzz" matches nothing anywhere.
  assert.deepEqual(rankDestinations([], towns, 'zzz', ORIGIN, 7, [], null, index), []);
  // "kmart mildura" finds the Mildura store; "kmart geelong" the Geelong one.
  const m = rankDestinations([], [], 'kmart mildura', ORIGIN, 7, [], null, index);
  assert.equal(m.length, 1);
  assert.equal(m[0].klass, 'Department store, Mildura');
  const g = rankDestinations([], [], 'kmart geelong', ORIGIN, 7, [], null, index);
  assert.equal(g.length, 1);
  assert.equal(g[0].klass, 'Department store, Geelong');
  // A partly typed second word still matches: "kmart mil" finds the Mildura store.
  const part = rankDestinations([], [], 'kmart mil', ORIGIN, 7, [], null, index);
  assert.equal(part.length, 1);
  assert.equal(part[0].klass, 'Department store, Mildura');
  // A word that is not in the name, brand or locality finds nothing.
  assert.deepEqual(rankDestinations([], [], 'kmart ballarat', ORIGIN, 7, [], null, index), []);
  // A word inside another word is not a match: "kmart" does not find "Dae Bark Mart".
  const bark = parsePoiIndex({ v: 1, cats: ['Supermarket'], pois: [['Dae Bark Mart', '', 0, 'Melbourne', -37.81, 144.96]] });
  assert.deepEqual(rankDestinations([], [], 'kmart', ORIGIN, 7, [], null, bark), []);
  assert.equal(rankDestinations([], [], 'bark', ORIGIN, 7, [], null, bark).length, 1, 'a word start still matches');
  // Shops match at the start of any word in the name; "woolworths" finds Woolworths Metro.
  const wool = rankDestinations([], [], 'woolworths', ORIGIN, 7, [], null, index);
  assert.deepEqual(wool.map((d) => d.name), ['Woolworths Metro']);
  const shell = rankDestinations([], [], 'shell', ORIGIN, 7, [], null, index);
  assert.equal(shell.length, 1);
  assert.equal(shell[0].name, 'Shell');
  assert.equal(shell[0].klass, 'Petrol station, Carlton');
});

test('an exact place name ranks above a nearer name-plus-town fallback match', () => {
  const index = parsePoiIndex({
    v: 1, cats: ['Fire station', 'Bus station'],
    pois: [
      ['Fire Station No. 67', '', 0, 'Ballarat Central', -37.5622, 143.846],
      ['Fire Station No. 68', '', 0, 'Ballarat Central', -37.5622, 143.845],
      ['Ballarat Station', '', 1, 'Ballarat', -37.5626, 143.856],
    ],
  });
  const fire = index.places.find((p) => p.name === 'Fire Station No. 67');
  const station = index.places.find((p) => p.name === 'Ballarat Station');
  assert.ok(fire && station);
  assert.equal(poiMatch(station, 'ballarat station')?.exact, true);
  assert.equal(poiMatch(fire, 'ballarat station')?.at, 30);
  const res = rankDestinations([], [], 'Ballarat Station', ORIGIN, 7, [], null, index);
  assert.deepEqual(res.map((d) => d.name), ['Ballarat Station', 'Fire Station No. 67', 'Fire Station No. 68']);
  // Direct matches are still nearest first among themselves.
  const kmart = parsePoiIndex(fixture());
  const shops = rankDestinations([], [], 'kmart', ORIGIN, 7, [], null, kmart);
  assert.equal(shops[0].name, 'Kmart');
  assert.equal(shops[0].klass, 'Department store, Footscray');
});

test('a drive to a shop keeps its kind and heading in an invite link and in saved places', () => {
  const invite: DriveInvite = {
    name: 'Kmart', kind: 'poi', lng: 144.8973, lat: -37.801, avoidFreeways: false,
    klass: 'Department store, Footscray',
    stops: [{ name: 'K Hub (Kmart)', kind: 'poi', lng: 145.944, lat: -38.4774, klass: 'Department store, Leongatha' }],
  };
  assert.deepEqual(decodeInvite(encodeInvite(invite)), invite);
  const place = { id: 'poi-kmart', name: 'Kmart', kind: 'poi', lng: 144.8973, lat: -37.801, klass: 'Department store, Footscray' };
  const saved = parsePlacesValue({ home: place, work: null });
  assert.deepEqual(saved?.home, place);
});
