import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ApiResult } from '../src/data/account.ts';
import type { Car } from '../src/data/fuel.ts';
import type { Garage } from '../src/data/garage.ts';
import type { SavedPlaces } from '../src/data/savedPlaces.ts';
import {
  emptyGarage, emptyPlaces, type LocalSync, type SyncData, type SyncDirty,
} from '../src/data/sync.ts';
import { SYNC_LOAD_ERROR, SYNC_POLL_MS, SYNC_RETRY_MS, SyncEngine, type SyncDeps, type SyncStorage } from '../src/data/syncEngine.ts';

const car = (id: string): Car => ({
  id, year: 2021, make: 'Test', model: 'Car', variant: '', fuel: 'U91', l100: 8, hybrid: false, tankL: 50,
});

const place = (id: string, name: string): SavedPlaces['home'] => ({
  id, name, kind: 'town', lng: 144.96, lat: -37.81, klass: 'city',
});

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void };
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

const tick = async (rounds = 4) => {
  for (let i = 0; i < rounds; i++) await new Promise<void>((resolve) => setImmediate(resolve));
};

function createHarness(options: { local?: LocalSync; owner?: string | null; dirty?: SyncDirty; base?: Garage | null; placesBase?: SavedPlaces | null; rev?: number | null } = {}) {
  const cloneGarage = (garage: Garage): Garage => JSON.parse(JSON.stringify(garage)) as Garage;
  const clonePlaces = (places: SavedPlaces): SavedPlaces => JSON.parse(JSON.stringify(places)) as SavedPlaces;
  const cloneLocal = (local: LocalSync): LocalSync => ({
    garage: cloneGarage(local.garage),
    places: clonePlaces(local.places),
  });
  const okSync = (data: SyncData = { garage: null, places: null }, rev?: number): ApiResult<SyncData> => (
    rev === undefined ? { ok: true, data } : { ok: true, data, rev }
  );
  const fail = (status: number, retryable: boolean): ApiResult<SyncData> => ({ ok: false, error: `HTTP ${status}`, status, retryable });

  let local = cloneLocal(options.local ?? { garage: emptyGarage(), places: emptyPlaces() });
  let owner = options.owner ?? null;
  let dirty: SyncDirty = { ...(options.dirty ?? { garage: false, places: false }) };
  let base: Garage | null = options.base ? cloneGarage(options.base) : null;
  let placesBase: SavedPlaces | null = options.placesBase ? clonePlaces(options.placesBase) : null;
  let rev: number | null = options.rev ?? null;
  const timers = new Map<number, { fn: () => void; ms: number }>();
  let nextTimer = 1;
  const timerDelays: number[] = [];
  const pollDelays: number[] = [];
  const clearedTimers: number[] = [];
  const clearedPollTimers: number[] = [];
  const fetchCalls: { signal?: AbortSignal }[] = [];
  const pushCalls: { patch: { garage?: Garage; places?: SavedPlaces }; rev: number | null }[] = [];
  const applied: LocalSync[] = [];
  const loaded: (string | null)[] = [];
  const errors: (string | null)[] = [];
  let expired = 0;

  let fetchImpl: SyncDeps['fetchSync'] = async () => okSync();
  let pushImpl: SyncDeps['pushSync'] = async (patch) => {
    rev = (rev ?? 0) + 1;
    return okSync({
      garage: patch.garage ?? base ?? emptyGarage(),
      places: patch.places ?? placesBase ?? null,
    }, rev);
  };
  const storage: SyncStorage = {
    loadLocal: () => cloneLocal(local),
    loadOwner: () => owner,
    saveOwner: (id) => { owner = id; },
    loadDirty: () => ({ ...dirty }),
    setDirty: (section, value) => { dirty = { ...dirty, [section]: value }; },
    loadGarageBase: () => (base ? cloneGarage(base) : null),
    saveGarageBase: (garage) => { base = cloneGarage(garage); },
    loadPlacesBase: () => (placesBase ? clonePlaces(placesBase) : null),
    savePlacesBase: (places) => { placesBase = clonePlaces(places); },
    loadRev: () => rev,
    saveRev: (next) => { rev = next; },
  };
  const engine = new SyncEngine({
    fetchSync: (signal) => { fetchCalls.push({ signal }); return fetchImpl(signal); },
    pushSync: (patch, sentRev) => {
      pushCalls.push({
        patch: {
          ...(patch.garage ? { garage: cloneGarage(patch.garage) } : {}),
          ...(patch.places ? { places: JSON.parse(JSON.stringify(patch.places)) as SavedPlaces } : {}),
        },
        rev: sentRev,
      });
      return pushImpl(patch, sentRev);
    },
    storage,
    applyLocal: (next) => {
      local = cloneLocal(next);
      applied.push(cloneLocal(next));
    },
    onLoaded: (id) => loaded.push(id),
    onLoadError: (message) => errors.push(message),
    onSessionExpired: () => { expired += 1; },
    setTimer: (fn, ms) => {
      const id = nextTimer++;
      timers.set(id, { fn, ms });
      if (ms === SYNC_POLL_MS) pollDelays.push(ms);
      else timerDelays.push(ms);
      return id;
    },
    clearTimer: (handle) => {
      const id = handle as number;
      const ms = timers.get(id)?.ms;
      if (ms === SYNC_POLL_MS) clearedPollTimers.push(id);
      else clearedTimers.push(id);
      timers.delete(id);
    },
  });

  return {
    engine, storage, okSync, fail, fetchCalls, pushCalls, applied, loaded, errors, timerDelays, pollDelays, clearedTimers, clearedPollTimers,
    get local() { return local; },
    set local(next: LocalSync) { local = cloneLocal(next); },
    get owner() { return owner; },
    get dirty() { return dirty; },
    get base() { return base; },
    get rev() { return rev; },
    set rev(next: number | null) { rev = next; },
    get expired() { return expired; },
    setFetch(fn: SyncDeps['fetchSync']) { fetchImpl = fn; },
    setPush(fn: SyncDeps['pushSync']) { pushImpl = fn; },
    timerCount: () => [...timers.values()].filter((t) => t.ms !== SYNC_POLL_MS).length,
    pollTimerCount: () => [...timers.values()].filter((t) => t.ms === SYNC_POLL_MS).length,
    fireTimers() {
      for (const [id, timer] of [...timers]) {
        if (timer.ms === SYNC_POLL_MS) continue;
        timers.delete(id);
        timer.fn();
      }
    },
    firePollTimers() {
      for (const [id, timer] of [...timers]) {
        if (timer.ms !== SYNC_POLL_MS) continue;
        timers.delete(id);
        timer.fn();
      }
    },
  };
}

