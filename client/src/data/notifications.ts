/**
 * Web Push helpers for drive-invite notifications. The relay keeps the VAPID
 * keys and each signed-in account's browser subscriptions; the service worker
 * shows the notification and opens the invite when it is tapped.
 */
export type NotificationState = 'on' | 'off' | 'blocked' | 'unsupported';
export type InviteNotifyResult = { ok: true; sent: number } | { ok: false; error: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validEmail(value: string): boolean {
  return EMAIL_RE.test(value.trim());
}

/** Converts the relay's base64url VAPID public key to bytes for PushManager. */
export function urlBase64ToUint8Array(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (value.length % 4)) % 4);
  const raw = atob(padded);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

function pushSupported(): boolean {
  return typeof window !== 'undefined'
    && 'Notification' in window
    && 'serviceWorker' in navigator
    && 'PushManager' in window;
}

async function postJson(path: string, body: unknown): Promise<Response> {
  return fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function errorText(data: unknown, fallback: string): string {
  return data && typeof data === 'object' && typeof (data as { error?: unknown }).error === 'string'
    ? (data as { error: string }).error
    : fallback;
}

/** Whether this browser is subscribed to drive notifications. */
export async function notificationState(): Promise<NotificationState> {
  if (!pushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    return subscription && Notification.permission === 'granted' ? 'on' : 'off';
  } catch {
    return 'off';
  }
}

/** Asks for notification permission and saves this browser's push subscription to the relay. */
export async function enableDriveNotifications(): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!pushSupported()) {
    return { ok: false, error: 'This browser cannot show notifications. On iPhone or iPad, add Michi to the Home Screen first.' };
  }
  if (Notification.permission === 'denied') {
    return { ok: false, error: 'Notifications are blocked. Allow notifications for Michi in your browser or phone settings, then try again.' };
  }
  if (!navigator.serviceWorker.controller) {
    return { ok: false, error: 'Reload Michi once to finish setting up the saved app, then try again.' };
  }
  if (Notification.permission === 'default') {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      return { ok: false, error: 'Notifications were not allowed. Allow them in your browser or phone settings, then try again.' };
    }
  }
  try {
    const keyResponse = await fetch('/api/push/key', { credentials: 'same-origin' });
    const keyData = (await keyResponse.json().catch(() => ({}))) as { key?: unknown };
    if (!keyResponse.ok || typeof keyData.key !== 'string') {
      return { ok: false, error: 'Drive notifications are not available on this relay right now.' };
    }
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.key) as BufferSource,
      });
    }
    const json = subscription.toJSON() as { endpoint?: string; expirationTime?: number | null; keys?: Record<string, string> };
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      return { ok: false, error: 'Could not save this device for notifications. Try again.' };
    }
    const response = await postJson('/api/push/subscribe', {
      endpoint: json.endpoint,
      expirationTime: json.expirationTime ?? null,
      keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      await subscription.unsubscribe().catch(() => {});
      return { ok: false, error: errorText(data, 'Could not turn on notifications. Try again.') };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Could not turn on notifications. Check the connection and try again.' };
  }
}

/** Removes this browser's push subscription from the relay and the browser. */
export async function disableDriveNotifications(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (!subscription) return;
    await postJson('/api/push/unsubscribe', { endpoint: subscription.endpoint }).catch(() => undefined);
    await subscription.unsubscribe();
  } catch {
    // Best effort: signing out still works if the browser or relay cannot remove it now.
  }
}

/** Sends a drive invitation notification to the account with this email. */
export async function notifyDriveInvite(to: string, url: string, destination: string): Promise<InviteNotifyResult> {
  try {
    const response = await postJson('/api/invites/notify', { to, url, destination });
    const data = (await response.json().catch(() => ({}))) as { sent?: unknown };
    if (response.ok) return { ok: true, sent: Number(data.sent) || 1 };
    return { ok: false, error: errorText(data, 'Could not send the notification. Try again or copy the link.') };
  } catch {
    return { ok: false, error: 'Cannot reach the Michi relay. Check the connection and try again.' };
  }
}
