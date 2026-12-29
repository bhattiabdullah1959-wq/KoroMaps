import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { AlertIcon, CheckIcon, CloseIcon, CopyIcon, UsersIcon } from '../components/icons';
import { formatDistance } from '../data/geo';
import { activityProfile, type Activity } from '../data/activity';
import { notifyDriveInvite, validEmail } from '../data/notifications';

type Props = {
  link: string;
  destinationName: string;
  distanceM: number;
  /** Carries the travel mode in the link so a friend gets the same plan. */
  activity?: Activity;
  /** Only a signed-in host can send a friend a notification through the relay. */
  signedIn?: boolean;
  /** True when the group relay cannot be reached, so live positions will not work yet. */
  relayDown?: boolean;
  onClose: () => void;
};

export function InviteSheet({ link, destinationName, distanceM, activity = 'car', signedIn = false, relayDown = false, onClose }: Props) {
  const profile = activityProfile(activity);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const [notifyEmail, setNotifyEmail] = useState('');
  const [notifyBusy, setNotifyBusy] = useState(false);
  const [notifyError, setNotifyError] = useState<string | null>(null);
  const [notifySent, setNotifySent] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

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

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };

  const share = async () => {
    try {
      await navigator.share({ title: 'Koro Maps drive', text: `Join my drive to ${destinationName}`, url: link });
    } catch {
      // The share sheet was closed. Nothing failed and nothing needs saying.
    }
  };

  const sendNotification = async (event: FormEvent) => {
    event.preventDefault();
    if (notifyBusy || !signedIn) return;
    const email = notifyEmail.trim();
    if (!validEmail(email)) {
      setNotifySent(false);
      setNotifyError('Enter your friend\u2019s email address.');
      return;
    }
    setNotifyBusy(true);
    setNotifyError(null);
    setNotifySent(false);
    const result = await notifyDriveInvite(email, link, destinationName);
    setNotifyBusy(false);
    if (!result.ok) {
      setNotifyError(result.error);
      return;
    }
    setNotifyEmail('');
    setNotifySent(true);
  };

  return (
    <section className="sheet" aria-label="Invite friends" onKeyDown={onKeyDown}>
      <div className="sheet__head">
        <h2 className="t-title">Invite friends</h2>
        <button ref={closeRef} className="sheet__close" type="button" onClick={onClose} aria-label="Close invite">
          <CloseIcon />
        </button>
      </div>
      <div className="sheet__body">
        <p className="invite-to">
          <UsersIcon size={18} />
          <span>{profile.id === 'car' ? 'Drive' : profile.label} to {destinationName} · {formatDistance(distanceM)}</span>
        </p>
        <p className="invite-note" role="status">
          <UsersIcon size={18} />
          Live group drive: friends who open this link appear on your map, and you on theirs.
        </p>
        {relayDown && (
          <div className="fuel-warn" role="alert">
            <AlertIcon className="fuel-warn__icon" />
            <div>
              <b>Can't reach the group relay</b>
              <p>Friends can open this link and get this drive. Live positions and stop votes work only when the relay is back. Retrying…</p>
            </div>
          </div>
        )}
        <label className="field">
          <span className="field__label">Invite link</span>
          <textarea
            className="invite-link"
            readOnly
            rows={3}
            value={link}
            onFocus={(e) => e.target.select()}
            aria-label="Invite link"
          />
        </label>
        <p className="t-caption">
          Anyone who opens this link gets this drive in Koro Maps and joins your group drive. While the
          drive is open, you see each other’s live position on the map and vote on stop requests.
          The link itself carries no live position; positions and votes go only to your Koro Maps relay.
        </p>
        {failed && (
          <p className="field__error" role="alert">Could not reach the clipboard. Press and hold the link above to copy it.</p>
        )}
        <div className="sheet__actions">
          <button className="btn btn--primary" type="button" onClick={copy}>
            {copied ? <CheckIcon /> : <CopyIcon />}
            {copied ? 'Link copied' : 'Copy link'}
          </button>
          {canShare && (
            <button className="btn btn--secondary" type="button" onClick={share}>Share</button>
          )}
        </div>

        <hr className="rule" />
        <span className="t-micro faint">Send a notification</span>
        <p className="t-caption">
          Tell a friend about this drive even when Koro Maps is closed. They need an account and Drive
          notifications turned on in Account.
        </p>
        {signedIn ? (
          <form className="invite-notify" noValidate onSubmit={(event) => { void sendNotification(event); }}>
            <label className="field">
              <span className="field__label">Friend’s account email</span>
              <input
                className="field__input"
                type="email"
                inputMode="email"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="friend@example.com"
                value={notifyEmail}
                onChange={(e) => { setNotifyEmail(e.target.value); setNotifySent(false); setNotifyError(null); }}
              />
            </label>
            {notifyError && <p className="field__error" role="alert">{notifyError}</p>}
            {notifySent && <p className="info-line" role="status">Notification sent.</p>}
            <button className="btn btn--secondary" type="submit" disabled={notifyBusy || !notifyEmail.trim()}>
              {notifyBusy ? 'Sending\u2026' : 'Send notification'}
            </button>
          </form>
        ) : (
          <p className="t-caption">Sign in to your account to send a notification, or copy the link above.</p>
        )}
      </div>
    </section>
  );
}
