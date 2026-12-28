/**
 * A new build is saved on the device and waits for the user. The service worker does
 * not take over an open page by itself (that used to reload the app each time a new
 * build was published), so the map screen offers a small Reload button instead.
 */
type Apply = () => void;

let apply: Apply | null = null;
let asked = false;
const listeners = new Set<() => void>();

/** Called by main.tsx when a newer build is waiting. The first offer stays. */
export function setUpdateReady(fn: Apply): void {
  if (apply) return;
  apply = fn;
  for (const listener of listeners) listener();
}

/** True while a newer build waits and the Reload button should show. */
export function isUpdateReady(): boolean {
  return apply !== null;
}

/** The user pressed Reload: ask the waiting worker to take over. Safe to call twice. */
export function applyUpdate(): void {
  if (asked || !apply) return;
  asked = true;
  apply();
}

/** For useSyncExternalStore. */
export function subscribeUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
