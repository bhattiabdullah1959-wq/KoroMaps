import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  PROVIDER_LABEL, confirmEmailVerification, deleteAccount, oauthStartUrl, registerAccount, renameAccount,
  requestEmailVerification, requestPasswordReset, resetPassword, signInAccount, signOutAccount,
  type AccountUser, type AuthConfig,
} from '../data/account';
import { deleteDeviceData } from '../data/deviceData';
import { avatarIndex, cleanName, initials } from '../data/group';
import type { ThemePref } from '../data/theme';
import {
  disableDriveNotifications, enableDriveNotifications, notificationState, validEmail, type NotificationState,
} from '../data/notifications';
import { AlertIcon, CloseIcon } from '../components/icons';

type Props = {
  user: AccountUser | null;
  config: AuthConfig;
  /** Message from an OAuth return or a finished sign-in. Cleared when the sheet closes. */
  notice: string | null;
  offline: boolean;
  themePref: ThemePref;
  effectiveTheme: 'light' | 'dark';
  onTheme: (pref: ThemePref) => void;
  /** Public transport mode: the whole app plans trips with trains, trams, buses and coaches. */
  ptMode: boolean;
  onPtMode: (on: boolean) => void;
  onUser: (user: AccountUser | null) => void;
  /** Opens the Friends sheet from the signed-in view. */
  onOpenFriends?: () => void;
  onClose: () => void;
};

const THEME_OPTIONS: { pref: ThemePref; label: string }[] = [
  { pref: 'auto', label: 'Auto' },
  { pref: 'light', label: 'Light' },
  { pref: 'dark', label: 'Dark' },
];

