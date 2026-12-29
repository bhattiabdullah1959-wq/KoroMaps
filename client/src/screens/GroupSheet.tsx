import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  alongRoute, avatarIndex, cleanName, FULL_RETRY_MS, initials, requesterName, stopLabel, voteCounts, voteSummary,
  type GroupMember, type StopRequest, type Vote,
} from '../data/group';
import { formatDistance, type LngLat } from '../data/geo';
import { AlertIcon, CloseIcon, StopGlyph } from '../components/icons';
import type { GroupStatus } from '../useGroup';

type Props = {
  clientId: string;
  myName: string;
  status: GroupStatus;
  members: GroupMember[];
  requests: StopRequest[];
  routeCoords: LngLat[] | null;
  onRename: (name: string) => void;
  onVote: (requestId: string, vote: Vote) => void;
  onPickStop: () => void;
  onClose: () => void;
};

const STATUS_TEXT: Record<GroupStatus, string> = {
  off: 'Not connected',
  connecting: 'Joining the group drive…',
  live: 'Live',
  reconnecting: "Can't reach the group relay",
  full: 'This drive is full',
};

export function GroupSheet({
  clientId, myName, status, members, requests, routeCoords, onRename, onVote, onPickStop, onClose,
}: Props) {
  const [nameDraft, setNameDraft] = useState(myName);
  const [changing, setChanging] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLElement>(null);
  /** The control in this sheet that last had keyboard focus. */
  const lastFocusRef = useRef<HTMLElement | null>(null);
  /** The vote press whose card must get focus back once the list re-renders. */
  const pendingFocusRef = useRef<{ id: string; kind: 'vote' | 'change' } | null>(null);
  /** True after Enter in the name field renamed the person: if the field lost focus or went away, focus goes back on it. */
  const refocusNameRef = useRef(false);
  const connected = status === 'live';

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  // A rename in another tab (or a sign-in that brings its own name) updates the field.
  useEffect(() => {
    setNameDraft(myName);
  }, [myName]);

  // After Enter in the name field, the rename reconnects the room stream with the new
  // name; focus stays in the field. If the field was removed for a moment (the member
  // list goes while the stream reconnects), focus goes back on it when it is back,
  // unless the person has moved focus to another control in the sheet.
  useEffect(() => {
    if (!refocusNameRef.current) return;
    const field = rootRef.current?.querySelector<HTMLInputElement>('.field__input');
    if (!field) return;
    const active = document.activeElement;
    if (active !== field && active !== document.body && active !== closeRef.current && active !== null) {
      refocusNameRef.current = false;
      return;
    }
    refocusNameRef.current = false;
    field.focus();
  }, [members, myName, status]);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    }
  };

  // Escape still closes the sheet when focus has fallen to the page body (for example
  // after clicking text in the sheet). An Escape from inside the sheet is handled by the
  // section and stopped there; while a result popup is open, Escape closes only the popup.
  useEffect(() => {
    const onDocKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('[role="alertdialog"]')) return;
      onClose();
    };
    document.addEventListener('keydown', onDocKey);
    return () => document.removeEventListener('keydown', onDocKey);
  }, [onClose]);

  // A vote press replaces the pressed button: Accept or Decline becomes Change, Change
  // brings the buttons back, and a request that settles leaves the list. If the focused
  // control is gone and focus fell to the page body, put it on the control that replaces
  // it: Change after a vote, the button for the current vote after Change, or the sheet's
  // Close button when the card is gone. Focus that is still inside the sheet is left alone.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const active = document.activeElement;
      const pending = pendingFocusRef.current;
      if (active && active !== document.body) {
        pendingFocusRef.current = null;
        return;
      }
      const last = lastFocusRef.current;
      const lastGone = !last || !last.isConnected || (last as HTMLButtonElement).disabled;
      if (!pending && !lastGone) return;
      pendingFocusRef.current = null;
      if (document.querySelector('[role="alertdialog"]')) return;
      const root = rootRef.current;
      if (!root) return;
      let target: HTMLElement | null = null;
      const card = pending ? root.querySelector<HTMLElement>(`[data-vote="${pending.id}"]`) : null;
      if (pending?.kind === 'change' && card) {
        const req = requests.find((r) => r.id === pending.id);
        const vote = req?.votes.accept.includes(clientId) ? 'accept' : req?.votes.decline.includes(clientId) ? 'decline' : null;
        const buttons = [...card.querySelectorAll<HTMLButtonElement>('.vote-card__actions button')];
        target = buttons.find((b) => b.textContent?.trim().toLowerCase() === vote) ?? buttons[0] ?? null;
      } else if (pending?.kind === 'vote' && card) {
        target = card.querySelector<HTMLButtonElement>('.vote-card__actions--voted button');
      }
      (target ?? closeRef.current)?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [requests, members, changing, clientId, myName]);

  const commitName = () => {
    const next = cleanName(nameDraft);
    if (!next) {
      setNameDraft(myName);
      return;
    }
    setNameDraft(next);
    if (next !== myName) {
      refocusNameRef.current = true;
      onRename(next);
    }
  };

  const open = requests.filter((r) => r.status === 'open').sort((a, b) => a.createdAt - b.createdAt);
  const decided = requests
    .filter((r) => r.status !== 'open')
    .sort((a, b) => (b.decidedAt ?? 0) - (a.decidedAt ?? 0))
    .slice(0, 5);
  const alongFor = (r: StopRequest) => (routeCoords ? alongRoute(routeCoords, [r.lng, r.lat])?.alongM ?? null : null);

  return (
    <section
      ref={rootRef}
      className="sheet"
      aria-label="Group drive"
      onKeyDown={onKeyDown}
      onFocus={(e) => {
        const target = e.target as HTMLElement;
        if (target && target !== rootRef.current) lastFocusRef.current = target;
      }}
    >
      <div className="sheet__head">
        <h2 className="t-title">Group drive</h2>
        <button ref={closeRef} className="sheet__close" type="button" onClick={onClose} aria-label="Close group drive">
          <CloseIcon />
        </button>
      </div>

      <div className="sheet__body">
        {!connected && (
          <div className="fuel-warn" role="status">
            <AlertIcon className="fuel-warn__icon" />
            <div>
              <b>{STATUS_TEXT[status]}</b>
              <p>
                {status === 'connecting'
                  ? 'Looking for the other people in this drive.'
                  : status === 'full'
                    ? `This drive has as many people as it can hold. Koro Maps tries again every ${FULL_RETRY_MS / 1000} seconds. You join when someone leaves.`
                    : 'Live positions and stop votes need the Koro Maps relay. Retrying…'}
              </p>
            </div>
          </div>
        )}

        {/* Open votes come first: they are the thing the driver has to act on. */}
        <span className="t-micro faint">Stop requests</span>
        <p className="t-caption">
          Ask for a lookout, a fuel station, a food stop or any place on the route. The stop is added when at least
          as many people accept as decline. It is dropped when more people decline.
        </p>

        {open.length > 0 && (
          <ul className="vote-list" aria-label="Open stop requests">
            {open.map((r) => {
              const mine = r.votes.accept.includes(clientId) ? 'accept' : r.votes.decline.includes(clientId) ? 'decline' : null;
              const isMine = r.by === clientId;
              const along = alongFor(r);
              const showButtons = !isMine && connected && (mine === null || changing === r.id);
              const voted = !isMine && connected && mine !== null && changing !== r.id;
              return (
                <li key={r.id} className="vote-card" data-vote={r.id}>
                  <div className="vote-card__head">
                    <span className="vote-card__icon"><StopGlyph type={r.type} size={18} /></span>
                    <div className="vote-card__main">
                      <span className="vote-card__title">{stopLabel(r.type)}</span>
                      <span className="vote-card__sub">
                        {isMine ? 'Your request' : `${requesterName(r, members)} asks to stop here`}
                        {along != null ? ` · ${formatDistance(along)} along` : ''}
                      </span>
                    </div>
                  </div>
                  <p className="vote-card__counts">{voteSummary(r, members)}</p>
                  {showButtons && (
                    <div className="vote-card__actions">
                      <button
                        className="btn btn--secondary vote-card__decline"
                        type="button"
                        onClick={() => { pendingFocusRef.current = { id: r.id, kind: 'vote' }; setChanging(null); onVote(r.id, 'decline'); }}
                      >
                        Decline
                      </button>
                      <button
                        className="btn btn--primary"
                        type="button"
                        onClick={() => { pendingFocusRef.current = { id: r.id, kind: 'vote' }; setChanging(null); onVote(r.id, 'accept'); }}
                      >
                        Accept
                      </button>
                    </div>
                  )}
                  {voted && (
                    <div className="vote-card__actions vote-card__actions--voted">
                      <span className="vote-card__mine">
                        {mine === 'accept' ? 'You accepted.' : 'You declined.'} Waiting for the others.
                      </span>
                      <button className="btn btn--ghost btn--sm" type="button" onClick={() => { pendingFocusRef.current = { id: r.id, kind: 'change' }; setChanging(r.id); }}>
                        Change
                      </button>
                    </div>
                  )}
                  {isMine && <p className="vote-card__waiting">Waiting for the others to vote.</p>}
                </li>
              );
            })}
          </ul>
        )}

        {open.length === 0 && (
          <p className="t-caption">No stop requests yet.</p>
        )}

        {members.length > 0 && (
          <>
            <span className="t-micro faint">In this drive</span>
            <div className="group-members" aria-label="People in this drive">
              {members.map((m) => {
                const live = m.lng != null && m.lat != null;
                return (
                  <div key={m.id} className="group-member">
                    <span className={`avatar avatar--${avatarIndex(m.id)}`} aria-hidden="true">{initials(m.name)}</span>
                    <span className="group-member__main">
                      <span className="group-member__name">
                        {m.name}
                        {m.id === clientId && <span className="badge">You</span>}
                        {m.role === 'host' && <span className="badge badge--quiet">Host</span>}
                      </span>
                      <span className="group-member__sub">{live ? 'Shown on everyone’s map' : 'Waiting for their position'}</span>
                    </span>
                    <span className={`presence ${live ? 'presence--on' : ''}`}>
                      {live ? 'Live' : 'Waiting'}
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="t-caption">
              Your position comes from this browser’s location when allowed, otherwise from the start of the route.
            </p>
            <label className="field">
              <span className="field__label">Your name</span>
              <input
                className="field__input"
                type="text"
                maxLength={20}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={commitName}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitName();
                  }
                  if (e.key === 'Escape') { e.stopPropagation(); (e.target as HTMLInputElement).blur(); closeRef.current?.focus(); }
                }}
              />
            </label>
          </>
        )}

        {decided.length > 0 && (
          <>
            <span className="t-micro faint">Decided</span>
            <ul className="vote-history" aria-label="Decided stop requests">
              {decided.map((r) => {
                const counts = voteCounts(r);
                return (
                  <li key={r.id} className={`vote-history__row vote-history__row--${r.status}`}>
                    <span className="vote-history__icon"><StopGlyph type={r.type} size={16} /></span>
                    <span className="vote-history__main">
                      <span className="vote-history__title">
                        {stopLabel(r.type)} · {r.status === 'accepted' ? 'Added to the route' : 'Declined'}
                      </span>
                      <span className="vote-history__sub">
                        {requesterName(r, members)} · {counts.decline} declined, {counts.accept} accepted
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      <div className="sheet__foot">
        <button className="btn btn--primary btn--lg" type="button" disabled={!connected} onClick={onPickStop}>
          Request a stop
        </button>
      </div>
    </section>
  );
}
