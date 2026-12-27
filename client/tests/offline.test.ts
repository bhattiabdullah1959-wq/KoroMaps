import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { REGION_WORKER_FIXTURES, formatBytes, readSavedCopy, refreshSavedCopy, regionPackFiles, savedCopyLabel, savedRegionFiles, warmOrder } from '../src/data/offline.ts';

test('the warm-up asks for the routing worker files first, then the page files, once each', () => {
  const worker = ['https://m.test/app/fixtures/au-qld/qld-transit.json', 'https://m.test/app/fixtures/au-qld/qld-highways.geojson.gz'];
  const page = ['https://m.test/app/fixtures/au-qld/qld-basemap.pmtiles', 'https://m.test/app/fixtures/au-qld/qld-transit.json'];
  assert.deepEqual(warmOrder(worker, page), [
    'https://m.test/app/fixtures/au-qld/qld-transit.json',
    'https://m.test/app/fixtures/au-qld/qld-highways.geojson.gz',
    'https://m.test/app/fixtures/au-qld/qld-basemap.pmtiles',
  ], 'timetable and roads before the large map files, no repeats');
  assert.deepEqual(warmOrder([], page), page);
});

test('the worker fixtures asked for by name are region pack paths, so appUrl rewrites them', () => {
  assert.deepEqual([...REGION_WORKER_FIXTURES], [
    '/fixtures/victoria-highways.geojson.gz',
    '/fixtures/victoria-trails.json',
    '/fixtures/victoria-transit.json',
  ]);
  for (const path of REGION_WORKER_FIXTURES) assert.ok(path.startsWith('/fixtures/victoria-'), path);
});

test('only the active region pack files the page loaded are asked for again, once each', () => {
  const origin = 'https://maps.test';
  const names = [
    `${origin}/app/fixtures/au-qld/qld-basemap.pmtiles`,
    `${origin}/app/fixtures/au-qld/qld-basemap.pmtiles`,
    `${origin}/app/fixtures/au-qld/qld-elevation.bin.gz?x=1`,
    `${origin}/app/fixtures/victoria-trails.json`,
    `${origin}/app/fixtures/fuel-prices.json`,
    `${origin}/app/api/health`,
    'https://other.test/app/fixtures/au-qld/qld-basemap.pmtiles',
    'not a url',
  ];
  const files = regionPackFiles(names, origin, '/app/');
  assert.deepEqual(files, [
    `${origin}/app/fixtures/au-qld/qld-basemap.pmtiles`,
    `${origin}/app/fixtures/au-qld/qld-elevation.bin.gz`,
  ], 'only same-origin region pack files count, without repeats or query strings');
  assert.deepEqual(regionPackFiles([`${origin}/fixtures/victoria-trails.json`], origin, '/'), [], 'Victoria files are already in the saved copy');
});

test('the saved copy of another region adds its pack files and skips what the shell already holds', () => {
  const origin = 'https://michi.test';
  const base = '/app/';
  const names = [
    `${origin}/app/fixtures/au-qld/qld-towns.geojson`,
    `${origin}/app/fixtures/au-qld/qld-basemap.pmtiles`,
    `${origin}/app/fixtures/victoria-towns.geojson`,
  ];
  const workerUrls = [
    `${origin}/app/fixtures/au-qld/qld-highways.geojson.gz`,
    `${origin}/app/fixtures/au-qld/qld-trails.json`,
    `${origin}/app/fixtures/au-qld/qld-transit.json`,
  ];
  const files = savedRegionFiles(['/app/index.html', '/app/fixtures/victoria-highways.geojson.gz'], names, origin, base, workerUrls);
  assert.deepEqual(files, [
    `${origin}/app/fixtures/au-qld/qld-highways.geojson.gz`,
    `${origin}/app/fixtures/au-qld/qld-trails.json`,
    `${origin}/app/fixtures/au-qld/qld-transit.json`,
    `${origin}/app/fixtures/au-qld/qld-towns.geojson`,
    `${origin}/app/fixtures/au-qld/qld-basemap.pmtiles`,
  ], 'the routing worker files come first, then the files the page loaded, once each');
  const vicShell = ['/app/index.html', '/app/fixtures/victoria-highways.geojson.gz', '/app/fixtures/victoria-trails.json', '/app/fixtures/victoria-transit.json'];
  const vicWorker = ['victoria-highways.geojson.gz', 'victoria-trails.json', 'victoria-transit.json'].map((f) => `${origin}/app/fixtures/${f}`);
  assert.deepEqual(savedRegionFiles(vicShell, [], origin, base, vicWorker), [], 'Victoria: those files are in the shell already');
});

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
  assert.equal(savedCopyLabel({ files: 19, bytes: 50_000_000, saving: true }), 'Saving the saved copy…', 'a first visit still saving says so');
});

