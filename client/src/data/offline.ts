/**
 * The saved copy: the built app, map data and timetable the service worker keeps in
 * Cache Storage so Koro Maps opens offline. This module reads its size, asks the worker
 * to save a fresh copy, and keeps the browser's install offer for the Data panel.
 */

import { APP_BASE, appUrl } from './base.ts';
import { REFRESH_HEADER } from './freshness.ts';

export const SHELL_CACHE_PREFIX = 'michi-shell-';

/**
 * Region pack files the page loaded before the service worker took control. On the first
 * visit the worker installs (and saves Victoria's files) only after the page has already
 * fetched the active region's map files, so those files missed the saved copy. The page
 * re-requests each one once the worker controls it, and the worker saves the answer.
 * Only same-origin files under `<base>fixtures/au-` count; repeats are dropped.
 */
/**
 * Region files the routing Web Worker loads. Fetches made in a worker that was created
 * before the service worker took control are not seen by the worker and do not appear
 * in the page's resource timing list, so the page asks for these by name on a first
 * visit. Each path starts with /fixtures/victoria- so appUrl points it at the active
 * region's pack; Victoria's copies are already in the saved copy.
 */
export const REGION_WORKER_FIXTURES: readonly string[] = [
  '/fixtures/victoria-highways.geojson.gz',
  '/fixtures/victoria-trails.json',
  '/fixtures/victoria-transit.json',
];

/**
 * The order files are asked for again after the worker takes control: the routing
 * worker's files first (roads, trails and the timetable, which offline routing and the
 * transport planner need), then the files the page loaded. Each URL appears once. The
 * big map files come last, so a slow download never holds back routing or the timetable.
 */
export function warmOrder(workerUrls: Iterable<string>, packFiles: Iterable<string>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const url of workerUrls) {
    if (seen.has(url)) continue;
    seen.add(url);
    out.push(url);
  }
  for (const url of packFiles) {
    if (seen.has(url)) continue;
    seen.add(url);
    out.push(url);
  }
  return out;
}

export function regionPackFiles(names: Iterable<string>, origin: string, base: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    let url: URL;
    try {
      url = new URL(name);
    } catch {
      continue;
    }
    if (url.origin !== origin) continue;
    if (!url.pathname.startsWith(`${base}fixtures/au-`)) continue;
    const key = url.origin + url.pathname;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

/**
 * Region pack files that are part of the saved copy outside Victoria: the routing
 * worker's files and the files the page loaded, in warm order. Files already in the shell
 * list (Victoria's pack is in the build) are left out. `shellPaths` are app paths with
 * the base folder, as the worker lists them ("/app/index.html"); the result holds URLs.
 */
export function savedRegionFiles(
  shellPaths: Iterable<string>,
  names: Iterable<string>,
  origin: string,
  base: string,
  workerUrls: Iterable<string>,
): string[] {
  const shell = new Set<string>();
  for (const path of shellPaths) shell.add(origin + (path.startsWith('/') ? path : `/${path}`));
  return warmOrder(workerUrls, regionPackFiles(names, origin, base)).filter((url) => !shell.has(url));
}

export type SavedCopyInfo = {
  files: number;
  bytes: number;
  /** True while the first visit is still saving the copy file by file. */
  saving?: boolean;
};

/** "820 KB", "5.4 MB": a size a person can read at a glance. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  const kb = Math.round(bytes / 1024);
  if (kb < 1024) return `${Math.max(1, kb)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** One line for the Data panel: "24 files, 5.4 MB", or that there is no saved copy yet. */
export function savedCopyLabel(info: SavedCopyInfo | null | undefined): string {
  if (info?.saving) return 'Saving the saved copy…';
  if (!info || info.files <= 0) return 'No saved copy on this device yet.';
  return `${info.files} ${info.files === 1 ? 'file' : 'files'}, ${formatBytes(info.bytes)}`;
}

/**
 * Asks the service worker for the current cache name and the build's file sizes. The
 * worker answers from constants written into it at build time, so this never opens the
 * saved cache.
 */
async function copyInfoFromWorker(timeoutMs = 1500): Promise<{ cache: string; files: { path: string; bytes: number }[] } | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  const worker = navigator.serviceWorker.controller;
  if (!worker) return null;
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      channel.port1.close();
      resolve(null);
    }, timeoutMs);
    channel.port1.onmessage = (event) => {
      const data = event.data as { type?: string; cache?: string; files?: { path?: unknown; bytes?: unknown }[] } | null;
      if (!data || data.type !== 'saved-copy-info') return;
      clearTimeout(timer);
      channel.port1.close();
      if (!data.cache || !Array.isArray(data.files)) {
        resolve(null);
        return;
      }
      const files = data.files
        .filter((item) => item && typeof item.path === 'string' && typeof item.bytes === 'number' && Number.isFinite(item.bytes) && item.bytes >= 0)
        .map((item) => ({ path: item.path as string, bytes: item.bytes as number }));
      resolve({ cache: data.cache, files });
    };
    worker.postMessage({ type: 'saved-copy-info' }, [channel.port2]);
  });
}

