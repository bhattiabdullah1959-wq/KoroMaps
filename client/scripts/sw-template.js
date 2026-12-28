/* Koro Maps service worker template. scripts/build-sw.mjs fills in the cache version and file list. */
const CACHE = 'michi-shell-__VERSION__';
const PRECACHE = __PRECACHE__;
// Sizes of the files in PRECACHE, filled in by the build.
const PRECACHE_BYTES = __PRECACHE_BYTES__;
// Folder the app is served from: "/" at the host root, "/app/" in a folder under it.
// Every path below lives inside that folder. Test stubs have no scope and get "/".
const SCOPE = (self.registration && self.registration.scope) ? new URL(self.registration.scope).pathname : '/';
const SHELL = SCOPE + 'index.html';
// A small list of the saved files and their byte sizes. The Data panel reads only this
// list, so opening it never reads the large saved files (reading them keeps the old copy
// charged to the browser cache space and makes "Clear and save a new copy" run out of
// room).
const MANIFEST = SCOPE + '.saved-copy.json';
const inScope = (path) => SCOPE + String(path).replace(/^\/+/, '');
/** True for the active region's timetable file: Victoria's, or au-<id>/<id>-transit.json. */
const isTimetable = (pathname) => pathname === SCOPE + 'fixtures/victoria-transit.json'
  || /^fixtures\/au-[a-z]+\/[a-z]+-transit\.json$/.test(pathname.slice(SCOPE.length));

/** The saved app page; null when the cache has none. ignoreVary: proxies add "Vary: Origin", which must not hide the saved copy. */
const savedShell = () => caches.open(CACHE).then((cache) => cache.match(SHELL, { ignoreVary: true }));

// Downloads one file and buffers it. Read the whole file before storing it: a long
// streaming response through a proxy can break while being written to the cache, while
// the buffered copy stores cleanly. A failed file is tried once more before giving up.
const downloadFile = async (url) => {
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(new Request(url, { cache: 'reload' }));
      if (!response.ok) throw new Error(`precache ${url}: ${response.status}`);
      const body = await response.arrayBuffer();
      const headers = new Headers();
      const type = response.headers.get('content-type');
      if (type) headers.set('Content-Type', type);
      return { response: new Response(body, { status: 200, headers }), bytes: body.byteLength };
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
};

// Saves one file into a cache and returns its size in bytes.
const saveFile = async (cache, url) => {
  const fresh = await downloadFile(url);
  await cache.put(url, fresh.response);
  return fresh.bytes;
};

// Save every file the built app needs, then the small size list. Files are saved one at a
// time (large fixtures included) so a slow or flaky connection is not hit by two dozen
// parallel downloads, and a failed file is tried once more before giving up.
const saveAll = async (cache) => {
  const files = [];
  for (const path of PRECACHE) {
    files.push({ path, bytes: await saveFile(cache, inScope(path)) });
  }
  await cache.put(MANIFEST, new Response(JSON.stringify({ files }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  }));
};

self.addEventListener('install', (event) => {
  // Save every file before the worker takes control. On a first visit no worker is in
  // charge yet, so this one takes over at once and the page gets its offline copy.
  // For a new build (an update) the worker that is already in charge keeps serving the
  // open page and its saved copy; the new worker waits until every Koro Maps tab is
  // closed. The app therefore never reloads by itself when a new build is published;
  // the Reload button in the page asks this waiting worker to take over.
  const firstVisit = !(self.registration && self.registration.active);
  event.waitUntil(
    caches.open(CACHE).then(saveAll).then(() => (firstVisit ? self.skipWaiting() : undefined)),
  );
});

