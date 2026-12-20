import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { createRelayServer } from '../../relay/server.mjs';
import { ACCOUNT_SYNC_KEY, readSharedAccount, shareAccountChange, type AccountUser } from '../src/data/account.ts';

async function startRelay(auth: Record<string, unknown> = {}) {
  const server = createRelayServer({ auth });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { server, base: `http://127.0.0.1:${port}` };
}

const post = (base: string, path: string, body: unknown, cookie?: string) =>
  fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });

const patch = (base: string, path: string, body: unknown, cookie?: string) =>
  fetch(base + path, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });

const cookieOf = (res: Response) => (res.headers.get('set-cookie') || '').split(';')[0];

test('email and password accounts: create, me, rename, sign out, sign in', async () => {
  const { server, base } = await startRelay();
  try {
    const config = (await (await fetch(base + '/api/auth/config')).json()) as Record<string, unknown>;
    assert.deepEqual(config, { ok: true, local: true, google: false, facebook: false });

    // Bad input is refused with a message that can be shown as-is.
    const badMail = await post(base, '/api/auth/register', { name: 'Sam', email: 'not-an-email', password: 'longenough' });
    assert.equal(badMail.status, 400);
    assert.match(((await badMail.json()) as { error: string }).error, /valid email/i);
    const short = await post(base, '/api/auth/register', { name: 'Sam', email: 'sam@example.com', password: 'short' });
    assert.equal(short.status, 400);
    assert.match(((await short.json()) as { error: string }).error, /8 characters/i);
    const noName = await post(base, '/api/auth/register', { name: '   ', email: 'sam@example.com', password: 'longenough' });
    assert.equal(noName.status, 400);

    const created = await post(base, '/api/auth/register', { name: '  Sam  ', email: 'Sam@Example.com', password: 'longenough' });
    assert.equal(created.status, 201);
    const setCookie = created.headers.get('set-cookie') || '';
    assert.match(setCookie, /^michi_session=/);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);
    const cookie = cookieOf(created);
    const user = ((await created.json()) as { user: { id: string; name: string; email: string; provider: string } }).user;
    assert.equal(user.name, 'Sam');
    assert.equal(user.email, 'sam@example.com');
    assert.equal(user.provider, 'local');
    assert.match(user.id, /^u[a-f0-9]{12}$/);

    // The session cookie is the key to /me.
    const me = await fetch(base + '/api/auth/me', { headers: { Cookie: cookie } });
    assert.equal(me.status, 200);
    assert.equal(((await me.json()) as { user: { name: string } }).user.name, 'Sam');
    assert.equal((await fetch(base + '/api/auth/me')).status, 401);

    // The same email (any case) cannot register twice.
    const dup = await post(base, '/api/auth/register', { name: 'Other', email: 'SAM@example.com', password: 'longenough' });
    assert.equal(dup.status, 409);

    // Rename through the account.
    const renamed = await patch(base, '/api/auth/me', { name: 'Sam Rider' }, cookie);
    assert.equal(renamed.status, 200);
    assert.equal(((await renamed.json()) as { user: { name: string } }).user.name, 'Sam Rider');
    assert.equal((await patch(base, '/api/auth/me', { name: '' }, cookie)).status, 400);
    assert.equal((await patch(base, '/api/auth/me', { name: 'Nope' })).status, 401);

    // Wrong password vs right password.
    const wrong = await post(base, '/api/auth/login', { email: 'sam@example.com', password: 'wrongpassword' });
    assert.equal(wrong.status, 401);
    const login = await post(base, '/api/auth/login', { email: 'SAM@example.com', password: 'longenough' });
    assert.equal(login.status, 200);
    const cookie2 = cookieOf(login);
    assert.notEqual(cookie2, cookie, 'a new sign-in gets a new session token');
    assert.equal(((await (await fetch(base + '/api/auth/me', { headers: { Cookie: cookie2 } })).json()) as { user: { name: string } }).user.name, 'Sam Rider');

    // Signing out kills the session; the old cookie stops working.
    const out = await post(base, '/api/auth/logout', {}, cookie2);
    assert.equal(out.status, 200);
    assert.match(out.headers.get('set-cookie') || '', /Max-Age=0/);
    assert.equal((await fetch(base + '/api/auth/me', { headers: { Cookie: cookie2 } })).status, 401);
  } finally {
    server.close();
  }
});

