/**
 * Deletes everything Koro Maps keeps in this browser: settings, garage, Home and Work,
 * planned places, tracks, SOS codes, saved guide cards, friend list copies, queued
 * messages, sign-in bookkeeping, car photos (IndexedDB), the saved offline copy (Cache
 * Storage) and the service worker. Other apps on the same site share the origin, so only
 * Koro Maps keys, database and caches are touched.
 *
 * The account on the Koro Maps relay is not reached from here: sign out (or delete the
 * account) first, so the next load cannot pull the account's garage and places back.
 */
import { SHELL_CACHE_PREFIX } from './offline.ts';
import { disableDriveNotifications } from './notifications.ts';

/** IndexedDB database that holds car photos (see photos.ts). */
export const PHOTO_DB = 'michi-photos';

/** True for every storage key Koro Maps writes: `michi.…` and `michi-…`. */
export function isKoroKey(key: string): boolean {
  return key.startsWith('michi.') || key.startsWith('michi-');
}

/** Removes every Koro Maps key from one Storage. Returns how many keys were asked for. */
export function clearKoroKeys(storage: Pick<Storage, 'length' | 'key' | 'removeItem'> | null | undefined): number {
  if (!storage) return 0;
  const doomed: string[] = [];
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key !== null && isKoroKey(key)) doomed.push(key);
    }
  } catch {
    return 0;
  }
  let removed = 0;
  for (const key of doomed) {
    try {
      storage.removeItem(key);
      removed += 1;
    } catch {
      // Blocked or read-only storage: the rest are still tried.
    }
  }
  return removed;
}

function deletePhotoDb(name = PHOTO_DB, timeoutMs = 5000): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(true);
      return;
    }
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    try {
      const req = indexedDB.deleteDatabase(name);
      req.onsuccess = () => finish(true);
      req.onerror = () => finish(false);
      req.onblocked = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

async function deleteShellCaches(): Promise<void> {
  if (typeof caches === 'undefined') return;
  for (const name of await caches.keys()) {
    if (name.startsWith(SHELL_CACHE_PREFIX)) await caches.delete(name);
  }
}

async function forgetServiceWorker(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration?.unregister();
  } catch {
    // The worker usually goes with the cleared caches; the reload starts fresh.
  }
}

export type DeviceDataOutcome = { ok: boolean; message: string };

/**
 * Removes all Koro Maps data in this browser. Best effort: every store is tried even if one
 * fails, and the outcome says what could not be removed so the sheet can ask the person to
 * close other Koro Maps tabs and try again.
 */
export async function deleteDeviceData(): Promise<DeviceDataOutcome> {
  let failure = '';
  // Stop drive notifications while the relay session can still remove the subscription.
  try {
    await disableDriveNotifications();
  } catch {
    // Not subscribed, or notifications are not supported: nothing to remove.
  }
  try {
    await deleteShellCaches();
  } catch {
    failure = 'Some saved files could not be removed.';
  }
  if (!(await deletePhotoDb())) {
    failure = failure || 'Car photos could not be removed.';
  }
  if (typeof localStorage !== 'undefined') clearKoroKeys(localStorage);
  if (typeof sessionStorage !== 'undefined') clearKoroKeys(sessionStorage);
  try {
    await forgetServiceWorker();
  } catch {
    failure = failure || 'The saved copy could not be reset.';
  }
  try {
    if (typeof caches !== 'undefined' && (await caches.keys()).some((name) => name.startsWith(SHELL_CACHE_PREFIX))) {
      failure = failure || 'Some saved files could not be removed.';
    }
  } catch {
    failure = failure || 'Some saved files could not be removed.';
  }
  if (typeof localStorage !== 'undefined') {
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (key !== null && isKoroKey(key)) {
          failure = failure || 'Some settings could not be removed.';
          break;
        }
      }
    } catch {
      failure = failure || 'Some settings could not be removed.';
    }
  }
  if (failure) return { ok: false, message: `${failure} Close other Koro Maps tabs and try again.` };
  return { ok: true, message: '' };
}