test('a first visit whose copy is still being saved says it is saving, not a small count', async () => {
  const g = globalThis as Record<string, unknown>;
  const beforeCaches = g.caches;
  const beforeNavigator = Object.getOwnPropertyDescriptor(g, 'navigator');
  const origin = 'https://michi.test';
  const store = new Map<string, Response>([
    [`${origin}/index.html`, new Response('<!doctype html>')],
    [`${origin}/fixtures/fuel-prices.json`, new Response('x'.repeat(400))],
  ]);
  g.caches = {
    keys: async () => ['michi-shell-abc123'],
    open: async () => ({
      keys: async () => [...store.keys()].map((u) => new Request(u)),
      match: async (req: Request | string) => {
        const hit = store.get(typeof req === 'string' ? req : req.url);
        return hit ? hit.clone() : undefined;
      },
    }),
  };
  // No controller yet; the worker is installing and filling the cache.
  Object.defineProperty(g, 'navigator', {
    value: { serviceWorker: { controller: null, getRegistration: async () => ({ installing: {}, active: null }) } },
    configurable: true,
  });
  try {
    const info = await readSavedCopy();
    assert.ok(info);
    assert.equal(info.saving, true);
    assert.equal(savedCopyLabel(info), 'Saving the saved copy…');
    // Once the worker is active the same cache reads as a complete copy.
    Object.defineProperty(g, 'navigator', {
      value: { serviceWorker: { controller: null, getRegistration: async () => ({ installing: null, active: {}, get ready() { return Promise.resolve({}); } }) } },
      configurable: true,
    });
    const done = await readSavedCopy();
    assert.deepEqual(done, { files: 2, bytes: '<!doctype html>'.length + 400 });
  } finally {
    if (beforeCaches === undefined) delete g.caches; else g.caches = beforeCaches;
    if (beforeNavigator) Object.defineProperty(g, 'navigator', beforeNavigator); else delete g.navigator;
  }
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

test('the saved copy size comes from the worker build sizes without opening the saved cache', async () => {
  const g = globalThis as Record<string, unknown>;
  const beforeCaches = g.caches;
  const beforeNavigator = Object.getOwnPropertyDescriptor(g, 'navigator');
  let asked = '';
  const worker = {
    postMessage: (message: { type: string }, ports?: MessagePort[]) => {
      asked = message.type;
      setTimeout(() => ports?.[0]?.postMessage({
        type: 'saved-copy-info',
        cache: 'michi-shell-abc123',
        files: [{ path: '/index.html', bytes: 1000 }, { path: '/fixtures/big.bin', bytes: 2048 }],
      }), 0);
    },
  };
  g.caches = {
    keys: async () => ['michi-shell-abc123'],
    open: async () => { throw new Error('the saved cache must not be opened'); },
  };
  Object.defineProperty(g, 'navigator', { value: { serviceWorker: { controller: worker } }, configurable: true });
  try {
    const info = await readSavedCopy();
    assert.equal(asked, 'saved-copy-info');
    assert.deepEqual(info, { files: 2, bytes: 3048 });
    assert.equal(savedCopyLabel(info), '2 files, 3 KB');
    // A saved copy that is not in the cache list reads as none.
    g.caches = { keys: async () => ['other-app-cache'], open: async () => { throw new Error('not opened'); } };
    assert.equal(await readSavedCopy(), null);
  } finally {
    if (beforeCaches === undefined) delete g.caches; else g.caches = beforeCaches;
    if (beforeNavigator) Object.defineProperty(g, 'navigator', beforeNavigator); else delete g.navigator;
  }
});

test('region pack files kept beside the shell count in the saved copy without listing the cache', async () => {
  const g = globalThis as Record<string, unknown>;
  const origin = 'https://michi.test';
  const beforeCaches = g.caches;
  const beforeNavigator = Object.getOwnPropertyDescriptor(g, 'navigator');
  const beforeLocation = Object.getOwnPropertyDescriptor(g, 'location');
  const beforePerformance = Object.getOwnPropertyDescriptor(g, 'performance');
  const worker = {
    postMessage: (message: { type: string }, ports?: MessagePort[]) => {
      setTimeout(() => ports?.[0]?.postMessage({
        type: 'saved-copy-info',
        cache: 'michi-shell-abc123',
        files: [{ path: '/index.html', bytes: 1000 }, { path: `/fixtures/${REGION_WORKER_FIXTURES[0].replace('/fixtures/', '')}`, bytes: 200 }],
      }), 0);
    },
  };
  const store = new Map<string, Response>([
    [`${origin}/index.html`, new Response('<!doctype html>')],
    [`${origin}${REGION_WORKER_FIXTURES[0]}`, new Response('roads')],
    // A network header may give a compressed size; the stored size comes from the body.
    [`${origin}${REGION_WORKER_FIXTURES[1]}`, new Response('t'.repeat(500), { headers: { 'content-length': '20' } })],
  ]);
  g.caches = {
    keys: async () => ['michi-shell-abc123'],
    open: async () => ({
      keys: async () => { throw new Error('the saved cache keys must not be listed'); },
      match: async (req: Request | string) => {
        const hit = store.get(typeof req === 'string' ? req : req.url);
        return hit ? hit.clone() : undefined;
      },
    }),
  };
  Object.defineProperty(g, 'navigator', { value: { serviceWorker: { controller: worker } }, configurable: true });
  Object.defineProperty(g, 'location', { value: { origin }, configurable: true });
  Object.defineProperty(g, 'performance', { value: { getEntriesByType: () => [] }, configurable: true });
  try {
    const info = await readSavedCopy();
    assert.deepEqual(info, { files: 3, bytes: 1700 }, 'the shell files (1000 + 200 from the worker) plus the stored region file body (500, not its header size 20)');
  } finally {
    if (beforeCaches === undefined) delete g.caches; else g.caches = beforeCaches;
    if (beforeNavigator) Object.defineProperty(g, 'navigator', beforeNavigator); else delete g.navigator;
    if (beforeLocation) Object.defineProperty(g, 'location', beforeLocation); else delete g.location;
    if (beforePerformance) Object.defineProperty(g, 'performance', beforePerformance); else delete g.performance;
  }
});

// A fake Cache Storage, page navigator and fetch for the "Clear and save a new copy" flow.
function resaveHarness(options: { failPath?: string; quotaPath?: string; oldCopy?: boolean; alreadySaved?: boolean } = {}) {
  const g = globalThis as Record<string, unknown>;
  const origin = 'https://michi.test';
  const keyOf = (req: Request | string) => (typeof req === 'string' ? new URL(req, origin).href : req.url);
  const stores = new Map<string, Map<string, Response>>();
  const presentBeforePut: boolean[] = [];
  if (options.oldCopy) {
    stores.set('michi-shell-old', new Map([[`${origin}/app/index.html`, new Response('old')]]));
  }
  if (options.alreadySaved) {
    stores.set('michi-shell-new', new Map([
      [`${origin}/app/index.html`, new Response('old index page saved before this save')],
      [`${origin}/app/assets/a.js`, new Response('old script saved before this save')],
    ]));
  }
  stores.set('other-app-cache', new Map([[`${origin}/other.bin`, new Response('keep')]]));
  const caches = {
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name)!;
      return {
        keys: async () => [...store.keys()].map((u) => new Request(u)),
        match: async (req: Request | string) => {
          const hit = store.get(keyOf(req));
          return hit ? hit.clone() : undefined;
        },
        delete: async (req: Request | string) => store.delete(keyOf(req)),
        put: async (req: Request | string, res: Response) => {
          presentBeforePut.push(store.has(keyOf(req)));
          store.set(keyOf(req), res.clone());
        },
      };
    },
  };
  const bodies: Record<string, string> = {
    '/app/index.html': '<!doctype html>new',
    '/app/assets/a.js': 'console.log(2)',
  };
  const asked: string[] = [];
  const worker = {
    postMessage: (message: { type: string }, ports?: MessagePort[]) => {
      asked.push(message.type);
      const port = ports?.[0];
      if (message.type === 'saved-copy-info') {
        const files = Object.entries(bodies).map(([path, body]) => ({ path, bytes: body.length }));
        setTimeout(() => port?.postMessage({ type: 'saved-copy-info', cache: 'michi-shell-new', files }), 0);
        return;
      }
      setTimeout(() => port?.postMessage({ type: 'recached-list', cache: 'michi-shell-new', manifest: '/app/.saved-copy.json', files: Object.keys(bodies) }), 0);
    },
  };
  const navigator = {
    onLine: true,
    serviceWorker: { controller: worker, getRegistration: async () => ({ active: worker }) },
  };
  const beforeCaches = g.caches;
  const beforeFetch = g.fetch;
  const beforeNavigator = Object.getOwnPropertyDescriptor(g, 'navigator');
  g.caches = caches;
  g.fetch = async (input: string | Request) => {
    const path = new URL(typeof input === 'string' ? input : input.url, origin).pathname;
    if (options.failPath === path) throw new Error('offline');
    if (options.quotaPath === path) {
      const err = new Error('Quota exceeded');
      err.name = 'QuotaExceededError';
      throw err;
    }
    const body = bodies[path];
    if (body === undefined) return new Response('missing', { status: 404 });
    return new Response(body, { status: 200, headers: { 'content-type': 'text/html' } });
  };
  Object.defineProperty(g, 'navigator', { value: navigator, configurable: true });
  return {
    stores, asked, origin, presentBeforePut,
    restore: () => {
      if (beforeCaches === undefined) delete g.caches; else g.caches = beforeCaches;
      if (beforeFetch === undefined) delete g.fetch; else g.fetch = beforeFetch;
      if (beforeNavigator) Object.defineProperty(g, 'navigator', beforeNavigator); else delete g.navigator;
    },
  };
}

