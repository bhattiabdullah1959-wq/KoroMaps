import { useEffect, useRef, useState } from 'react';
import type { WakeLockSentinelLike } from './data/wake';

type WakeNavigator = Navigator & {
  wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
};

/**
 * Holds a screen wake lock while `enabled` is true and the tab is visible, so live
 * guidance keeps GPS updates and speech when the phone would dim the screen.
 *
 * The lock is released when `enabled` turns false (End, arrival, or the switch is
 * turned off), when the tab is hidden, and when the screen unmounts. A browser also
 * drops a wake lock when the tab is hidden, so the lock is asked for again when the
 * tab comes back. If the browser drops the lock itself (low battery, app switch), the
 * held state clears and the lock is asked for again while guidance is still on.
 * A missing API or a refused request is ignored: guidance still
 * works, the screen just dims as usual.
 *
 * Returns true while the browser holds the lock.
 */
export function useWakeLock(enabled: boolean): boolean {
  const [held, setHeld] = useState(false);
  const lockRef = useRef<WakeLockSentinelLike | null>(null);
  const wantRef = useRef(enabled);
  const mountedRef = useRef(true);
  /** Bumped on every release, so a slow request that finishes late is dropped. */
  const genRef = useRef(0);
  wantRef.current = enabled;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const release = () => {
      genRef.current += 1;
      const lock = lockRef.current;
      lockRef.current = null;
      if (lock) void lock.release().catch(() => {});
      if (mountedRef.current) setHeld(false);
    };

    /** Limits re-asks when the system drops the lock again straight away. */
    let reasks = 0;
    const acquire = () => {
      if (lockRef.current) return;
      if (typeof navigator === 'undefined' || typeof document === 'undefined') return;
      if (document.visibilityState === 'hidden') return;
      const wakeLock = (navigator as WakeNavigator).wakeLock;
      if (!wakeLock || typeof wakeLock.request !== 'function') return;
      const gen = genRef.current;
      wakeLock.request('screen').then((lock) => {
        // The request can finish after a release, a hidden tab or the switch going off.
        if (gen !== genRef.current || !wantRef.current || !mountedRef.current || document.visibilityState === 'hidden') {
          void lock.release().catch(() => {});
          return;
        }
        lockRef.current = lock;
        setHeld(true);
        // A browser can drop the lock on its own (low battery, a switch to another app).
        // Clear the held state, and ask again while guidance is on and the tab is visible.
        const onRelease = () => {
          if (lockRef.current !== lock) return;
          lockRef.current = null;
          if (!mountedRef.current || genRef.current !== gen) return;
          setHeld(false);
          if (wantRef.current && reasks < 3) {
            reasks += 1;
            acquire();
          }
        };
        if (typeof lock.addEventListener === 'function') lock.addEventListener('release', onRelease, { once: true });
      }).catch(() => {
        // The browser refused the lock (for example on a low battery): guidance keeps working.
      });
    };

    const onVisible = () => {
      if (document.visibilityState === 'hidden') release();
      else if (wantRef.current) acquire();
    };

    if (enabled) acquire();
    else release();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      release();
    };
  }, [enabled]);

  return held;
}
