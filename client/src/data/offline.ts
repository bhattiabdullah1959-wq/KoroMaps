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
    for (const key of await cache.keys()) {
      const res = await cache.match(key, { ignoreVary: true });
      files += 1;
      if (res) bytes += (await res.blob()).size;
    }
  }
  return found ? { files, bytes } : null;
}

export type ResaveOutcome = { ok: true; info: SavedCopyInfo } | { ok: false; message: string };

/**
 * Asks the service worker to download a fresh saved copy ("Clear and save a new copy").
 * The worker clears the old copy first and then saves every file again, because browsers
 * count a second full copy (or overwritten files) against the cache space before the old
 * space is reclaimed. If the download fails, the worker removes the partial copy; the
 * caller should read the saved-copy state again to show that there is no copy now. Offline
 * or without a worker it says why and does nothing. The saved copy is large (about 80 MB,
 * mostly the road map and the state basemap), so the wait is up to five minutes.
 */
export function refreshSavedCopy(timeoutMs = 300000): Promise<ResaveOutcome> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return Promise.resolve({ ok: false, message: 'This browser has no saved copy to refresh.' });
  }
  if (!navigator.onLine) {
    return Promise.resolve({ ok: false, message: 'You are offline. Connect to the internet to save a new copy.' });
  }
  return navigator.serviceWorker.getRegistration().then((registration) => {
    const worker = navigator.serviceWorker.controller ?? registration?.active ?? null;
    if (!worker) {
      return { ok: false, message: 'The saved copy is not ready yet. Reload Koro Maps and try again.' };
    }
    return new Promise<ResaveOutcome>((resolve) => {
      const channel = new MessageChannel();
      const finish = (outcome: ResaveOutcome) => {
        clearTimeout(timer);
        channel.port1.close();
        resolve(outcome);
      };
      const timer = setTimeout(() => {
        finish({ ok: false, message: 'The new copy took too long. Try again when the connection is better.' });
      }, timeoutMs);
      channel.port1.onmessage = (event) => {
        const data = event.data as { type?: string; ok?: boolean; files?: number } | null;
        if (!data || data.type !== 'recached') return;
        if (!data.ok) {
          finish({ ok: false, message: 'Could not save a new copy. Check your connection and try again.' });
          return;
        }
        void readSavedCopy().then(
          (info) => finish({ ok: true, info: info ?? { files: data.files ?? 0, bytes: 0 } }),
          () => finish({ ok: true, info: { files: data.files ?? 0, bytes: 0 } }),
        );
      };
      worker.postMessage({ type: 'recache' }, [channel.port2]);
    });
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
