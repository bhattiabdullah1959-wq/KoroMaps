import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  luckyDip, luckyKindLabel, luckyPlaces, parseVisits, recordVisit, visitToDestination, LUCKY_NEAR_M, MAX_VISITS, type Visit,
} from '../src/data/visits.ts';
import type { Destination, Town, TrailHead } from '../src/data/streets.ts';
import type { PoiIndex } from '../src/data/pois.ts';

function dest(
  id: string,
  name: string,
  kind: Destination['kind'],
  lng: number,
  lat: number,
  klass = 'suburb',
): Destination {
  return { id, name, kind, lng, lat, klass };
}

const NOW = new Date(2026, 11, 25, 12, 0).getTime();
const ballarat = dest('town-1', 'Ballarat', 'town', 143.85, -37.56, 'city');
const buninyong = dest('town-2', 'Buninyong', 'town', 143.88, -37.65, 'town');
const creswick = dest('town-3', 'Creswick', 'town', 143.90, -37.42, 'town');
const melbourne = dest('town-4', 'Melbourne', 'town', 144.96, -37.81, 'city');
const mildura = dest('town-5', 'Mildura', 'town', 142.16, -34.19, 'town');
const lalLalFalls = dest('poi-lal-lal-falls--37.6600,143.9800', 'Lal Lal Falls', 'poi', 143.98, -37.66, 'Attraction, Lal Lal');
const lalLalReserve = dest('poi-lal-lal-reserve', 'Lal Lal Falls Scenic Reserve', 'poi', 143.98, -37.65, 'Attraction, Lal Lal');
const cafe = dest('poi-cafe', 'Lal Lal Cafe', 'poi', 143.981, -37.661, 'Café, Lal Lal');
const street = dest('street-1', 'Collins Street', 'street', 144.96, -37.81, 'local');
const address = dest('address-1', '12 Collins Street', 'address', 144.96, -37.81, 'Melbourne 3000');

/** A random() stub that returns the given values in order, then repeats the last. */
function seq(...values: number[]): () => number {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)] ?? 0;
}

const visitsOf = (...places: Destination[]): Visit[] =>
  places.reduce<Visit[]>((list, p, i) => recordVisit(list, p, NOW - i * 1000), []);

test('a planned trip is remembered on the device, and the same place counts up', () => {
  let visits: Visit[] = [];
  visits = recordVisit(visits, dest('a', 'Kmart Mildura', 'poi', 144.96, -37.81, 'Department store, Melbourne'), NOW - 1000);
  visits = recordVisit(visits, dest('b', 'K Hub Portland', 'poi', 144.96, -37.81, 'Department store, Melbourne'), NOW - 500);
  assert.deepEqual(visits.map((v) => [v.name, v.count]), [['K Hub Portland', 1], ['Kmart Mildura', 1]]);
  // Planning Kmart Mildura again moves it to the front with count 2, not a second row.
  visits = recordVisit(visits, dest('a', 'Kmart Mildura', 'poi', 144.96, -37.81, 'Department store, Melbourne'), NOW);
  assert.deepEqual(visits.map((v) => [v.name, v.count, v.lastMs]), [['Kmart Mildura', 2, NOW], ['K Hub Portland', 1, NOW - 500]]);
  assert.equal(visits[0].kind, 'poi');
  assert.equal(visits[0].klass, 'Department store, Melbourne');
  // The list is capped at the newest 60 places.
  for (let i = 0; i < MAX_VISITS + 5; i++) visits = recordVisit(visits, dest(`x${i}`, `Place ${i}`, 'poi', 144.96, -37.81), NOW + i);
  assert.equal(visits.length, MAX_VISITS);
  assert.equal(visits[0].name, `Place ${MAX_VISITS + 4}`);
  assert.equal(visits.some((v) => v.name === 'Kmart Mildura'), false, 'oldest places fall off the end');
});

test('stored visits are read strictly and bad rows are dropped', () => {
  const good = recordVisit([], dest('a', 'Kmart Mildura', 'poi', 144.96, -37.81, 'Department store, Melbourne'), NOW);
  assert.deepEqual(parseVisits(JSON.stringify(good)), good);
  assert.deepEqual(parseVisits('not json'), []);
  assert.deepEqual(parseVisits('{"a":1}'), []);
  const bad = parseVisits(JSON.stringify([
    ...good,
    { ...good[0], name: '' },
    { ...good[0], kind: 'planet' },
    { ...good[0], lat: 999 },
    { ...good[0], count: 0 },
    { ...good[0], lastMs: -1 },
    { id: 'no-name' },
  ]));
  assert.deepEqual(bad, good);
});

test('Lucky Dip pool uses search ids and leaves out placeholder trail names', () => {
  const towns: Town[] = [{ id: 2089502095, name: 'Abbotsford', place: 'suburb', lng: 144.99885, lat: -37.80455 }];
  const trails: TrailHead[] = [
    { name: '(dead end)', kind: 'track', lengthM: 2440, lng: 146.69641, lat: -37.65629 },
    { name: 'Goldfields Track', kind: 'track', lengthM: 5000, lng: 143.9, lat: -37.5 },
  ];
  const pois: PoiIndex = {
    places: [{
      name: 'Lal Lal Falls', brand: '', cat: 'Attraction', loc: 'Lal Lal', lng: 143.98, lat: -37.66,
      fn: 'lal lal falls', fb: '', floc: 'lal lal', oh: '',
    }],
    count: 1, licence: '', attribution: '',
  };
  const places = luckyPlaces(towns, trails, pois);
  assert.deepEqual(places.map((p) => [p.id, p.kind, p.name, p.klass]), [
    ['town-2089502095', 'town', 'Abbotsford', 'suburb'],
    ['trail-1', 'trail', 'Goldfields Track', 'track'],
    ['poi-lal-lal-falls--37.6600,143.9800', 'poi', 'Lal Lal Falls', 'Attraction, Lal Lal'],
  ]);
  assert.equal(luckyPlaces(towns, trails, null).length, 2, 'works before the place list loads');
});

