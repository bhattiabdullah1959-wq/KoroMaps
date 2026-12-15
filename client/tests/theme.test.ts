import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadThemePref, resolveTheme, saveThemePref } from '../src/data/theme.ts';
import { loadName, rememberedName, saveName } from '../src/data/group.ts';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => (map.has(key) ? (map.get(key) as string) : null),
    setItem: (key: string, value: string) => { map.set(key, String(value)); },
    removeItem: (key: string) => { map.delete(key); },
  };
}

test('theme choice: auto follows the device, light and dark are explicit', () => {
  assert.equal(resolveTheme('auto', true), 'dark');
  assert.equal(resolveTheme('auto', false), 'light');
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');
});

test('the theme choice and the group-drive name are saved and survive a reload', () => {
  const storage = memoryStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  try {
    // Theme defaults to Auto, then remembers what was picked.
    assert.equal(loadThemePref(), 'auto');
    saveThemePref('dark');
    assert.equal(loadThemePref(), 'dark');
    saveThemePref('light');
    assert.equal(loadThemePref(), 'light');
    storage.setItem('michi.theme', 'purple');
    assert.equal(loadThemePref(), 'auto', 'an unknown saved value falls back to Auto');

    // Hosting saves the default name, so reopening your own invite link after a
    // reload keeps "Driver" instead of showing "Guest".
    assert.equal(loadName(), null);
    assert.equal(rememberedName('Driver'), 'Driver');
    assert.equal(loadName(), 'Driver', 'the fallback is saved, not only shown');
    assert.equal(rememberedName('Guest'), 'Driver', 'a saved name always wins');
    saveName('Mat');
    assert.equal(rememberedName('Driver'), 'Mat');
    assert.equal(rememberedName('Guest'), 'Mat');

    // A friend who joins by link with no saved name is saved as Guest once, then keeps it.
    storage.removeItem('michi-group-name');
    assert.equal(loadName(), null);
    assert.equal(rememberedName('Guest'), 'Guest');
    assert.equal(loadName(), 'Guest');
  } finally {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});