test('edits wait until the signed-in account copy loads, and signed-out edits stay local', async () => {
  const h = createHarness({ owner: 'u1' });
  const remote: Garage = { cars: [car('remote')], activeId: 'remote' };
  h.setFetch(async () => h.okSync({ garage: remote, places: null }));
  h.engine.setAccount({ id: 'u1' });
  assert.equal(h.engine.isLocked(), true);

  const early: Garage = { cars: [car('early')], activeId: 'early' };
  h.local = { garage: early, places: emptyPlaces() };
  assert.equal(await h.engine.pushSection('garage', early), false);
  assert.equal(h.dirty.garage, false);
  assert.equal(h.pushCalls.length, 0);

  await h.engine.syncNow();
  assert.equal(h.engine.isLocked(), false);
  assert.deepEqual(h.loaded, ['u1']);
  assert.deepEqual(h.local.garage, remote);
  assert.deepEqual(h.base, remote);

  const next: Garage = { cars: [car('remote'), car('added')], activeId: 'added' };
  h.local = { garage: next, places: emptyPlaces() };
  assert.equal(await h.engine.pushSection('garage', next), true);
  assert.equal(h.pushCalls.length, 1);
  assert.equal(h.dirty.garage, false);
  assert.deepEqual(h.base, next);

  const signedOut = createHarness();
  const localOnly: Garage = { cars: [car('local')], activeId: 'local' };
  assert.equal(await signedOut.engine.pushSection('garage', localOnly), false);
  assert.equal(signedOut.dirty.garage, true);
  assert.equal(signedOut.pushCalls.length, 0);
});

