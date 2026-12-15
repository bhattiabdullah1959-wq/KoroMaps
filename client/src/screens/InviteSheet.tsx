import { useState } from 'react';
import { CheckIcon, CloseIcon, CopyIcon, UsersIcon } from '../components/icons';
import { formatDistance } from '../data/geo';
import { activityProfile, type Activity } from '../data/activity';

type Props = {
  link: string;
  destinationName: string;
  distanceM: number;
  /** Carries the travel mode in the link so a friend gets the same plan. */
  activity?: Activity;
  onClose: () => void;
};

export function InviteSheet({ link, destinationName, distanceM, activity = 'car', onClose }: Props) {
  const profile = activityProfile(activity);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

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
      await navigator.share({ title: 'Michi drive', text: `Join my drive to ${destinationName}`, url: link });
    } catch {
      // The share sheet was closed. Nothing failed and nothing needs saying.
    }
  };

  return (
    <section className="sheet" aria-label="Invite friends">
      <div className="sheet__head">
        <h2 className="t-title">Invite friends</h2>
        <button className="sheet__close" type="button" onClick={onClose} aria-label="Close invite">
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
          Anyone who opens this link gets this drive in Michi and joins your group drive. While the
          drive is open, you see each other’s live position on the map and vote on stop requests.
          The link itself carries no live position; positions and votes go only to your Michi relay.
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
      </div>
    </section>
  );
}
