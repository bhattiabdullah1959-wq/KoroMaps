import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHOTO_DB, clearKoroKeys, deleteDeviceData, isKoroKey } from '../src/data/deviceData.ts';

function fakeStorage(initial: Record<string, string>) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    get length() { return map.size; },
    key(i: number) { return [...map.keys()][i] ?? null; },
    getItem(key: string) { return map.get(key) ?? null; },
    setItem(key: string, value: string) { map.set(key, value); },
    removeItem(key: string) { map.delete(key); },
  };
}

type Descriptor = PropertyDescriptor | undefined;

function setGlobal(name: string, value: unknown): Descriptor {
  const before = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  return before;
}

function restoreGlobal(name: string, before: Descriptor) {
  if (before) Object.defineProperty(globalThis, name, before);
  else delete (globalThis as Record<string, unknown>)[name];
}

test('Koro Maps keys are told apart from other apps on the same site, and only Koro Maps keys are cleared', () => {
  assert.equal(isKoroKey('michi.garage.v1'), true);
  assert.equal(isKoroKey('michi-tracks-v1'), true);
  assert.equal(isKoroKey('michi.sos.mule.v1'), true);
  assert.equal(isKoroKey('other-app'), false);
  assert.equal(isKoroKey('michi'), false);
  assert.equal(isKoroKey('not-michi.garage'), false);

  const storage = fakeStorage({
    'michi.garage.v1': '{"cars":[]}',
    'michi.theme': 'dark',
    'michi.places.v1': '{}',
    'michi-tracks-v1': '[]',
    'michi-client-id': 'tab-1',
    'other-app': 'keep me',
    'theme': 'keep me too',
  });
  assert.equal(clearKoroKeys(storage), 5);
  assert.deepEqual([...storage.map.keys()].sort(), ['other-app', 'theme']);
  assert.equal(clearKoroKeys(storage), 0, 'a second clear finds nothing left');
  assert.equal(clearKoroKeys(null), 0);
  assert.equal(clearKoroKeys(undefined), 0);
});

test('delete all device data removes Koro Maps keys, photos and saved copies, and leaves other apps alone', async () => {
  const local = fakeStorage({ 'michi.garage.v1': '{"cars":[]}', 'michi.theme': 'dark', 'other-app': 'keep' });
  const session = fakeStorage({ 'michi-client-id': 'tab-1', 'other-tab': 'keep' });
  const cachesLeft = new Set(['michi-shell-abc123', 'michi-shell-old-new', 'other-cache']);
  const deletedCaches: string[] = [];
  let deletedDb: string | null = null;

  const beforeLocal = setGlobal('localStorage', local);
  const beforeSession = setGlobal('sessionStorage', session);
  const beforeCaches = setGlobal('caches', {
    keys: async () => [...cachesLeft],
    delete: async (name: string) => {
      deletedCaches.push(name);
      cachesLeft.delete(name);
      return true;
    },
  });
  const beforeIdb = setGlobal('indexedDB', {
    deleteDatabase: (name: string) => {
      deletedDb = name;
      const req: { onsuccess?: () => void; onerror?: () => void; onblocked?: () => void } = {};
      queueMicrotask(() => req.onsuccess?.());
      return req;
    },
  });
  try {
    const outcome = await deleteDeviceData();
    assert.deepEqual(outcome, { ok: true, message: '' });
    assert.deepEqual([...local.map.keys()], ['other-app']);
    assert.deepEqual([...session.map.keys()], ['other-tab']);
    assert.deepEqual(deletedCaches.sort(), ['michi-shell-abc123', 'michi-shell-old-new']);
    assert.deepEqual([...cachesLeft], ['other-cache']);
    assert.equal(deletedDb, PHOTO_DB);
  } finally {
    restoreGlobal('localStorage', beforeLocal);
    restoreGlobal('sessionStorage', beforeSession);
    restoreGlobal('caches', beforeCaches);
    restoreGlobal('indexedDB', beforeIdb);
  }
});

test('delete all device data says so when a saved copy or a photo store cannot be removed', async () => {
  const local = fakeStorage({ 'michi.garage.v1': '{}', 'michi.theme': 'auto' });
  const beforeLocal = setGlobal('localStorage', local);
  const beforeSession = setGlobal('sessionStorage', fakeStorage({}));
  const beforeCaches = setGlobal('caches', {
    keys: async () => ['michi-shell-stuck'],
    delete: async () => false,
  });
  const beforeIdb = setGlobal('indexedDB', {
    deleteDatabase: () => {
      const req: { onsuccess?: () => void; onerror?: () => void; onblocked?: () => void } = {};
      queueMicrotask(() => req.onblocked?.());
      return req;
    },
  });
  try {
    const outcome = await deleteDeviceData();
    assert.equal(outcome.ok, false);
    assert.match(outcome.message, /could not be removed/i);
    assert.match(outcome.message, /Close other Koro Maps tabs and try again/i);
    // Keys are still cleared even when another store fails.
    assert.equal(local.map.size, 0);
  } finally {
    restoreGlobal('localStorage', beforeLocal);
    restoreGlobal('sessionStorage', beforeSession);
    restoreGlobal('caches', beforeCaches);
    restoreGlobal('indexedDB', beforeIdb);
  }
});