test('a slow load or send from an older sign-in is ignored after an account switch', async () => {
  const h = createHarness({ owner: 'uA' });
  const oldPull = deferred<ApiResult<SyncData>>();
  let fetchCount = 0;
  h.setFetch(() => {
    fetchCount += 1;
    return fetchCount === 1
      ? oldPull.promise
      : Promise.resolve(h.okSync({ garage: { cars: [car('b')], activeId: 'b' }, places: null }));
  });
  h.engine.setAccount({ id: 'uA' });
  const oldSync = h.engine.syncNow();
  await tick();
  assert.equal(h.fetchCalls.length, 1);
  assert.equal(h.fetchCalls[0].signal?.aborted, false);

  h.engine.setAccount({ id: 'uB' });
  assert.equal(h.fetchCalls[0].signal?.aborted, true);
  assert.equal(h.engine.isLocked(), true);
  await h.engine.syncNow();
  await tick();
  // B waits for A's held load to finish, then loads its own copy.
  assert.equal(h.fetchCalls.length, 1);
  oldPull.resolve(h.okSync({ garage: { cars: [car('a')], activeId: 'a' }, places: null }));
  await oldSync;
  await tick(6);
  assert.equal(h.fetchCalls.length, 2);
  assert.deepEqual(h.applied.at(-1)?.garage, { cars: [car('b')], activeId: 'b' });
  assert.equal(h.owner, 'uB');
  assert.deepEqual(h.loaded, ['uB']);

  const send = createHarness({
    owner: 'uA',
    base: { cars: [car('a')], activeId: 'a' },
    local: { garage: { cars: [car('a')], activeId: 'a' }, places: emptyPlaces() },
  });
  let sendFetch = 0;
  send.setFetch(async () => {
    sendFetch += 1;
    return send.okSync({
      garage: sendFetch === 1 ? { cars: [car('a')], activeId: 'a' } : { cars: [car('b')], activeId: 'b' },
      places: null,
    });
  });
  send.engine.setAccount({ id: 'uA' });
  await send.engine.syncNow();
  const oldPush = deferred<ApiResult<SyncData>>();
  send.setPush(() => oldPush.promise);
  const edited: Garage = { cars: [car('a'), car('x')], activeId: 'x' };
  send.local = { garage: edited, places: emptyPlaces() };
  const stale = send.engine.pushSection('garage', edited);
  await tick();
  assert.equal(send.pushCalls.length, 1);

  send.engine.setAccount({ id: 'uB' });
  const bLoad = send.engine.syncNow();
  await tick();
  // B waits for A's held send; the stale reply is ignored, then B loads its copy.
  assert.equal(send.fetchCalls.length, 1);
  oldPush.resolve(send.okSync({ garage: edited, places: null }));
  assert.equal(await stale, false);
  await bLoad;
  assert.equal(send.owner, 'uB');
  assert.deepEqual(send.base, { cars: [car('b')], activeId: 'b' });
  assert.deepEqual(send.local.garage, { cars: [car('b')], activeId: 'b' });
  assert.equal(send.dirty.garage, false);
});

test('a pull waits for an earlier send, and an edit made during a pull waits and is kept', async () => {
  const a: Garage = { cars: [car('a')], activeId: 'a' };
  const h = createHarness({ owner: 'u1', base: a, local: { garage: a, places: emptyPlaces() } });
  h.setFetch(async () => h.okSync({ garage: a, places: null }));
  h.engine.setAccount({ id: 'u1' });
  await h.engine.syncNow();
  assert.equal(h.fetchCalls.length, 1);

  const pushGate = deferred<ApiResult<SyncData>>();
  h.setPush(() => pushGate.promise);
  const added: Garage = { cars: [car('a'), car('b')], activeId: 'a' };
  h.local = { garage: added, places: emptyPlaces() };
  const push = h.engine.pushSection('garage', added);
  await tick();
  assert.equal(h.pushCalls.length, 1);
  const afterPush = h.engine.syncNow();
  await tick();
  assert.equal(h.fetchCalls.length, 1);
  pushGate.resolve(h.okSync({ garage: added, places: null }));
  assert.equal(await push, true);
  await tick();
  assert.equal(h.fetchCalls.length, 2);
  await afterPush;

  const pullGate = deferred<ApiResult<SyncData>>();
  h.setFetch(() => pullGate.promise);
  h.setPush(async (patch) => h.okSync({ garage: patch.garage ?? emptyGarage(), places: null }));
  const refresh = h.engine.syncNow();
  await tick();
  assert.equal(h.fetchCalls.length, 3);
  const during: Garage = { cars: [car('a'), car('b'), car('c')], activeId: 'c' };
  h.local = { garage: during, places: emptyPlaces() };
  const edit = h.engine.pushSection('garage', during);
  await tick();
  assert.equal(h.pushCalls.length, 1);
  assert.equal(h.dirty.garage, true);
  pullGate.resolve(h.okSync({ garage: added, places: null }));
  await refresh;
  await edit;
  await tick();
  assert.deepEqual(h.local.garage, during);
  assert.deepEqual(h.pushCalls.at(-1)?.patch.garage, during);
  assert.equal(h.dirty.garage, false);
});

