import { appUrl } from './base.ts';
import type { Garage } from './garage.ts';
import type { SavedPlaces } from './savedPlaces.ts';
import type { SyncData } from './sync.ts';

/**
 * Optional account calls. Accounts live on the self-hosted relay: email and
 * password work out of the box, and Google/Facebook sign-in work only when the
 * relay owner has set those keys. The session is an HttpOnly cookie, so the
 * browser never keeps a password or token where scripts can read it.
 */
export type AccountProvider = 'local' | 'google' | 'facebook';
export type AccountUser = { id: string; name: string; email: string | null; provider: AccountProvider; emailVerified?: boolean };
export type AuthConfig = { local: boolean; google: boolean; facebook: boolean; reachable?: boolean };

export type ApiResult<T> =
  | { ok: true; data: T; rev?: number }
  | { ok: false; error: string; status?: number; retryable: boolean };

/** Only temporary failures should be tried again; rejected sessions and bad data should not. */
export function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

export const PROVIDER_LABEL: Record<AccountProvider, string> = {
  local: 'email',
  google: 'Google',
  facebook: 'Facebook',
};

export const AUTH_ERRORS: Record<string, string> = {
  google_not_configured: 'Google sign-in is not set up on this relay yet.',
  facebook_not_configured: 'Facebook sign-in is not set up on this relay yet.',
  oauth_state: 'That sign-in link expired. Press the button to try again.',
  oauth_denied: 'Sign-in was cancelled.',
  oauth_failed: 'The sign-in provider did not finish signing you in. Try again.',
};

