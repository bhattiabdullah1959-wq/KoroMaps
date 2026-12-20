/**
 * Optional account calls. Accounts live on the self-hosted relay: email and
 * password work out of the box, and Google/Facebook sign-in work only when the
 * relay owner has set those keys. The session is an HttpOnly cookie, so the
 * browser never keeps a password or token where scripts can read it.
 */
export type AccountProvider = 'local' | 'google' | 'facebook';
export type AccountUser = { id: string; name: string; email: string | null; provider: AccountProvider };
export type AuthConfig = { local: boolean; google: boolean; facebook: boolean };

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: string };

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

async function request<T>(path: string, init?: { method?: string; body?: unknown }): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      method: init?.method ?? 'GET',
      credentials: 'same-origin',
      headers: init?.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (res.ok) return { ok: true, data };
    return { ok: false, error: typeof data?.error === 'string' ? data.error : 'Something went wrong. Try again.' };
  } catch {
    return { ok: false, error: 'Cannot reach the Michi relay. Check the connection and try again.' };
  }
}

export async function fetchAuthConfig(): Promise<AuthConfig> {
  const res = await request<{ google?: boolean; facebook?: boolean }>('/api/auth/config');
  if (!res.ok) return { local: true, google: false, facebook: false };
  return { local: true, google: !!res.data.google, facebook: !!res.data.facebook };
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

export function oauthStartUrl(provider: 'google' | 'facebook', next: string): string {
  return `/api/auth/oauth/${provider}/start?next=${encodeURIComponent(next)}`;
}

/** Local key that tells other open tabs to read the account again after an account change. */
export const ACCOUNT_SYNC_KEY = 'michi-account-sync';

/** Tells other open tabs of this browser that the account was signed in, signed out or renamed. */
export function announceAccountChange(): void {
  try {
    localStorage.setItem(ACCOUNT_SYNC_KEY, String(Date.now()));
  } catch {
    // Private mode: other tabs pick the change up on their next load.
  }
}

/**
 * Reads the account again for another tab. `ok` is false only when the relay cannot be
 * reached, so a network drop never signs the person out.
 */
export async function checkMe(): Promise<{ ok: true; user: AccountUser | null } | { ok: false }> {
  const res = await request<{ user: AccountUser }>('/api/auth/me');
  if (res.ok) return { ok: true, user: res.data.user };
  if (res.error === 'not signed in') return { ok: true, user: null };
  return { ok: false };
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