test('a second pull requested during a pull runs once after the first', async () => {
  const a: Garage = { cars: [car('a')], activeId: 'a' };
  const h = createHarness({ owner: 'u1', base: a, local: { garage: a, places: emptyPlaces() } });
  const first = deferred<ApiResult<SyncData>>();
  let fetchCount = 0;
  h.setFetch(() => {
    fetchCount += 1;
    if (fetchCount === 1) return Promise.resolve(h.okSync({ garage: a, places: null }));
    if (fetchCount === 2) return first.promise;
    return Promise.resolve(h.okSync({ garage: a, places: null }));
  });
  h.engine.setAccount({ id: 'u1' });
  await h.engine.syncNow();
  assert.equal(h.fetchCalls.length, 1);
  const one = h.engine.syncNow();
  await tick();
  assert.equal(h.fetchCalls.length, 2);
  await h.engine.syncNow();
  await tick();
  assert.equal(h.fetchCalls.length, 2);
  first.resolve(h.okSync({ garage: a, places: null }));
  await one;
  await tick(6);
  assert.equal(h.fetchCalls.length, 3);
});

test('sends run in order and clear dirty only when the latest local copy was sent', async () => {
  const a: Garage = { cars: [car('a')], activeId: 'a' };
  const h = createHarness({ owner: 'u1', base: a, local: { garage: a, places: emptyPlaces() } });
  h.setFetch(async () => h.okSync({ garage: a, places: null }));
  h.engine.setAccount({ id: 'u1' });
  await h.engine.syncNow();

  const first = deferred<ApiResult<SyncData>>();
  const sent: string[][] = [];
  h.setPush((patch) => {
    sent.push((patch.garage?.cars ?? []).map((c) => c.id));
    if (sent.length === 1) return first.promise;
    return Promise.resolve(h.okSync({ garage: patch.garage ?? emptyGarage(), places: null }));
  });
  const v1: Garage = { cars: [car('a'), car('b')], activeId: 'a' };
  h.local = { garage: v1, places: emptyPlaces() };
  const p1 = h.engine.pushSection('garage', v1);
  const v2: Garage = { cars: [car('a'), car('b'), car('c')], activeId: 'c' };
  h.local = { garage: v2, places: emptyPlaces() };
  const p2 = h.engine.pushSection('garage', v2);
  await tick();
  assert.deepEqual(sent, [['a', 'b']]);
  first.resolve(h.okSync({ garage: v1, places: null }));
  assert.equal(await p1, true);
  assert.equal(await p2, true);
  assert.deepEqual(sent, [['a', 'b'], ['a', 'b', 'c']]);
  assert.equal(h.dirty.garage, false);
  assert.deepEqual(h.base, v2);
});

test('temporary load and push failures retry on the 10 s timer and a later success clears it', async () => {
  const a: Garage = { cars: [car('a')], activeId: 'a' };
  const h = createHarness({ owner: 'u1', base: a, local: { garage: a, places: emptyPlaces() } });
  let loads = 0;
  h.setFetch(async () => {
    loads += 1;
    if (loads === 1) return h.fail(503, true);
    return h.okSync({ garage: a, places: null });
  });
  h.engine.setAccount({ id: 'u1' });
  await h.engine.syncNow();
  assert.equal(h.fetchCalls.length, 1);
  assert.deepEqual(h.timerDelays, [SYNC_RETRY_MS]);
  assert.equal(h.timerCount(), 1);
  assert.deepEqual(h.errors, []);
  assert.equal(h.engine.isLocked(), true);

  h.fireTimers();
  await tick();
  assert.equal(h.fetchCalls.length, 2);
  assert.equal(h.engine.isLocked(), false);
  assert.equal(h.timerCount(), 0);

  h.setFetch(async () => h.okSync({ garage: a, places: null }));
  let sends = 0;
  h.setPush(async (patch) => {
    sends += 1;
    if (sends === 1) return h.fail(429, true);
    return h.okSync({ garage: patch.garage ?? emptyGarage(), places: null });
  });
  const added: Garage = { cars: [car('a'), car('b')], activeId: 'b' };
  h.local = { garage: added, places: emptyPlaces() };
  assert.equal(await h.engine.pushSection('garage', added), false);
  assert.equal(h.dirty.garage, true);
  assert.equal(h.timerCount(), 1);
  assert.equal(h.timerDelays.at(-1), SYNC_RETRY_MS);
  const fetchesBefore = h.fetchCalls.length;
  h.fireTimers();
  await tick(6);
  assert.equal(h.fetchCalls.length, fetchesBefore + 1);
  assert.equal(h.pushCalls.length, 2);
  assert.equal(h.dirty.garage, false);
  assert.equal(h.timerCount(), 0);
});

