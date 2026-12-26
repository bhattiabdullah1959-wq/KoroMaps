import { useEffect, useRef } from 'react';
import { DiceIcon } from '../components/icons';
import { formatDistance } from '../data/geo';
import { luckyKindLabel, type LuckyPick } from '../data/visits';
import { useDialogKeys } from '../useDialogKeys';

type Props = {
  /** The picked new place with the past trip it is near, or null when there are no visits. */
  pick: LuckyPick | null;
  /** True while the place list is loading. */
  loading: boolean;
  onPlan: () => void;
  onSpin: () => void;
  onClose: () => void;
};

/**
 * Lucky Dip: a random new place near one of the trips planned on this device. The
 * place is not in the past-trip list, so it has never been planned before.
 */
export function LuckyDipDialog({ pick, loading, onPlan, onSpin, onClose }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const wasLoading = useRef(loading);
  // Focus starts on the main action (Plan, or Close when there is nothing to pick).
  useDialogKeys(dialogRef, pick && !loading ? actionRef : closeRef, onClose);
  // When the async pick arrives, move focus to Plan trip.
  useEffect(() => {
    if (wasLoading.current && !loading && pick) actionRef.current?.focus();
    wasLoading.current = loading;
  }, [loading, pick]);

  return (
    <div className="scrim" onClick={onClose}>
      <div
        ref={dialogRef}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lucky-dip-title"
        aria-describedby="lucky-dip-body"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog__icon dialog__icon--lucky" aria-hidden="true"><DiceIcon size={22} /></div>
        <h2 id="lucky-dip-title" className="t-title">Lucky Dip</h2>
        {loading ? (
          <>
            <p id="lucky-dip-body" className="t-body">Finding a new place near one of your past trips…</p>
            <div className="dialog__actions">
              <button ref={closeRef} className="btn btn--primary" type="button" onClick={onClose}>Close</button>
            </div>
          </>
        ) : pick ? (
          <>
            <p id="lucky-dip-body" className="t-body">A random new place near somewhere you have been.</p>
            <div className="lucky-place">
              <b>{pick.destination.name}</b>
              <span className="lucky-kind">{luckyKindLabel(pick.destination)}</span>
              <span className="lucky-meta">
                New place, {formatDistance(pick.nearM)} from {pick.anchor.name}, which you planned before.
              </span>
            </div>
            <div className="dialog__actions lucky-actions">
              <button ref={closeRef} className="btn btn--secondary" type="button" onClick={onClose}>Close</button>
              <button className="btn btn--secondary" type="button" onClick={onSpin}>Spin again</button>
              <button ref={actionRef} className="btn btn--primary" type="button" onClick={onPlan}>Plan trip</button>
            </div>
          </>
        ) : (
          <>
            <p id="lucky-dip-body" className="t-body">
              Lucky Dip finds a new place near one of your past trips. Plan a trip to a place first,
              then come back and spin.
            </p>
            <div className="dialog__actions">
              <button ref={closeRef} className="btn btn--primary" type="button" onClick={onClose}>Close</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
