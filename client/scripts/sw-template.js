/* Koro Maps service worker template. scripts/build-sw.mjs fills in the cache version and file list. */
const CACHE = 'michi-shell-__VERSION__';
const PRECACHE = __PRECACHE__;
// Folder the app is served from: "/" at the host root, "/app/" in a folder under it.
// Every path below lives inside that folder. Test stubs have no scope and get "/".
const SCOPE = (self.registration && self.registration.scope) ? new URL(self.registration.scope).pathname : '/';
const SHELL = SCOPE + 'index.html';
const inScope = (path) => SCOPE + String(path).replace(/^\/+/, '');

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
      return new Response(body, { status: 200, headers });
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
};

// Saves one file into a cache.
const saveFile = async (cache, url) => {
  await cache.put(url, await downloadFile(url));
};

// Save every file the built app needs. Files are saved one at a time (large fixtures
// included) so a slow or flaky connection is not hit by two dozen parallel downloads,
// and a failed file is tried once more before giving up.
const saveAll = async (cache) => {
  for (const path of PRECACHE) {
    await saveFile(cache, inScope(path));
  }
};

self.addEventListener('install', (event) => {
  // Save every file before the worker takes control.
  event.waitUntil(
    caches.open(CACHE).then(saveAll).then(() => self.skipWaiting()),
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
  if (url.pathname === SCOPE + 'fixtures/victoria-transit.json' && request.headers.get('X-Michi-Refresh')) {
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

// The Data panel asks for a fresh saved copy ("Clear and save a new copy"). The old copy is
// cleared first, then every file is saved again. A saved copy is about 80 MB, and browsers
// count a second copy or overwritten files against the cache space before the old space is
// reclaimed: in the live tests a holding copy and an in-place overwrite both failed with
// QuotaExceededError, while clearing first and saving again stayed at one copy (80.4 MB in
// use). If the download breaks, the partial copy is removed so the app never calls a half
// copy complete; the person can try again when the connection is better. The reply goes
// back on the port the page passed: { type: 'recached', ok, files }.
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type !== 'recache' || typeof event.waitUntil !== 'function') return;
  const port = event.ports && event.ports[0];
  const reply = (message) => {
    try {
      if (port) port.postMessage(message);
    } catch {
      // The page was closed while the copy was saving.
    }
  };
  event.waitUntil((async () => {
    let step = 'open';
    try {
      await caches.delete(CACHE);
      const cache = await caches.open(CACHE);
      for (const path of PRECACHE) {
        step = path;
        await saveFile(cache, inScope(path));
      }
      reply({ type: 'recached', ok: true, files: PRECACHE.length });
    } catch (err) {
      await caches.delete(CACHE).catch(() => {});
      reply({ type: 'recached', ok: false, files: 0, reason: `${step} ${err && err.name}: ${err && err.message}` });
    }
  })());
});

// Drive-invite notifications arrived through the relay's Web Push. The payload is
// tiny JSON { title, body, url }; the URL is only ever opened on this origin.
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === 'string' && data.title ? data.title : 'Koro Maps';
  const body = typeof data.body === 'string' && data.body ? data.body : 'Open Koro Maps for the latest drive update.';
  let url = SCOPE;
  if (typeof data.url === 'string' && data.url) {
    try {
      const target = new URL(data.url, self.location.origin);
      if (target.origin === self.location.origin) url = target.href;
    } catch {
      // A malformed link falls back to the app's home page.
    }
  }
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: SCOPE + 'icons/icon-192.png',
    badge: SCOPE + 'icons/icon-192.png',
    data: { url },
  }));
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