test('rejected sessions and bad sync failures stop without retrying or a load spinner', async () => {
  const bad = createHarness({ owner: 'u1' });
  bad.setFetch(async () => bad.fail(400, false));
  bad.engine.setAccount({ id: 'u1' });
  await bad.engine.syncNow();
  assert.equal(bad.errors.at(-1), SYNC_LOAD_ERROR);
  assert.equal(bad.timerCount(), 0);
  assert.equal(bad.expired, 0);
  assert.equal(bad.engine.isLocked(), true);

  const expired = createHarness({ owner: 'u1' });
  expired.setFetch(async () => expired.fail(401, false));
  expired.engine.setAccount({ id: 'u1' });
  await expired.engine.syncNow();
  assert.equal(expired.expired, 1);
  assert.equal(expired.timerCount(), 0);
  assert.deepEqual(expired.errors, []);

  const a: Garage = { cars: [car('a')], activeId: 'a' };
  const pushBad = createHarness({ owner: 'u1', base: a, local: { garage: a, places: emptyPlaces() } });
  pushBad.setFetch(async () => pushBad.okSync({ garage: a, places: null }));
  pushBad.engine.setAccount({ id: 'u1' });
  await pushBad.engine.syncNow();
  pushBad.setPush(async () => pushBad.fail(400, false));
  const added: Garage = { cars: [car('a'), car('b')], activeId: 'b' };
  pushBad.local = { garage: added, places: emptyPlaces() };
  assert.equal(await pushBad.engine.pushSection('garage', added), false);
  assert.equal(pushBad.dirty.garage, true);
  assert.equal(pushBad.expired, 0);
  assert.equal(pushBad.timerCount(), 0);
  assert.deepEqual(pushBad.errors, []);

  pushBad.setPush(async () => pushBad.fail(403, false));
  const cleared: Garage = { cars: [car('a')], activeId: 'a' };
  pushBad.local = { garage: cleared, places: emptyPlaces() };
  assert.equal(await pushBad.engine.pushSection('garage', cleared), false);
  assert.equal(pushBad.expired, 1);
  assert.equal(pushBad.timerCount(), 0);
  assert.equal(pushBad.dirty.garage, true);
});

test('an account change or going offline cancels a scheduled retry', async () => {
  const h = createHarness({ owner: 'u1' });
  h.setFetch(async () => h.fail(503, true));
  h.engine.setAccount({ id: 'u1' });
  await h.engine.syncNow();
  assert.equal(h.timerCount(), 1);
  h.engine.setAccount({ id: 'u2' });
  assert.equal(h.timerCount(), 0);
  assert.equal(h.clearedTimers.length, 1);

  const a: Garage = { cars: [car('a')], activeId: 'a' };
  const other = createHarness({ owner: 'u1', base: a, local: { garage: a, places: emptyPlaces() } });
  other.setFetch(async () => other.okSync({ garage: a, places: null }));
  other.engine.setAccount({ id: 'u1' });
  await other.engine.syncNow();
  other.setPush(async () => other.fail(503, true));
  const added: Garage = { cars: [car('a'), car('b')], activeId: 'b' };
  other.local = { garage: added, places: emptyPlaces() };
  assert.equal(await other.engine.pushSection('garage', added), false);
  assert.equal(other.timerCount(), 1);
  other.engine.setOnline(false);
  assert.equal(other.timerCount(), 0);
  assert.equal(other.clearedTimers.length, 1);
  const newer: Garage = { cars: [car('a'), car('b'), car('c')], activeId: 'c' };
  other.local = { garage: newer, places: emptyPlaces() };
  assert.equal(await other.engine.pushSection('garage', newer), false);
  assert.equal(other.pushCalls.length, 1);
  assert.equal(other.timerCount(), 0);
});

test('an over-limit garage stays local and dirty without a send', async () => {
  const h = createHarness({ owner: 'u1', base: emptyGarage(), local: { garage: emptyGarage(), places: emptyPlaces() } });
  h.setFetch(async () => h.okSync({ garage: emptyGarage(), places: null }));
  h.engine.setAccount({ id: 'u1' });
  await h.engine.syncNow();
  const big: Garage = { cars: Array.from({ length: 51 }, (_, i) => car(`limit-${i}`)), activeId: 'limit-0' };
  h.local = { garage: big, places: emptyPlaces() };
  assert.equal(await h.engine.pushSection('garage', big), false);
  assert.equal(h.dirty.garage, true);
  assert.equal(h.pushCalls.length, 0);
  assert.equal(h.timerCount(), 0);
});

