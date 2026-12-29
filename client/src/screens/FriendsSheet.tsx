import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { AccountUser } from '../data/account';
import {
  batteryText, formatAgo, friendInviteText, shareText, type FriendView,
} from '../data/friends';
import { appUrl } from '../data/base';
import { CloseIcon } from '../components/icons';
import type { FriendsApi } from '../useFriends';

type Props = {
  user: AccountUser | null;
  api: FriendsApi;
  onOpenAccount: () => void;
  onClose: () => void;
};

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

function relayText(api: FriendsApi): string {
  const { link } = api;
  if (link.quality === 'offline') return 'Relay: offline';
  if (link.quality === 'weak') return `Relay: weak signal${link.ms != null ? ` (${link.ms} ms)` : ''}`;
  if (link.quality === 'good') return `Relay: reachable${link.ms != null ? ` (${link.ms} ms)` : ''}`;
  return 'Relay: checking…';
}

function FriendRow({ friend, api, now }: { friend: FriendView; api: FriendsApi; now: number }) {
  const cached = !friend.last ? api.cache[friend.id] : null;
  const spot = friend.last ?? cached ?? null;
  let status: string;
  let statusClass = 'friends-row__status';
  if (friend.sos) {
    status = 'SOS active · sharing position with you as an emergency contact';
    statusClass += ' friends-row__status--sos';
  } else if (friend.frozen) {
    status = 'Pin frozen · you have hidden this friend';
  } else if (friend.last) {
    status = `Live · ${batteryText(friend.last.battery)} · updated ${formatAgo(friend.last.at, now)}${friend.last.acc != null ? ` (±${friend.last.acc} m)` : ''}`;
  } else if (cached) {
    status = `Last known spot · ${batteryText(cached.battery)} · ${formatAgo(cached.at, now)}`;
  } else if (friend.paused) {
    status = 'Location paused';
  } else {
    status = 'No live position yet';
  }
  const share = friend.share;
  const sharing = share.mode !== 'off';
  return (
    <li className={`friends-row${friend.sos ? ' friends-row--sos' : ''}`}>
      <div className="friends-row__head">
        <span className="friends-row__name">{friend.name}</span>
        {friend.emergency && <span className="friends-row__tag">Emergency contact</span>}
      </div>
      <p className={statusClass} role={friend.sos ? 'alert' : undefined}>{status}</p>
      <p className="friends-row__share-line">
        You share with {friend.name}: <b>{shareText(share, now)}</b>
      </p>
      <div className="friends-row__seg" role="group" aria-label={`Share my position with ${friend.name}`}>
        <button className="chip" type="button" aria-pressed={share.mode === 'off'} onClick={() => void api.setShare(friend.id, 'off')} disabled={api.busy}>Off</button>
        <button className="chip" type="button" aria-pressed={share.mode === 'hour'} onClick={() => void api.setShare(friend.id, 'hour')} disabled={api.busy}>1 hour</button>
        <button className="chip" type="button" aria-pressed={share.mode === 'arrive'} onClick={() => void api.setShare(friend.id, 'arrive')} disabled={api.busy}>Until I arrive</button>
      </div>
      <div className="friends-row__actions">
        <button
          className={`chip${friend.emergency ? ' chip--on' : ''}`}
          type="button"
          aria-pressed={friend.emergency}
          onClick={() => void api.setEmergency(friend.id, !friend.emergency)}
          disabled={api.busy}
        >
          {friend.emergency ? 'Emergency contact ✓' : 'Make emergency contact'}
        </button>
        <button
          className={`chip${friend.frozen ? ' chip--on' : ''}`}
          type="button"
          aria-pressed={friend.frozen}
          onClick={() => void api.setFrozen(friend.id, !friend.frozen)}
          disabled={api.busy}
        >
          {friend.frozen ? 'Unfreeze pin' : 'Freeze pin'}
        </button>
        <button className="chip chip--ghost" type="button" onClick={() => void api.remove(friend.id)} disabled={api.busy}>
          Remove
        </button>
      </div>
      {spot && !friend.frozen && (
        <p className="friends-row__coords">
          {spot.lat.toFixed(3)}, {spot.lng.toFixed(3)}{cached && !friend.sos ? ' (cached on this device)' : ''}
        </p>
      )}
    </li>
  );
}