test('Lucky Dip picks a new town near a random past town, never a visited place', () => {
  const visits = visitsOf(ballarat);
  const pool = [ballarat, buninyong, creswick, melbourne, mildura];
  const first = luckyDip(visits, pool, () => 0);
  assert.equal(first?.anchor.id, 'town-1');
  assert.equal(first?.destination.id, buninyong.id);
  assert.ok((first?.nearM ?? 1e9) > 5_000 && (first?.nearM ?? 0) <= LUCKY_NEAR_M);
  // Spin within the same 50 km ring picks the other nearby town uniformly.
  assert.equal(luckyDip(visits, pool, seq(0, 0.999))?.destination.id, creswick.id);
  // The searched place itself is excluded even though it is 0 m away.
  for (let i = 0; i < 20; i++) {
    const pick = luckyDip(visits, pool, seq(0, i / 20));
    assert.notEqual(pick?.destination.id, ballarat.id);
  }
});

test('Lucky Dip anchors are uniform, not weighted by visit count or recency', () => {
  const many = { ...ballarat, count: 9, lastMs: NOW };
  const once = { ...melbourne, count: 1, lastMs: NOW - 200 * 24 * 60 * 60 * 1000 };
  const pool = [ballarat, buninyong, melbourne, mildura];
  const pick = luckyDip([many, once], pool, seq(0.8, 0));
  assert.equal(pick?.anchor.id, melbourne.id, 'the low-count, old visit is picked by its plain random share');
  assert.equal(pick?.destination.kind, 'town');
});

test('a visited place suggests a new place of the same category near it', () => {
  const visits = visitsOf(lalLalFalls);
  const pool = [lalLalFalls, lalLalReserve, cafe, buninyong];
  const pick = luckyDip(visits, pool, () => 0);
  assert.equal(pick?.destination.kind, 'poi');
  assert.match(pick?.destination.klass ?? '', /^Attraction, /);
  assert.equal(pick?.destination.id, lalLalReserve.id);
  assert.notEqual(pick?.destination.id, cafe.id, 'a different category is not chosen while an attraction is near');
  // Spin again skips the only other attraction and falls back to another new place.
  const again = luckyDip(visits, pool, () => 0, lalLalReserve.id);
  assert.notEqual(again?.destination.id, lalLalReserve.id);
  assert.equal(again?.destination.id, cafe.id);
});

test('Spin again avoids the place just shown when another choice exists', () => {
  const visits = visitsOf(ballarat);
  const pool = [ballarat, buninyong, creswick];
  const first = luckyDip(visits, pool, () => 0);
  assert.equal(first?.destination.id, buninyong.id);
  assert.equal(luckyDip(visits, pool, () => 0, buninyong.id)?.destination.id, creswick.id);
  assert.equal(luckyDip(visits, pool, () => 0, creswick.id)?.destination.id, buninyong.id);
  // With only one new place, Spin again keeps it.
  assert.equal(luckyDip(visits, [ballarat, buninyong], () => 0.5, buninyong.id)?.destination.id, buninyong.id);
});

test('a visited street or address picks a random kind near it, then widens the ring', () => {
  const near = dest('poi-near', 'North Cafe', 'poi', 144.965, -37.81, 'Café, Melbourne');
  const nearTown = dest('town-northcote', 'Northcote', 'town', 144.99, -37.77, 'suburb');
  const nearTrail = dest('trail-capital', 'Capital City Trail', 'trail', 144.95, -37.80, 'path');
  const pool = [near, nearTown, nearTrail];
  for (const visit of [street, address]) {
    const visits = visitsOf(visit);
    // kinds sorted: poi, town, trail. Roll 0 -> place, 0.5 -> town, 0.9 -> trail.
    assert.equal(luckyDip(visits, pool, seq(0, 0, 0))?.destination.kind, 'poi');
    assert.equal(luckyDip(visits, pool, seq(0, 0.5, 0))?.destination.kind, 'town');
    assert.equal(luckyDip(visits, pool, seq(0, 0.9, 0))?.destination.kind, 'trail');
  }
  // A town 500 km away is still picked when it is the only new place in the state.
  const far = luckyDip([{ ...street, kind: 'street' as const }], [street, mildura], () => 0);
  assert.equal(far?.destination.id, mildura.id);
  assert.ok((far?.nearM ?? 0) > 400_000);
});

test('Lucky Dip returns null without past visits or new places, and labels the pick', () => {
  assert.equal(luckyDip([], [ballarat, buninyong], () => 0.5), null);
  assert.equal(luckyDip(visitsOf(ballarat), [ballarat], () => 0.5), null);
  assert.equal(luckyKindLabel(buninyong), 'Town');
  assert.equal(luckyKindLabel(ballarat), 'Town · City');
  assert.equal(luckyKindLabel(lalLalFalls), 'Place · Attraction, Lal Lal');
  assert.equal(luckyKindLabel(dest('t', 'Trail', 'trail', 144, -37, 'track')), 'Trail · Track');
  assert.deepEqual(visitToDestination(recordVisit([], ballarat, NOW)[0]).id, ballarat.id);
});