export function AccountSheet({
  user, config, notice, offline, themePref, effectiveTheme, onTheme, ptMode, onPtMode, onUser, onOpenFriends = undefined, onClose,
}: Props) {
  const [mode, setMode] = useState<'create' | 'signin'>('create');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** A message from this tab's own action, shown next to the sign-in notice. */
  const [info, setInfo] = useState<string | null>(null);
  /** Forgot password: ask for a code, then enter the code and a new password. */
  const [resetStep, setResetStep] = useState<'none' | 'request' | 'confirm'>('none');
  const [resetCode, setResetCode] = useState('');
  const [resetMsg, setResetMsg] = useState<string | null>(null);
  /** Signed in: verifying the account's email with a 6-digit code. */
  const [verifySent, setVerifySent] = useState(false);
  const [verifyCode, setVerifyCode] = useState('');
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifiedNotice, setVerifiedNotice] = useState(false);

  const [nameDraft, setNameDraft] = useState(user?.name ?? '');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renamed, setRenamed] = useState(false);
  const [notifState, setNotifState] = useState<NotificationState>('off');
  const [notifBusy, setNotifBusy] = useState(false);
  const [notifMsg, setNotifMsg] = useState<string | null>(null);
  const [notifError, setNotifError] = useState<string | null>(null);
  /** Delete data: which control was pressed, and its inline confirm step. */
  const [deleteStep, setDeleteStep] = useState<'none' | 'device' | 'account'>('none');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteDone, setDeleteDone] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLElement>(null);
  /** The delete buttons and the Cancel button of the inline confirm step. */
  const deleteDeviceRef = useRef<HTMLButtonElement>(null);
  const deleteAccountRef = useRef<HTMLButtonElement>(null);
  const deleteCancelRef = useRef<HTMLButtonElement>(null);
  const prevDeleteStepRef = useRef(deleteStep);
  /** The "Forgot password?" button, and the first field of each password reset step. */
  const forgotRef = useRef<HTMLButtonElement>(null);
  const resetEmailRef = useRef<HTMLInputElement>(null);
  const resetCodeRef = useRef<HTMLInputElement>(null);
  const prevResetStepRef = useRef(resetStep);
  /** The control in this sheet that last had keyboard focus. */
  const lastFocusRef = useRef<HTMLElement | null>(null);
  const userRef = useRef(user);
  userRef.current = user;
  /** True while a request can disable the button that started it. */
  const busyNow = busy || verifyBusy || notifBusy;
  const wasBusyRef = useRef(false);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  // A button that becomes disabled loses keyboard focus to the page body, and the sheet's
  // Escape handler only hears keys pressed inside the sheet. When a request ends and focus
  // is still on the body, put it back on the control that started it (or on "Close
  // account" when that control is gone or still disabled), so Escape and Tab keep working.
  useEffect(() => {
    if (busyNow) {
      wasBusyRef.current = true;
      return;
    }
    if (!wasBusyRef.current) return;
    wasBusyRef.current = false;
    const frame = requestAnimationFrame(() => {
      if (document.querySelector('[role="alertdialog"]')) return;
      if (document.activeElement && document.activeElement !== document.body) return;
      const root = rootRef.current;
      if (!root) return;
      const last = lastFocusRef.current;
      const back = last && last.isConnected && root.contains(last) && !(last as HTMLButtonElement).disabled ? last : closeRef.current;
      back?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [busyNow]);

  // The delete button and the inline confirm group swap places, so the button that had
  // focus is gone. Move focus into the confirm group (Cancel, the safe choice), and back
  // to the delete button that asked when the confirm is cancelled, so Escape and Tab keep
  // working.
  useEffect(() => {
    const prev = prevDeleteStepRef.current;
    prevDeleteStepRef.current = deleteStep;
    if (prev === deleteStep) return;
    if (prev === 'none') {
      requestAnimationFrame(() => deleteCancelRef.current?.focus());
    } else if (deleteStep === 'none') {
      const back = prev === 'account' ? deleteAccountRef.current : deleteDeviceRef.current;
      requestAnimationFrame(() => back?.focus());
    }
  }, [deleteStep]);

  // "Forgot password?", "Back to sign in" and "Use a different email" swap the form and the
  // reset steps, so the button that had focus is gone. Move focus to the field the new step
  // starts with, and back to "Forgot password?" when the sign-in form returns, so Escape
  // and Tab keep working.
  useEffect(() => {
    const prev = prevResetStepRef.current;
    prevResetStepRef.current = resetStep;
    if (prev === resetStep) return;
    requestAnimationFrame(() => {
      if (document.querySelector('[role="alertdialog"]')) return;
      if (resetStep === 'none') forgotRef.current?.focus();
      else if (resetStep === 'confirm') resetCodeRef.current?.focus();
      else resetEmailRef.current?.focus();
    });
  }, [resetStep]);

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
  // A different account (or sign-out) resets the draft and the "Name saved" message.
  useEffect(() => {
    setNameDraft(user?.name ?? '');
    setRenamed(false);
    setVerifiedNotice(false);
    setVerifySent(false);
    setVerifyCode('');
    setVerifyMsg(null);
    setVerifyError(null);
  }, [user?.id]);

  const prevUserIdRef = useRef<string | null>(user?.id ?? null);
  // Signing in or out swaps the form and the account view, so the button that had focus
  // is gone. Put focus back on "Close account" (where the sheet opens) so Escape still
  // closes it. A change from another tab leaves focus alone unless it was lost.
  useEffect(() => {
    const id = user?.id ?? null;
    if (prevUserIdRef.current === id) return;
    prevUserIdRef.current = id;
    requestAnimationFrame(() => {
      if (document.querySelector('[role="alertdialog"]')) return;
      if (document.activeElement && document.activeElement !== document.body) return;
      closeRef.current?.focus();
    });
  }, [user?.id]);

  // A rename from another tab shows in the field too, without clearing the message
  // after this tab's own save.
  useEffect(() => {
    if (user?.name) setNameDraft(user.name);
  }, [user?.name]);

  useEffect(() => {
    let alive = true;
    setNotifMsg(null);
    setNotifError(null);
    if (!user) {
      setNotifState('off');
    } else {
      void notificationState()
        .then((next) => { if (alive) setNotifState(next); })
        .catch(() => {});
    }
    return () => { alive = false; };
  }, [user?.id]);

  const goToProvider = (provider: 'google' | 'facebook') => {
    const next = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    window.location.assign(oauthStartUrl(provider, next));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || offline) return;
    setError(null);
    if (resetStep === 'request') {
      await sendReset();
      return;
    }
    if (resetStep === 'confirm') {
      await changePassword();
      return;
    }
    const clean = cleanName(name);
    const mail = email.trim();
    if (mode === 'create' && !clean) {
      setError('Enter your name.');
      return;
    }
    if (!validEmail(mail)) {
      setError('Enter a valid email address.');
      return;
    }
    if (mode === 'create' && password.length < 8) {
      setError('The password needs at least 8 characters.');
      return;
    }
    if (mode === 'signin' && password.length === 0) {
      setError('Enter your password.');
      return;
    }
    setBusy(true);
    const result = mode === 'create'
      ? await registerAccount({ name: clean, email: mail, password })
      : await signInAccount({ email: mail, password });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPassword('');
    onUser(result.data.user);
  };

  /** Forgot password step 1: ask the relay to mail a reset code. */
  const sendReset = async () => {
    if (busy || offline) return;
    setError(null);
    const mail = email.trim();
    if (!validEmail(mail)) {
      setError('Enter a valid email address.');
      return;
    }
    setBusy(true);
    const result = await requestPasswordReset(mail);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setResetMsg(result.data.message || 'If an account uses that email address, a reset code is on its way.');
    setResetCode('');
    setPassword('');
    setResetStep('confirm');
  };

  /** Forgot password step 2: the code from the email and the new password. */
  const changePassword = async () => {
    if (busy || offline) return;
    setError(null);
    if (resetCode.length !== 6) {
      setError('Enter the 6-digit code from the email.');
      return;
    }
    if (password.length < 8) {
      setError('The password needs at least 8 characters.');
      return;
    }
    setBusy(true);
    const result = await resetPassword({ email: email.trim(), code: resetCode, password });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setResetStep('none');
    setResetCode('');
    setPassword('');
    setResetMsg(null);
    setMode('signin');
    setInfo('Password changed. Sign in with your new password.');
  };

  /** Signed in: mail a 6-digit code to the account's email address. */
  const sendVerification = async () => {
    if (busy || verifyBusy || offline) return;
    setVerifyBusy(true);
    setVerifyError(null);
    setVerifyMsg(null);
    const result = await requestEmailVerification();
    setVerifyBusy(false);
    if (!result.ok) {
      setVerifyError(result.error);
      return;
    }
    setVerifySent(true);
    setVerifyCode('');
    setVerifyMsg(result.data.message || 'Check your email for a 6-digit code. It works for 10 minutes.');
  };

  /** Signed in: enter the code; the reply carries the account with emailVerified true. */
  const confirmVerification = async () => {
    if (busy || verifyBusy || offline) return;
    setVerifyError(null);
    if (verifyCode.length !== 6) {
      setVerifyError('Enter the 6-digit code from the email.');
      return;
    }
    setVerifyBusy(true);
    const result = await confirmEmailVerification(verifyCode);
    setVerifyBusy(false);
    if (!result.ok) {
      setVerifyError(result.error);
      return;
    }
    setVerifyCode('');
    setVerifySent(false);
    setVerifyMsg(null);
    setVerifiedNotice(true);
    onUser(result.data.user);
  };

  const saveName = async () => {
    if (!user || busy || offline) return;
    const clean = cleanName(nameDraft);
    if (!clean || clean === user.name) return;
    const targetId = user.id;
    setBusy(true);
    setRenameError(null);
    const result = await renameAccount(clean);
    setBusy(false);
    // A slow rename reply must not change (or show an error on) a newer account.
    if (userRef.current?.id !== targetId) return;
    if (!result.ok) {
      setRenameError(result.error);
      return;
    }
    setRenamed(true);
    onUser(result.data.user);
  };

  const toggleNotifications = async () => {
    if (busy || notifBusy || offline) return;
    setNotifBusy(true);
    setNotifError(null);
    setNotifMsg(null);
    if (notifState === 'on') {
      await disableDriveNotifications();
      setNotifState('off');
      setNotifMsg('Drive notifications are off on this device.');
    } else {
      const result = await enableDriveNotifications();
      if (result.ok) {
        setNotifState('on');
        setNotifMsg('Drive notifications are on for this account. Friends can send you a drive invite even when Koro Maps is closed.');
      } else {
        setNotifError(result.error);
        setNotifState(await notificationState());
      }
    }
    setNotifBusy(false);
  };

  const logout = async () => {
    if (busy) return;
    setBusy(true);
    await disableDriveNotifications();
    const result = await signOutAccount();
    setBusy(false);
    if (result.ok) {
      setError(null);
      setPassword('');
      setNotifState('off');
      setNotifMsg(null);
      setNotifError(null);
      onUser(null);
    } else {
      setError(result.error);
    }
  };

  /**
   * Runs the confirmed delete. Device data: sign out first (so the account copy cannot come
   * back on the next load), then clear every Koro Maps store in this browser. Account: delete
   * the account and its relay data, then clear this device too. Then reload to a fresh app.
   */
  const runDelete = async () => {
    if (busy || deleteDone) return;
    setBusy(true);
    setDeleteError(null);
    let proceed = true;
    // A signed-out sheet can only delete device data, even if an account delete just finished.
    const deletingAccount = deleteStep === 'account' && !!user;
    try {
      if (deletingAccount) {
        if (!user) {
          setDeleteStep('none');
          return;
        }
        if (offline) {
          setDeleteError('You are offline. Connect to the internet to delete your account.');
          proceed = false;
        } else {
          await disableDriveNotifications();
          const result = await deleteAccount();
          if (!result.ok) {
            setDeleteError(result.error);
            proceed = false;
          } else {
            onUser(null);
          }
        }
      } else if (user) {
        if (offline) {
          setDeleteError('You are offline. Connect to the internet so you are signed out first.');
          proceed = false;
        } else {
          await disableDriveNotifications();
          const result = await signOutAccount();
          if (!result.ok) {
            setDeleteError('Could not sign out. Check the connection and try again.');
            proceed = false;
          } else {
            onUser(null);
          }
        }
      }
      if (proceed) {
        const outcome = await deleteDeviceData();
        if (!outcome.ok) {
          setDeleteError(outcome.message);
        } else {
          setDeleteDone(true);
          window.setTimeout(() => window.location.reload(), 900);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const appearance = (
    <>
      <hr className="rule" />
      <span className="t-micro faint">Settings</span>
      <div className="setting-row">
        <div className="setting-row__main">
          <span className="setting-row__title" id="pt-mode-label">Public transport mode</span>
          <span className="setting-row__sub">
            Plan every trip with trains, trams, buses and coaches. The plan shows each ride, live delays when
            online, and the ticket. Car and fuel parts are hidden.
          </span>
        </div>
        <button
          className="toggle"
          type="button"
          role="switch"
          aria-checked={ptMode}
          aria-labelledby="pt-mode-label"
          onClick={() => onPtMode(!ptMode)}
        />
      </div>
      <span className="t-micro faint">Appearance</span>
      <div className="seg" role="group" aria-label="Appearance">
        {THEME_OPTIONS.map((o) => (
          <button
            key={o.pref}
            type="button"
            className="seg__btn"
            aria-pressed={themePref === o.pref}
            onClick={() => onTheme(o.pref)}
          >
            {o.label}
          </button>
        ))}
      </div>
      <p className="t-caption">
        {themePref === 'auto'
          ? `Auto follows this device, which is set to ${effectiveTheme === 'dark' ? 'dark' : 'light'} right now.`
          : effectiveTheme === 'dark'
            ? 'Dark mode: night map and dark cards.'
            : 'Light mode: the daylight map and light cards.'}
      </p>
    </>
  );

  const deletingAccount = deleteStep === 'account' && !!user;
  const dataSection = (
    <>
      <hr className="rule" />
      <span className="t-micro faint">Your data</span>
      <p className="t-caption">Koro Maps has no ads and no tracking. This is what it keeps and where it goes.</p>
      <div className="data-flow">
        <p className="data-flow__head">Kept on this device</p>
        <ul className="data-flow__list">
          <li>Your garage, Home and Work, car photos, and the places you planned trips to.</li>
          <li>Your settings: appearance, voice, keep screen on, public transport, map layers and battery preset.</li>
          <li>Saved GPS tracks, the active SOS code, its breadcrumb trail, and SOS codes carried for other phones.</li>
          <li>Saved field guide cards, the friend list copy, queued messages and group drives you hosted.</li>
          <li>The saved copy of the app, map data and timetable, so Koro Maps opens offline.</li>
        </ul>
        <p className="data-flow__head">Sent to the Koro Maps relay</p>
        <p className="data-flow__note">
          Only when you use these features and a relay answers. The hosted copy has no relay, so nothing is sent to a relay there.
        </p>
        <ul className="data-flow__list">
          <li><b>Account</b>: name, email and a password hash. Google or Facebook sign-in links that account instead.</li>
          <li><b>Account sync</b>: garage and Home and Work.</li>
          <li><b>Friends</b>: friend code, friend list, share settings, emergency contacts, and your position and battery while you share. Live positions stay in the relay's memory.</li>
          <li><b>Group drives</b>: room, positions, stops and votes.</li>
          <li><b>Road reports</b>: the kind (road closed or hazard) and where you reported it, with the time. Kept in the relay's memory for up to an hour and not linked to your account.</li>
          <li><b>SOS</b>: the SOS code on the relay board for 48 hours, and a notification to your emergency contacts when you are signed in.</li>
          <li><b>Notifications</b>: this browser's push address when you turn drive notifications on.</li>
          <li><b>Live public transport times</b>: the map centre, sent to your relay for departures.</li>
        </ul>
        <p className="data-flow__note">
          Your location is used on the device for the map, search and guidance. Map data, fuel prices and timetables are downloaded from this site without your position.
        </p>
      </div>
      <hr className="rule" />
      <span className="t-micro faint">Delete data</span>
      {deleteDone ? (
        <p className="info-line" role="status">All data on this device is deleted. Koro Maps is loading again.</p>
      ) : deleteStep === 'none' ? (
        <>
          <p className="t-caption">
            Delete your garage, Home and Work, planned places, tracks, photos, SOS and settings on this device, and clear the saved offline copy.
          </p>
          <div className="data-actions">
            <button
              ref={deleteDeviceRef}
              className="btn btn--danger"
              type="button"
              disabled={busy}
              onClick={() => { setDeleteError(null); setDeleteStep('device'); }}
            >
              Delete all data on this device
            </button>
            {user && (
              <button
                ref={deleteAccountRef}
                className="btn btn--secondary"
                type="button"
                disabled={busy}
                onClick={() => { setDeleteError(null); setDeleteStep('account'); }}
              >
                Delete my account
              </button>
            )}
          </div>
          {deleteError && <p className="field__error" role="alert">{deleteError}</p>}
        </>
      ) : (
        <div
          className="data-confirm"
          role="group"
          aria-label={deletingAccount ? 'Delete my account' : 'Delete all data on this device'}
        >
          <p className="data-confirm__text">
            {deletingAccount
              ? 'Delete your account and all its data? Your account, garage, Home and Work, friends and notifications on the relay are removed, and all data on this device is deleted. This cannot be undone.'
              : 'Delete all data on this device? Garage, Home and Work, planned places, tracks, photos, SOS and settings are removed, and you are signed out. This cannot be undone.'}
          </p>
          {offline && user && (
            <p className="info-line info-line--warn" role="status">
              {deletingAccount
                ? 'You are offline. Connect to the internet to delete your account.'
                : 'You are offline. Connect to the internet so you are signed out first.'}
            </p>
          )}
          {deleteError && <p className="field__error" role="alert">{deleteError}</p>}
          <div className="data-confirm__actions">
            <button
              ref={deleteCancelRef}
              className="btn btn--secondary"
              type="button"
              disabled={busy}
              onClick={() => { setDeleteStep('none'); setDeleteError(null); }}
            >
              Cancel
            </button>
            <button
              className="btn btn--danger"
              type="button"
              disabled={busy || (!!user && offline)}
              onClick={() => { void runDelete(); }}
            >
              {busy ? 'Deleting…' : deletingAccount ? 'Delete account' : 'Delete'}
            </button>
          </div>
        </div>
      )}
    </>
  );

  return (
    <section
      className="sheet"
      aria-label="Account"
      ref={rootRef}
      onKeyDown={onKeyDown}
      onFocus={(e) => { lastFocusRef.current = e.target as HTMLElement; }}
    >
      <div className="sheet__head">
        <h2 className="t-title">Account</h2>
        <button ref={closeRef} className="sheet__close" type="button" onClick={onClose} aria-label="Close account">
          <CloseIcon />
        </button>
      </div>

      {user ? (
        <div className="sheet__body account-form">
          {notice && <p className="info-line" role="status">{notice}</p>}
          {verifiedNotice && <p className="info-line" role="status">Email verified. You can reset your password by email if you forget it.</p>}
          {error && <p className="field__error" role="alert">{error}</p>}
          <div className="account-head">
            <span className={`account-head__avatar avatar--${avatarIndex(user.id)}`} aria-hidden="true">
              {initials(user.name)}
            </span>
            <div className="account-head__main">
              <span className="account-head__name">{user.name}</span>
              <span className="account-head__sub">
                {user.email ?? 'No email on this account'} · signed in with {PROVIDER_LABEL[user.provider]}
              </span>
            </div>
          </div>

          <p className="t-caption">
            Your garage, Home and Work are saved to this account and come back when you sign in on another device.
          </p>

          <label className="field">
            <span className="field__label">Name in group drives</span>
            <input
              className="field__input"
              type="text"
              maxLength={20}
              autoComplete="nickname"
              value={nameDraft}
              onChange={(e) => { setNameDraft(e.target.value); setRenamed(false); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void saveName(); } }}
            />
          </label>
          {renameError && <p className="field__error" role="alert">{renameError}</p>}
          {renamed && <p className="info-line" role="status">Name saved. It is used in every group drive you join.</p>}
          {offline && <p className="info-line info-line--warn" role="status">Offline. Changing your account needs the internet.</p>}
          <div className="account-actions">
            <button
              className="btn btn--secondary"
              type="button"
              disabled={busy || offline || !cleanName(nameDraft) || cleanName(nameDraft) === user.name}
              onClick={() => { void saveName(); }}
            >
              Save name
            </button>
            <button className="btn btn--ghost" type="button" disabled={busy || offline} onClick={() => { void logout(); }}>
              Sign out
            </button>
          </div>
          {user.email && user.emailVerified === false && (
            <>
              <hr className="rule" />
              <span className="t-micro faint">Verify email</span>
              <p className="t-caption">
                Verify {user.email} so you can reset your password by email if you forget it.
              </p>
              <div className="account-actions">
                <button
                  className="btn btn--secondary"
                  type="button"
                  disabled={busy || verifyBusy || offline}
                  onClick={() => { void sendVerification(); }}
                >
                  {verifyBusy && !verifySent ? 'Please wait…' : verifySent ? 'Send a new code' : 'Send verification code'}
                </button>
              </div>
              {verifyMsg && <p className="info-line" role="status">{verifyMsg}</p>}
              {verifyError && <p className="field__error" role="alert">{verifyError}</p>}
              {verifySent && (
                <>
                  <label className="field">
                    <span className="field__label">6-digit code from the email</span>
                    <input
                      className="field__input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={verifyCode}
                      onChange={(e) => { setVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setVerifyError(null); }}
                    />
                  </label>
                  <div className="account-actions">
                    <button
                      className="btn btn--secondary"
                      type="button"
                      disabled={busy || verifyBusy || offline || verifyCode.length !== 6}
                      onClick={() => { void confirmVerification(); }}
                    >
                      {verifyBusy ? 'Please wait…' : 'Verify email'}
                    </button>
                  </div>
                </>
              )}
            </>
          )}
          <hr className="rule" />
          <span className="t-micro faint">Drive notifications</span>
          <p className="t-caption">
            Get a notification when a friend sends you a drive invite while Koro Maps is closed. On
            iPhone or iPad, add Koro Maps to the Home Screen first.
          </p>
          {notifState === 'unsupported' ? (
            <p className="t-caption">This browser cannot show notifications. On iPhone or iPad, add Koro Maps to the Home Screen first.</p>
          ) : (
            <>
              {!user.email && (
                <p className="t-caption">This account has no email address, so friends cannot send you a drive invite notification.</p>
              )}
              <div className="account-actions">
                <button
                  className="btn btn--secondary"
                  type="button"
                  disabled={busy || notifBusy || offline || (!user.email && notifState !== 'on')}
                  onClick={() => { void toggleNotifications(); }}
                >
                  {notifBusy ? 'Please wait\u2026' : notifState === 'on' ? 'Turn off notifications' : 'Turn on notifications'}
                </button>
              </div>
            </>
          )}
          {notifState === 'blocked' && (
            <p className="t-caption">Notifications are blocked. Allow them for Koro Maps in your browser or phone settings, then try again.</p>
          )}
          {offline && <p className="info-line info-line--warn" role="status">Turning notifications on or off needs the internet.</p>}
          {notifError && <p className="field__error" role="alert">{notifError}</p>}
          {notifMsg && <p className="info-line" role="status">{notifMsg}</p>}
          {onOpenFriends && (
            <>
              <hr className="rule" />
              <span className="t-micro faint">Friends and live pins</span>
              <p className="t-caption">Add friends by code, share your position for 1 hour or until you arrive, pause sharing, and pick emergency contacts who see your SOS.</p>
              <div className="account-actions">
                <button className="btn btn--secondary" type="button" onClick={onOpenFriends}>Open Friends</button>
              </div>
            </>
          )}
          {appearance}
          {dataSection}
        </div>
      ) : (
        <form className="sheet__body account-form" noValidate onSubmit={submit}>
          {notice && <p className="info-line info-line--warn" role="status">{notice}</p>}
          {info && <p className="info-line" role="status">{info}</p>}
          <p className="t-caption">
            An account keeps your garage, Home and Work, and your name in group drives on every device where you sign in. Koro Maps works without one.
          </p>
          {config.reachable === false && !offline && (
            <div className="fuel-warn" role="alert">
              <AlertIcon className="fuel-warn__icon" />
              <div>
                <b>Can't reach the account relay</b>
                <p>Accounts need a Koro Maps relay. This copy cannot reach one, so creating an account or signing in will not work here. Everything else works without an account.</p>
              </div>
            </div>
          )}
          {resetStep === 'none' ? (
            <>
              <div className="seg" role="tablist" aria-label="Account">
                <button
                  type="button"
                  role="tab"
                  className="seg__btn"
                  aria-selected={mode === 'create'}
                  onClick={() => { setMode('create'); setError(null); setInfo(null); }}
                >
                  Create account
                </button>
                <button
                  type="button"
                  role="tab"
                  className="seg__btn"
                  aria-selected={mode === 'signin'}
                  onClick={() => { setMode('signin'); setError(null); setInfo(null); }}
                >
                  Sign in
                </button>
              </div>

              {mode === 'create' && (
                <label className="field">
                  <span className="field__label">Your name</span>
                  <input
                    className="field__input"
                    type="text"
                    maxLength={20}
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
              )}
              <label className="field">
                <span className="field__label">Email</span>
                <input
                  className="field__input"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field__label">Password</span>
                <input
                  className="field__input"
                  type="password"
                  autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
                  placeholder={mode === 'create' ? 'At least 8 characters' : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              {error && <p className="field__error" role="alert">{error}</p>}
              {offline && (
                <p className="info-line info-line--warn" role="status">
                  Offline. Creating an account or signing in needs the internet.
                </p>
              )}
              <button className="btn btn--primary btn--lg" type="submit" disabled={busy || offline}>
                {busy ? 'Please wait…' : mode === 'create' ? 'Create account' : 'Sign in'}
              </button>
              {mode === 'signin' && (
                <button
                  ref={forgotRef}
                  type="button"
                  className="btn btn--ghost"
                  disabled={offline}
                  onClick={() => {
                    setResetStep('request');
                    setPassword('');
                    setError(null);
                    setInfo(null);
                    setResetMsg(null);
                  }}
                >
                  Forgot password?
                </button>
              )}
            </>
          ) : resetStep === 'request' ? (
            <>
              <p className="t-caption">
                Enter the email address of your account. Koro Maps sends it a 6-digit code so you can choose a new password.
              </p>
              <label className="field">
                <span className="field__label">Email</span>
                <input
                  ref={resetEmailRef}
                  className="field__input"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              {error && <p className="field__error" role="alert">{error}</p>}
              {offline && (
                <p className="info-line info-line--warn" role="status">
                  Offline. Resetting a password needs the internet.
                </p>
              )}
              <button className="btn btn--primary btn--lg" type="submit" disabled={busy || offline}>
                {busy ? 'Please wait…' : 'Send reset code'}
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => { setResetStep('none'); setError(null); setResetMsg(null); }}
              >
                Back to sign in
              </button>
            </>
          ) : (
            <>
              <p className="info-line" role="status">{resetMsg}</p>
              <p className="t-caption">
                Enter the code from the email for {email.trim()} and choose a new password. Every device signed in to this account will be signed out.
              </p>
              <label className="field">
                <span className="field__label">6-digit code from the email</span>
                <input
                  ref={resetCodeRef}
                  className="field__input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={resetCode}
                  onChange={(e) => { setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setError(null); }}
                />
              </label>
              <label className="field">
                <span className="field__label">New password</span>
                <input
                  className="field__input"
                  type="password"
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              {error && <p className="field__error" role="alert">{error}</p>}
              {offline && (
                <p className="info-line info-line--warn" role="status">
                  Offline. Resetting a password needs the internet.
                </p>
              )}
              <button className="btn btn--primary btn--lg" type="submit" disabled={busy || offline}>
                {busy ? 'Please wait…' : 'Change password'}
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => { setResetStep('request'); setResetCode(''); setPassword(''); setError(null); }}
              >
                Use a different email
              </button>
            </>
          )}

          <p className="account-divider">or continue with</p>
          <button
            type="button"
            className="provider-btn"
            disabled={!config.google || busy || offline}
            onClick={() => goToProvider('google')}
          >
            <span className="provider-btn__badge" aria-hidden="true">G</span>
            <span>Continue with Google</span>
          </button>
          {!config.google && (
            <p className="provider-note">
              Google sign-in is not set up on this relay. Its owner adds GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET there to turn it on.
            </p>
          )}
          <button
            type="button"
            className="provider-btn"
            disabled={!config.facebook || busy || offline}
            onClick={() => goToProvider('facebook')}
          >
            <span className="provider-btn__badge" aria-hidden="true">f</span>
            <span>Continue with Facebook</span>
          </button>
          {!config.facebook && (
            <p className="provider-note">
              Facebook sign-in is not set up on this relay. Its owner adds FACEBOOK_CLIENT_ID and FACEBOOK_CLIENT_SECRET there to turn it on.
            </p>
          )}
          {appearance}
          {dataSection}
        </form>
      )}
    </section>
  );
}