test('a stale online garage send conflicts, pulls the other device change, merges and retries', async () => {
  const base: Garage = { cars: [car('a')], activeId: 'a' };
  const remote: Garage = { cars: [car('a'), car('remote-add')], activeId: 'a' };
  const h = createHarness({ owner: 'u1', base, local: { garage: base, places: emptyPlaces() } });
  // First load: this browser sees revision 4.
  h.setFetch(async () => h.okSync({ garage: base, places: null }, 4));
  h.engine.setAccount({ id: 'u1' });
  await h.engine.syncNow();
  assert.equal(h.rev, 4);
  assert.equal(h.pushCalls.length, 0);

  // Another device adds a car (server revision 5). This browser edits while
  // still at revision 4, so its send is refused.
  h.setFetch(async () => h.okSync({ garage: remote, places: null }, 5));
  h.setPush(async (patch, sentRev) => {
    if (sentRev !== 5) return h.fail(409, false);
    return h.okSync({ garage: patch.garage ?? emptyGarage(), places: null }, 6);
  });
  const removed: Garage = { cars: [], activeId: null };
  h.local = { garage: removed, places: emptyPlaces() };
  assert.equal(await h.engine.pushSection('garage', removed), false);
  await tick(10);

  const merged: Garage = { cars: [car('remote-add')], activeId: 'remote-add' };
  assert.deepEqual(h.pushCalls.map((c) => c.rev), [4, 5]);
  assert.deepEqual(h.pushCalls.at(-1)?.patch.garage, merged);
  assert.equal(h.fetchCalls.length, 2);
  assert.deepEqual(h.local.garage, merged);
  assert.deepEqual(h.applied.at(-1)?.garage, merged);
  assert.equal(h.dirty.garage, false);
  assert.deepEqual(h.base, merged);
  assert.equal(h.rev, 6);
});

test('a stale online places send conflicts, pulls the other device change, merges and retries', async () => {
  const home = place('home', 'Ballarat');
  const placesBase: SavedPlaces = { home, work: null };
  const remote: SavedPlaces = { home: place('bendigo', 'Bendigo'), work: null };
  const h = createHarness({
    owner: 'u1', placesBase, local: { garage: emptyGarage(), places: placesBase },
  });
  h.setFetch(async () => h.okSync({ garage: null, places: placesBase }, 10));
  h.engine.setAccount({ id: 'u1' });
  await h.engine.syncNow();
  assert.equal(h.rev, 10);

  h.setFetch(async () => h.okSync({ garage: null, places: remote }, 11));
  h.setPush(async (patch, sentRev) => {
    if (sentRev !== 11) return h.fail(409, false);
    return h.okSync({ garage: null, places: patch.places ?? emptyPlaces() }, 12);
  });
  const local: SavedPlaces = { home, work: place('geelong', 'Geelong') };
  h.local = { garage: emptyGarage(), places: local };
  assert.equal(await h.engine.pushSection('places', local), false);
  await tick(10);

  const merged: SavedPlaces = { home: place('bendigo', 'Bendigo'), work: place('geelong', 'Geelong') };
  assert.deepEqual(h.pushCalls.map((c) => c.rev), [10, 11]);
  assert.deepEqual(h.pushCalls.at(-1)?.patch.places, merged);
  assert.equal(h.fetchCalls.length, 2);
  assert.deepEqual(h.local.places, merged);
  assert.deepEqual(h.applied.at(-1)?.places, merged);
  assert.equal(h.dirty.places, false);
  assert.equal(h.rev, 12);
});

test('when writes keep colliding with another device, the engine backs off to the retry timer', async () => {
  const base: Garage = { cars: [car('a')], activeId: 'a' };
  const h = createHarness({ owner: 'u1', base, local: { garage: base, places: emptyPlaces() } });
  h.setFetch(async () => h.okSync({ garage: base, places: null }, 1));
  h.engine.setAccount({ id: 'u1' });
  await h.engine.syncNow();
  h.setFetch(async () => h.okSync({ garage: base, places: null }, 2));
  h.setPush(async () => h.fail(409, false));
  const added: Garage = { cars: [car('a'), car('b')], activeId: 'a' };
  h.local = { garage: added, places: emptyPlaces() };
  assert.equal(await h.engine.pushSection('garage', added), false);
  await tick(12);

  assert.equal(h.pushCalls.length, 3);
  assert.equal(h.fetchCalls.length, 3);
  assert.equal(h.timerCount(), 1);
  assert.equal(h.timerDelays.at(-1), SYNC_RETRY_MS);
  assert.equal(h.dirty.garage, true);

  h.fireTimers();
  await tick(12);
  assert.equal(h.pushCalls.length, 4);
  assert.equal(h.fetchCalls.length, 4);
  assert.equal(h.timerCount(), 1);
  assert.equal(h.dirty.garage, true);
});

