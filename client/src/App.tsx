import { useEffect, useState } from 'react';
import { MapScreen, type ScreenState } from './screens/MapScreen';

import { appUrl } from './data/base.ts';
/**
 * Dev-only state selector so each required state can be screenshotted without
 * faking it in the component: ?state=denied|empty|offline|loading
 * Without the parameter the state is real: offline when the browser has no
 * network, ready otherwise. The map itself comes from the saved copy the
 * service worker keeps, so 'offline' still shows and plans drives.
 */
function devState(): ScreenState | null {
  const s = new URLSearchParams(location.search).get('state');
  const allowed: ScreenState[] = ['ready', 'denied', 'empty', 'offline', 'loading'];
  return allowed.includes(s as ScreenState) ? (s as ScreenState) : null;
}

/**
 * A tiny request the service worker does not answer from its cache (HEAD is
 * left to the network), so it tells the truth about the internet even when
 * Wi-Fi is still up with no connection behind it.
 */
async function reachesNetwork(): Promise<boolean> {
  try {
    // Resolved against the folder the app was loaded from: an absolute path misses
    // the favicon on a copy hosted under /app/ and would look like "offline".
    const res = await fetch(appUrl(`/favicon.svg?probe=${Date.now()}`), {
      method: 'HEAD',
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

const PROBE_EVERY_MS = 20_000;

export function App() {
  const [state, setState] = useState<ScreenState>(() => devState() ?? (navigator.onLine ? 'ready' : 'offline'));

  useEffect(() => {
    let alive = true;
    const apply = (online: boolean) => {
      if (alive) setState(devState() ?? (online ? 'ready' : 'offline'));
    };
    const probe = () => { void reachesNetwork().then(apply); };
    const onOffline = () => apply(false);
    const onOnline = () => probe();
    const onVisible = () => { if (document.visibilityState === 'visible') probe(); };
    const onPop = () => apply(navigator.onLine);

    probe();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') probe(); }, PROBE_EVERY_MS);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    window.addEventListener('popstate', onPop);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('popstate', onPop);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return <MapScreen state={state} />;
}
