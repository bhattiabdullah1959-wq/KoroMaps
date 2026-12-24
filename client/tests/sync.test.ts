import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Car } from '../src/data/fuel.ts';
import type { Destination } from '../src/data/streets.ts';
import { MAX_GARAGE_CARS, garageIsFull, garageOverLimit, type Garage } from '../src/data/garage.ts';
import { cleanGarage, MAX_SYNC_CARS } from '../../relay/sync.mjs';
import type { SavedPlaces } from '../src/data/savedPlaces.ts';
import {
  SYNC_DIRTY_KEY, SYNC_GARAGE_BASE_KEY, SYNC_OWNER_KEY, SYNC_PLACES_BASE_KEY, SYNC_REV_KEY, emptyGarage, emptyPlaces,
  garageEqual, loadLocalSync, loadSyncDirty, loadSyncGarageBase, loadSyncOwner, loadSyncPlacesBase, loadSyncRev,
  mergeGarage, mergeGarageChanges, mergePlaces, mergePlacesChanges, placesEqual, planSync,
  saveSyncGarageBase, saveSyncOwner, saveSyncPlacesBase, saveSyncRev, setSyncDirty, syncCopyPending,
} from '../src/data/sync.ts';

const car = (id: string, over: Partial<Car> = {}): Car => ({
  id, year: 2021, make: 'Test', model: 'Car', variant: '', fuel: 'U91', l100: 8, hybrid: false, tankL: 50, ...over,
});
const place = (id: string, name: string): Destination => ({
  id, name, kind: 'address', lng: 144.96, lat: -37.81, klass: 'Melbourne 3000', distance: 1200,
});

test('merging a garage keeps every car once and prefers the account active car', () => {
  const a = car('a');
  const b = car('b', { nickname: 'Daily' });
  const c = car('c');
  const remote: Garage = { cars: [a, b], activeId: 'b' };
  const local: Garage = { cars: [b, c], activeId: 'c' };
  assert.deepEqual(mergeGarage(remote, local), { cars: [a, b, c], activeId: 'b' });
  assert.deepEqual(mergeGarage(null, local), { cars: [b, c], activeId: 'c' });
  assert.deepEqual(mergeGarage(remote, null), remote);
  assert.deepEqual(mergeGarage(remote, { cars: [], activeId: null }), remote);
  // A local active car that is not in either list falls back to the first car.
  const broken: Garage = { cars: [c], activeId: 'missing' };
  assert.deepEqual(mergeGarage({ cars: [a], activeId: null }, broken), { cars: [a, c], activeId: 'a' });
  assert.deepEqual(mergeGarage(null, { cars: [a], activeId: 'missing' }), { cars: [a], activeId: 'a' });
});

test('merging Home and Work keeps the account place when both have one and fills the gaps', () => {
  const home = place('h1', 'Home');
  const work = place('w1', 'Work');
  const otherHome = place('h2', 'Other home');
  assert.deepEqual(mergePlaces({ home, work: null }, { home: otherHome, work }), { home, work });
  assert.deepEqual(mergePlaces(null, { home, work }), { home, work });
  assert.deepEqual(mergePlaces({ home: null, work }, null), { home: null, work });
});