export function FriendsSheet({ user, api, onOpenAccount, onClose }: Props) {
  const [codeDraft, setCodeDraft] = useState('');
  const [info, setInfo] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);
  // Opening the sheet asks the relay for fresh friends and positions.
  const refresh = api.refresh;
  const signedIn = !!user;
  useEffect(() => {
    if (signedIn) refresh();
  }, [signedIn, refresh]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => { setInfo(null); setCodeDraft(''); }, [user?.id]);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    }
  };

  // Escape still closes the sheet when focus has fallen to the page body (for example
  // after clicking text in the sheet). An Escape from inside the sheet is handled by the
  // section and stopped there; while a dialog is open over the sheet, Escape closes only
  // the dialog.
  useEffect(() => {
    const onDocKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('[role="alertdialog"], [role="dialog"]')) return;
      onClose();
    };
    document.addEventListener('keydown', onDocKey);
    return () => document.removeEventListener('keydown', onDocKey);
  }, [onClose]);

  const copy = async (text: string, message: string) => {
    const ok = await copyText(text);
    setInfo(ok ? message : 'Copy did not work here. Select the text and copy it by hand.');
  };

  const submitCode = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await api.request(codeDraft);
    if (ok) {
      setCodeDraft('');
      setInfo('Friend request sent. It shows as Waiting until they accept.');
    }
  };

  const view = api.view;
  const friends = view?.friends ?? [];
  const incoming = view?.incoming ?? [];
  const outgoing = view?.outgoing ?? [];
  const paused = view?.me.paused === true;

  return (
    <section className="sheet sheet--friends" aria-label="Friends and live pins" onKeyDown={onKeyDown}>
      <div className="sheet__head">
        <div className="sheet__titles">
          <h2 className="t-title">Friends</h2>
          <p className="t-caption">Live pins, share timers and emergency contacts</p>
        </div>
        <button ref={closeRef} className="sheet__close" type="button" onClick={onClose} aria-label="Close friends">
          <CloseIcon />
        </button>
      </div>
      <div className="sheet__body">
        {!user && (
          <>
            <p className="friends-text">Sign in to add friends and share your live position.</p>
            <button className="btn btn--primary btn--lg" type="button" onClick={onOpenAccount}>Open Account</button>
            <p className="friends-note">
              Friends need a Koro Maps account on the same relay. Positions are kept in the relay&apos;s memory only.
            </p>
          </>
        )}

        {user && (
          <>
            <p className="friends-link" role="status">{relayText(api)} · {api.link.queued > 0 ? `${api.link.queued} message${api.link.queued === 1 ? '' : 's'} waiting to send` : 'no messages waiting'}</p>
            {api.notice && <p className="info-line info-line--warn" role="status">{api.notice}</p>}
            {api.error && <p className="info-line info-line--warn" role="alert">{api.error}</p>}
            {api.busy && <p className="friends-note" role="status">Saving…</p>}

            {!view && !api.error && <p className="friends-note" role="status">Loading your friends…</p>}

            {view && (
              <>
                <section className="friends-sec" aria-labelledby="friends-code-title">
                  <h3 id="friends-code-title" className="friends-sec__title">Your friend code</h3>
                  <div className="friends-code">
                    <code className="friends-code__value">{view.code}</code>
                    <button className="btn btn--secondary btn--sm" type="button" onClick={() => void copy(view.code, 'Copied your friend code.')}>Copy code</button>
                  </div>
                  <button
                    className="btn btn--secondary btn--sm"
                    type="button"
                    onClick={() => void copy(friendInviteText(view.code, new URL(appUrl('/'), window.location.href).href), 'Copied your friend invite.')}
                  >
                    Copy invite with link
                  </button>
                  {info && <p className="friends-note" role="status">{info}</p>}
                </section>

                <form className="friends-add" onSubmit={(e) => void submitCode(e)}>
                  <label className="field">
                    <span className="field__label">Add a friend by code</span>
                    <span className="friends-add__row">
                      <input
                        className="field__input"
                        type="text"
                        autoCapitalize="characters"
                        autoComplete="off"
                        spellCheck={false}
                        placeholder="K-ABCD-EFGH"
                        aria-label="Friend code"
                        value={codeDraft}
                        onChange={(e) => setCodeDraft(e.target.value)}
                      />
                      <button className="btn btn--primary btn--sm" type="submit" disabled={api.busy || !codeDraft.trim()}>Send request</button>
                    </span>
                  </label>
                </form>

                {incoming.length > 0 && (
                  <section className="friends-sec" aria-labelledby="friends-in-title">
                    <h3 id="friends-in-title" className="friends-sec__title">Requests for you ({incoming.length})</h3>
                    <ul className="friends-list">
                      {incoming.map((r) => (
                        <li key={r.id} className="friends-req">
                          <span className="friends-row__name">{r.name}</span>
                          <span className="friends-req__actions">
                            <button className="btn btn--primary btn--sm" type="button" onClick={() => void api.accept(r.id)} disabled={api.busy}>Accept</button>
                            <button className="btn btn--secondary btn--sm" type="button" onClick={() => void api.decline(r.id)} disabled={api.busy}>Decline</button>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {outgoing.length > 0 && (
                  <section className="friends-sec" aria-labelledby="friends-out-title">
                    <h3 id="friends-out-title" className="friends-sec__title">Waiting for a reply ({outgoing.length})</h3>
                    <ul className="friends-list">
                      {outgoing.map((r) => (
                        <li key={r.id} className="friends-req"><span>{r.name}</span><span className="friends-note">Waiting</span></li>
                      ))}
                    </ul>
                  </section>
                )}

                <section className="friends-sec" aria-labelledby="friends-ghost-title">
                  <h3 id="friends-ghost-title" className="friends-sec__title">Pause location (ghost mode)</h3>
                  <p className="friends-note">
                    {paused
                      ? 'Paused. Friends do not see your position. Emergency contacts still see an SOS you start.'
                      : 'Friends you share with can see your live position. Pause to hide it.'}
                  </p>
                  <button
                    className={`btn ${paused ? 'btn--primary' : 'btn--secondary'} btn--sm`}
                    type="button"
                    aria-pressed={paused}
                    onClick={() => void api.setPaused(!paused)}
                    disabled={api.busy}
                  >
                    {paused ? 'Resume sharing' : 'Pause my location'}
                  </button>
                </section>

                <section className="friends-sec" aria-labelledby="friends-list-title">
                  <h3 id="friends-list-title" className="friends-sec__title">Friends ({friends.length})</h3>
                  {friends.length === 0
                    ? <p className="friends-note">No friends yet. Share your friend code, or enter someone&apos;s code above.</p>
                    : (
                      <ul className="friends-list">
                        {friends.map((f) => <FriendRow key={f.id} friend={f} api={api} now={now} />)}
                      </ul>
                    )}
                </section>

                <p className="friends-note">
                  You choose when each friend sees your position: 1 hour, until you arrive (turned off when live guidance ends), or
                  off. Emergency contacts also see your live position while your SOS is active, even if sharing is off or paused.
                  Positions stay in the relay&apos;s memory only and are never saved to its disk. This device keeps the last spot it
                  saw to show a last known time.
                </p>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