test('refreshSavedCopy asks the worker for the list, saves every file in place and drops older copies', async () => {
  const h = resaveHarness({ oldCopy: true });
  try {
    const outcome = await refreshSavedCopy(5000);
    assert.equal(outcome.ok, true);
    if (outcome.ok) {
      assert.equal(outcome.info.files, 2);
      assert.equal(outcome.info.bytes, '<!doctype html>new'.length + 'console.log(2)'.length);
    }
    assert.deepEqual(h.asked, ['recache-list', 'saved-copy-info'], 'the page asks the worker for the list, then for the saved-copy size');
    assert.ok(!h.stores.has('michi-shell-old'), 'older builds are removed after the new copy is complete');
    const saved = h.stores.get('michi-shell-new')!;
    assert.equal(await saved.get(`${h.origin}/app/index.html`)?.text(), '<!doctype html>new');
    assert.equal(await saved.get(`${h.origin}/app/assets/a.js`)?.text(), 'console.log(2)');
    const manifest = await saved.get(`${h.origin}/app/.saved-copy.json`)?.json() as { files: { path: string; bytes: number }[] };
    assert.deepEqual(manifest.files.map((f) => f.path), ['/app/index.html', '/app/assets/a.js'], 'the size list lists only the saved files');
    assert.equal(manifest.files[0].bytes, '<!doctype html>new'.length);
    assert.ok(!manifest.files.some((f) => f.path.endsWith('.saved-copy.json')), 'the size list leaves itself out');
    assert.ok(h.stores.has('other-app-cache'), 'unrelated caches are left alone');
  } finally {
    h.restore();
  }
});