test('first sign-in uploads local-only data and merges it with what the account already has', () => {
  const a = car('a');
  const b = car('b');
  const home = place('h1', 'Home');
  const work = place('w1', 'Work');

  // Browser used without an account, account has nothing yet.
  const localOnly = planSync({
    remote: { garage: null, places: null },
    local: { garage: { cars: [a], activeId: 'a' }, places: { home, work: null } },
    owner: null,
    userId: 'u1',
    dirty: { garage: true, places: true },
  });
  assert.deepEqual(localOnly.apply, { garage: { cars: [a], activeId: 'a' }, places: { home, work: null } });
  assert.deepEqual(localOnly.push, { garage: { cars: [a], activeId: 'a' }, places: { home, work: null } });
  assert.equal(localOnly.resetDirty, true);

  // Empty browser and empty account: nothing to send.
  const empty = planSync({
    remote: { garage: null, places: null },
    local: { garage: emptyGarage(), places: emptyPlaces() },
    owner: null,
    userId: 'u1',
    dirty: { garage: false, places: false },
  });
  assert.deepEqual(empty.apply, { garage: emptyGarage(), places: emptyPlaces() });
  assert.deepEqual(empty.push, {});
  assert.equal(empty.resetDirty, true);

  // Account already has a car and Home; this browser has another car and Work.
  const merged = planSync({
    remote: { garage: { cars: [a], activeId: 'a' }, places: { home, work: null } },
    local: { garage: { cars: [b], activeId: 'b' }, places: { home: null, work } },
    owner: null,
    userId: 'u1',
    dirty: { garage: false, places: false },
  });
  assert.deepEqual(merged.apply, { garage: { cars: [a, b], activeId: 'a' }, places: { home, work } });
  assert.deepEqual(merged.push, {
    garage: { cars: [a, b], activeId: 'a' },
    places: { home, work },
  });
});

test('data left by another account is never uploaded to the next account', () => {
  const a = car('a');
  const b = car('b');
  const home = place('h1', 'Home');
  const work = place('w1', 'Work');

  const switched = planSync({
    remote: { garage: { cars: [b], activeId: 'b' }, places: { home: null, work } },
    local: { garage: { cars: [a], activeId: 'a' }, places: { home, work: null } },
    owner: 'u-old',
    userId: 'u-new',
    dirty: { garage: true, places: true },
  });
  assert.deepEqual(switched.apply, { garage: { cars: [b], activeId: 'b' }, places: { home: null, work } });
  assert.deepEqual(switched.push, {});
  assert.equal(switched.resetDirty, true);

  // New account has nothing yet: the old account's local data is still not copied over.
  const fresh = planSync({
    remote: { garage: null, places: null },
    local: { garage: { cars: [a], activeId: 'a' }, places: { home, work } },
    owner: 'u-old',
    userId: 'u-new',
    dirty: { garage: false, places: false },
  });
  assert.deepEqual(fresh.apply, { garage: emptyGarage(), places: emptyPlaces() });
  assert.deepEqual(fresh.push, {});
});

test('the same account pulls remote changes and pushes only its dirty sections', () => {
  const a = car('a');
  const b = car('b');
  const home = place('h1', 'Home');
  const work = place('w1', 'Work');

  // Garage changed offline here (removed a, added b); Home/Work come from the account.
  const dirtyGarage = planSync({
    remote: { garage: { cars: [a], activeId: 'a' }, places: { home, work: null } },
    local: { garage: { cars: [b], activeId: 'b' }, places: { home: null, work } },
    owner: 'u1',
    userId: 'u1',
    dirty: { garage: true, places: false },
    garageBase: { cars: [a], activeId: 'a' },
  });
  assert.deepEqual(dirtyGarage.apply, {
    garage: { cars: [b], activeId: 'b' },
    places: { home, work: null },
  });
  assert.deepEqual(dirtyGarage.push, { garage: { cars: [b], activeId: 'b' } });
  assert.equal(dirtyGarage.resetDirty, false);

  // Removing every car and saved place while signed in still pushes the empty sections.
  const cleared = planSync({
    remote: { garage: { cars: [a], activeId: 'a' }, places: { home, work } },
    local: { garage: emptyGarage(), places: emptyPlaces() },
    owner: 'u1',
    userId: 'u1',
    dirty: { garage: true, places: true },
    garageBase: { cars: [a], activeId: 'a' },
    placesBase: { home, work },
  });
  assert.deepEqual(cleared.apply, { garage: emptyGarage(), places: emptyPlaces() });
  assert.deepEqual(cleared.push, { garage: emptyGarage(), places: emptyPlaces() });

  // Clean browser follows the account, replacing an older local copy.
  const clean = planSync({
    remote: { garage: { cars: [a], activeId: 'a' }, places: { home, work } },
    local: { garage: { cars: [b], activeId: 'b' }, places: { home: null, work: null } },
    owner: 'u1',
    userId: 'u1',
    dirty: { garage: false, places: false },
  });
  assert.deepEqual(clean.apply, { garage: { cars: [a], activeId: 'a' }, places: { home, work } });
  assert.deepEqual(clean.push, {});

  // The account has no copy yet but this browser does: upload it once.
  const firstUpload = planSync({
    remote: { garage: null, places: null },
    local: { garage: { cars: [b], activeId: 'b' }, places: { home: null, work: null } },
    owner: 'u1',
    userId: 'u1',
    dirty: { garage: false, places: false },
  });
  assert.deepEqual(firstUpload.apply, { garage: { cars: [b], activeId: 'b' }, places: { home: null, work: null } });
  assert.deepEqual(firstUpload.push, { garage: { cars: [b], activeId: 'b' } });
});