/** True while a first-visit service worker is still being installed (and its copy saved). */
async function savingNow(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
    const registration = await navigator.serviceWorker.getRegistration();
    return Boolean(registration && registration.installing);
  } catch {
    return false;
  }
}

/**
 * Counts the files and bytes in the saved copy (every `michi-shell-` cache, except a
 * holding cache that is still being filled). Null when this browser has no saved copy.
 *
 * When a worker controls the page, the worker gives the current cache name and the
 * build-time file sizes; only the global cache name list is checked. The saved cache is
 * never opened or listed: listing its keys kept the old files charged to the browser
 * cache space, so "Clear and save a new copy" then ran out of room (QuotaExceededError in
 * the live tests). Without a worker, read the files directly.
 */
export async function readSavedCopy(): Promise<SavedCopyInfo | null> {
  if (typeof caches === 'undefined') return null;
  const fromWorker = await copyInfoFromWorker();
  if (fromWorker) {
    const names = await caches.keys();
    if (!names.includes(fromWorker.cache)) return null;
    const info: SavedCopyInfo = {
      files: fromWorker.files.length,
      bytes: fromWorker.files.reduce((sum, f) => sum + f.bytes, 0),
    };
    // Region pack files cached beside the shell (outside Victoria) are part of the copy.
    const shellPaths = fromWorker.files.map((f) => `${APP_BASE}${f.path.replace(/^\/+/, '')}`);
    const extra = await regionCopyInfo(fromWorker.cache, shellPaths);
    return { files: info.files + extra.files, bytes: info.bytes + extra.bytes };
  }
  let files = 0;
  let bytes = 0;
  let found = false;
  for (const name of await caches.keys()) {
    if (!name.startsWith(SHELL_CACHE_PREFIX) || name.endsWith('-new')) continue;
    found = true;
    const cache = await caches.open(name);
    for (const key of await cache.keys()) {
      const res = await cache.match(key, { ignoreVary: true });
      files += 1;
      if (res) bytes += (await res.blob()).size;
    }
  }
  if (!found) return (await savingNow()) ? { files: 0, bytes: 0, saving: true } : null;
  // A first-visit install fills the cache file by file: say it is still saving rather
  // than show a small count that is not the whole copy yet.
  return (await savingNow()) ? { files, bytes, saving: true } : { files, bytes };
}

/**
 * Counts the region pack files of the saved copy that the page knows about: the routing
 * worker's files and the ones it loaded. Each one is looked up by name in the saved cache
 * (its keys are never listed) and its stored body gives the size.
 */
async function regionCopyInfo(cacheName: string, shellPaths: string[]): Promise<SavedCopyInfo> {
  const none = { files: 0, bytes: 0 };
  if (typeof location === 'undefined' || typeof performance === 'undefined' || typeof caches === 'undefined') return none;
  try {
    const origin = location.origin;
    const names = performance.getEntriesByType('resource').map((entry) => entry.name);
    const workerUrls = REGION_WORKER_FIXTURES.map((p) => new URL(appUrl(p), origin).href);
    const urls = savedRegionFiles(shellPaths, names, origin, APP_BASE, workerUrls);
    if (urls.length === 0) return none;
    const cache = await caches.open(cacheName);
    let files = 0;
    let bytes = 0;
    for (const url of urls) {
      const hit = await cache.match(url, { ignoreVary: true });
      if (!hit) continue;
      files += 1;
      try {
        // The stored size, like the size list: a network header can be the compressed
        // size and then the panel would show less than the copy really holds.
        bytes += (await hit.blob()).size;
      } catch {
        // The file is counted; its size stays out when the body cannot be read.
      }
    }
    return { files, bytes };
  } catch {
    return none;
  }
}

