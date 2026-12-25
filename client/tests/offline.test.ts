import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { formatBytes, readSavedCopy, savedCopyLabel } from '../src/data/offline.ts';

test('saved copy size is written in KB and MB', () => {
  assert.equal(formatBytes(0), '0 KB');
  assert.equal(formatBytes(300), '1 KB', 'a small copy still reads as 1 KB, not 0 KB');
  assert.equal(formatBytes(512 * 1024), '512 KB');
  assert.equal(formatBytes(1024 * 1024 - 1), '1.0 MB');
  assert.equal(formatBytes(5.4 * 1024 * 1024), '5.4 MB');
  assert.equal(formatBytes(Number.NaN), '0 KB');
  assert.equal(formatBytes(-5), '0 KB');
});

test('saved copy label says how many files and how big, or that there is none', () => {
  assert.equal(savedCopyLabel(null), 'No saved copy on this device yet.');
  assert.equal(savedCopyLabel(undefined), 'No saved copy on this device yet.');
  assert.equal(savedCopyLabel({ files: 0, bytes: 0 }), 'No saved copy on this device yet.');
  assert.equal(savedCopyLabel({ files: 1, bytes: 2048 }), '1 file, 2 KB');
  assert.equal(savedCopyLabel({ files: 24, bytes: Math.round(5.6 * 1024 * 1024) }), '24 files, 5.6 MB');
});

test('the road fixture has a small gzip copy that matches the raw file', () => {
  const raw = readFileSync(new URL('../public/fixtures/victoria-highways.geojson', import.meta.url));
  const gz = readFileSync(new URL('../public/fixtures/victoria-highways.geojson.gz', import.meta.url));
  assert.ok(gz.length < raw.length / 4, `the gzip road file is ${(gz.length / 1048576).toFixed(1)} MB, not ${(raw.length / 1048576).toFixed(1)} MB`);
  assert.ok(gunzipSync(gz).equals(raw), 'the gzip road file holds the same bytes as the raw file');
});

test('the saved copy is measured from the shell caches only, not a holding cache or other data', async () => {
  const g = globalThis as { caches?: unknown };
  const before = g.caches;
  const makeRes = (text: string) => new Response(text, { status: 200 });
  const url = (path: string) => `https://michi.test${path}`;
  const stores = new Map<string, Map<string, Response>>([
    ['michi-shell-abc123', new Map([
      [url('/index.html'), makeRes('<!doctype html>')],
      [url('/fixtures/fuel-prices.json'), makeRes('x'.repeat(4000))],
    ])],
    ['michi-shell-abc123-new', new Map([[url('/index.html'), makeRes('holding')]])],
    ['other-app-cache', new Map([[url('/big.bin'), makeRes('y'.repeat(99999))]])],
  ]);
  const fakeCaches = {
    keys: async () => [...stores.keys()],
    open: async (name: string) => {
      const store = stores.get(name) ?? new Map<string, Response>();
      stores.set(name, store);
      return {
        keys: async () => [...store.keys()].map((u) => new Request(u)),
        match: async (req: Request | string) => {
          const hit = store.get(typeof req === 'string' ? req : req.url);
          return hit ? hit.clone() : undefined;
        },
      };
    },
  };
  try {
    // No Cache Storage at all (or an empty one): no saved copy.
    delete g.caches;
    assert.equal(await readSavedCopy(), null);
    g.caches = { keys: async () => ['other-app-cache'], open: fakeCaches.open };
    assert.equal(await readSavedCopy(), null);

    g.caches = fakeCaches;
    const info = await readSavedCopy();
    assert.ok(info);
    assert.equal(info.files, 2, 'the holding cache and unrelated caches are left out');
    assert.equal(info.bytes, '<!doctype html>'.length + 4000);
    assert.equal(savedCopyLabel(info), '2 files, 4 KB');
  } finally {
    if (before === undefined) delete g.caches;
    else g.caches = before;
  }
});
