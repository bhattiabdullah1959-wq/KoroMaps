/**
 * Optional accounts for a self-hosted Michi relay. Built-ins only, no
 * third-party service, no database:
 *
 *   - Email + password accounts work out of the box. Passwords are salted and
 *     hashed with scrypt; the session is an HttpOnly, SameSite=Lax cookie.
 *   - Google and Facebook sign-in turn on when the relay owner sets
 *     GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET or FACEBOOK_CLIENT_ID /
 *     FACEBOOK_CLIENT_SECRET. The OAuth code is exchanged on the server.
 *   - Accounts and sessions are saved to a JSON file (ACCOUNTS_FILE, default
 *     relay/.data/accounts.json) so they survive a relay restart.
 *
 *   GET   /api/auth/config
 *   GET   /api/auth/me                  PATCH /api/auth/me { name }
 *   GET   /api/auth/sync                the account's garage and saved places, with rev
 *   PUT   /api/auth/sync { garage?, places?, rev? }  409 when rev is not the current copy
 *   POST  /api/auth/register { name, email, password }
 *   POST  /api/auth/login    { email, password }
 *   POST  /api/auth/logout
 *   GET   /api/auth/oauth/:provider/start?next=/
 *   GET   /api/auth/oauth/:provider/callback?code=&state=
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { cleanSyncPatch } from './sync.mjs';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SESSION_COOKIE = 'michi_session';
const SESSION_MS = 30 * 24 * 60 * 60_000;
const STATE_MS = 10 * 60_000;
const MAX_BODY = 16 * 1024;
const SYNC_MAX_BODY = 64 * 1024;

const LABEL = { google: 'Google', facebook: 'Facebook' };

/** Strip control characters and cap the length of anything a person typed. */
const cleanText = (value, max) =>
  typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '';

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    try {
      out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      // A malformed cookie is ignored.
    }
  }
  return out;
}

const isSecure = (req) => String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';

function baseUrl(req, publicUrl) {
  if (publicUrl) return publicUrl.replace(/\/+$/, '');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim();
  return `${isSecure(req) ? 'https' : 'http'}://${host}`;
}

/** Only same-site paths are allowed as the post-sign-in destination. */
function safeNext(next) {
  if (typeof next !== 'string') return '/';
  const n = next.trim();
  if (!n.startsWith('/') || n.startsWith('//') || n.startsWith('/\\')) return '/';
  return n.slice(0, 2000);
}

/** Adds a query parameter to a path that may itself carry a query and an invite hash. */
function withQuery(next, key, value) {
  const hashAt = next.indexOf('#');
  const hash = hashAt >= 0 ? next.slice(hashAt) : '';
  const before = hashAt >= 0 ? next.slice(0, hashAt) : next;
  const qAt = before.indexOf('?');
  const pathname = qAt >= 0 ? before.slice(0, qAt) : before;
  const params = new URLSearchParams(qAt >= 0 ? before.slice(qAt + 1) : '');
  params.set(key, value);
  return `${pathname || '/'}?${params.toString()}${hash}`;
}

const AUTHORIZE = {
  google: 'https://accounts.google.com/o/oauth2/v2/auth',
  facebook: 'https://www.facebook.com/v19.0/dialog/oauth',
};
const SCOPES = { google: 'openid email profile', facebook: 'email,public_profile' };

function providerConfig(p) {
  return p && p.clientId && p.clientSecret ? { clientId: String(p.clientId), clientSecret: String(p.clientSecret) } : null;
}

