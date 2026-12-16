import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { buildServiceWorker, listPrecache } from '../scripts/build-sw.mjs';
import { buildInviteLink } from '../src/data/invite.ts';

test('the service worker saves the shell, assets, fonts and data, and skips maps and design pages', () => {
  const dir = mkdtempSync(join(tmpdir(), 'michi-sw-'));
  try {
    for (const sub of ['assets', 'fixtures', 'fonts', 'design']) mkdirSync(join(dir, sub));
    writeFileSync(join(dir, 'index.html'), '<!doctype html><script src="/assets/index-abc.js"></script>');
    writeFileSync(join(dir, 'assets', 'index-abc.js'), 'console.log(1)');
    writeFileSync(join(dir, 'assets', 'index-abc.js.map'), '{}');
    writeFileSync(join(dir, 'fixtures', 'melbourne.geojson'), '{"type":"FeatureCollection","features":[]}');
    writeFileSync(join(dir, 'fonts', 'ibm-plex.woff2'), 'font');
    writeFileSync(join(dir, 'design', 'index.html'), 'specimen');
    writeFileSync(join(dir, 'favicon.svg'), '<svg/>');

    const files = listPrecache(dir);
    assert.ok(files.includes('/index.html'));
    assert.ok(files.includes('/assets/index-abc.js'));
    assert.ok(files.includes('/fixtures/melbourne.geojson'));
    assert.ok(files.includes('/fonts/ibm-plex.woff2'));
    assert.ok(!files.some((f) => f.endsWith('.map')), 'source maps are not needed offline');
    assert.ok(!files.some((f) => f.startsWith('/design/')), 'design specimens are not needed offline');

    const first = buildServiceWorker(dir);
    assert.ok(!first.files.includes('/sw.js'), 'the worker never caches itself');
    const sw = readFileSync(join(dir, 'sw.js'), 'utf8');
    assert.ok(sw.includes(`const CACHE = '${first.cacheName}';`));
    assert.ok(sw.includes('"/fixtures/melbourne.geojson"'));
    assert.ok(sw.includes('"/assets/index-abc.js"'));
    assert.ok(!sw.includes('__PRECACHE__') && !sw.includes('__VERSION__'));
    assert.ok(sw.includes("request.mode === 'navigate'"), 'pages fall back to the saved shell');
    assert.ok(sw.includes("addEventListener('push'"), 'push notifications are shown by the worker');
    assert.ok(sw.includes('showNotification'), 'the worker shows a notification');
    assert.ok(sw.includes("addEventListener('notificationclick'"), 'tapping a notification opens the invite');
    assert.ok(!listPrecache(dir).includes('/sw.js'), 'a second build does not pick up the worker');

    // Any change to a saved file gives a new cache name, so the old copy is deleted on activate.
    writeFileSync(join(dir, 'assets', 'index-abc.js'), 'console.log(2)');
    const second = buildServiceWorker(dir);
    assert.notEqual(second.cacheName, first.cacheName);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a push shows the invite and tapping it focuses or opens the invite link', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'michi-sw-push-'));
  try {
    writeFileSync(join(dir, 'index.html'), '<!doctype html>');
    buildServiceWorker(dir);
    const source = readFileSync(join(dir, 'sw.js'), 'utf8');
    const origin = 'https://michi.test';
    const inviteUrl = buildInviteLink(`${origin}/`, {
      name: 'Ballarat', kind: 'town', lng: 143.85, lat: -37.56, avoidFreeways: false,
    });
    const listeners = new Map();
    const shown = [];
    const actions = [];
    let windowClients = [];
    let openResult = null;
    const self = {
      location: { origin },
      addEventListener: (type, fn) => { listeners.set(type, fn); },
      registration: {
        showNotification: async (title, options) => { shown.push({ title, options }); },
      },
      clients: {
        matchAll: async () => windowClients,
        openWindow: async (url) => { actions.push(`open ${url}`); return openResult; },
      },
    };
    vm.runInContext(source, vm.createContext({ self, URL }));
    const dispatchPush = async (payload) => {
      let work = null;
      listeners.get('push')({
        data: { json: () => payload },
        waitUntil: (promise) => { work = promise; },
      });
      await work;
    };
    const tap = async (url) => {
      const notification = {
        data: { url },
        closed: false,
        close() { this.closed = true; },
      };
      let work = null;
      listeners.get('notificationclick')({
        notification,
        waitUntil: (promise) => { work = promise; },
      });
      await work;
      return notification.closed;
    };

    assert.equal(typeof listeners.get('push'), 'function');
    assert.equal(typeof listeners.get('notificationclick'), 'function');

    await dispatchPush({ title: 'Sam invited you to a drive', body: 'Drive to Ballarat. Tap to open the invite.', url: inviteUrl });
    assert.equal(shown[0].title, 'Sam invited you to a drive');
    assert.equal(shown[0].options.body, 'Drive to Ballarat. Tap to open the invite.');
    assert.equal(shown[0].options.icon, '/icons/icon-192.png');
    assert.equal(shown[0].options.badge, '/icons/icon-192.png');
    assert.equal(shown[0].options.data.url, inviteUrl);

    // A push with another site's link falls back to the app's home page.
    await dispatchPush({ title: 'Hi', body: 'There', url: 'https://evil.example/#drive=abc' });
    assert.equal(shown[1].options.data.url, '/');

    // An open Michi window is focused and sent to the invite.
    windowClients = [{
      focus: async () => { actions.push('focus'); },
      navigate: async (url) => { actions.push(`navigate ${url}`); },
    }];
    assert.equal(await tap(inviteUrl), true);
    assert.deepEqual(actions, ['focus', `navigate ${inviteUrl}`]);

    // With no open window, a new one opens the invite.
    actions.length = 0;
    windowClients = [];
    assert.equal(await tap(inviteUrl), true);
    assert.deepEqual(actions, [`open ${inviteUrl}`]);

    // A notification carrying another site's URL opens only the app origin.
    actions.length = 0;
    assert.equal(await tap('https://evil.example/#drive=abc'), true);
    assert.deepEqual(actions, [`open ${origin}/`]);

    // If focusing the old window fails, the app still opens the invite.
    actions.length = 0;
    windowClients = [{
      focus: async () => { throw new Error('no focus'); },
      navigate: async (url) => { actions.push(`navigate ${url}`); },
    }];
    assert.equal(await tap(inviteUrl), true);
    assert.deepEqual(actions, [`open ${inviteUrl}`]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