test('two dirty sections push in order, each with the latest copy revision', async () => {
  const a = car('a');
  const home = place('home', 'Ballarat');
  const base: Garage = { cars: [a], activeId: 'a' };
  const placesBase: SavedPlaces = { home, work: null };
  const h = createHarness({ owner: 'u1', base, placesBase, local: { garage: base, places: placesBase } });
  h.setFetch(async () => h.okSync({ garage: base, places: placesBase }, 3));
  h.engine.setAccount({ id: 'u1' });
  await h.engine.syncNow();
  assert.equal(h.rev, 3);

  // Both sections change while offline.
  h.engine.setOnline(false);
  const localGarage: Garage = { cars: [a, car('local-add')], activeId: 'a' };
  const localPlaces: SavedPlaces = { home, work: place('geelong', 'Geelong') };
  h.local = { garage: localGarage, places: localPlaces };
  assert.equal(await h.engine.pushSection('garage', localGarage), false);
  assert.equal(await h.engine.pushSection('places', localPlaces), false);
  assert.deepEqual(h.dirty, { garage: true, places: true });
  assert.equal(h.pushCalls.length, 0);
  h.engine.setOnline(true);

  // The account copy moved on: another device added a car and changed Home.
  const remoteGarage: Garage = { cars: [a, car('remote-add')], activeId: 'a' };
  const remotePlaces: SavedPlaces = { home: place('bendigo', 'Bendigo'), work: null };
  h.setFetch(async () => h.okSync({ garage: remoteGarage, places: remotePlaces }, 4));
  const sent: { rev: number | null; cars: string[] | null; home: string | null }[] = [];
  h.setPush(async (patch, sentRev) => {
    sent.push({
      rev: sentRev,
      cars: patch.garage ? patch.garage.cars.map((c) => c.id) : null,
      home: patch.places?.home?.name ?? null,
    });
    const nextRev = (sentRev ?? 0) + 1;
    if (patch.garage) return h.okSync({ garage: patch.garage, places: remotePlaces }, nextRev);
    return h.okSync({ garage: remoteGarage, places: patch.places ?? emptyPlaces() }, nextRev);
  });
  await h.engine.syncNow();

  assert.deepEqual(sent, [
    { rev: 4, cars: ['a', 'remote-add', 'local-add'], home: null },
    { rev: 5, cars: null, home: 'Bendigo' },
  ]);
  assert.deepEqual(h.local.garage, { cars: [a, car('remote-add'), car('local-add')], activeId: 'a' });
  assert.deepEqual(h.local.places, { home: place('bendigo', 'Bendigo'), work: place('geelong', 'Geelong') });
  assert.deepEqual(h.dirty, { garage: false, places: false });
  assert.equal(h.rev, 6);
});

test('a signed-in engine polls for other-device changes and applies them without marking local data dirty', async () => {
  const a = car('a');
  const base: Garage = { cars: [a], activeId: 'a' };
  const h = createHarness({ owner: 'u1', base, local: { garage: base, places: emptyPlaces() } });
  let remote: Garage = base;
  let rev = 1;
  h.setFetch(async () => h.okSync({ garage: remote, places: null }, rev));
  h.engine.setAccount({ id: 'u1' });
  await h.engine.syncNow();
  assert.equal(h.fetchCalls.length, 1);
  assert.equal(h.pollTimerCount(), 1);
  assert.equal(h.timerCount(), 0);
  assert.deepEqual(h.pollDelays, [SYNC_POLL_MS]);

  // Another device adds a car; the next background pull brings it in by itself.
  remote = { cars: [a, car('remote-add')], activeId: 'remote-add' };
  rev = 2;
  h.firePollTimers();
  await tick(8);
  assert.equal(h.fetchCalls.length, 2);
  assert.deepEqual(h.local.garage, remote);
  assert.deepEqual(h.applied.at(-1)?.garage, remote);
  assert.deepEqual(h.base, remote);
  assert.equal(h.owner, 'u1');
  assert.equal(h.dirty.garage, false);
  assert.equal(h.pushCalls.length, 0);
  assert.equal(h.pollTimerCount(), 1);
});

test('poll timers do not stack, do not run offline or signed out, and stop on dispose', async () => {
  const h = createHarness({ owner: 'u1' });
  h.setFetch(async () => h.okSync());
  h.engine.setOnline(true);
  assert.equal(h.pollTimerCount(), 0);
  h.engine.setAccount({ id: 'u1' });
  assert.equal(h.pollTimerCount(), 1);
  // Repeated calls must keep the one timer instead of adding more.
  h.engine.setAccount({ id: 'u1' });
  h.engine.setOnline(true);
  h.engine.setOnline(true);
  assert.equal(h.pollTimerCount(), 1);
  assert.equal(h.pollDelays.length, 1);

  h.engine.setOnline(false);
  assert.equal(h.pollTimerCount(), 0);
  assert.equal(h.clearedPollTimers.length, 1);
  h.firePollTimers();
  await tick();
  assert.equal(h.fetchCalls.length, 0);

  h.engine.setOnline(true);
  assert.equal(h.pollTimerCount(), 1);
  h.engine.setAccount(null);
  assert.equal(h.pollTimerCount(), 0);
  h.firePollTimers();
  await tick();
  assert.equal(h.fetchCalls.length, 0);

  h.engine.setAccount({ id: 'u1' });
  assert.equal(h.pollTimerCount(), 1);
  h.engine.dispose();
  assert.equal(h.pollTimerCount(), 0);
  h.engine.setOnline(true);
  h.engine.setAccount({ id: 'u1' });
  assert.equal(h.pollTimerCount(), 0);
  h.firePollTimers();
  await tick();
  assert.equal(h.fetchCalls.length, 0);
});

