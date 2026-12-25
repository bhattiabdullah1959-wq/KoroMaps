import { useRef } from 'react';
import { DiceIcon } from '../components/icons';
import { VISIT_KIND_LABEL, type Visit } from '../data/visits';
import { useDialogKeys } from '../useDialogKeys';

type Props = {
  /** The picked past visit, or null when no trip has been planned yet. */
  pick: Visit | null;
  onPlan: () => void;
  onSpin: () => void;
  onClose: () => void;
};

/** "3 Dec 2026" for the day a trip was last planned. */
function shortDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getDate()} ${d.toLocaleString('en-AU', { month: 'short' })} ${d.getFullYear()}`;
}

/**
 * Lucky Dip: a random place from the trips planned on this device. It only picks from
 * that local list, so it never suggests somewhere the driver has not planned before.
 */
export function LuckyDipDialog({ pick, onPlan, onSpin, onClose }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  // Focus starts on the main action (Plan, or Close when there is nothing to pick).
  useDialogKeys(dialogRef, pick ? actionRef : closeRef, onClose);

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
        {pick ? (
          <>
            <p id="lucky-dip-body" className="t-body">A random pick from your past trips.</p>
            <div className="lucky-place">
              <b>{pick.name}</b>
              <span className="lucky-kind">
                {VISIT_KIND_LABEL[pick.kind]}{pick.kind === 'poi' && pick.klass ? ` · ${pick.klass}` : ''}
              </span>
              <span className="lucky-meta">
                {pick.count === 1 ? 'Planned once' : `Planned ${pick.count} times`}, last on {shortDate(pick.lastMs)}.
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
              Lucky Dip picks a random place from your past trips. Plan a trip to a place first,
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
