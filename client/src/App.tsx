import { useEffect, useState } from 'react';
import { MapScreen, type ScreenState } from './screens/MapScreen';

/**
 * Dev-only state selector so each required state can be screenshotted without
 * faking it in the component: ?state=denied|empty|offline|loading
 * Remove when the real permission/network hooks land in M1.
 */
function initialState(): ScreenState {
  const s = new URLSearchParams(location.search).get('state');
  const allowed: ScreenState[] = ['ready', 'denied', 'empty', 'offline', 'loading'];
  return allowed.includes(s as ScreenState) ? (s as ScreenState) : 'ready';
}

export function App() {
  const [state, setState] = useState<ScreenState>(initialState);

  useEffect(() => {
    const onPop = () => setState(initialState());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  return <MapScreen state={state} />;
}
