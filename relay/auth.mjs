/**
 * Optional accounts for a self-hosted Koro Maps relay. Built-ins only, no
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
 *   GET   /api/auth/me                  PATCH /api/auth/me { name }   DELETE /api/auth/me
 *   Deleting an account removes it, its sessions, garage and places, and asks the friends and
 *   push stores to remove their data for it too.
 *   GET   /api/auth/sync                the account's garage and saved places, with rev
 *   PUT   /api/auth/sync { garage?, places?, rev? }  409 when rev is not the current copy
 *   POST  /api/auth/register { name, email, password }
 *   POST  /api/auth/login    { email, password }
 *   POST  /api/auth/logout
 *   POST  /api/auth/verify/request            signed in: mail a 6-digit email-verification code
 *   POST  /api/auth/verify/confirm { code }    signed in: mark the email verified
 *   POST  /api/auth/password/forgot { email } always the same reply; mails a reset code if known
 *   POST  /api/auth/password/reset { email, code, password }  sets a new password, signs every device out
 *   GET   /api/auth/oauth/:provider/start?next=/
 *   GET   /api/auth/oauth/:provider/callback?code=&state=
 *
 * Codes are six digits, kept only as a salted hash, single use, with a short expiry,
 * a resend cooldown and a cap on wrong tries. Mail is delivered by the `mail`
 * function the relay passes in (MAIL_WEBHOOK_URL); with none set the message is
 * printed to the relay log so a self-hoster can copy the code by hand.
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
const CODE_RE = /^\d{6}$/;
const VERIFY_MS = 10 * 60_000;
const RESET_MS = 15 * 60_000;
const CODE_COOLDOWN_MS = 60_000;
const CODE_MAX_TRIES = 5;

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

export function createAuth({ file = null, publicUrl = null, google = null, facebook = null, mail = null, fetchImpl = globalThis.fetch, now = () => Date.now(), onPersist = null } = {}) {
  const providers = { google: providerConfig(google), facebook: providerConfig(facebook) };
  /** OAuth state -> { provider, next, expires }; one use, ten minutes. */
  const states = new Map();
  /** Called with the account id after an account is deleted, so other relay stores can clean up. */
  const accountDeleted = [];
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
  // Older files have no emailVerified: an address a Google/Facebook sign-in gave us
  // is trusted, one typed at sign-up is not verified until a code is entered.
  for (const account of store.accounts) {
    if (typeof account.emailVerified !== 'boolean') {
      account.emailVerified = Boolean(account.email) && account.provider !== 'local';
    }
  }

  function persist() {
    const body = JSON.stringify(store);
    if (file) {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const tmp = `${file}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, body);
        fs.renameSync(tmp, file);
      } catch {
        // Read-only disk: accounts still work for this run.
      }
    }
    if (onPersist) {
      try {
        onPersist(body);
      } catch {
        // Remote storage is best effort; the local copy was written above.
      }
    }
  }

  const publicUser = (a) => ({
    id: a.id,
    name: a.name,
    email: a.email ?? null,
    provider: a.provider,
    emailVerified: a.emailVerified === true,
  });
  const findByEmail = (email) => (email ? store.accounts.find((a) => a.email && a.email.toLowerCase() === email.toLowerCase()) : undefined);
  const findById = (id) => (id ? store.accounts.find((a) => a.id === id) : undefined);
  const findByProvider = (provider, providerId) => store.accounts.find((a) => a.links && a.links[provider] === providerId);

  function createAccount({ name, email, provider, providerId = null, password = null, links = {}, emailVerified = false }) {
    const account = {
      id: `u${crypto.randomBytes(6).toString('hex')}`,
      name,
      email: email || null,
      provider,
      providerId,
      links,
      password,
      emailVerified: Boolean(emailVerified && email),
      createdAt: now(),
    };
    store.accounts.push(account);
    persist();
    return account;
  }

  /** Where account mail goes. With no mail service set, print it for the relay owner. */
  const sendMail = mail ?? (async (message) => {
    console.log(`[michi mail] to=${message.to} subject=${message.subject}\n${message.text}`);
  });

  const hashCode = (account, purpose, code) => sha256(`${account.id}:${purpose}:${code}`);

  function makeCode(account, purpose, ttlMs) {
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    const t = now();
    return {
      code,
      record: { hash: hashCode(account, purpose, code), expiresAt: t + ttlMs, sentAt: t, tries: 0 },
    };
  }

  function sameHash(a, b) {
    const left = Buffer.from(String(a), 'hex');
    const right = Buffer.from(String(b), 'hex');
    return left.length === right.length && left.length > 0 && crypto.timingSafeEqual(left, right);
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
      emailVerified: true,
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
      if (req.method === 'DELETE') {
        const account = currentAccount(req);
        if (!account) return sendJson(res, 401, { error: 'not signed in' });
        // Remove the account and every session for it; the cookie is cleared as well.
        for (const [key, session] of Object.entries(store.sessions)) {
          if (session.userId === account.id) delete store.sessions[key];
        }
        store.accounts = store.accounts.filter((a) => a !== account);
        res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; ${cookieFlags(req)}; Max-Age=0`);
        persist();
        for (const done of accountDeleted) {
          try {
            done(account.id);
          } catch {
            // The account is already gone; the other stores are best effort.
          }
        }
        return sendJson(res, 200, { ok: true });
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

    if (sub.length === 2 && sub[0] === 'verify' && sub[1] === 'request') {
      const account = currentAccount(req);
      if (!account) return sendJson(res, 401, { error: 'Sign in to verify your email.' });
      if (!account.email) return sendJson(res, 400, { error: 'This account has no email address to verify.' });
      if (account.emailVerified === true) {
        return sendJson(res, 200, { ok: true, verified: true, message: 'This email address is already verified.' });
      }
      const pending = account.verifyCode;
      if (pending && now() - pending.sentAt < CODE_COOLDOWN_MS) {
        return sendJson(res, 200, { ok: true, sent: false, message: 'A code was sent less than a minute ago. Check your email, and ask for another in a minute.' });
      }
      const { code, record } = makeCode(account, 'verify', VERIFY_MS);
      try {
        await sendMail({
          to: account.email,
          subject: 'Your Koro Maps verification code',
          text: [
            `Hi ${account.name},`,
            '',
            `Your Koro Maps verification code is ${code}. It works for 10 minutes.`,
            '',
            'Enter it in Koro Maps under Account, then Verify email.',
            '',
            'If you did not ask for this, you can ignore this email.',
          ].join('\n'),
        });
      } catch {
        return sendJson(res, 502, { error: 'The relay could not send the email. Try again in a minute, or ask the relay owner to check the mail settings.' });
      }
      account.verifyCode = record;
      persist();
      return sendJson(res, 200, { ok: true, sent: true, message: `A 6-digit code is on its way to ${account.email}. It works for 10 minutes.` });
    }

    if (sub.length === 2 && sub[0] === 'verify' && sub[1] === 'confirm') {
      const account = currentAccount(req);
      if (!account) return sendJson(res, 401, { error: 'Sign in to verify your email.' });
      const body = await readJson(req);
      if (!body) return sendJson(res, 400, { error: 'bad body' });
      const code = typeof body.code === 'string' ? body.code.trim() : '';
      if (!CODE_RE.test(code)) return sendJson(res, 400, { error: 'Enter the 6-digit code from the email.' });
      const pending = account.verifyCode;
      if (!pending) return sendJson(res, 400, { error: 'Ask for a verification code first.' });
      if (pending.expiresAt <= now()) {
        delete account.verifyCode;
        persist();
        return sendJson(res, 400, { error: 'That code has expired. Ask for a new code.' });
      }
      if (pending.tries >= CODE_MAX_TRIES) {
        delete account.verifyCode;
        persist();
        return sendJson(res, 400, { error: 'Too many wrong tries. Ask for a new code.' });
      }
      if (!sameHash(hashCode(account, 'verify', code), pending.hash)) {
        pending.tries += 1;
        if (pending.tries >= CODE_MAX_TRIES) {
          delete account.verifyCode;
          persist();
          return sendJson(res, 400, { error: 'Too many wrong tries. Ask for a new code.' });
        }
        persist();
        return sendJson(res, 400, { error: 'That code is not right. Check the email and try again.' });
      }
      account.emailVerified = true;
      delete account.verifyCode;
      persist();
      return sendJson(res, 200, { ok: true, user: publicUser(account) });
    }

    if (sub.length === 2 && sub[0] === 'password' && sub[1] === 'forgot') {
      const body = await readJson(req);
      if (!body) return sendJson(res, 400, { error: 'bad body' });
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!EMAIL_RE.test(email) || email.length > 120) return sendJson(res, 400, { error: 'Enter a valid email address.' });
      // The same reply whether or not the address has an account, so this form
      // cannot be used to find out who is registered.
      const generic = { ok: true, message: 'If an account uses that email address, a reset code is on its way. It works for 15 minutes.' };
      const account = findByEmail(email);
      if (!account) return sendJson(res, 200, generic);
      const pending = account.resetCode;
      if (pending && now() - pending.sentAt < CODE_COOLDOWN_MS) return sendJson(res, 200, generic);
      const { code, record } = makeCode(account, 'reset', RESET_MS);
      try {
        await sendMail({
          to: account.email,
          subject: 'Reset your Koro Maps password',
          text: [
            `Hi ${account.name},`,
            '',
            `Your Koro Maps password reset code is ${code}. It works for 15 minutes.`,
            '',
            'Open Koro Maps, choose Account, Sign in, Forgot password, and enter the code with your new password.',
            '',
            'If you did not ask for this, ignore this email: your password has not changed.',
          ].join('\n'),
        });
      } catch {
        return sendJson(res, 502, { error: 'The relay could not send the email. Try again in a minute, or ask the relay owner to check the mail settings.' });
      }
      account.resetCode = record;
      persist();
      return sendJson(res, 200, generic);
    }

    if (sub.length === 2 && sub[0] === 'password' && sub[1] === 'reset') {
      const body = await readJson(req);
      if (!body) return sendJson(res, 400, { error: 'bad body' });
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      if (!EMAIL_RE.test(email) || email.length > 120) return sendJson(res, 400, { error: 'Enter a valid email address.' });
      const password = typeof body.password === 'string' ? body.password : '';
      if (password.length < 8) return sendJson(res, 400, { error: 'The password needs at least 8 characters.' });
      if (password.length > 200) return sendJson(res, 400, { error: 'The password is too long.' });
      const code = typeof body.code === 'string' ? body.code.trim() : '';
      if (!CODE_RE.test(code)) return sendJson(res, 400, { error: 'Enter the 6-digit code from the email.' });
      const mismatch = { error: 'That email and code do not match. Check the code and try again.' };
      const account = findByEmail(email);
      const pending = account?.resetCode;
      if (!account || !pending) return sendJson(res, 400, mismatch);
      if (pending.expiresAt <= now()) {
        delete account.resetCode;
        persist();
        return sendJson(res, 400, { error: 'That code has expired. Ask for a new code.' });
      }
      if (pending.tries >= CODE_MAX_TRIES) {
        delete account.resetCode;
        persist();
        return sendJson(res, 400, { error: 'Too many wrong tries. Ask for a new code.' });
      }
      if (!sameHash(hashCode(account, 'reset', code), pending.hash)) {
        pending.tries += 1;
        if (pending.tries >= CODE_MAX_TRIES) {
          delete account.resetCode;
          persist();
          return sendJson(res, 400, { error: 'Too many wrong tries. Ask for a new code.' });
        }
        persist();
        return sendJson(res, 400, mismatch);
      }
      account.password = hashPassword(password);
      // Entering the code proves they read the account's email; the old password is gone.
      account.emailVerified = true;
      delete account.resetCode;
      delete account.verifyCode;
      // A reset signs every device out, so a stolen session ends with the old password.
      for (const [key, session] of Object.entries(store.sessions)) {
        if (session.userId === account.id) delete store.sessions[key];
      }
      persist();
      return sendJson(res, 200, { ok: true });
    }

    return sendJson(res, 404, { error: 'not found' });
  }

  /** Registers a cleanup step that runs after an account is deleted. */
  function onAccountDeleted(fn) {
    if (typeof fn === 'function') accountDeleted.push(fn);
  }

  return { handle, providers, currentAccount, findByEmail, findById, onAccountDeleted };
}