self.addEventListener('activate', (event) => {
  // Drop the copies from older builds; only this version stays on the device.
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith('michi-shell-') && key !== CACHE).map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // The live group relay (events stream, positions, votes) is never saved or
  // served from the cache: it only works online.
  if (url.pathname.startsWith(SCOPE + 'api/')) return;

  // Fuel prices change without a new app build. When the network answers, use and
  // save the fresh copy; when it does not (offline, or a dead proxy), serve the
  // saved copy. A reload after a newer copy is saved shows the new prices.
  // The saved-copy reply carries X-Michi-Cached: 1 so the update check knows the server
  // did not answer, and says the check failed instead of claiming the data is current.
  const savedReply = (cached) => {
    if (!cached) return Response.error();
    const marked = new Response(cached.body, {
      status: cached.status,
      statusText: cached.statusText,
      headers: cached.headers,
    });
    marked.headers.set('X-Michi-Cached', '1');
    return marked;
  };
  if (url.pathname === SCOPE + 'fixtures/fuel-prices.json') {
    event.respondWith(
      caches.open(CACHE).then((cache) =>
        fetch(new Request(url.href, { cache: 'no-store' }))
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              cache.put(url.href, response.clone());
              return response;
            }
            return cache.match(request, { ignoreVary: true }).then((cached) => cached || response);
          })
          .catch(() => cache.match(request, { ignoreVary: true }).then(savedReply)),
      ),
    );
    return;
  }

  // A check for a newer timetable sends X-Michi-Refresh from the page: this one
  // request goes to the network, what comes back is saved, and a failed download
  // keeps the saved timetable in place.
  if (isTimetable(url.pathname) && request.headers.get('X-Michi-Refresh')) {
    event.respondWith(
      caches.open(CACHE).then((cache) =>
        fetch(new Request(url.href, { cache: 'no-store' }))
          .then((response) => {
            if (response && response.ok && response.type === 'basic') {
              cache.put(url.href, response.clone());
              return response;
            }
            return cache.match(request, { ignoreVary: true }).then((cached) => cached || response);
          })
          .catch(() => cache.match(request, { ignoreVary: true }).then(savedReply)),
      ),
    );
    return;
  }

  // "Clear and save a new copy" asks for fresh bytes: this request goes straight to the
  // network and the page stores the answer itself. A failed download is an error, so the
  // page keeps the copy it had.
  if (request.headers.get('X-Michi-Refresh')) {
    event.respondWith(fetch(new Request(url.href, { cache: 'no-store' })).catch(() => Response.error()));
    return;
  }

  // Pages: fresh when the network answers with the app page, the saved page
  // when the network is dead or only a proxy error comes back.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const type = response.headers.get('content-type') || '';
          if (response.ok && type.includes('text/html')) return response;
          return savedShell().then((cached) => cached || response);
        })
        .catch(() => savedShell().then((cached) => cached || Response.error())),
    );
    return;
  }

  // Everything the build shipped (JS, CSS, fonts, map and fuel data) is read
  // from the saved copy first, so a dead network changes nothing.
  event.respondWith(
    caches.open(CACHE).then((cache) =>
      cache.match(request, { ignoreVary: true }).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok && response.type === 'basic') {
            cache.put(request, response.clone());
          }
          return response;
        });
      }),
    ),
  );
});

// The Data panel asks the worker about the saved copy without opening the saved cache:
// listing a cache's keys kept its old files charged to the browser cache space, so a fresh
// copy then ran out of room (QuotaExceededError in the live tests).
//   saved-copy-info -> { type, cache, files: [{ path, bytes }] } from build constants
//   recache-list    -> { type, cache, manifest, files: [scoped path] } for "Clear and save a
//                      new copy"; the page clears the old copy and downloads each file itself
// The reply goes back on the port the page passed.
self.addEventListener('message', (event) => {
  const data = event.data || {};
  // The page's Reload button for a new version: take over now. The open pages then
  // reload once and run the new build.
  if (data.type === 'skip-waiting') {
    self.skipWaiting();
    return;
  }
  if (data.type !== 'recache-list' && data.type !== 'saved-copy-info') return;
  const port = event.ports && event.ports[0];
  try {
    if (!port) return;
    if (data.type === 'saved-copy-info') {
      port.postMessage({
        type: 'saved-copy-info',
        cache: CACHE,
        files: PRECACHE.map((path) => ({ path, bytes: PRECACHE_BYTES[path] || 0 })),
      });
      return;
    }
    port.postMessage({
      type: 'recached-list',
      cache: CACHE,
      manifest: MANIFEST,
      files: PRECACHE.map((path) => inScope(path)),
    });
  } catch {
    // The page was closed before it got the reply.
  }
});

// Drive-invite and emergency SOS notifications arrive through the relay's Web Push.
// The payload is tiny JSON { title, body, url, kind?, code? }; the URL is only ever
// opened on this origin. SOS alerts stay on screen until the user acts and vibrate
// on phones that support it.
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const isSos = data.kind === 'sos' || data.sos === true;
  const sosCode = typeof data.code === 'string' ? data.code : '';
  const title = typeof data.title === 'string' && data.title ? data.title : 'Koro Maps';
  const body = typeof data.body === 'string' && data.body
    ? data.body
    : isSos ? 'An emergency contact started an SOS. Tap to see the details.' : 'Open Koro Maps for the latest drive update.';
  let url = SCOPE;
  if (typeof data.url === 'string' && data.url) {
    try {
      const target = new URL(data.url, self.location.origin);
      if (target.origin === self.location.origin) url = target.href;
    } catch {
      // A malformed link falls back to the app's home page.
    }
  }
  const options = {
    body,
    icon: SCOPE + 'icons/icon-192.png',
    badge: SCOPE + 'icons/icon-192.png',
    data: { url, ...(isSos ? { sos: true, code: sosCode } : {}) },
  };
  if (isSos) {
    options.requireInteraction = true;
    options.renotify = true;
    options.tag = sosCode ? `koro-sos-${sosCode}` : 'koro-sos';
    options.vibrate = [200, 100, 200, 100, 200];
    options.silent = false;
  }
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const raw = event.notification.data && event.notification.data.url;
  let target = self.location.origin + SCOPE;
  try {
    const parsed = new URL(typeof raw === 'string' ? raw : SCOPE, self.location.origin);
    if (parsed.origin === self.location.origin) target = parsed.href;
  } catch {
    // Keep the home page fallback.
  }
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      try {
        await client.focus();
        if ('navigate' in client) {
          await client.navigate(target);
          return;
        }
      } catch {
        // Try the next window, or open a new one below.
      }
    }
    await self.clients.openWindow(target);
  })());
});