async function request<T>(path: string, init?: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<ApiResult<T>> {
  try {
    const res = await fetch(appUrl(path), {
      method: init?.method ?? 'GET',
      credentials: 'same-origin',
      headers: init?.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: init?.signal,
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (res.ok) return { ok: true, data };
    return {
      ok: false,
      error: typeof data?.error === 'string' ? data.error : 'Cannot reach the Koro Maps relay. Check the connection and try again.',
      status: res.status,
      retryable: isRetryableStatus(res.status),
    };
  } catch {
    return { ok: false, error: 'Cannot reach the Koro Maps relay. Check the connection and try again.', retryable: true };
  }
}

export async function fetchAuthConfig(): Promise<AuthConfig> {
  const res = await request<{ google?: boolean; facebook?: boolean }>('/api/auth/config');
  if (!res.ok) return { local: true, google: false, facebook: false, reachable: false };
  return { local: true, google: !!res.data.google, facebook: !!res.data.facebook, reachable: true };
}

export async function fetchMe(): Promise<AccountUser | null> {
  const res = await request<{ user: AccountUser }>('/api/auth/me');
  return res.ok ? res.data.user : null;
}

export async function registerAccount(input: { name: string; email: string; password: string }) {
  return request<{ user: AccountUser }>('/api/auth/register', { method: 'POST', body: input });
}

export async function signInAccount(input: { email: string; password: string }) {
  return request<{ user: AccountUser }>('/api/auth/login', { method: 'POST', body: input });
}

export async function signOutAccount(): Promise<ApiResult<Record<string, never>>> {
  return request<Record<string, never>>('/api/auth/logout', { method: 'POST', body: {} });
}

export async function renameAccount(name: string) {
  return request<{ user: AccountUser }>('/api/auth/me', { method: 'PATCH', body: { name } });
}

/** Deletes the signed-in account and all its relay data: garage, places, friends, notifications. */
export async function deleteAccount(): Promise<ApiResult<Record<string, never>>> {
  return request<Record<string, never>>('/api/auth/me', { method: 'DELETE' });
}

/** Mails a 6-digit code to the signed-in account's email address. */
export async function requestEmailVerification() {
  return request<{ message?: string; verified?: boolean; sent?: boolean }>('/api/auth/verify/request', { method: 'POST', body: {} });
}

/** Enters the code from the email; the reply carries the account with emailVerified true. */
export async function confirmEmailVerification(code: string) {
  return request<{ user: AccountUser }>('/api/auth/verify/confirm', { method: 'POST', body: { code } });
}

/** Asks for a password reset code. The relay gives the same reply for any address. */
export async function requestPasswordReset(email: string) {
  return request<{ message?: string }>('/api/auth/password/forgot', { method: 'POST', body: { email } });
}

/** Sets a new password with the code from the email. The relay signs every device out. */
export async function resetPassword(input: { email: string; code: string; password: string }) {
  return request<Record<string, never>>('/api/auth/password/reset', { method: 'POST', body: input });
}

function syncFrom(data: { sync?: SyncData; rev?: unknown } | null | undefined): ApiResult<SyncData> {
  const sync = data?.sync;
  if (!sync || typeof sync !== 'object') {
    return { ok: false, error: 'The relay sent an unexpected sync reply.', status: 200, retryable: false };
  }
  const rev = typeof data?.rev === 'number' && Number.isInteger(data.rev) && data.rev >= 0 ? data.rev : undefined;
  return {
    ok: true,
    data: { garage: sync.garage ?? null, places: sync.places ?? null },
    ...(rev !== undefined ? { rev } : {}),
  };
}

/** The garage and saved places kept with the signed-in account. */
export async function fetchAccountSync(signal?: AbortSignal): Promise<ApiResult<SyncData>> {
  const res = await request<{ sync?: SyncData; rev?: unknown }>('/api/auth/sync', { signal });
  return res.ok ? syncFrom(res.data) : res;
}

/** Sends one or both changed sections to the signed-in account, with the copy revision seen. */
export async function pushAccountSync(
  patch: { garage?: Garage; places?: SavedPlaces },
  rev?: number | null,
): Promise<ApiResult<SyncData>> {
  const body = typeof rev === 'number' ? { ...patch, rev } : patch;
  const res = await request<{ sync?: SyncData; rev?: unknown }>('/api/auth/sync', { method: 'PUT', body });
  return res.ok ? syncFrom(res.data) : res;
}

export function oauthStartUrl(provider: 'google' | 'facebook', next: string): string {
  return appUrl(`/api/auth/oauth/${provider}/start?next=${encodeURIComponent(next)}`);
}

/** Local key that tells other open tabs to read the account again after an account change. */
/** Other open tabs share the signed-in account through this localStorage key. */
export const ACCOUNT_SYNC_KEY = 'michi-account-sync';

/** Shares an account change (the user, or null after sign-out) with the other open tabs. */
export function shareAccountChange(user: AccountUser | null): void {
  try {
    localStorage.setItem(ACCOUNT_SYNC_KEY, JSON.stringify({ user }));
  } catch {
    // Private mode: the other tabs pick the change up on their next load.
  }
}

/**
 * Reads an account change written by another tab. Returns null for a sign-out and
 * undefined when the stored value is not one of ours, so the caller keeps its state.
 */
export function readSharedAccount(raw: string | null): AccountUser | null | undefined {
  if (!raw) return undefined;
  try {
    const data = JSON.parse(raw) as { user?: AccountUser | null };
    if (data.user === null) return null;
    const u = data.user;
    if (u && typeof u === 'object' && typeof u.id === 'string' && typeof u.name === 'string' && u.name) return u;
  } catch {
    // Not our value.
  }
  return undefined;
}

/**
 * Reads and strips the `?michi_auth=ok` or `?michi_auth_error=…` markers that
 * an OAuth return leaves in the address bar, keeping the path and any invite hash.
 */
export function takeAuthReturn(href: string): { result: 'ok' | 'error' | null; error: string | null } {
  try {
    const url = new URL(href);
    const ok = url.searchParams.get('michi_auth');
    const error = url.searchParams.get('michi_auth_error');
    if (ok === null && error === null) return { result: null, error: null };
    url.searchParams.delete('michi_auth');
    url.searchParams.delete('michi_auth_error');
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    if (ok === 'ok') return { result: 'ok', error: null };
    return { result: 'error', error: error ?? 'oauth_failed' };
  } catch {
    return { result: null, error: null };
  }
}
