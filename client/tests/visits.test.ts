import { test } from 'node:test';
import assert from 'node:assert/strict';
import { luckyDip, parseVisits, recordVisit, visitToDestination, RECENT_VISIT_MS, MAX_VISITS, type Visit } from '../src/data/visits.ts';
import type { Destination } from '../src/data/streets.ts';

function dest(id: string, name: string, kind: Destination['kind'] = 'poi'): Destination {
  return { id, name, kind, lng: 144.96, lat: -37.81, klass: 'Department store, Melbourne' };
}

const NOW = new Date(2026, 11, 25, 12, 0).getTime();

test('a planned trip is remembered on the device, and the same place counts up', () => {
  let visits: Visit[] = [];
  visits = recordVisit(visits, dest('a', 'Kmart Mildura'), NOW - 1000);
  visits = recordVisit(visits, dest('b', 'K Hub Portland'), NOW - 500);
  assert.deepEqual(visits.map((v) => [v.name, v.count]), [['K Hub Portland', 1], ['Kmart Mildura', 1]]);
  // Planning Kmart Mildura again moves it to the front with count 2, not a second row.
  visits = recordVisit(visits, dest('a', 'Kmart Mildura'), NOW);
  assert.deepEqual(visits.map((v) => [v.name, v.count, v.lastMs]), [['Kmart Mildura', 2, NOW], ['K Hub Portland', 1, NOW - 500]]);
  assert.equal(visits[0].kind, 'poi');
  assert.equal(visits[0].klass, 'Department store, Melbourne');
  // The list is capped at the newest 60 places.
  for (let i = 0; i < MAX_VISITS + 5; i++) visits = recordVisit(visits, dest(`x${i}`, `Place ${i}`), NOW + i);
  assert.equal(visits.length, MAX_VISITS);
  assert.equal(visits[0].name, `Place ${MAX_VISITS + 4}`);
  assert.equal(visits.some((v) => v.name === 'Kmart Mildura'), false, 'oldest places fall off the end');
});

test('stored visits are read strictly and bad rows are dropped', () => {
  const good = recordVisit([], dest('a', 'Kmart Mildura'), NOW);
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

test('Lucky Dip picks only from past visits, weighted by visits and recency', () => {
  assert.equal(luckyDip([], () => 0.5, NOW), null);
  // A: planned 3 times long ago -> 3 shares. B: planned once yesterday -> 1 + 1 recent = 2 shares. Total 5.
  const a: Visit = { id: 'a', name: 'Kmart Mildura', kind: 'poi', klass: 'Department store, Mildura', lng: 144.96, lat: -37.81, count: 3, lastMs: NOW - RECENT_VISIT_MS - 1 };
  const b: Visit = { id: 'b', name: 'K Hub Portland', kind: 'poi', klass: 'Department store, Portland', lng: 144.96, lat: -37.81, count: 1, lastMs: NOW - 1000 };
  assert.equal(luckyDip([a, b], () => 0, NOW)?.id, 'a', 'the first 3/5 of the roll picks A');
  assert.equal(luckyDip([a, b], () => 0.59, NOW)?.id, 'a');
  assert.equal(luckyDip([a, b], () => 0.61, NOW)?.id, 'b', 'the last 2/5 picks B');
  assert.equal(luckyDip([a, b], () => 1, NOW)?.id, 'b', 'a roll of 1 stays in range');
  // Spin again leaves out the place just shown when there is another one.
  assert.equal(luckyDip([a, b], () => 0, NOW, 'a')?.id, 'b');
  assert.equal(luckyDip([a, b], () => 0, NOW, 'b')?.id, 'a');
  // With only one place, spin again keeps it.
  assert.equal(luckyDip([a], () => 0.5, NOW, 'a')?.id, 'a');
  // A visit turns back into a normal destination for the planner.
  const d = visitToDestination(b);
  assert.deepEqual(d, { id: 'b', name: 'K Hub Portland', kind: 'poi', lng: 144.96, lat: -37.81, klass: 'Department store, Portland' });
});