test('a dirty garage keeps cars added on another device while applying local changes', () => {
  const a = car('a');
  const b = car('b');
  const c = car('c', { nickname: 'Remote add' });
  const d = car('d', { nickname: 'Local add' });
  const base: Garage = { cars: [a, b], activeId: 'a' };
  // Offline here removed a and added d; another device added c.
  const local: Garage = { cars: [b, d], activeId: 'b' };
  const remote: Garage = { cars: [a, b, c], activeId: 'a' };
  const plan = planSync({
    remote: { garage: remote, places: null },
    local: { garage: local, places: emptyPlaces() },
    owner: 'u1',
    userId: 'u1',
    dirty: { garage: true, places: false },
    garageBase: base,
  });
  // a is removed by this device, c added by the other device stays, d stays, b is active.
  assert.deepEqual(plan.apply.garage, { cars: [b, c, d], activeId: 'b' });
  assert.deepEqual(plan.push.garage, { cars: [b, c, d], activeId: 'b' });
  assert.equal(plan.resetDirty, false);

  // Remote-only addition with a local-only addition keeps both, remote order first.
  const bothAdd = mergeGarageChanges(
    { cars: [a, c], activeId: 'a' },
    { cars: [a, b], activeId: 'a' },
    { cars: [a], activeId: 'a' },
  );
  assert.deepEqual(bothAdd, { cars: [a, c, b], activeId: 'a' });

  // A remote removal is kept when this device did not change the car.
  assert.deepEqual(
    mergeGarageChanges(
      { cars: [b], activeId: 'b' },
      { cars: [a, b], activeId: 'a' },
      { cars: [a, b], activeId: 'a' },
    ),
    { cars: [b], activeId: 'b' },
  );

  // Older dirty data without a base keeps every car from both sides (never deletes).
  assert.deepEqual(
    planSync({
      remote: { garage: remote, places: null },
      local: { garage: { cars: [a], activeId: 'a' }, places: emptyPlaces() },
      owner: 'u1',
      userId: 'u1',
      dirty: { garage: true, places: false },
    }).apply.garage,
    { cars: [a, b, c], activeId: 'a' },
  );
});

test('a dirty Home or Work change keeps a change made on another device', () => {
  const home = place('h1', 'Ballarat');
  const work = place('w1', 'Geelong');
  const remoteHome = place('h2', 'Bendigo');
  const localHome = place('h3', 'Ballarat North');
  const remoteWork = place('w2', 'Werribee');
  // Offline here added Work; another device changed Home meanwhile.
  const plan = planSync({
    remote: { garage: null, places: { home: remoteHome, work: null } },
    local: { garage: emptyGarage(), places: { home, work } },
    owner: 'u1',
    userId: 'u1',
    dirty: { garage: false, places: true },
    placesBase: { home, work: null },
  });
  assert.deepEqual(plan.apply.places, { home: remoteHome, work });
  assert.deepEqual(plan.push.places, { home: remoteHome, work });
  assert.equal(plan.resetDirty, false);

  // A remote Work addition and removal of Home are kept when not changed here.
  assert.deepEqual(
    mergePlacesChanges(
      { home: null, work: remoteWork },
      { home, work: null },
      { home, work: null },
    ),
    { home: null, work: remoteWork },
  );

  // A local removal still applies when the account slot did not change.
  assert.deepEqual(
    mergePlacesChanges(
      { home, work: null },
      { home: null, work: null },
      { home, work: null },
    ),
    { home: null, work: null },
  );

  // Both changed the same slot: the local change wins.
  assert.deepEqual(
    mergePlacesChanges(
      { home: remoteHome, work: null },
      { home: localHome, work },
      { home, work: null },
    ),
    { home: localHome, work },
  );

  // Older dirty data without a base keeps the account's Home and local Work.
  assert.deepEqual(
    planSync({
      remote: { garage: null, places: { home: remoteHome, work: null } },
      local: { garage: emptyGarage(), places: { home, work } },
      owner: 'u1',
      userId: 'u1',
      dirty: { garage: false, places: true },
    }).apply.places,
    { home: remoteHome, work },
  );
});

