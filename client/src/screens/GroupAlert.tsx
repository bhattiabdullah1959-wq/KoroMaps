import { useEffect, useRef } from 'react';
import { stopLabel, type StopRequest } from '../data/group';
import { AlertIcon, CheckIcon } from '../components/icons';

type Props = {
  kind: 'accepted' | 'declined';
  request: StopRequest;
  onClose: () => void;
};

/**
 * The popup the requester gets when the group has settled their stop request.
 * "Declined" is the one the brief asks for: it says that more people declined.
 */
export function GroupAlert({ kind, request, onClose }: Props) {
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const accept = request.votes.accept.length;
  const decline = request.votes.decline.length;
  const label = stopLabel(request.type);

  return (
    <div className="scrim scrim--alert" onClick={onClose}>
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="group-alert-title"
        aria-describedby="group-alert-body"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`dialog__icon ${kind === 'accepted' ? 'dialog__icon--ok' : ''}`} aria-hidden="true">
          {kind === 'accepted' ? <CheckIcon size={22} /> : <AlertIcon size={22} />}
        </div>
        <h2 id="group-alert-title" className="t-title">
          {kind === 'accepted' ? 'Stop added to the route' : 'Stop request declined'}
        </h2>
        <p id="group-alert-body" className="t-body">
          {kind === 'accepted'
            ? `Your ${label} stop is now on the route for everyone in the drive.`
            : `More people declined your ${label} stop than accepted it, so it was dropped from the drive.`}
        </p>
        <p className="t-body">{decline} declined, {accept} accepted.</p>
        <div className="dialog__actions">
          <button ref={okRef} className="btn btn--primary" type="button" onClick={onClose}>
            OK
          </button>
        </div>
      </div>
    </div>
  );
}
