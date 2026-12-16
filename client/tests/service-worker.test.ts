import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildServiceWorker, listPrecache } from '../scripts/build-sw.mjs';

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