test('accounts and sessions survive a relay restart when an accounts file is set', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'michi-accounts-'));
  const file = join(dir, 'accounts.json');
  try {
    const first = await startRelay({ file });
    const created = await post(first.base, '/api/auth/register', { name: 'Mat', email: 'mat@example.com', password: 'longenough' });
    assert.equal(created.status, 201);
    const cookie = cookieOf(created);
    await new Promise<void>((resolve) => first.server.close(() => resolve()));

    const second = await startRelay({ file });
    try {
      // The old session and the password both still work after a restart.
      const me = await fetch(second.base + '/api/auth/me', { headers: { Cookie: cookie } });
      assert.equal(me.status, 200);
      const login = await post(second.base, '/api/auth/login', { email: 'mat@example.com', password: 'longenough' });
      assert.equal(login.status, 200);
    } finally {
      second.server.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

function fakeProvider(calls: string[], info: Record<string, unknown>, tokenField = 'access_token') {
  return async (url: string | URL) => {
    const href = String(url);
    calls.push(href);
    const body = href.includes('userinfo') || href.includes('/me?') ? info : { [tokenField]: 'provider-token' };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
}

test('Google sign-in: start redirects to Google, the callback creates the account, bad state is refused', async () => {
  const calls: string[] = [];
  const fetchImpl = fakeProvider(calls, { sub: 'g-12345', email: 'Jo@Example.com', name: 'Jo Bloggs' });
  const { server, base } = await startRelay({
    publicUrl: 'https://michi.test',
    google: { clientId: 'google-id', clientSecret: 'google-secret' },
    fetchImpl,
  });
  try {
    const config = (await (await fetch(base + '/api/auth/config')).json()) as Record<string, unknown>;
    assert.equal(config.google, true);
    assert.equal(config.facebook, false);

    const next = encodeURIComponent('/#drive=WzIsIkdlZWxvbmci');
    const start = await fetch(`${base}/api/auth/oauth/google/start?next=${next}`, { redirect: 'manual' });
    assert.equal(start.status, 302);
    const authUrl = new URL(start.headers.get('location') || '');
    assert.equal(authUrl.origin, 'https://accounts.google.com');
    assert.equal(authUrl.searchParams.get('client_id'), 'google-id');
    assert.equal(authUrl.searchParams.get('redirect_uri'), 'https://michi.test/api/auth/oauth/google/callback');
    assert.equal(authUrl.searchParams.get('response_type'), 'code');
    assert.match(authUrl.searchParams.get('scope') || '', /email/);
    const state = authUrl.searchParams.get('state') || '';
    assert.ok(state.length > 20);

    // The provider is not called until the callback arrives with the code.
    assert.equal(calls.length, 0);
    const back = await fetch(`${base}/api/auth/oauth/google/callback?code=abc&state=${encodeURIComponent(state)}`, { redirect: 'manual' });
    assert.equal(back.status, 302);
    assert.equal(back.headers.get('location'), '/?michi_auth=ok#drive=WzIsIkdlZWxvbmci');
    assert.ok(calls.some((u) => u.startsWith('https://oauth2.googleapis.com/token')), 'code exchanged on the server');
    assert.ok(calls.some((u) => u.startsWith('https://openidconnect.googleapis.com/v1/userinfo')), 'profile fetched from Google');
    assert.ok(!calls.some((u) => u.includes('google-secret')), 'the client secret never appears in a URL');

    const cookie = cookieOf(back);
    const me = await fetch(base + '/api/auth/me', { headers: { Cookie: cookie } });
    assert.equal(me.status, 200);
    const user = ((await me.json()) as { user: { name: string; email: string; provider: string } }).user;
    assert.equal(user.name, 'Jo Bloggs');
    assert.equal(user.email, 'jo@example.com');
    assert.equal(user.provider, 'google');

    // A state is single use, and a made-up state is refused.
    const replay = await fetch(`${base}/api/auth/oauth/google/callback?code=abc&state=${encodeURIComponent(state)}`, { redirect: 'manual' });
    assert.equal(replay.status, 302);
    assert.match(replay.headers.get('location') || '', /michi_auth_error=oauth_state/);
    const forged = await fetch(`${base}/api/auth/oauth/google/callback?code=abc&state=madeup`, { redirect: 'manual' });
    assert.match(forged.headers.get('location') || '', /michi_auth_error=oauth_state/);

    // Signing in again with the same Google id reuses the same account.
    const start2 = await fetch(`${base}/api/auth/oauth/google/start`, { redirect: 'manual' });
    const state2 = new URL(start2.headers.get('location') || '').searchParams.get('state') || '';
    const back2 = await fetch(`${base}/api/auth/oauth/google/callback?code=def&state=${encodeURIComponent(state2)}`, { redirect: 'manual' });
    const me2 = ((await (await fetch(base + '/api/auth/me', { headers: { Cookie: cookieOf(back2) } })).json()) as { user: { id: string } }).user;
    assert.equal(me2.id, user.id, 'no duplicate account for the same provider identity');

    // A password sign-up cannot claim an email that already belongs to an account.
    const clash = await post(base, '/api/auth/register', { name: 'Jo Local', email: 'jo@example.com', password: 'longenough' });
    assert.equal(clash.status, 409);
  } finally {
    server.close();
  }
});

test('a Google sign-in with the email of an email account links to it instead of duplicating it', async () => {
  const { server, base } = await startRelay({
    google: { clientId: 'google-id', clientSecret: 'google-secret' },
    fetchImpl: fakeProvider([], { sub: 'g-99', email: 'link@example.com', name: 'Link From Google' }),
  });
  try {
    const created = await post(base, '/api/auth/register', { name: 'Link Local', email: 'link@example.com', password: 'longenough' });
    assert.equal(created.status, 201);
    const localId = ((await created.json()) as { user: { id: string } }).user.id;

    const start = await fetch(`${base}/api/auth/oauth/google/start`, { redirect: 'manual' });
    const state = new URL(start.headers.get('location') || '').searchParams.get('state') || '';
    const back = await fetch(`${base}/api/auth/oauth/google/callback?code=abc&state=${encodeURIComponent(state)}`, { redirect: 'manual' });
    const me = ((await (await fetch(base + '/api/auth/me', { headers: { Cookie: cookieOf(back) } })).json()) as { user: { id: string; name: string; provider: string } }).user;
    assert.equal(me.id, localId, 'same account, now linked to Google');
    assert.equal(me.name, 'Link Local', 'the existing account name is kept');
    assert.equal(me.provider, 'local');
    // Email + password sign-in still works for the linked account.
    const login = await post(base, '/api/auth/login', { email: 'link@example.com', password: 'longenough' });
    assert.equal(login.status, 200);
  } finally {
    server.close();
  }
});

test('the post-sign-in destination cannot leave the site, and a cancelled sign-in says so', async () => {
  const { server, base } = await startRelay({
    google: { clientId: 'id', clientSecret: 'secret' },
    fetchImpl: fakeProvider([], { sub: 'g-1', email: 'a@example.com', name: 'A' }),
  });
  try {
    const start = await fetch(`${base}/api/auth/oauth/google/start?next=${encodeURIComponent('//evil.example/phish')}`, { redirect: 'manual' });
    const authUrl = new URL(start.headers.get('location') || '');
    assert.equal(authUrl.origin, 'https://accounts.google.com');
    const state = authUrl.searchParams.get('state') || '';
    // Cancelled at the provider: back to "/" with a clear error, not to evil.example.
    const cancelled = await fetch(`${base}/api/auth/oauth/google/callback?error=access_denied&state=${encodeURIComponent(state)}`, { redirect: 'manual' });
    assert.equal(cancelled.headers.get('location'), '/?michi_auth_error=oauth_denied');
  } finally {
    server.close();
  }
});

test('Facebook sign-in signs in when configured; unconfigured providers bounce back with a clear error', async () => {
  const { server, base } = await startRelay();
  try {
    for (const provider of ['google', 'facebook']) {
      const start = await fetch(`${base}/api/auth/oauth/${provider}/start?next=${encodeURIComponent('/#drive=x')}`, { redirect: 'manual' });
      assert.equal(start.status, 302);
      assert.equal(start.headers.get('location'), `/?michi_auth_error=${provider}_not_configured#drive=x`);
    }
    assert.equal((await fetch(base + '/api/auth/oauth/twitter/start', { redirect: 'manual' })).status, 404);
  } finally {
    server.close();
  }

  const calls: string[] = [];
  const fb = await startRelay({
    publicUrl: 'https://michi.test',
    facebook: { clientId: 'fb-id', clientSecret: 'fb-secret' },
    fetchImpl: fakeProvider(calls, { id: 'fb-777', name: 'Lee' }, 'access_token'),
  });
  try {
    const start = await fetch(`${fb.base}/api/auth/oauth/facebook/start`, { redirect: 'manual' });
    const authUrl = new URL(start.headers.get('location') || '');
    assert.equal(authUrl.origin, 'https://www.facebook.com');
    assert.equal(authUrl.searchParams.get('client_id'), 'fb-id');
    const state = authUrl.searchParams.get('state') || '';
    const back = await fetch(`${fb.base}/api/auth/oauth/facebook/callback?code=xyz&state=${encodeURIComponent(state)}`, { redirect: 'manual' });
    assert.equal(back.headers.get('location'), '/?michi_auth=ok');
    assert.ok(calls.some((u) => u.startsWith('https://graph.facebook.com/v19.0/oauth/access_token')), 'code exchanged on the server');
    assert.ok(calls.some((u) => u.includes('graph.facebook.com/v19.0/me')), 'profile fetched from Facebook');
    const me = await fetch(fb.base + '/api/auth/me', { headers: { Cookie: cookieOf(back) } });
    const user = ((await me.json()) as { user: { name: string; email: string | null; provider: string } }).user;
    assert.equal(user.name, 'Lee');
    assert.equal(user.email, null, 'Facebook may not return an email');
    assert.equal(user.provider, 'facebook');
    // No email means the account cannot be signed into with email + password.
    const guess = await post(fb.base, '/api/auth/login', { email: 'lee@example.com', password: 'anything123' });
    assert.equal(guess.status, 401);
  } finally {
    fb.server.close();
  }
});

test('the account shared between tabs is written and read back safely', () => {
  const user: AccountUser = { id: 'u1', name: 'Sam', email: 'sam@example.com', provider: 'local' };
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    },
  });
  try {
    shareAccountChange(user);
    assert.deepEqual(readSharedAccount(store.get(ACCOUNT_SYNC_KEY) ?? null), user);
    shareAccountChange(null);
    assert.equal(readSharedAccount(store.get(ACCOUNT_SYNC_KEY) ?? null), null, 'a sign-out is a real value');
    assert.equal(readSharedAccount(null), undefined, 'no value: keep the current account');
    assert.equal(readSharedAccount('{not json'), undefined, 'garbage: keep the current account');
    assert.equal(readSharedAccount(JSON.stringify({ user: { id: 'u1' } })), undefined, 'incomplete user: keep the current account');
    assert.equal(readSharedAccount(JSON.stringify({ other: 1 })), undefined, 'someone else\'s key: keep the current account');
  } finally {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});
