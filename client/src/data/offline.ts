/**
 * The saved copy: the built app, map data and timetable the service worker keeps in
 * Cache Storage so Koro Maps opens offline. This module reads its size, asks the worker
 * to save a fresh copy, and keeps the browser's install offer for the Data panel.
 */

export const SHELL_CACHE_PREFIX = 'michi-shell-';

export type SavedCopyInfo = { files: number; bytes: number };

/** "820 KB", "5.4 MB": a size a person can read at a glance. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  const kb = Math.round(bytes / 1024);
  if (kb < 1024) return `${Math.max(1, kb)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** One line for the Data panel: "24 files, 5.4 MB", or that there is no saved copy yet. */
export function savedCopyLabel(info: SavedCopyInfo | null | undefined): string {
  if (!info || info.files <= 0) return 'No saved copy on this device yet.';
  return `${info.files} ${info.files === 1 ? 'file' : 'files'}, ${formatBytes(info.bytes)}`;
}

/**
 * Counts the files and bytes in the saved copy (every `michi-shell-` cache, except a
 * holding cache that is still being filled). Null when this browser has no saved copy.
 *
 * Each current saved copy holds a small `.saved-copy.json` list of file sizes, written by
 * the worker at install and by the refresh below. Only that small list is read: reading
 * the large saved files here kept the old copy charged to the browser cache space, so a
 * fresh copy then ran out of room (QuotaExceededError in the live tests). Older copies
 * without the list fall back to reading each file size.
 */
export async function readSavedCopy(): Promise<SavedCopyInfo | null> {
  if (typeof caches === 'undefined') return null;
  let files = 0;
  let bytes = 0;
  let found = false;
  for (const name of await caches.keys()) {
    if (!name.startsWith(SHELL_CACHE_PREFIX) || name.endsWith('-new')) continue;
    found = true;
    const cache = await caches.open(name);
    const keys = await cache.keys();
    const manifestKey = keys.find((key) => new URL(key.url).pathname.endsWith('/.saved-copy.json'));
    if (manifestKey) {
      try {
        const res = await cache.match(manifestKey, { ignoreVary: true });
        const data = res ? (await res.json()) as { files?: { bytes?: unknown }[] } : null;
        const listed = Array.isArray(data?.files) ? data.files : null;
        if (listed && listed.every((item) => typeof item?.bytes === 'number' && Number.isFinite(item.bytes) && item.bytes >= 0)) {
          files += listed.length;
          for (const item of listed) bytes += item.bytes as number;
          continue;
        }
      } catch {
        // A broken list falls back to reading the files.
      }
    }
    for (const key of keys) {
      if (key.url === manifestKey?.url) continue;
      const res = await cache.match(key, { ignoreVary: true });
      files += 1;
      if (res) bytes += (await res.blob()).size;
    }
  }
  return found ? { files, bytes } : null;
}

export type ResaveOutcome = { ok: true; info: SavedCopyInfo } | { ok: false; message: string };

/**
 * Downloads a fresh saved copy ("Clear and save a new copy"). The page asks the service
 * worker for the current cache name and file list, clears the old copy, then downloads and
 * saves every file itself. Clearing first keeps one copy on the device: browsers count a
 * second full copy (and overwritten entries) against the cache space before old space is
 * reclaimed, which made the same refresh fail with QuotaExceededError when it ran inside
 * the worker. If a download fails, the partial copy is removed so the app never calls a
 * half copy complete; the caller should read the saved-copy state again to show that there
 * is no copy now. Offline or without a worker it says why and does nothing. The saved copy
 * is large (about 80 MB, mostly the road map and the state basemap), so the wait is up to
 * five minutes.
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

    const abort = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      abort.abort();
    }, timeoutMs);
    // Clear old copies and the target cache. A legacy holding cache (ending -new) is only
    // cleared when it is the target.
    const clearShell = async () => {
      for (const name of await caches.keys()) {
        if (name === list.cache || (name.startsWith(SHELL_CACHE_PREFIX) && !name.endsWith('-new'))) await caches.delete(name);
      }
    };
    try {
      await clearShell();
      const cache = await caches.open(list.cache);
      const entries: { path: string; bytes: number }[] = [];
      for (const path of list.files) {
        const response = await fetch(path, { cache: 'reload', signal: abort.signal });
        if (!response.ok) throw new Error(`precache ${path}: ${response.status}`);
        const body = await response.arrayBuffer();
        const headers = new Headers();
        const type = response.headers.get('content-type');
        if (type) headers.set('Content-Type', type);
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
      let info: SavedCopyInfo | null = null;
      try {
        info = await readSavedCopy();
      } catch {
        info = null;
      }
      const bytes = entries.reduce((sum, item) => sum + item.bytes, 0);
      return { ok: true as const, info: info ?? { files: entries.length, bytes } };
    } catch {
      clearTimeout(timer);
      // Remove a partial copy so the panel does not call it complete.
      try {
        await clearShell();
      } catch {
        // Nothing left to clean up.
      }
      return {
        ok: false as const,
        message: timedOut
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