test('garages and saved places compare by value, not by key order or blank nicknames', () => {
  const a = car('a');
  assert.ok(garageEqual({ cars: [a], activeId: 'a' }, { activeId: 'a', cars: [{ ...a }] }));
  assert.ok(!garageEqual({ cars: [a], activeId: 'a' }, { cars: [{ ...a, tankL: 55 }], activeId: 'a' }));
  assert.ok(garageEqual({ cars: [a], activeId: 'a' }, { cars: [{ ...a, nickname: '  ' }], activeId: 'a' }));
  assert.ok(!garageEqual({ cars: [{ ...a, custom: true }], activeId: 'a' }, { cars: [a], activeId: 'a' }));
  assert.ok(!garageEqual({ cars: [{ ...a, officialL100: 8.1 }], activeId: 'a' }, { cars: [a], activeId: 'a' }));
  const home = place('h1', 'Home');
  assert.ok(placesEqual(
    { home: { ...home, distance: 1200 }, work: null },
    { work: null, home: { distance: 1200, klass: 'Melbourne 3000', lat: -37.81, lng: 144.96, kind: 'address', name: 'Home', id: 'h1' } },
  ));
  assert.ok(!placesEqual({ home, work: null }, { home: null, work: null }));
});

test('a signed-in account copy stays pending until that account has loaded', () => {
  assert.equal(syncCopyPending(null, null), false);
  assert.equal(syncCopyPending(undefined, 'u1'), false);
  assert.equal(syncCopyPending('u1', null), true);
  assert.equal(syncCopyPending('u1', 'u2'), true);
  assert.equal(syncCopyPending('u1', 'u1'), false);
});

test('the garage limit matches account sync and blocks adding past it', () => {
  assert.equal(MAX_GARAGE_CARS, MAX_SYNC_CARS);
  const cars = Array.from({ length: MAX_GARAGE_CARS }, (_, i) => car(`limit-${i}`));
  assert.equal(garageIsFull({ cars: cars.slice(0, MAX_GARAGE_CARS - 1), activeId: 'limit-0' }), false);
  assert.equal(garageIsFull({ cars, activeId: 'limit-0' }), true);
  assert.equal(garageIsFull({ cars: [...cars, car('limit-extra')], activeId: 'limit-0' }), true);
  assert.equal(garageOverLimit({ cars, activeId: 'limit-0' }), false);
  assert.equal(garageOverLimit({ cars: [...cars, car('limit-extra')], activeId: 'limit-0' }), true);
});

test('a first sign-in merge keeps every car and flags a merged garage over the sync limit', () => {
  const remote: Garage = {
    cars: Array.from({ length: 30 }, (_, i) => car(`remote-${i}`)),
    activeId: 'remote-0',
  };
  const local: Garage = {
    cars: Array.from({ length: 30 }, (_, i) => car(`local-${i}`)),
    activeId: 'local-0',
  };
  const merged = mergeGarage(remote, local);
  assert.equal(merged.cars.length, 60);
  assert.equal(merged.activeId, 'remote-0');
  assert.equal(garageOverLimit(merged), true);
});

