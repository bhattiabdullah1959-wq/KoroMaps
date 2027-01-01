/**
 * "Keep screen on" during live guidance.
 *
 * A phone browser stops GPS updates and speech when the screen sleeps. Where the
 * browser has the Screen Wake Lock API, live guidance asks for a screen lock and
 * drops it when guidance ends, the driver arrives, or the tab goes to the back.
 * The choice is saved in this browser only, and the default is on. The track
 * recorder asks for its own screen lock in the same way, and asks again if the
 * browser drops it while a recording runs.
 */

/** Saved choice: "0" is off; anything else (or nothing saved) is on. */
export const WAKE_KEY = 'michi.nav.wake.v1';

export type WakeLockSentinelLike = {
  release: () => Promise<void>;
  /** A browser also drops the lock itself; the sentinel then fires "release". */
  addEventListener?: (type: 'release', listener: () => void, options?: { once?: boolean }) => void;
};

type WakeNavigator = { wakeLock?: { request?: (type: 'screen') => Promise<WakeLockSentinelLike> } };

export function loadWakePref(): boolean {
  try {
    return localStorage.getItem(WAKE_KEY) !== '0';
  } catch {
    // Blocked storage: keep the default, on.
    return true;
  }
}

export function saveWakePref(on: boolean): void {
  try {
    localStorage.setItem(WAKE_KEY, on ? '1' : '0');
  } catch {
    // Private mode: the choice lasts for this visit only.
  }
}

/** True when this browser can ask to keep the screen awake. */
export function wakeSupported(): boolean {
  try {
    if (typeof navigator === 'undefined') return false;
    return typeof (navigator as WakeNavigator).wakeLock?.request === 'function';
  } catch {
    return false;
  }
}
