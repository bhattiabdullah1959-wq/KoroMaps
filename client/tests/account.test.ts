import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { createRelayServer } from '../../relay/server.mjs';
import {
  ACCOUNT_SYNC_KEY, confirmEmailVerification, deleteAccount, fetchAccountSync, isRetryableStatus, pushAccountSync, readSharedAccount,
  requestEmailVerification, requestPasswordReset, resetPassword, shareAccountChange, type AccountUser,
} from '../src/data/account.ts';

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

const put = (base: string, path: string, body: unknown, cookie?: string) =>
  fetch(base + path, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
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

test('the garage and saved places sync per account and survive a relay restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'michi-sync-'));
  const file = join(dir, 'accounts.json');
  const car = {
    id: 'car-1', year: 2021, make: 'Test', model: 'Big', variant: '',
    fuel: 'U91', l100: 8, hybrid: false, tankL: 60, nickname: 'Daily',
  };
  const home = {
    id: 'address-144.96,-37.81,12', name: '12 Collins Street', kind: 'address',
    lng: 144.96, lat: -37.81, klass: 'Melbourne 3000', distance: 1234,
  };
  const work = {
    id: 'town-2143', name: 'Geelong', kind: 'town',
    lng: 144.34, lat: -38.14, klass: 'city',
  };
  const first = await startRelay({ file });
  let firstClosed = false;
  try {
    // Signed out: no reading or writing an account sync.
    assert.equal((await fetch(first.base + '/api/auth/sync')).status, 401);
    assert.equal((await put(first.base, '/api/auth/sync', { garage: { cars: [car], activeId: 'car-1' } })).status, 401);

    const createdA = await post(first.base, '/api/auth/register', { name: 'Sam', email: 'sync-a@example.com', password: 'longenough' });
    const cookieA = cookieOf(createdA);
    const createdB = await post(first.base, '/api/auth/register', { name: 'Other', email: 'sync-b@example.com', password: 'longenough' });
    const cookieB = cookieOf(createdB);

    const empty = await (await fetch(first.base + '/api/auth/sync', { headers: { Cookie: cookieA } })).json() as { sync: { garage: unknown; places: unknown } };
    assert.deepEqual(empty.sync, { garage: null, places: null });

    // Save the garage, then Home and Work in a second request: the first section stays.
    const savedGarage = await put(first.base, '/api/auth/sync', { garage: { cars: [car], activeId: 'car-1' } }, cookieA);
    assert.equal(savedGarage.status, 200);
    assert.deepEqual(((await savedGarage.json()) as { sync: { garage: unknown; places: unknown } }).sync.garage, { cars: [car], activeId: 'car-1' });
    const savedPlaces = await put(first.base, '/api/auth/sync', { places: { home, work } }, cookieA);
    assert.equal(savedPlaces.status, 200);
    const afterPlaces = ((await savedPlaces.json()) as { sync: { garage: unknown; places: unknown } }).sync;
    assert.deepEqual(afterPlaces.garage, { cars: [car], activeId: 'car-1' });
    assert.deepEqual(afterPlaces.places, { home, work });

    // Another account has its own empty copy.
    const other = await (await fetch(first.base + '/api/auth/sync', { headers: { Cookie: cookieB } })).json() as { sync: unknown };
    assert.deepEqual(other.sync, { garage: null, places: null });

    // Malformed sections are refused whole and leave the stored copy alone.
    const tooMany = Array.from({ length: 51 }, (_, i) => ({ ...car, id: `car-${i}` }));
    const badBodies = [
      {},
      { garage: null },
      { places: null },
      { garage: { cars: 'many', activeId: null } },
      { garage: { cars: [{ ...car, tankL: 0 }], activeId: 'car-1' } },
      { garage: { cars: [{ ...car, l100: -1 }], activeId: 'car-1' } },
      { garage: { cars: [{ ...car, id: '' }], activeId: 'car-1' } },
      { garage: { cars: [{ ...car, year: 'soon' }], activeId: 'car-1' } },
      { garage: { cars: [{ ...car, custom: 'yes' }], activeId: 'car-1' } },
      { garage: { cars: [{ ...car, officialL100: 0 }], activeId: 'car-1' } },
      { garage: { cars: [{ ...car, officialL100: 'many' }], activeId: 'car-1' } },
      { garage: { cars: [{ ...car }, { ...car }], activeId: 'car-1' } },
      { garage: { cars: tooMany, activeId: 'car-0' } },
      { places: { home: { ...home, kind: 'moon' }, work: null } },
      { places: { home: { ...home, lat: -200 }, work: null } },
      { places: { home: { ...home, name: '' }, work: null } },
      { places: { home, work: { ...work, lng: 'east' } } },
      { garage: { cars: [car], activeId: 42 } },
      { places: { home } },
      { garage: { cars: [car], activeId: 'car-1' }, places: { home: null, work: { ...work, kind: 'lake' } } },
    ];
    for (const body of badBodies) {
      const res = await put(first.base, '/api/auth/sync', body, cookieA);
      assert.equal(res.status, 400, `refused ${JSON.stringify(body).slice(0, 80)}`);
    }
    const stillThere = ((await (await fetch(first.base + '/api/auth/sync', { headers: { Cookie: cookieA } })).json()) as { sync: { garage: unknown; places: unknown } }).sync;
    assert.deepEqual(stillThere.garage, { cars: [car], activeId: 'car-1' });
    assert.deepEqual(stillThere.places, { home, work });

    // A car the driver added and a catalogue car with an edited figure sync with their flags.
    const ownCar = {
      id: 'own-1', year: 2005, make: 'Porsche', model: 'Boxster', variant: 'S 2.7',
      fuel: 'P95', l100: 9.8, hybrid: false, tankL: 55, custom: true, nickname: 'Boxster',
    };
    const editedCar = { ...car, id: 'car-2', l100: 9.5, officialL100: 8 };
    const ownSaved = await put(first.base, '/api/auth/sync', { garage: { cars: [car, ownCar, editedCar], activeId: 'car-1' } }, cookieA);
    assert.equal(ownSaved.status, 200);
    const ownSync = ((await ownSaved.json()) as { sync: { garage: unknown } }).sync;
    assert.deepEqual(ownSync.garage, { cars: [car, ownCar, editedCar], activeId: 'car-1' });

    // Clearing the garage sends an empty garage; Home and Work stay.
    const cleared = await put(first.base, '/api/auth/sync', { garage: { cars: [], activeId: null } }, cookieA);
    assert.equal(cleared.status, 200);
    const afterClear = ((await cleared.json()) as { sync: { garage: unknown; places: unknown } }).sync;
    assert.deepEqual(afterClear.garage, { cars: [], activeId: null });
    assert.deepEqual(afterClear.places, { home, work });

    // Signing out ends access to the sync; the stored copy stays with the account.
    await post(first.base, '/api/auth/logout', {}, cookieA);
    assert.equal((await fetch(first.base + '/api/auth/sync', { headers: { Cookie: cookieA } })).status, 401);

    await new Promise<void>((resolve) => first.server.close(() => { firstClosed = true; resolve(); }));
    const second = await startRelay({ file });
    try {
      const login = await post(second.base, '/api/auth/login', { email: 'sync-a@example.com', password: 'longenough' });
      assert.equal(login.status, 200);
      const persistedBody = (await (await fetch(second.base + '/api/auth/sync', { headers: { Cookie: cookieOf(login) } })).json()) as { sync: { garage: unknown; places: unknown }; rev: number };
      assert.deepEqual(persistedBody.sync.garage, { cars: [], activeId: null });
      assert.deepEqual(persistedBody.sync.places, { home, work });
      assert.equal(persistedBody.rev, 4, 'the revision survives a relay restart');
    } finally {
      second.server.close();
    }
  } finally {
    if (!firstClosed) first.server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('only temporary sync failures may retry; rejected sessions and bad replies do not', async () => {
  for (const status of [408, 425, 429, 500, 502, 503]) {
    assert.equal(isRetryableStatus(status), true, `status ${status} may retry`);
  }
  for (const status of [400, 401, 403, 404, 405, 409, 413, 422]) {
    assert.equal(isRetryableStatus(status), false, `status ${status} must not retry`);
  }
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () => new Response(JSON.stringify({ error: 'not signed in' }), {
      status: 401, headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;
    const expired = await fetchAccountSync();
    assert.equal(expired.ok, false);
    if (!expired.ok) {
      assert.equal(expired.status, 401);
      assert.equal(expired.retryable, false);
    }

    globalThis.fetch = (async () => new Response(JSON.stringify({ error: 'down' }), {
      status: 503, headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;
    const down = await fetchAccountSync();
    assert.equal(down.ok, false);
    if (!down.ok) {
      assert.equal(down.status, 503);
      assert.equal(down.retryable, true);
    }

    globalThis.fetch = (async () => { throw new TypeError('offline'); }) as typeof fetch;
    const offline = await fetchAccountSync();
    assert.equal(offline.ok, false);
    if (!offline.ok) {
      assert.equal(offline.status, undefined);
      assert.equal(offline.retryable, true);
    }

    // A 200 reply without the expected sync object is a protocol error, not a reason to loop.
    globalThis.fetch = (async () => new Response('not json', { status: 200 })) as typeof fetch;
    const odd = await fetchAccountSync();
    assert.equal(odd.ok, false);
    if (!odd.ok) assert.equal(odd.retryable, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('a sync write with an old revision is refused and leaves the newer copy alone', async () => {
  const { server, base } = await startRelay();
  try {
    const created = await post(base, '/api/auth/register', { name: 'Rev', email: 'rev@example.com', password: 'longenough' });
    const cookie = cookieOf(created);
    const first = (await (await fetch(base + '/api/auth/sync', { headers: { Cookie: cookie } })).json()) as { sync: unknown; rev: number };
    assert.deepEqual(first.sync, { garage: null, places: null });
    assert.equal(first.rev, 0);

    const baseCar = { id: 'car-a', year: 2021, make: 'Test', model: 'Car', variant: '', fuel: 'U91', l100: 8, hybrid: false, tankL: 50 };
    const remoteCar = { ...baseCar, id: 'car-b', tankL: 60 };
    const saved = await put(base, '/api/auth/sync', { garage: { cars: [baseCar], activeId: 'car-a' }, rev: 0 }, cookie);
    assert.equal(saved.status, 200);
    assert.equal(((await saved.json()) as { rev: number }).rev, 1);
    const moved = await put(base, '/api/auth/sync', { garage: { cars: [baseCar, remoteCar], activeId: 'car-a' }, rev: 1 }, cookie);
    assert.equal(moved.status, 200);
    assert.equal(((await moved.json()) as { rev: number }).rev, 2);

    // A browser still at revision 1 sends its stale garage: refused, copy kept.
    const stale = await put(base, '/api/auth/sync', { garage: { cars: [], activeId: null }, rev: 1 }, cookie);
    assert.equal(stale.status, 409);
    const staleBody = (await stale.json()) as { error: string; rev: number };
    assert.equal(staleBody.rev, 2);
    assert.match(staleBody.error, /another device/i);
    const now = (await (await fetch(base + '/api/auth/sync', { headers: { Cookie: cookie } })).json()) as { rev: number; sync: { garage: { cars: { id: string }[] } } };
    assert.equal(now.rev, 2);
    assert.deepEqual(now.sync.garage.cars.map((c) => c.id), ['car-a', 'car-b']);

    // A write without a revision (older client) is still accepted and moves the revision on.
    const legacy = await put(base, '/api/auth/sync', { garage: { cars: [baseCar, remoteCar], activeId: 'car-b' } }, cookie);
    assert.equal(legacy.status, 200);
    assert.equal(((await legacy.json()) as { rev: number }).rev, 3);
    const staleAgain = await put(base, '/api/auth/sync', { garage: { cars: [], activeId: null }, rev: 2 }, cookie);
    assert.equal(staleAgain.status, 409);

    // Malformed revisions are refused as bad input, not as a conflict.
    for (const rev of [-1, 1.5, '2', null, true]) {
      const bad = await put(base, '/api/auth/sync', { garage: { cars: [], activeId: null }, rev }, cookie);
      assert.equal(bad.status, 400, `bad rev ${JSON.stringify(rev)}`);
    }
    const afterBad = (await (await fetch(base + '/api/auth/sync', { headers: { Cookie: cookie } })).json()) as { rev: number };
    assert.equal(afterBad.rev, 3);
  } finally {
    server.close();
  }
});

test('account sync requests pass the copy revision and read it back', async () => {
  const originalFetch = globalThis.fetch;
  const calls: { url: string; body?: string }[] = [];
  const reply = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  try {
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), body: typeof init?.body === 'string' ? init.body : undefined });
      return reply({ ok: true, sync: { garage: null, places: null }, rev: 4 });
    }) as typeof fetch;
    const got = await fetchAccountSync();
    assert.equal(got.ok, true);
    if (got.ok) assert.equal(got.rev, 4);
    const pushed = await pushAccountSync({ places: { home: null, work: null } }, 4);
    assert.equal(pushed.ok, true);
    if (pushed.ok) assert.equal(pushed.rev, 4);
    assert.deepEqual(JSON.parse(calls[1].body ?? '{}'), { places: { home: null, work: null }, rev: 4 });
    await pushAccountSync({ places: { home: null, work: null } });
    assert.deepEqual(JSON.parse(calls[2].body ?? '{}'), { places: { home: null, work: null } });

    // An older relay without a revision, or a bad value, leaves rev undefined.
    globalThis.fetch = (async () => reply({ ok: true, sync: { garage: null, places: null } })) as typeof fetch;
    const old = await fetchAccountSync();
    if (old.ok) assert.equal(old.rev, undefined);
    globalThis.fetch = (async () => reply({ ok: true, sync: { garage: null, places: null }, rev: 'x' })) as typeof fetch;
    const odd = await fetchAccountSync();
    if (odd.ok) assert.equal(odd.rev, undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('forms that check the email address show their own message, not the browser one', () => {
  for (const file of ['AccountSheet.tsx', 'InviteSheet.tsx']) {
    const source = readFileSync(new URL(`../src/screens/${file}`, import.meta.url), 'utf8');
    const forms = source.split('<form').slice(1).filter((chunk) => chunk.slice(0, chunk.indexOf('</form>')).includes('type="email"'));
    assert.ok(forms.length > 0, `${file} has a form with an email field`);
    for (const form of forms) {
      assert.match(form.slice(0, form.indexOf('>') + 1), /\bnoValidate\b/, `${file}: the email form turns off the browser's own validation`);
    }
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

type Mail = { to: string; subject: string; text: string };

function codeOf(text: string): string {
  const match = text.match(/\b(\d{6})\b/);
  assert.ok(match, 'the mail carries a 6-digit code');
  return match[1];
}

const wrongCode = (code: string) => (code === '000000' ? '111111' : '000000');

test('email verification: a mailed 6-digit code marks the email verified once', async () => {
  const sent: Mail[] = [];
  const clock = Date.parse('2026-12-23T00:00:00Z');
  const { server, base } = await startRelay({ mail: async (message: Mail) => { sent.push(message); }, now: () => clock });
  try {
    const created = await post(base, '/api/auth/register', { name: 'Vera', email: 'vera@example.com', password: 'longenough' });
    const cookie = cookieOf(created);
    const user = ((await created.json()) as { user: { emailVerified: boolean } }).user;
    assert.equal(user.emailVerified, false, 'a new email+password account is not verified yet');

    assert.equal((await post(base, '/api/auth/verify/request', {})).status, 401, 'signed out cannot ask for a code');
    const asked = await post(base, '/api/auth/verify/request', {}, cookie);
    assert.equal(asked.status, 200);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'vera@example.com');
    assert.match(sent[0].subject, /verification/i);
    const code = codeOf(sent[0].text);

    // Asking again within a minute does not mail a second code.
    const again = await post(base, '/api/auth/verify/request', {}, cookie);
    assert.equal(again.status, 200);
    assert.equal(sent.length, 1, 'a resend within the cooldown sends nothing');

    // A wrong code is refused and does not verify the email.
    const wrong = await post(base, '/api/auth/verify/confirm', { code: wrongCode(code) }, cookie);
    assert.equal(wrong.status, 400);
    assert.match(((await wrong.json()) as { error: string }).error, /not right/i);
    const before = ((await (await fetch(base + '/api/auth/me', { headers: { Cookie: cookie } })).json()) as { user: { emailVerified: boolean } }).user;
    assert.equal(before.emailVerified, false);

    const good = await post(base, '/api/auth/verify/confirm', { code }, cookie);
    assert.equal(good.status, 200);
    assert.equal(((await good.json()) as { user: { emailVerified: boolean } }).user.emailVerified, true);
    // The code is single use, and a verified account gets no more mail.
    assert.equal((await post(base, '/api/auth/verify/confirm', { code }, cookie)).status, 400);
    const done = await post(base, '/api/auth/verify/request', {}, cookie);
    assert.equal(done.status, 200);
    assert.equal(((await done.json()) as { verified: boolean }).verified, true);
    assert.equal(sent.length, 1);
  } finally {
    server.close();
  }
});

test('email verification: a code expires after ten minutes and dies after five wrong tries', async () => {
  const sent: Mail[] = [];
  let clock = Date.parse('2026-12-23T00:00:00Z');
  const { server, base } = await startRelay({ mail: async (message: Mail) => { sent.push(message); }, now: () => clock });
  try {
    const cookie = cookieOf(await post(base, '/api/auth/register', { name: 'Exp', email: 'exp@example.com', password: 'longenough' }));
    await post(base, '/api/auth/verify/request', {}, cookie);
    const code1 = codeOf(sent[0].text);
    clock += 11 * 60_000;
    const late = await post(base, '/api/auth/verify/confirm', { code: code1 }, cookie);
    assert.equal(late.status, 400);
    assert.match(((await late.json()) as { error: string }).error, /expired/i);

    // A fresh code after the cooldown; five wrong tries kill it.
    assert.equal((await post(base, '/api/auth/verify/request', {}, cookie)).status, 200);
    assert.equal(sent.length, 2);
    const code2 = codeOf(sent[1].text);
    const wrong = wrongCode(code2);
    for (let i = 0; i < 4; i += 1) {
      assert.equal((await post(base, '/api/auth/verify/confirm', { code: wrong }, cookie)).status, 400);
    }
    const fifth = await post(base, '/api/auth/verify/confirm', { code: wrong }, cookie);
    assert.equal(fifth.status, 400);
    assert.match(((await fifth.json()) as { error: string }).error, /too many/i);
    assert.equal((await post(base, '/api/auth/verify/confirm', { code: code2 }, cookie)).status, 400, 'the right code no longer works once the tries are gone');
  } finally {
    server.close();
  }
});

test('password reset: same reply for any email, the mailed code sets a new password and signs every device out', async () => {
  const sent: Mail[] = [];
  let clock = Date.parse('2026-12-23T00:00:00Z');
  const { server, base } = await startRelay({ mail: async (message: Mail) => { sent.push(message); }, now: () => clock });
  try {
    const created = await post(base, '/api/auth/register', { name: 'Paul', email: 'paul@example.com', password: 'longenough' });
    const phone = cookieOf(created);
    const laptop = cookieOf(await post(base, '/api/auth/login', { email: 'paul@example.com', password: 'longenough' }));

    // An unknown address gets the same reply and no mail.
    const unknown = await post(base, '/api/auth/password/forgot', { email: 'nobody@example.com' });
    assert.equal(unknown.status, 200);
    const unknownBody = (await unknown.json()) as { ok: boolean; message: string };
    assert.equal(unknownBody.ok, true);
    assert.equal(sent.length, 0);
    assert.equal((await post(base, '/api/auth/password/forgot', { email: 'not-an-email' })).status, 400);

    const known = await post(base, '/api/auth/password/forgot', { email: 'Paul@Example.com' });
    assert.equal(known.status, 200);
    assert.deepEqual(await known.json(), unknownBody, 'the reply does not reveal whether the address has an account');
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'paul@example.com');
    assert.match(sent[0].subject, /reset/i);
    const code = codeOf(sent[0].text);

    // Cooldown: a second ask within a minute sends nothing.
    assert.equal((await post(base, '/api/auth/password/forgot', { email: 'paul@example.com' })).status, 200);
    assert.equal(sent.length, 1);

    const badCode = await post(base, '/api/auth/password/reset', { email: 'paul@example.com', code: wrongCode(code), password: 'newpassword1' });
    assert.equal(badCode.status, 400);
    assert.match(((await badCode.json()) as { error: string }).error, /do not match/i);
    const short = await post(base, '/api/auth/password/reset', { email: 'paul@example.com', code, password: 'short' });
    assert.equal(short.status, 400);
    assert.match(((await short.json()) as { error: string }).error, /8 characters/i);
    // None of the failures changed the password or ended a session.
    assert.equal((await fetch(base + '/api/auth/me', { headers: { Cookie: phone } })).status, 200);

    const reset = await post(base, '/api/auth/password/reset', { email: 'paul@example.com', code, password: 'newpassword1' });
    assert.equal(reset.status, 200);
    assert.equal(((await reset.json()) as { ok: boolean }).ok, true);

    // Both old sessions are gone, and so is the old password.
    assert.equal((await fetch(base + '/api/auth/me', { headers: { Cookie: phone } })).status, 401);
    assert.equal((await fetch(base + '/api/auth/me', { headers: { Cookie: laptop } })).status, 401);
    assert.equal((await post(base, '/api/auth/login', { email: 'paul@example.com', password: 'longenough' })).status, 401);
    const back = await post(base, '/api/auth/login', { email: 'paul@example.com', password: 'newpassword1' });
    assert.equal(back.status, 200);
    const user = ((await back.json()) as { user: { emailVerified: boolean } }).user;
    assert.equal(user.emailVerified, true, 'reading the emailed code proves the address');
    // The code is single use.
    assert.equal((await post(base, '/api/auth/password/reset', { email: 'paul@example.com', code, password: 'anotherpass1' })).status, 400);

    // A reset code expires after 15 minutes.
    clock += 2 * 60_000;
    await post(base, '/api/auth/password/forgot', { email: 'paul@example.com' });
    assert.equal(sent.length, 2);
    const code2 = codeOf(sent[1].text);
    clock += 16 * 60_000;
    const late = await post(base, '/api/auth/password/reset', { email: 'paul@example.com', code: code2, password: 'thirdpassword' });
    assert.equal(late.status, 400);
    assert.match(((await late.json()) as { error: string }).error, /expired/i);
  } finally {
    server.close();
  }
});

test('deleting an account removes it, its sessions, garage, places, friends and push subscriptions', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'michi-delete-'));
  const files = {
    accounts: join(dir, 'accounts.json'),
    friends: join(dir, 'friends.json'),
    push: join(dir, 'push.json'),
    vapid: join(dir, 'vapid.json'),
  };
  const server = createRelayServer({
    auth: { file: files.accounts },
    friends: { file: files.friends },
    push: { file: files.push, vapidFile: files.vapid },
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;
  try {
    // Alice and Bob are friends; Alice has a garage, a second session and push notifications on.
    const createdA = await post(base, '/api/auth/register', { name: 'Alice', email: 'alice@example.com', password: 'longenough' });
    assert.equal(createdA.status, 201);
    const cookieA = cookieOf(createdA);
    const alice = ((await createdA.json()) as { user: { id: string } }).user;
    const createdB = await post(base, '/api/auth/register', { name: 'Bob', email: 'bob@example.com', password: 'longenough' });
    assert.equal(createdB.status, 201);
    const cookieB = cookieOf(createdB);
    const friendsA = (await (await fetch(base + '/api/friends', { headers: { Cookie: cookieA } })).json()) as { code: string };
    const friendsB = (await (await fetch(base + '/api/friends', { headers: { Cookie: cookieB } })).json()) as { code: string };
    assert.equal((await post(base, '/api/friends/request', { code: friendsB.code }, cookieA)).status, 200);
    const bobView = (await (await fetch(base + '/api/friends', { headers: { Cookie: cookieB } })).json()) as { incoming: { id: string }[] };
    assert.equal(bobView.incoming.length, 1);
    assert.equal((await post(base, '/api/friends/accept', { id: bobView.incoming[0].id }, cookieB)).status, 200);

    const car = {
      id: 'car-1', year: 2021, make: 'Test', model: 'Big', variant: '',
      fuel: 'U91', l100: 8, hybrid: false, tankL: 60, nickname: 'Daily',
    };
    assert.equal((await put(base, '/api/auth/sync', { garage: { cars: [car], activeId: 'car-1' } }, cookieA)).status, 200);

    const receiver = crypto.createECDH('prime256v1');
    receiver.generateKeys();
    const subscription = {
      endpoint: 'https://push.example/send/alice',
      keys: { p256dh: receiver.getPublicKey().toString('base64url'), auth: crypto.randomBytes(16).toString('base64url') },
    };
    assert.equal((await post(base, '/api/push/subscribe', subscription, cookieA)).status, 200);
    const loginA = await post(base, '/api/auth/login', { email: 'alice@example.com', password: 'longenough' });
    assert.equal(loginA.status, 200);
    const cookieA2 = cookieOf(loginA);

    // Signed out there is nothing to delete.
    assert.equal((await fetch(base + '/api/auth/me', { method: 'DELETE' })).status, 401);

    const removed = await fetch(base + '/api/auth/me', { method: 'DELETE', headers: { Cookie: cookieA } });
    assert.equal(removed.status, 200);
    assert.match(removed.headers.get('set-cookie') || '', /Max-Age=0/);

    // Every session is dead, the sign-in stops working and the account copy is gone.
    assert.equal((await fetch(base + '/api/auth/me', { headers: { Cookie: cookieA } })).status, 401);
    assert.equal((await fetch(base + '/api/auth/me', { headers: { Cookie: cookieA2 } })).status, 401);
    assert.equal((await fetch(base + '/api/auth/sync', { headers: { Cookie: cookieA } })).status, 401);
    assert.equal((await post(base, '/api/auth/login', { email: 'alice@example.com', password: 'longenough' })).status, 401);

    // Bob no longer has Alice as a friend, and no file keeps anything for her.
    const bobViewAfter = (await (await fetch(base + '/api/friends', { headers: { Cookie: cookieB } })).json()) as { friends: unknown[] };
    assert.deepEqual(bobViewAfter.friends, []);
    const accountsFile = readFileSync(files.accounts, 'utf8');
    const friendsFile = readFileSync(files.friends, 'utf8');
    const pushFile = readFileSync(files.push, 'utf8');
    assert.equal(accountsFile.includes(alice.id), false);
    assert.equal(accountsFile.includes('alice@example.com'), false);
    assert.equal(friendsFile.includes(alice.id), false);
    assert.equal(friendsFile.includes(friendsA.code), false);
    assert.equal(pushFile.includes(subscription.endpoint), false);

    // The same address can register again; it gets a new account.
    const again = await post(base, '/api/auth/register', { name: 'Alice Again', email: 'alice@example.com', password: 'longenough' });
    assert.equal(again.status, 201);
    const fresh = ((await again.json()) as { user: { id: string } }).user;
    assert.notEqual(fresh.id, alice.id);
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('account client wrappers call the verification and reset endpoints', async () => {
  const originalFetch = globalThis.fetch;
  const calls: { url: string; method: string; body: unknown }[] = [];
  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined });
      return new Response(JSON.stringify({
        ok: true, message: 'done',
        user: { id: 'u1', name: 'Sam', email: 'sam@example.com', provider: 'local', emailVerified: true },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof fetch;
    const asked = await requestEmailVerification();
    assert.equal(asked.ok, true);
    const confirmed = await confirmEmailVerification('123456');
    if (confirmed.ok) assert.equal(confirmed.data.user.emailVerified, true);
    assert.equal((await requestPasswordReset('sam@example.com')).ok, true);
    assert.equal((await resetPassword({ email: 'sam@example.com', code: '123456', password: 'newpassword1' })).ok, true);
    assert.equal((await deleteAccount()).ok, true);
    assert.deepEqual(calls.map((c) => `${c.method} ${c.url}`), [
      'POST /api/auth/verify/request',
      'POST /api/auth/verify/confirm',
      'POST /api/auth/password/forgot',
      'POST /api/auth/password/reset',
      'DELETE /api/auth/me',
    ]);
    assert.deepEqual(calls[1].body, { code: '123456' });
    assert.deepEqual(calls[2].body, { email: 'sam@example.com' });
    assert.deepEqual(calls[3].body, { email: 'sam@example.com', code: '123456', password: 'newpassword1' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