test('refreshSavedCopy stores each new file over the old copy in place', async () => {
  const h = resaveHarness({ alreadySaved: true });
  try {
    const outcome = await refreshSavedCopy(5000);
    assert.equal(outcome.ok, true);
    assert.equal(outcome.ok && outcome.info.files, 2);
    assert.equal(h.presentBeforePut.length, 3, 'two files and the size list are stored');
    assert.deepEqual(h.presentBeforePut.slice(0, 2), [true, true], 'the old copy stays until the new file replaces it');
    const saved = h.stores.get('michi-shell-new')!;
    assert.equal(await saved.get(`${h.origin}/app/index.html`)?.text(), '<!doctype html>new');
    assert.equal(await saved.get(`${h.origin}/app/assets/a.js`)?.text(), 'console.log(2)');
  } finally {
    h.restore();
  }
});

test('refreshSavedCopy says there is not enough free space when the device storage is full', async () => {
  const h = resaveHarness({ oldCopy: true, quotaPath: '/app/assets/a.js' });
  try {
    const outcome = await refreshSavedCopy(5000);
    assert.equal(outcome.ok, false);
    if (!outcome.ok) assert.equal(outcome.message, 'Not enough free space to save a new copy. Free some space on this device and try again.');
    assert.ok(h.stores.has('michi-shell-old'), 'the older copy is still there');
  } finally {
    h.restore();
  }
});

test('refreshSavedCopy removes a partial copy when a file fails and there was no copy before', async () => {
  const h = resaveHarness({ failPath: '/app/assets/a.js' });
  try {
    const outcome = await refreshSavedCopy(5000);
    assert.equal(outcome.ok, false);
    if (!outcome.ok) assert.equal(outcome.message, 'Could not save a new copy. Check your connection and try again.');
    assert.ok(!h.stores.has('michi-shell-new'), 'the partial copy is removed so it is not called complete');
    assert.ok(h.stores.has('other-app-cache'), 'unrelated caches are left alone');
    assert.equal(await readSavedCopy(), null, 'the panel will show that there is no saved copy now');
  } finally {
    h.restore();
  }
});

test('refreshSavedCopy keeps an existing copy when a file fails part way', async () => {
  const h = resaveHarness({ oldCopy: true, failPath: '/app/assets/a.js' });
  try {
    // An older build's copy stays as it was, and the partly written copy of this build is
    // removed: the device is never left without a saved copy.
    const outcome = await refreshSavedCopy(5000);
    assert.equal(outcome.ok, false);
    assert.ok(h.stores.has('michi-shell-old'), 'the older copy is still there');
    assert.ok(!h.stores.has('michi-shell-new'), 'the partial copy is removed');
    assert.equal(await readSavedCopy(), null, 'no copy for this build is reported');
  } finally {
    h.restore();
  }
});