test('the sync owner, dirty flags and merge bases are kept safely in localStorage', () => {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
      removeItem: (key: string) => { store.delete(key); },
    },
  });
  try {
    assert.equal(loadSyncOwner(), null);
    assert.deepEqual(loadSyncDirty(), { garage: false, places: false });
    saveSyncOwner('u1');
    assert.equal(store.get(SYNC_OWNER_KEY), 'u1');
    assert.equal(loadSyncOwner(), 'u1');
    setSyncDirty('garage', true);
    assert.deepEqual(loadSyncDirty(), { garage: true, places: false });
    setSyncDirty('places', true);
    assert.deepEqual(loadSyncDirty(), { garage: true, places: true });
    setSyncDirty('garage', false);
    assert.deepEqual(loadSyncDirty(), { garage: false, places: true });
    store.set(SYNC_DIRTY_KEY, '{not json');
    assert.deepEqual(loadSyncDirty(), { garage: false, places: false });
    assert.deepEqual(loadLocalSync(), { garage: emptyGarage(), places: emptyPlaces() });
    assert.equal(loadSyncGarageBase(), null);
    const base = { cars: [car('a')], activeId: 'a' };
    saveSyncGarageBase(base);
    assert.equal(store.get(SYNC_GARAGE_BASE_KEY), JSON.stringify(base));
    assert.deepEqual(loadSyncGarageBase(), base);
    store.set(SYNC_GARAGE_BASE_KEY, '{not json');
    assert.equal(loadSyncGarageBase(), null);
    store.set(SYNC_GARAGE_BASE_KEY, JSON.stringify({ cars: [{ id: 'bad' }], activeId: 'bad' }));
    assert.equal(loadSyncGarageBase(), null);
    assert.equal(loadSyncPlacesBase(), null);
    const placesBase = { home: place('h1', 'Home'), work: null };
    saveSyncPlacesBase(placesBase);
    assert.equal(store.get(SYNC_PLACES_BASE_KEY), JSON.stringify(placesBase));
    assert.deepEqual(loadSyncPlacesBase(), placesBase);
    store.set(SYNC_PLACES_BASE_KEY, '{not json');
    assert.equal(loadSyncPlacesBase(), null);
    store.set(SYNC_PLACES_BASE_KEY, JSON.stringify({ home: { id: 'bad' }, work: null }));
    assert.equal(loadSyncPlacesBase(), null);
    assert.equal(loadSyncRev(), null);
    saveSyncRev(7);
    assert.equal(store.get(SYNC_REV_KEY), '7');
    assert.equal(loadSyncRev(), 7);
    store.set(SYNC_REV_KEY, '0');
    assert.equal(loadSyncRev(), 0);
    for (const bad of ['-1', '1.5', 'abc', '']) {
      store.set(SYNC_REV_KEY, bad);
      assert.equal(loadSyncRev(), null, `bad rev ${JSON.stringify(bad)}`);
    }
    saveSyncRev(null);
    assert.equal(store.has(SYNC_REV_KEY), false);
    assert.equal(loadSyncRev(), null);
  } finally {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});

test('the relay keeps octane, premium diesel, brands and load on a synced car', () => {
  const tuned = car('tuned', { minOctane: 98, brands: ['BP', 'Ampol'], load: 'camper' });
  const diesel = car('diesel', { fuel: 'DSL', premiumDiesel: true, load: 'roof' });
  const clean = cleanGarage({ cars: [tuned, diesel], activeId: 'diesel' });
  assert.deepEqual(clean, { cars: [tuned, diesel], activeId: 'diesel' });
  for (const bad of [
    { ...car('x'), minOctane: 100 },
    { ...car('x'), brands: [''] },
    { ...car('x'), brands: 'BP' },
    { ...car('x'), load: 'boat' },
    { ...car('x'), premiumDiesel: 'yes' },
  ]) {
    assert.equal(cleanGarage({ cars: [bad], activeId: 'x' }), null, `refuses ${JSON.stringify(bad)}`);
  }
});
