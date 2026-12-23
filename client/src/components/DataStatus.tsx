import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Freshness, formatCheckedAgo, overallLevel,
  type CheckOutcome, type FreshnessState,
} from '../data/freshness';
import '../styles/freshness.css';

const shared = new Freshness();

/**
 * A small "Data" control on the map: how old the saved fuel prices and timetable are,
 * a warning when either is stale or the timetable is about to end, and a button that
 * checks the server for newer copies when the phone has internet. It never blocks the
 * map: when the network is missing it says so and the saved copy keeps working.
 */
export function DataStatus({ instance = shared }: { instance?: Freshness }) {
  const [state, setState] = useState<FreshnessState>(() => instance.state());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const alive = useRef(true);

  const run = useCallback(async (manual: boolean) => {
    if (manual) {
      setBusy(true);
      setMessage('');
    }
    let outcome: CheckOutcome;
    try {
      outcome = await instance.check({ manual });
    } finally {
      if (alive.current && manual) setBusy(false);
    }
    if (!alive.current) return;
    setState(outcome.state);
    if (outcome.message) setMessage(outcome.message);
  }, [instance]);

  useEffect(() => {
    alive.current = true;
    if (instance.needsAutoCheck()) void run(false);
    else setState(instance.state());

    // Coming back onto a network is the moment a background check can succeed.
    const onOnline = () => {
      if (instance.needsAutoCheck()) void run(false);
    };
    window.addEventListener('online', onOnline);
    return () => {
      alive.current = false;
      window.removeEventListener('online', onOnline);
    };
  }, [instance, run]);

  const level = overallLevel(state);
  const label = level === 'stale'
    ? 'Saved data may be out of date'
    : level === 'aging'
      ? 'Saved data needs a check'
      : 'Saved data is current';

  return (
    <details className="data-status" data-level={level}>
      <summary className="data-status__toggle" aria-label={`${label}. Open saved data details.`}>
        <span className="data-status__dot" aria-hidden="true" />
        <span>Data</span>
      </summary>
      <div className="data-status__panel" role="status" aria-live="polite">
        <p className="data-status__head">Saved data</p>
        <div className="data-status__row" data-level={state.fuel.level}>
          <p className="data-status__summary">{state.fuel.summary}</p>
          {state.fuel.detail && <p className="data-status__detail">{state.fuel.detail}</p>}
        </div>
        <div className="data-status__row" data-level={state.timetable.level}>
          <p className="data-status__summary">{state.timetable.summary}</p>
          {state.timetable.detail && <p className="data-status__detail">{state.timetable.detail}</p>}
        </div>
        <p className="data-status__meta">
          {state.online ? formatCheckedAgo(state.lastCheckAt, Date.now()) : 'Offline. Using the saved copy.'}
        </p>
        {message && <p className="data-status__message">{message}</p>}
        <button
          type="button"
          className="data-status__btn"
          onClick={() => void run(true)}
          disabled={busy}
        >
          {busy ? 'Checking…' : 'Check for updates'}
        </button>
      </div>
    </details>
  );
}
