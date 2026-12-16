/* Michi service worker template. scripts/build-sw.mjs fills in the cache version and file list. */
const CACHE = 'michi-shell-__VERSION__';
const PRECACHE = __PRECACHE__;
const SHELL = '/index.html';

/** The saved app page; null when the cache has none. ignoreVary: proxies add "Vary: Origin", which must not hide the saved copy. */
const savedShell = () => caches.open(CACHE).then((cache) => cache.match(SHELL, { ignoreVary: true }));

self.addEventListener('install', (event) => {
  // Save every file the built app needs before the worker takes control. Files are saved
  // one at a time (large fixtures included) so a slow or flaky connection is not hit by
  // two dozen parallel downloads, and a failed file is tried once more before install fails.
  const saveFile = async (cache, url) => {
    // Read the whole file before storing it: a long streaming response through a proxy
    // can break while being written to the cache, while the buffered copy stores cleanly.
    const response = await fetch(new Request(url, { cache: 'reload' }));
    if (!response.ok) throw new Error(`precache ${url}: ${response.status}`);
    const body = await response.arrayBuffer();
    const headers = new Headers();
    const type = response.headers.get('content-type');
    if (type) headers.set('Content-Type', type);
    await cache.put(url, new Response(body, { status: 200, headers }));
  };
  const saveAll = async () => {
    const cache = await caches.open(CACHE);
    for (const url of PRECACHE) {
      let lastError = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          await saveFile(cache, url);
          lastError = null;
          break;
        } catch (err) {
          lastError = err;
        }
      }
      if (lastError) throw lastError;
    }
  };
  event.waitUntil(saveAll().then(() => self.skipWaiting()));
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
  if (url.pathname.startsWith('/api/')) return;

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