export type ResaveOutcome = { ok: true; info: SavedCopyInfo } | { ok: false; message: string };

/**
 * Downloads a fresh saved copy ("Clear and save a new copy"). The page asks the service
 * worker for the current cache name and file list, then downloads and saves every file
 * itself, one at a time, replacing each file in the build's own cache. The device holds
 * one copy at a time and an existing copy is never cleared first: a live test found that
 * clearing the copy freed no cache space at once, so the new downloads ran out of quota
 * and the device was left with no saved copy. If a download fails and there was no copy
 * before, the partial copy is removed so the app never calls a half copy complete; an
 * existing copy stays in place. Copies from older builds are removed only after the new
 * copy is complete. Offline or without a worker it says why and does nothing. The saved
 * copy is large (about 80 MB, mostly the road map and the state basemap), so the wait is
 * up to five minutes.
 */
export function refreshSavedCopy(timeoutMs = 300000): Promise<ResaveOutcome> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return Promise.resolve({ ok: false, message: 'This browser has no saved copy to refresh.' });
  }
  if (!navigator.onLine) {
    return Promise.resolve({ ok: false, message: 'You are offline. Connect to the internet to save a new copy.' });
  }
  if (typeof caches === 'undefined') {
    return Promise.resolve({ ok: false, message: 'This browser has no saved copy to refresh.' });
  }
  const notReady = { ok: false as const, message: 'The saved copy is not ready yet. Reload Koro Maps and try again.' };
  return navigator.serviceWorker.getRegistration().then(async (registration) => {
    const worker = navigator.serviceWorker.controller ?? registration?.active ?? null;
    if (!worker) return notReady;

    // The worker knows the current cache name, the size list and every file the build needs.
    const list = await new Promise<{ cache: string; manifest: string; files: string[] } | ResaveOutcome>((resolve) => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => {
        channel.port1.close();
        resolve(notReady);
      }, 15000);
      channel.port1.onmessage = (event) => {
        const data = event.data as { type?: string; cache?: string; manifest?: string; files?: unknown } | null;
        if (!data || data.type !== 'recached-list') return;
        clearTimeout(timer);
        channel.port1.close();
        const files = Array.isArray(data.files) ? data.files.filter((x): x is string => typeof x === 'string') : [];
        if (!data.cache || !data.manifest || files.length === 0) {
          resolve(notReady);
          return;
        }
        resolve({ cache: data.cache, manifest: data.manifest, files });
      };
      worker.postMessage({ type: 'recache-list' }, [channel.port2]);
    });
    if ('ok' in list) return list;

    // Whether this build's copy exists must be known before anything opens its cache.
    let hadCopy = false;
    try {
      hadCopy = (await caches.keys()).includes(list.cache);
    } catch {
      hadCopy = false;
    }
    let noSpace = false;

    // Outside Victoria the region's map pack is part of the copy too: the routing worker's
    // files and the ones the page loaded are downloaded again with the shell, in the same
    // order the first visit uses. Only files the copy already holds are saved again: a big
    // layer that is not in the copy (one read in pieces, for example) could push a device
    // with little free space over its limit.
    let regionFiles: string[] = [];
    try {
      if (typeof location !== 'undefined' && typeof performance !== 'undefined') {
        const origin = location.origin;
        const names = performance.getEntriesByType('resource').map((entry) => entry.name);
        const workerUrls = REGION_WORKER_FIXTURES.map((p) => new URL(appUrl(p), origin).href);
        const known = savedRegionFiles(list.files, names, origin, APP_BASE, workerUrls);
        if (known.length > 0) {
          const holding = await caches.open(list.cache);
          for (const url of known) {
            if (await holding.match(url, { ignoreVary: true })) regionFiles.push(url);
          }
        }
      }
    } catch {
      regionFiles = [];
    }
    const files = [...list.files, ...regionFiles];

    const abort = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      abort.abort();
    }, timeoutMs);
    // Copies from older builds go only after the new copy is complete. A legacy holding
    // cache (ending -new) is left alone unless it is the target.
    const clearOthers = async () => {
      for (const name of await caches.keys()) {
        if (name !== list.cache && name.startsWith(SHELL_CACHE_PREFIX) && !name.endsWith('-new')) await caches.delete(name);
      }
    };
    try {
      const cache = await caches.open(list.cache);
      const entries: { path: string; bytes: number }[] = [];
      for (const path of files) {
        // The refresh header tells the service worker to go to the network: a plain
        // request would be answered from the saved copy, which is what is being replaced.
        const response = await fetch(path, { cache: 'reload', signal: abort.signal, headers: { [REFRESH_HEADER]: '1' } });
        if (!response.ok) throw new Error(`precache ${path}: ${response.status}`);
        const body = await response.arrayBuffer();
        const headers = new Headers();
        const type = response.headers.get('content-type');
        if (type) headers.set('Content-Type', type);
        // Store the new file over the old copy in place. Deleting the old copy first
        // makes the browser keep its space charged, so the save then runs out of room.
        await cache.put(path, new Response(body, { status: 200, headers }));
        entries.push({ path, bytes: body.byteLength });
      }
      // The small size list lets the Data panel show the saved-copy size without reading
      // the large files back out of the cache.
      await cache.put(list.manifest, new Response(JSON.stringify({ files: entries }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }));
      clearTimeout(timer);
      await clearOthers();
      let info: SavedCopyInfo | null = null;
      try {
        info = await readSavedCopy();
      } catch {
        info = null;
      }
      const bytes = entries.reduce((sum, item) => sum + item.bytes, 0);
      // The list just saved is the full copy; the worker's view is used only when it agrees.
      const saved = info && info.files >= entries.length ? info : { files: entries.length, bytes };
      return { ok: true as const, info: saved };
    } catch (err) {
      clearTimeout(timer);
      // With no copy before, remove the partial one so the panel does not call it
      // complete. An existing copy stays in place (some files may already be replaced by
      // the same build's files).
      if (!hadCopy) {
        try {
          await caches.delete(list.cache);
        } catch {
          // Nothing left to clean up.
        }
      }
      noSpace = Boolean(err && typeof err === 'object' && (err as { name?: unknown }).name === 'QuotaExceededError');
      return {
        ok: false as const,
        message: noSpace
          ? 'Not enough free space to save a new copy. Free some space on this device and try again.'
          : timedOut
            ? 'The new copy took too long. Try again when the connection is better.'
            : 'Could not save a new copy. Check your connection and try again.',
      };
    }
  });
}