test('a hidden tab skips a poll tick but keeps the schedule, and a failed pull does not stop polling', async () => {
  const h = createHarness({ owner: 'u1' });
  h.setFetch(async () => h.okSync());
  h.engine.setAccount({ id: 'u1' });
  const g = globalThis as { document?: { visibilityState: string } };
  const hadDocument = Object.prototype.hasOwnProperty.call(globalThis, 'document');
  const previous = g.document;
  Object.defineProperty(globalThis, 'document', { value: { visibilityState: 'hidden' }, configurable: true, writable: true });
  try {
    h.firePollTimers();
    await tick();
    assert.equal(h.fetchCalls.length, 0);
    assert.equal(h.pollTimerCount(), 1);

    if (g.document) g.document.visibilityState = 'visible';
    h.firePollTimers();
    await tick();
    assert.equal(h.fetchCalls.length, 1);
    assert.equal(h.pollTimerCount(), 1);
  } finally {
    if (hadDocument) Object.defineProperty(globalThis, 'document', { value: previous, configurable: true, writable: true });
    else delete g.document;
  }

  h.setFetch(async () => h.fail(503, true));
  h.firePollTimers();
  await tick(6);
  assert.equal(h.fetchCalls.length, 2);
  assert.equal(h.pollTimerCount(), 1);
  assert.equal(h.timerCount(), 1);
});

test('a poll tick during an in-flight pull queues one follow-up pull only', async () => {
  const a = car('a');
  const base: Garage = { cars: [a], activeId: 'a' };
  const h = createHarness({ owner: 'u1', base, local: { garage: base, places: emptyPlaces() } });
  const held = deferred<ApiResult<SyncData>>();
  let loads = 0;
  h.setFetch(() => {
    loads += 1;
    if (loads === 1) return Promise.resolve(h.okSync({ garage: base, places: null }));
    if (loads === 2) return held.promise;
    return Promise.resolve(h.okSync({ garage: base, places: null }));
  });
  h.engine.setAccount({ id: 'u1' });
  await h.engine.syncNow();
  assert.equal(h.fetchCalls.length, 1);

  h.firePollTimers();
  await tick();
  assert.equal(h.fetchCalls.length, 2);
  h.firePollTimers();
  await tick();
  assert.equal(h.fetchCalls.length, 2);
  held.resolve(h.okSync({ garage: base, places: null }));
  await tick(10);
  assert.equal(h.fetchCalls.length, 3);
  assert.equal(h.pollTimerCount(), 1);
});

test('an edit made while signed out stays dirty and merges when the same account signs back in', async () => {
  const a = car('a');
  const base: Garage = { cars: [a], activeId: 'a' };
  // Signed out, with data from an earlier session of account u1.
  const h = createHarness({ owner: 'u1', base, local: { garage: base, places: emptyPlaces() } });
  const removed: Garage = { cars: [], activeId: null };
  h.local = { garage: removed, places: emptyPlaces() };
  assert.equal(await h.engine.pushSection('garage', removed), false);
  assert.equal(h.dirty.garage, true);
  assert.equal(h.pushCalls.length, 0);

  // Signing back in merges the signed-out edit with the account copy.
  const remote: Garage = { cars: [a, car('remote-add')], activeId: 'a' };
  h.setFetch(async () => h.okSync({ garage: remote, places: null }, 2));
  h.setPush(async (patch, sentRev) => h.okSync({ garage: patch.garage ?? emptyGarage(), places: null }, (sentRev ?? 0) + 1));
  h.engine.setAccount({ id: 'u1' });
  await h.engine.syncNow();

  const merged: Garage = { cars: [car('remote-add')], activeId: 'remote-add' };
  assert.equal(h.pushCalls.length, 1);
  assert.equal(h.pushCalls[0].rev, 2);
  assert.deepEqual(h.pushCalls[0].patch.garage, merged);
  assert.deepEqual(h.local.garage, merged);
  assert.deepEqual(h.base, merged);
  assert.equal(h.dirty.garage, false);
  assert.equal(h.rev, 3);
});
