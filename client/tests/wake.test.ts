import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WAKE_KEY, loadWakePref, saveWakePref, wakeSupported } from '../src/data/wake.ts';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => (map.has(key) ? (map.get(key) as string) : null),
    setItem: (key: string, value: string) => { map.set(key, String(value)); },
    removeItem: (key: string) => { map.delete(key); },
  };
}

test('keep screen on: on by default, saved per browser, and safe with blocked storage', () => {
  const storage = memoryStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  try {
    assert.equal(loadWakePref(), true, 'on by default');
    saveWakePref(false);
    assert.equal(storage.getItem(WAKE_KEY), '0');
    assert.equal(loadWakePref(), false, 'off stays off after a reload');
    saveWakePref(true);
    assert.equal(loadWakePref(), true, 'on stays on after a reload');
    storage.setItem(WAKE_KEY, 'yes');
    assert.equal(loadWakePref(), true, 'an unknown saved value keeps the default, on');

    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem() { throw new Error('blocked'); },
        setItem() { throw new Error('blocked'); },
      },
      configurable: true,
    });
    assert.equal(loadWakePref(), true, 'blocked storage falls back to on');
    assert.doesNotThrow(() => saveWakePref(false), 'a blocked store does not throw');
  } finally {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});

test('wake lock support is read from navigator.wakeLock.request', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true, writable: true });
    assert.equal(wakeSupported(), false, 'no wakeLock API');
    Object.defineProperty(globalThis, 'navigator', {
      value: { wakeLock: { request: async () => ({ release: async () => {} }) } },
      configurable: true,
      writable: true,
    });
    assert.equal(wakeSupported(), true, 'a browser with the Screen Wake Lock API');
    Object.defineProperty(globalThis, 'navigator', { value: { wakeLock: {} }, configurable: true, writable: true });
    assert.equal(wakeSupported(), false, 'wakeLock without a request function');
    Object.defineProperty(globalThis, 'navigator', { value: undefined, configurable: true, writable: true });
    assert.equal(wakeSupported(), false, 'no navigator');
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete (globalThis as { navigator?: unknown }).navigator;
  }
});