// ---- install offer ----------------------------------------------------------

type InstallEvent = Event & { prompt?: () => Promise<void>; userChoice?: Promise<{ outcome?: string }> };

let offered: InstallEvent | null = null;
let watching = false;

/**
 * Keeps the browser's install offer (Chrome and Edge fire `beforeinstallprompt`) so the
 * Data panel can show an "Install Koro Maps" button. Safari and Firefox do not fire it; there
 * the user installs from the browser menu (iPhone: Share > Add to Home Screen).
 */
export function watchInstallPrompt(): void {
  if (watching || typeof window === 'undefined') return;
  watching = true;
  window.addEventListener('beforeinstallprompt', (event) => {
    // Stop the browser's own small banner; the Data panel shows "Install Koro Maps" instead.
    event.preventDefault();
    offered = event as InstallEvent;
    window.dispatchEvent(new Event('michi-install-available'));
  });
  window.addEventListener('appinstalled', () => {
    offered = null;
    window.dispatchEvent(new Event('michi-install-available'));
  });
}

/** True while the browser has an install offer waiting for a click. */
export function installAvailable(): boolean {
  return offered !== null;
}

/** Shows the browser's install prompt. Resolves true when the person accepted it. */
export async function promptInstall(): Promise<boolean> {
  const event = offered;
  if (!event || typeof event.prompt !== 'function') return false;
  offered = null;
  try {
    await event.prompt();
    const choice = await event.userChoice?.catch(() => null);
    return choice?.outcome === 'accepted';
  } catch {
    return false;
  }
}
