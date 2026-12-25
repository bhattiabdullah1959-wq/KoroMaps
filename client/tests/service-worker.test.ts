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

test('the offline copy keeps the gzip road file instead of the 94 MB raw one, and keeps raw if no gzip exists', () => {
  const dir = mkdtempSync(join(tmpdir(), 'michi-sw-road-'));
  try {
    mkdirSync(join(dir, 'fixtures'));
    writeFileSync(join(dir, 'index.html'), '<!doctype html>');
    writeFileSync(join(dir, 'fixtures', 'victoria-highways.geojson'), '{"type":"FeatureCollection","features":[]}');
    assert.ok(listPrecache(dir).includes('/fixtures/victoria-highways.geojson'), 'raw is kept when there is no gzip copy');
    writeFileSync(join(dir, 'fixtures', 'victoria-highways.geojson.gz'), 'gz');
    const files = listPrecache(dir);
    assert.ok(files.includes('/fixtures/victoria-highways.geojson.gz'), 'the gzip copy is saved');
    assert.ok(!files.includes('/fixtures/victoria-highways.geojson'), 'the raw road file is left out of the offline copy');
    const built = buildServiceWorker(dir);
    assert.ok(built.files.includes('/fixtures/victoria-highways.geojson.gz'));
    assert.ok(!built.files.includes('/fixtures/victoria-highways.geojson'));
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

    // An open Koro Maps window is focused and sent to the invite.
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

test('fuel prices come fresh from the network and fall back to the saved copy; a timetable refresh goes to the network', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'michi-sw-fresh-'));
  try {
    writeFileSync(join(dir, 'index.html'), '<!doctype html>');
    buildServiceWorker(dir);
    const source = readFileSync(join(dir, 'sw.js'), 'utf8');
    const origin = 'https://michi.test';
    const fuelUrl = `${origin}/fixtures/fuel-prices.json`;
    const transitUrl = `${origin}/fixtures/victoria-transit.json`;
    const store = new Map();
    const savedText = (url) => store.get(url).clone().text();
    const keyOf = (req) => (typeof req === 'string' ? new URL(req, origin).href : req.url);
    const cache = {
      match: async (req) => {
        const hit = store.get(keyOf(req));
        return hit ? hit.clone() : undefined;
      },
      put: async (req, res) => { store.set(keyOf(req), res.clone()); },
    };
    const caches = { open: async () => cache, keys: async () => ['michi-shell-test'] };
    const calls = [];
    let network = async () => { throw new Error('offline'); };
    const fetch = async (input, init = {}) => {
      const req = input instanceof Request ? input : null;
      const url = req ? req.url : String(input);
      const method = init.method || (req ? req.method : 'GET');
      const cacheMode = init.cache || (req ? req.cache : null);
      calls.push({ url, method, cacheMode });
      return network(url, method);
    };
    const basic = (body, headers = {}) => {
      const res = new Response(body, { status: 200, headers });
      // Node's fetch responses are type 'default'; the worker only saves same-origin ('basic') copies.
      Object.defineProperty(res, 'type', { value: 'basic' });
      return res;
    };
    const listeners = new Map();
    const self = {
      location: { origin },
      addEventListener: (type, fn) => { listeners.set(type, fn); },
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
    };
    vm.runInContext(source, vm.createContext({ self, URL, Request, Response, Headers, fetch, caches }));

    const request = async (url, headers = {}) => {
      let work = null;
      const req = new Request(url, { headers });
      listeners.get('fetch')({ request: req, respondWith: (promise) => { work = promise; } });
      assert.ok(work, `the worker answered the request for ${url}`);
      return work;
    };

    // Saved copies from the last build.
    store.set(fuelUrl, basic('{"fetched":"2026-12-15"}'));
    store.set(transitUrl, basic('{"validTo":"20270314"}'));

    // Online: fuel prices are read from the network and the fresh copy is saved.
    network = async (url, method) => {
      if (method === 'HEAD') return basic(null, { etag: '"v2"' });
      if (url === fuelUrl) return basic('{"fetched":"2026-12-22"}');
      throw new Error('unexpected ' + url);
    };
    const fresh = await (await request(fuelUrl)).text();
    assert.equal(fresh, '{"fetched":"2026-12-22"}', 'online fuel prices are the fresh copy');
    assert.equal(await savedText(fuelUrl), '{"fetched":"2026-12-22"}', 'the fresh copy is saved');
    assert.equal(calls.at(-1).cacheMode, 'no-store', 'the worker does not let the HTTP cache answer with an old copy');

    // Offline: fuel prices fall back to the saved copy, marked so the update check
    // knows the server did not answer.
    network = async () => { throw new Error('offline'); };
    const offlineRes = await request(fuelUrl);
    assert.equal(await offlineRes.text(), '{"fetched":"2026-12-22"}', 'offline fuel prices are the saved copy');
    assert.equal(offlineRes.headers.get('X-Michi-Cached'), '1');

    // The timetable is not downloaded on a normal read: the saved copy is served and nothing is fetched.
    const before = calls.length;
    network = async () => { throw new Error('should not be fetched'); };
    const savedTransit = await (await request(transitUrl)).text();
    assert.equal(savedTransit, '{"validTo":"20270314"}');
    assert.equal(calls.length, before, 'a normal timetable read does not touch the network');

    // A refresh request (the update check) goes to the network, saves what comes back and returns it.
    network = async (url, method) => {
      assert.equal(method, 'GET');
      return basic('{"validTo":"20270630"}');
    };
    const refreshed = await (await request(transitUrl, { 'X-Michi-Refresh': '1' })).text();
    assert.equal(refreshed, '{"validTo":"20270630"}');
    assert.equal(await savedText(transitUrl), '{"validTo":"20270630"}', 'the newer timetable is saved');
    assert.equal(calls.at(-1).cacheMode, 'no-store');
    // After the refresh, a normal read serves the newer saved copy.
    network = async () => { throw new Error('should not be fetched'); };
    assert.equal(await (await request(transitUrl)).text(), '{"validTo":"20270630"}');

    // A refresh that cannot reach the network keeps the saved timetable and returns it.
    network = async () => { throw new Error('offline'); };
    const keptRes = await request(transitUrl, { 'X-Michi-Refresh': '1' });
    assert.equal(await keptRes.text(), '{"validTo":"20270630"}', 'a failed refresh still gets the saved copy');
    assert.equal(keptRes.headers.get('X-Michi-Cached'), '1', 'the failed download is marked as a saved copy');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a recache message refreshes the saved copy in place; a failed download keeps the old files and no second copy is made', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'michi-sw-recache-'));
  try {
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'index.html'), '<!doctype html>old');
    writeFileSync(join(dir, 'assets', 'a.js'), 'console.log(1)');
    const { cacheName } = buildServiceWorker(dir);
    const source = readFileSync(join(dir, 'sw.js'), 'utf8');
    const origin = 'https://michi.test';
    const keyOf = (req: Request | string) => (typeof req === 'string' ? new URL(req, origin).href : req.url);
    const stores = new Map<string, Map<string, Response>>();
    const cacheFor = (name: string) => {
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
          store.set(keyOf(req), res.clone());
        },
      };
    };
    const caches = {
      open: async (name: string) => cacheFor(name),
      keys: async () => [...stores.keys()],
      delete: async (name: string) => stores.delete(name),
    };
    const bodies: Record<string, string> = { '/index.html': '<!doctype html>old', '/assets/a.js': 'console.log(1)' };
    let fail = false;
    let failPath: string | null = null;
    const fetch = async (input: Request | string) => {
      if (fail) throw new Error('offline');
      const path = new URL(typeof input === 'string' ? input : input.url).pathname;
      if (failPath && path.endsWith(failPath)) throw new Error('offline');
      const body = bodies[path];
      if (body === undefined) return new Response('missing', { status: 404 });
      const res = new Response(body, { status: 200, headers: { 'content-type': 'text/html' } });
      Object.defineProperty(res, 'type', { value: 'basic' });
      return res;
    };
    const listeners = new Map<string, (event: unknown) => void>();
    const self = {
      location: { origin },
      addEventListener: (type: string, fn: (event: unknown) => void) => {
        listeners.set(type, fn);
      },
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
    };
    // A worker resolves "/index.html" against its own origin; Node's Request needs that done here.
    const ScopedRequest = new Proxy(Request, {
      construct(target, args: [string | Request, RequestInit | undefined]) {
        const [url, init] = args;
        return new target(typeof url === 'string' ? new URL(url, origin).href : url, init);
      },
    });
    vm.runInContext(source, vm.createContext({ self, URL, Request: ScopedRequest, Response, Headers, fetch, caches }));

    // The first copy comes from the install event.
    let work: Promise<unknown> | null = null;
    listeners.get('install')!({ waitUntil: (p: Promise<unknown>) => { work = p; } });
    await work;
    const saved = async (path: string) => {
      const hit = await cacheFor(cacheName).match(`${origin}${path}`);
      return hit ? hit.text() : null;
    };
    assert.equal(await saved('/index.html'), '<!doctype html>old');

    // A recache message from the Data panel: the worker replies on the port it was given.
    const recache = async () => {
      let reply: unknown = null;
      let done: Promise<unknown> | null = null;
      listeners.get('message')!({
        data: { type: 'recache' },
        ports: [{ postMessage: (message: unknown) => { reply = message; } }],
        waitUntil: (p: Promise<unknown>) => { done = p; },
      });
      await done;
      // The reply is made inside the worker's own realm, so copy its fields for strict compare.
      return reply ? { ...(reply as Record<string, unknown>) } : null;
    };

    // A failed download keeps the old copy and says so.
    fail = true;
    const failed = await recache();
    assert.equal(failed?.ok, false);
    assert.equal(failed?.files, 0);
    assert.equal(await saved('/index.html'), '<!doctype html>old', 'the old saved copy is still there');
    assert.ok(!stores.has(`${cacheName}-new`), 'no holding cache is made');

    // A good download replaces every file in place, with no second full copy.
    bodies['/index.html'] = '<!doctype html>new';
    bodies['/assets/a.js'] = 'console.log(2)';
    fail = false;
    assert.deepEqual(await recache(), { type: 'recached', ok: true, files: 2 });
    assert.deepEqual([...stores.keys()], [cacheName], 'only the saved copy exists');
    assert.equal(await saved('/index.html'), '<!doctype html>new');
    assert.equal(await saved('/assets/a.js'), 'console.log(2)');

    // A download that fails partway refreshes what it got, keeps the old file whose
    // download failed, and still makes no second copy. The precache order is sorted, so
    // assets/a.js is refreshed before index.html is tried.
    bodies['/index.html'] = '<!doctype html>third';
    bodies['/assets/a.js'] = 'console.log(3)';
    failPath = '/index.html';
    const partial = await recache();
    assert.equal(partial?.ok, false);
    assert.equal(partial?.files, 0);
    assert.deepEqual([...stores.keys()], [cacheName]);
    assert.equal(await saved('/index.html'), '<!doctype html>new', 'the failed file keeps its previous copy');
    assert.equal(await saved('/assets/a.js'), 'console.log(3)', 'the file downloaded before the failure is refreshed');
    failPath = null;

    // Other messages are ignored.
    let replied = false;
    let ignored: Promise<unknown> | null = null;
    listeners.get('message')!({ data: { type: 'something-else' }, ports: [{ postMessage: () => { replied = true; } }], waitUntil: (p: Promise<unknown>) => { ignored = p; } });
    assert.equal(ignored, null);
    assert.equal(replied, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
