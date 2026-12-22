import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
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

test('index.html applies the saved theme before first paint, before the app bundle', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match, 'index.html has an inline bootstrap script');
  assert.ok(html.indexOf(match[1]) < html.indexOf('src="/src/main.tsx"'), 'the bootstrap runs before the app bundle');
  assert.ok(html.indexOf(match[1]) < html.indexOf('id="root"'), 'the bootstrap runs before the app root');

  const run = (saved: string | null, systemDark: boolean, throwOnRead = false) => {
    const attrs: Record<string, string> = {};
    const meta = { setAttribute: (name: string, value: string) => { attrs[name] = value; } };
    const sandbox = {
      localStorage: {
        getItem: (key: string) => {
          if (throwOnRead) throw new Error('blocked');
          return key === 'michi.theme' ? saved : null;
        },
      },
      window: { matchMedia: () => ({ matches: systemDark }) },
      document: {
        documentElement: { dataset: {} as Record<string, string>, style: {} as Record<string, string> },
        querySelector: (selector: string) => (selector === 'meta[name="theme-color"]' ? meta : null),
      },
    };
    runInNewContext(match[1], sandbox);
    return {
      theme: sandbox.document.documentElement.dataset.theme,
      colorScheme: sandbox.document.documentElement.style.colorScheme,
      meta: attrs.content,
    };
  };

  assert.deepEqual(run('dark', false), { theme: 'dark', colorScheme: 'dark', meta: '#0E141B' });
  assert.deepEqual(run('light', true), { theme: 'light', colorScheme: 'light', meta: '#F2EFE7' });
  assert.deepEqual(run('auto', true), { theme: 'dark', colorScheme: 'dark', meta: '#0E141B' });
  assert.deepEqual(run(null, true), { theme: 'dark', colorScheme: 'dark', meta: '#0E141B' }, 'no saved choice follows the device, like Auto');
  assert.deepEqual(run('purple', true), { theme: 'dark', colorScheme: 'dark', meta: '#0E141B' }, 'an unknown saved value falls back to Auto');
  assert.deepEqual(run(null, true, true), { theme: 'dark', colorScheme: 'dark', meta: '#0E141B' }, 'blocked storage still follows the device');
  assert.equal(run('dark', false).theme, 'dark');
});