export function createAuth({ file = null, publicUrl = null, google = null, facebook = null, fetchImpl = globalThis.fetch, now = () => Date.now() } = {}) {
  const providers = { google: providerConfig(google), facebook: providerConfig(facebook) };
  /** OAuth state -> { provider, next, expires }; one use, ten minutes. */
  const states = new Map();
  /** Stored shape: { accounts: [], sessions: { tokenHash: { userId, expiresAt } } }. */
  let store = { accounts: [], sessions: {} };
  if (file) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (parsed && Array.isArray(parsed.accounts) && parsed.sessions && typeof parsed.sessions === 'object') store = parsed;
    } catch {
      // First run, or an unreadable file: start empty rather than crash.
    }
  }

  function persist() {
    if (!file) return;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(store));
      fs.renameSync(tmp, file);
    } catch {
      // Read-only disk: accounts still work for this run.
    }
  }

  const publicUser = (a) => ({ id: a.id, name: a.name, email: a.email ?? null, provider: a.provider });
  const findByEmail = (email) => (email ? store.accounts.find((a) => a.email && a.email.toLowerCase() === email.toLowerCase()) : undefined);
  const findByProvider = (provider, providerId) => store.accounts.find((a) => a.links && a.links[provider] === providerId);

  function createAccount({ name, email, provider, providerId = null, password = null, links = {} }) {
    const account = {
      id: `u${crypto.randomBytes(6).toString('hex')}`,
      name,
      email: email || null,
      provider,
      providerId,
      links,
      password,
      createdAt: now(),
    };
    store.accounts.push(account);
    persist();
    return account;
  }

  function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
    return { salt, hash: crypto.scryptSync(password, salt, 64).toString('hex') };
  }

  function passwordMatches(account, password) {
    if (!account.password) return false;
    const check = crypto.scryptSync(password, account.password.salt, 64);
    const expected = Buffer.from(account.password.hash, 'hex');
    return expected.length === check.length && crypto.timingSafeEqual(expected, check);
  }

  const cookieFlags = (req) => `Path=/; HttpOnly; SameSite=Lax${isSecure(req) ? '; Secure' : ''}`;

  function startSession(res, req, account) {
    const token = crypto.randomBytes(32).toString('base64url');
    const t = now();
    for (const [key, s] of Object.entries(store.sessions)) if (s.expiresAt <= t) delete store.sessions[key];
    store.sessions[sha256(token)] = { userId: account.id, expiresAt: t + SESSION_MS };
    persist();
    res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${token}; ${cookieFlags(req)}; Max-Age=${Math.floor(SESSION_MS / 1000)}`);
  }

  function endSession(req, res) {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (token) {
      delete store.sessions[sha256(token)];
      persist();
    }
    res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; ${cookieFlags(req)}; Max-Age=0`);
  }

  function currentAccount(req) {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (!token) return null;
    const key = sha256(token);
    const session = store.sessions[key];
    if (!session) return null;
    if (session.expiresAt <= now()) {
      delete store.sessions[key];
      persist();
      return null;
    }
    return store.accounts.find((a) => a.id === session.userId) ?? null;
  }

  function sendJson(res, code, body) {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  }

  function readJson(req, maxBody = MAX_BODY) {
    return new Promise((resolve) => {
      let size = 0;
      const chunks = [];
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > maxBody) {
          req.destroy();
          resolve(null);
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
          resolve(parsed && typeof parsed === 'object' ? parsed : null);
        } catch {
          resolve(null);
        }
      });
      req.on('error', () => resolve(null));
    });
  }

  function redirect(res, location) {
    res.writeHead(302, { Location: location, 'Cache-Control': 'no-store' });
    res.end();
  }

  function freshState(entry) {
    const t = now();
    for (const [key, s] of states) if (s.expires <= t) states.delete(key);
    const state = crypto.randomBytes(18).toString('base64url');
    states.set(state, { ...entry, expires: t + STATE_MS });
    return state;
  }

  /** Exchanges the OAuth code on the server and returns the person's id, email and name. */
  async function exchangeCode(provider, code, redirectUri) {
    const cfg = providers[provider];
    if (!cfg) throw new Error('not configured');
    if (provider === 'google') {
      const tokenRes = await fetchImpl('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }).toString(),
      });
      if (!tokenRes.ok) throw new Error('token exchange failed');
      const token = await tokenRes.json();
      if (!token || typeof token.access_token !== 'string') throw new Error('no access token');
      const infoRes = await fetchImpl('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${token.access_token}` },
      });
      if (!infoRes.ok) throw new Error('userinfo failed');
      const info = await infoRes.json();
      return {
        providerId: typeof info.sub === 'string' ? info.sub : '',
        email: typeof info.email === 'string' ? info.email.trim().toLowerCase() : '',
        name: cleanText(info.name, 20),
      };
    }
    const tokenUrl = new URL('https://graph.facebook.com/v19.0/oauth/access_token');
    tokenUrl.searchParams.set('client_id', cfg.clientId);
    tokenUrl.searchParams.set('client_secret', cfg.clientSecret);
    tokenUrl.searchParams.set('redirect_uri', redirectUri);
    tokenUrl.searchParams.set('code', code);
    const tokenRes = await fetchImpl(tokenUrl.toString());
    if (!tokenRes.ok) throw new Error('token exchange failed');
    const token = await tokenRes.json();
    if (!token || typeof token.access_token !== 'string') throw new Error('no access token');
    const infoUrl = new URL('https://graph.facebook.com/v19.0/me');
    infoUrl.searchParams.set('fields', 'id,name,email');
    infoUrl.searchParams.set('access_token', token.access_token);
    const infoRes = await fetchImpl(infoUrl.toString());
    if (!infoRes.ok) throw new Error('userinfo failed');
    const info = await infoRes.json();
    return {
      providerId: info.id != null ? String(info.id) : '',
      email: typeof info.email === 'string' ? info.email.trim().toLowerCase() : '',
      name: cleanText(info.name, 20),
    };
  }

  /** Finds the account for a provider identity, links it by email, or creates one. */
  function completeOAuth(provider, identity) {
    let account = findByProvider(provider, identity.providerId);
    if (!account && identity.email) account = findByEmail(identity.email);
    if (account) {
      account.links = { ...(account.links ?? {}), [provider]: identity.providerId };
      if (!account.name && identity.name) account.name = identity.name;
      persist();
      return account;
    }
    return createAccount({
      name: identity.name || `${LABEL[provider]} user`,
      email: identity.email,
      provider,
      links: { [provider]: identity.providerId },
    });
  }

  function publicSync(account) {
    const sync = account.sync && typeof account.sync === 'object' ? account.sync : {};
    return { garage: sync.garage ?? null, places: sync.places ?? null };
  }

  /** Revision of the account's sync copy; older stored copies without one start at 0. */
  function syncRev(account) {
    const rev = account.sync && typeof account.sync === 'object' ? account.sync.rev : 0;
    return Number.isInteger(rev) && rev >= 0 ? rev : 0;
  }

  function handleOAuth(req, res, url, sub) {
    const provider = sub[1];
    const step = sub[2];
    if (sub.length !== 3 || (provider !== 'google' && provider !== 'facebook') || (step !== 'start' && step !== 'callback')) {
      return sendJson(res, 404, { error: 'not found' });
    }
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' });
    const cfg = providers[provider];
    const redirectUri = `${baseUrl(req, publicUrl)}/api/auth/oauth/${provider}/callback`;

    if (step === 'start') {
      const next = safeNext(url.searchParams.get('next'));
      if (!cfg) return redirect(res, withQuery(next, 'michi_auth_error', `${provider}_not_configured`));
      const state = freshState({ provider, next });
      const target = new URL(AUTHORIZE[provider]);
      target.searchParams.set('client_id', cfg.clientId);
      target.searchParams.set('redirect_uri', redirectUri);
      target.searchParams.set('response_type', 'code');
      target.searchParams.set('scope', SCOPES[provider]);
      target.searchParams.set('state', state);
      if (provider === 'google') target.searchParams.set('prompt', 'select_account');
      return redirect(res, target.toString());
    }

    const state = url.searchParams.get('state') || '';
    const entry = states.get(state);
    states.delete(state);
    const next = safeNext(entry?.next);
    if (!entry || entry.provider !== provider || entry.expires <= now()) {
      return redirect(res, withQuery(next, 'michi_auth_error', 'oauth_state'));
    }
    if (url.searchParams.get('error')) return redirect(res, withQuery(next, 'michi_auth_error', 'oauth_denied'));
    const code = url.searchParams.get('code') || '';
    if (!code || !cfg) return redirect(res, withQuery(next, 'michi_auth_error', cfg ? 'oauth_failed' : `${provider}_not_configured`));

    return exchangeCode(provider, code, redirectUri)
      .then((identity) => {
        if (!identity.providerId) throw new Error('no provider id');
        const email = EMAIL_RE.test(identity.email) && identity.email.length <= 120 ? identity.email : '';
        const account = completeOAuth(provider, { ...identity, email });
        startSession(res, req, account);
        return redirect(res, withQuery(next, 'michi_auth', 'ok'));
      })
      .catch(() => redirect(res, withQuery(next, 'michi_auth_error', 'oauth_failed')));
  }

  async function handle(req, res, url) {
    const sub = url.pathname.split('/').filter(Boolean).slice(2); // after api/auth
    if (sub[0] === 'oauth') return handleOAuth(req, res, url, sub);

    if (sub.length === 1 && sub[0] === 'config') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' });
      return sendJson(res, 200, { ok: true, local: true, google: !!providers.google, facebook: !!providers.facebook });
    }

    if (sub.length === 1 && sub[0] === 'sync') {
      const account = currentAccount(req);
      if (!account) return sendJson(res, 401, { error: 'not signed in' });
      if (req.method === 'GET') return sendJson(res, 200, { ok: true, sync: publicSync(account), rev: syncRev(account) });
      if (req.method !== 'PUT') return sendJson(res, 405, { error: 'method not allowed' });
      const body = await readJson(req, SYNC_MAX_BODY);
      if (!body) return sendJson(res, 400, { error: 'bad body' });
      const patch = cleanSyncPatch(body);
      if (!patch.ok) return sendJson(res, 400, { error: patch.error });
      const currentRev = syncRev(account);
      if (patch.rev !== undefined && patch.rev !== currentRev) {
        return sendJson(res, 409, { error: 'the account copy changed on another device', rev: currentRev });
      }
      if (!account.sync || typeof account.sync !== 'object') account.sync = { garage: null, places: null };
      if (patch.hasGarage) account.sync.garage = patch.garage;
      if (patch.hasPlaces) account.sync.places = patch.places;
      account.sync.rev = currentRev + 1;
      persist();
      return sendJson(res, 200, { ok: true, sync: publicSync(account), rev: account.sync.rev });
    }

    if (sub.length === 1 && sub[0] === 'me') {
      if (req.method === 'GET') {
        const account = currentAccount(req);
        if (!account) return sendJson(res, 401, { error: 'not signed in' });
        return sendJson(res, 200, { ok: true, user: publicUser(account) });
      }
      if (req.method === 'PATCH') {
        const account = currentAccount(req);
        if (!account) return sendJson(res, 401, { error: 'not signed in' });
        const body = await readJson(req);
        if (!body) return sendJson(res, 400, { error: 'bad body' });
        const name = cleanText(body.name, 20);
        if (!name) return sendJson(res, 400, { error: 'Enter your name.' });
        account.name = name;
        persist();
        return sendJson(res, 200, { ok: true, user: publicUser(account) });
      }
      return sendJson(res, 405, { error: 'method not allowed' });
    }

    if (req.method !== 'POST') return sendJson(res, 404, { error: 'not found' });

    if (sub.length === 1 && sub[0] === 'register') {
      const body = await readJson(req);
      if (!body) return sendJson(res, 400, { error: 'bad body' });
      const name = cleanText(body.name, 20);
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      if (!name) return sendJson(res, 400, { error: 'Enter your name.' });
      if (!EMAIL_RE.test(email) || email.length > 120) return sendJson(res, 400, { error: 'Enter a valid email address.' });
      if (password.length < 8) return sendJson(res, 400, { error: 'The password needs at least 8 characters.' });
      if (password.length > 200) return sendJson(res, 400, { error: 'The password is too long.' });
      if (findByEmail(email)) return sendJson(res, 409, { error: 'An account with that email already exists. Sign in instead.' });
      const account = createAccount({ name, email, provider: 'local', password: hashPassword(password) });
      startSession(res, req, account);
      return sendJson(res, 201, { ok: true, user: publicUser(account) });
    }

    if (sub.length === 1 && sub[0] === 'login') {
      const body = await readJson(req);
      if (!body) return sendJson(res, 400, { error: 'bad body' });
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const account = findByEmail(email);
      if (!account) return sendJson(res, 401, { error: 'That email and password do not match an account.' });
      if (!account.password) {
        return sendJson(res, 401, { error: `That account signs in with ${LABEL[account.provider] ?? 'a linked provider'}. Use that button instead.` });
      }
      if (!passwordMatches(account, password)) return sendJson(res, 401, { error: 'That email and password do not match an account.' });
      startSession(res, req, account);
      return sendJson(res, 200, { ok: true, user: publicUser(account) });
    }

    if (sub.length === 1 && sub[0] === 'logout') {
      endSession(req, res);
      return sendJson(res, 200, { ok: true });
    }

    return sendJson(res, 404, { error: 'not found' });
  }

  return { handle, providers, currentAccount, findByEmail };
}
