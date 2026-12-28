import { useCallback, useEffect, useRef, useState } from 'react';
import { CloseIcon } from './icons';
import {
  Freshness, formatCheckedAgo, overallLevel,
  type CheckOutcome, type FreshnessState,
} from '../data/freshness';
import {
  installAvailable, promptInstall, readSavedCopy, refreshSavedCopy, savedCopyLabel,
  watchInstallPrompt, type SavedCopyInfo,
} from '../data/offline';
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
  const [copy, setCopy] = useState<SavedCopyInfo | null | undefined>(undefined);
  const [copyBusy, setCopyBusy] = useState(false);
  const [copyMessage, setCopyMessage] = useState('');
  const [canInstall, setCanInstall] = useState(false);
  const alive = useRef(true);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const summaryRef = useRef<HTMLElement>(null);
  const checkRef = useRef<HTMLButtonElement>(null);
  const resaveRef = useRef<HTMLButtonElement>(null);
  const wasBusy = useRef(false);
  const wasCopyBusy = useRef(false);

  /** Closes the panel and puts keyboard focus back on the Data pill that opened it. */
  const closePanel = useCallback(() => {
    const d = detailsRef.current;
    if (!d?.open) return;
    d.open = false;
    // The Close button and the other panel buttons are hidden now, so focus would fall to
    // the page body. Hand it back to the summary instead.
    requestAnimationFrame(() => summaryRef.current?.focus());
  }, []);

  // A disabled button loses focus: both action buttons turn off while they work, so put
  // focus back on the button when the work ends. Only when focus was dropped to the page
  // body, so a user who moved on keeps their place.
  useEffect(() => {
    if (wasBusy.current && !busy && detailsRef.current?.open && document.activeElement === document.body) {
      checkRef.current?.focus();
    }
    wasBusy.current = busy;
  }, [busy]);

  useEffect(() => {
    if (wasCopyBusy.current && !copyBusy && detailsRef.current?.open && document.activeElement === document.body) {
      const btn = resaveRef.current;
      if (btn && !btn.disabled) btn.focus();
      else summaryRef.current?.focus();
    }
    wasCopyBusy.current = copyBusy;
  }, [copyBusy]);

  // A tap outside the panel closes it, the same as tapping the Data pill again. On a phone the
  // open panel sits over the pill, so the panel also has its own Close button.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const d = detailsRef.current;
      if (d?.open && e.target instanceof Node && !d.contains(e.target)) d.open = false;
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, []);

  // The saved copy is only measured when the panel is opened: reading the stored files
  // (the timetable alone is 5 MB) takes a moment and is not needed for the map.
  const loadCopy = useCallback(async () => {
    try {
      const info = await readSavedCopy();
      if (alive.current) setCopy(info);
    } catch {
      if (alive.current) setCopy(null);
    }
  }, []);

  // While a first visit is still saving the copy, look again every few seconds so the
  // panel shows the full copy the moment it is complete.
  useEffect(() => {
    if (copy?.saving !== true) return;
    const timer = setTimeout(() => {
      if (alive.current && detailsRef.current?.open) void loadCopy();
    }, 5000);
    return () => clearTimeout(timer);
  }, [copy, loadCopy]);

  const resave = useCallback(async () => {
    setCopyBusy(true);
    setCopyMessage('');
    try {
      const outcome = await refreshSavedCopy();
      if (!alive.current) return;
      if (outcome.ok) {
        setCopy(outcome.info);
        setCopyMessage(`Saved a new copy: ${savedCopyLabel(outcome.info)}.`);
      } else {
        setCopyMessage(outcome.message);
        // A failed save removes the partial copy, so show the saved-copy state as it is now.
        try {
          const info = await readSavedCopy();
          if (alive.current) setCopy(info);
        } catch {
          if (alive.current) setCopy(null);
        }
      }
    } finally {
      if (alive.current) setCopyBusy(false);
    }
  }, []);

  const install = useCallback(async () => {
    await promptInstall();
    if (alive.current) setCanInstall(installAvailable());
  }, []);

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
    watchInstallPrompt();
    const onInstall = () => { if (alive.current) setCanInstall(installAvailable()); };
    window.addEventListener('michi-install-available', onInstall);
    onInstall();
    return () => {
      alive.current = false;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('michi-install-available', onInstall);
    };
  }, [instance, run]);

  const level = overallLevel(state);
  const label = level === 'stale'
    ? 'Saved data may be out of date'
    : level === 'aging'
      ? 'Saved data needs a check'
      : 'Saved data is current';

  return (
    <details
      ref={detailsRef}
      className="data-status"
      data-level={level}
      onToggle={(e) => { if (e.currentTarget.open) void loadCopy(); }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !e.currentTarget.open) return;
        e.stopPropagation();
        closePanel();
      }}
    >
      <summary ref={summaryRef} className="data-status__toggle" aria-label={`${label}. Open saved data details.`}>
        <span className="data-status__dot" aria-hidden="true" />
        <span>Data</span>
      </summary>
      <div className="data-status__panel" role="status" aria-live="polite">
        <button
          type="button"
          className="data-status__close"
          aria-label="Close saved data"
          onClick={closePanel}
        >
          <CloseIcon size={18} />
        </button>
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
          ref={checkRef}
          type="button"
          className="data-status__btn"
          onClick={() => void run(true)}
          disabled={busy}
        >
          {busy ? 'Checking…' : 'Check for updates'}
        </button>
        <hr className="data-status__rule" />
        <p className="data-status__head">Saved copy</p>
        <p className="data-status__summary">{copy === undefined ? 'Looking at the saved copy…' : savedCopyLabel(copy)}</p>
        <p className="data-status__detail">
          The app, map data and timetable kept on this device, so Koro Maps still opens offline.
        </p>
        {copyMessage && <p className="data-status__message" role="status">{copyMessage}</p>}
        <button
          ref={resaveRef}
          type="button"
          className="data-status__btn data-status__btn--second"
          onClick={() => void resave()}
          disabled={copyBusy || !state.online || copy?.saving === true}
        >
          {copyBusy ? 'Saving a new copy…' : 'Clear and save a new copy'}
        </button>
        {!state.online && (
          <p className="data-status__detail">Connect to the internet to clear and save a new copy.</p>
        )}
        {canInstall && (
          <button type="button" className="data-status__btn data-status__btn--second" onClick={() => void install()}>
            Install Koro Maps
          </button>
        )}
      </div>
    </details>
  );
}
