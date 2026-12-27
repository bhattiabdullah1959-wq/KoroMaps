/**
 * Friends and live pins for a self-hosted Koro Maps relay. Built-ins only.
 *
 * The friend list, requests, share timers, pause (ghost) setting, freeze and
 * emergency-contact marks are saved to a small JSON file (FRIENDS_FILE, default
 * relay/.data/friends.json). Live positions are kept in memory only and are never
 * written to disk; a relay restart forgets them. Each friend gets a short code
 * (K-XXXX-XXXX) to share.
 *
 *   GET  /api/friends                     list friends, requests, code and own state
 *   POST /api/friends/request  { code }    ask an account to be friends
 *   POST /api/friends/accept   { id }      accept a request from account id
 *   POST /api/friends/decline  { id }      decline a request from account id
 *   POST /api/friends/remove   { id }      remove a friend (both sides)
 *   POST /api/friends/share    { id, mode: 'off' | 'hour' | 'arrive' }
 *   POST /api/friends/pause    { paused }  ghost mode: stop sharing my position
 *   POST /api/friends/freeze   { id, frozen }  hide one friend's pin for me
 *   POST /api/friends/emergency { id, emergency }
 *   POST /api/friends/location { lng, lat, battery?, acc?, sos? }
 *   POST /api/friends/sos      { active }  SOS override for my emergency contacts
 *
 * Sharing rules, checked for each viewer V and friend F:
 *   - F shares with V when F's share mode for V is 'hour' (until the hour ends)
 *     or 'arrive' (until F turns it off, at most a day) and F is not paused.
 *   - If F marks V as an emergency contact and F has an active SOS, V sees F's
 *     live position with sos: true even when F is paused, sharing is off, the
 *     hour has ended, or V froze F's pin.
 *   - A frozen friend is hidden from V unless their SOS override applies.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const MAX_BODY = 8 * 1024;
const HOUR_MS = 60 * 60_000;
/** "Until I arrive" must not share forever if the app never says it arrived. */
const ARRIVE_MAX_MS = 24 * 60 * 60_000;
/** An SOS flag stays on for ten minutes after the last active ping. */
const SOS_ACTIVE_MS = 10 * 60_000;
/** No fresh ping for ten minutes: the position is no longer live for friends. */
const LOCATION_MAX_AGE_MS = 10 * 60_000;
const MAX_FRIENDS = 100;
const MAX_PENDING = 20;
const MAX_REQUESTS = 200;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_RE = /^K-[A-Z2-9]{4}-[A-Z2-9]{4}$/;
const ID_RE = /^u[a-f0-9]{12}$/;
const SHARE_MODES = new Set(['off', 'hour', 'arrive']);

const cleanText = (value, max) =>
  typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '';

function makeCode() {
  let out = '';
  for (let i = 0; i < 8; i += 1) out += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  return `K-${out.slice(0, 4)}-${out.slice(4)}`;
}

export function cleanFriendCode(raw) {
  if (typeof raw !== 'string') return '';
  const compact = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (compact.length === 9 && compact.startsWith('K')) return `K-${compact.slice(1, 5)}-${compact.slice(5, 9)}`;
  return '';
}

export function shareState(edge, now) {
  const mode = SHARE_MODES.has(edge?.share) ? edge.share : 'off';
  const until = typeof edge?.until === 'number' && Number.isFinite(edge.until) ? edge.until : null;
  const active = mode !== 'off' && until != null && until > now;
  return { mode: active ? mode : 'off', until: active ? until : null, active };
}

export function createFriends({ accounts, file = null, now = () => Date.now(), onPersist = null } = {}) {
  /** Persisted shape: { v: 1, codes: { userId: code }, users: { userId: { paused, friends, frozen } }, requests: [] } */
  let store = { v: 1, codes: {}, users: {}, requests: [] };
  if (file) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        store = {
          v: 1,
          codes: parsed.codes && typeof parsed.codes === 'object' ? parsed.codes : {},
          users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
          requests: Array.isArray(parsed.requests) ? parsed.requests : [],
        };
      }
    } catch {
      // First run, or an unreadable file: start empty.
    }
  }
  /** RAM only: userId -> { lng, lat, battery, acc, at }. Never written to disk. */
  const locations = new Map();
  /** RAM only: userId -> time until which their SOS override is active. */
  const sosUntil = new Map();

  function persist() {
    const body = JSON.stringify(store);
    if (file) {
      try {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        const tmp = `${file}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, body);
        fs.renameSync(tmp, file);
      } catch {
        // Read-only disk: friends still work for this run.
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

  const sendJson = (res, code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  function readJson(req) {
    return new Promise((resolve) => {
      let size = 0;
      const chunks = [];
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BODY) {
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

  function user(uid) {
    if (!store.users[uid] || typeof store.users[uid] !== 'object') {
      store.users[uid] = { paused: false, friends: {}, frozen: {} };
    }
    const u = store.users[uid];
    if (!u.friends || typeof u.friends !== 'object') u.friends = {};
    if (!u.frozen || typeof u.frozen !== 'object') u.frozen = {};
    u.paused = u.paused === true;
    return u;
  }

  function codeFor(uid) {
    for (const [owner, code] of Object.entries(store.codes)) if (owner === uid && CODE_RE.test(code)) return code;
    let code = makeCode();
    for (let i = 0; i < 20 && Object.values(store.codes).includes(code); i += 1) code = makeCode();
    store.codes[uid] = code;
    persist();
    return code;
  }

  function ownerOfCode(code) {
    for (const [uid, value] of Object.entries(store.codes)) if (value === code) return uid;
    return null;
  }

  const nameOf = (uid) => accounts.findById?.(uid)?.name ?? 'Friend';
  const areFriends = (a, b) => !!user(a).friends[b] && !!user(b).friends[a];

  /** Account ids of mutual friends who marked `uid` as their emergency contact. */
  function emergencyWatchers(uid) {
    const out = [];
    for (const [fid, edge] of Object.entries(user(uid).friends)) {
      if (edge?.emergency !== true) continue;
      if (!areFriends(uid, fid)) continue;
      out.push(fid);
    }
    return out;
  }

  function sosActive(uid) {
    const until = sosUntil.get(uid);
    if (until == null) return false;
    if (until <= now()) {
      sosUntil.delete(uid);
      return false;
    }
    return true;
  }

  /** What viewer V may see of friend F right now, or null. */
  function visibleLast(viewerId, friendId) {
    const f = user(friendId);
    const v = user(viewerId);
    const edgeFromFriend = f.friends[viewerId];
    if (!edgeFromFriend) return null;
    const sos = sosActive(friendId) && edgeFromFriend.emergency === true;
    const sharing = shareState(edgeFromFriend, now()).active && !f.paused;
    if (!sharing && !sos) return null;
    if (v.frozen[friendId] === true && !sos) return null;
    const loc = locations.get(friendId);
    if (!loc) return sos ? { sos: true, last: null } : null;
    if (now() - loc.at > LOCATION_MAX_AGE_MS) return sos ? { sos: true, last: null } : null;
    return {
      sos,
      last: { lng: loc.lng, lat: loc.lat, battery: loc.battery, acc: loc.acc, at: loc.at },
    };
  }

  function view(account) {
    const t = now();
    const me = user(account.id);
    const friends = [];
    for (const [fid, edge] of Object.entries(me.friends)) {
      if (!areFriends(account.id, fid)) continue;
      const seen = visibleLast(account.id, fid);
      const share = shareState(edge, t);
      const other = user(fid);
      // The friend marks ME as their emergency contact on THEIR edge.
      const iAmTheirEmergency = other.friends[account.id]?.emergency === true;
      friends.push({
        id: fid,
        name: nameOf(fid),
        since: typeof edge.since === 'number' ? edge.since : null,
        share: { mode: share.mode, until: share.until },
        emergency: edge.emergency === true,
        frozen: me.frozen[fid] === true,
        paused: other.paused === true,
        sos: !!(sosActive(fid) && iAmTheirEmergency),
        last: seen?.last ?? null,
      });
    }
    friends.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    const incoming = [];
    const outgoing = [];
    for (const r of store.requests) {
      if (!r || typeof r.id !== 'string' || typeof r.from !== 'string' || typeof r.to !== 'string') continue;
      if (r.to === account.id) incoming.push({ id: r.from, name: nameOf(r.from), at: r.at });
      else if (r.from === account.id) outgoing.push({ id: r.to, name: nameOf(r.to), at: r.at });
    }
    return {
      ok: true,
      code: codeFor(account.id),
      me: { paused: me.paused, sos: sosActive(account.id) },
      friends,
      incoming,
      outgoing,
      serverTime: t,
    };
  }

  async function handle(req, res, url) {
    const parts = url.pathname.split('/').filter(Boolean); // api / friends / :action
    const action = parts[2] ?? '';
    if (parts.length > 3) return sendJson(res, 404, { error: 'not found' });
    const account = accounts.currentAccount(req);
    if (!account) return sendJson(res, 401, { error: 'Sign in to use Friends and live pins.' });
    if (req.method === 'GET' && parts.length === 2) return sendJson(res, 200, view(account));
    if (req.method !== 'POST' || parts.length !== 3) return sendJson(res, 405, { error: 'method not allowed' });
    const body = await readJson(req);
    if (!body) return sendJson(res, 400, { error: 'bad body' });
    const me = user(account.id);
    const otherId = typeof body.id === 'string' && ID_RE.test(body.id) ? body.id : '';

    if (action === 'request') {
      const code = cleanFriendCode(body.code);
      if (!code) return sendJson(res, 400, { error: 'Enter a friend code like K-ABCD-EFGH.' });
      const target = ownerOfCode(code);
      if (!target) return sendJson(res, 404, { error: 'No Koro Maps account has that friend code.' });
      if (target === account.id) return sendJson(res, 400, { error: 'That is your own friend code. Enter your friend\u2019s code.' });
      if (areFriends(account.id, target)) return sendJson(res, 409, { error: 'You are already friends.' });
      if (store.requests.some((r) => r.from === target && r.to === account.id)) {
        return sendJson(res, 409, { error: 'They already sent you a request. Accept it below.' });
      }
      if (store.requests.some((r) => r.from === account.id && r.to === target)) {
        return sendJson(res, 200, { ok: true, pending: true });
      }
      if (Object.keys(me.friends).length >= MAX_FRIENDS) return sendJson(res, 409, { error: 'Your friend list is full.' });
      if (store.requests.filter((r) => r.from === account.id).length >= MAX_PENDING) {
        return sendJson(res, 409, { error: 'You have too many requests waiting. Remove one or wait for a reply.' });
      }
      store.requests.push({ id: `q${crypto.randomBytes(6).toString('hex')}`, from: account.id, to: target, at: now() });
      if (store.requests.length > MAX_REQUESTS) store.requests = store.requests.slice(-MAX_REQUESTS);
      persist();
      return sendJson(res, 200, { ok: true, pending: true });
    }

    if (action === 'accept' || action === 'decline') {
      const index = store.requests.findIndex((r) => r.from === otherId && r.to === account.id);
      if (!otherId || index < 0) return sendJson(res, 404, { error: 'That request is no longer there.' });
      store.requests.splice(index, 1);
      if (action === 'accept') {
        if (Object.keys(me.friends).length >= MAX_FRIENDS) {
          persist();
          return sendJson(res, 409, { error: 'Your friend list is full.' });
        }
        const t = now();
        me.friends[otherId] = { since: t, share: 'off', until: null, emergency: false }; // sharing is opt-in
        user(otherId).friends[account.id] = { since: t, share: 'off', until: null, emergency: false };
      }
      persist();
      return sendJson(res, 200, { ok: true });
    }

    if (action === 'remove') {
      if (!otherId || !areFriends(account.id, otherId)) return sendJson(res, 404, { error: 'That friend is no longer in your list.' });
      delete me.friends[otherId];
      delete me.frozen[otherId];
      delete user(otherId).friends[account.id];
      delete user(otherId).frozen[account.id];
      store.requests = store.requests.filter((r) => !((r.from === account.id && r.to === otherId) || (r.from === otherId && r.to === account.id)));
      persist();
      return sendJson(res, 200, { ok: true });
    }

    if (action === 'share') {
      const mode = typeof body.mode === 'string' ? body.mode : '';
      if (!SHARE_MODES.has(mode)) return sendJson(res, 400, { error: 'Choose off, 1 hour or until I arrive.' });
      if (!otherId || !areFriends(account.id, otherId)) return sendJson(res, 404, { error: 'That friend is no longer in your list.' });
      const t = now();
      me.friends[otherId].share = mode;
      me.friends[otherId].until = mode === 'hour' ? t + HOUR_MS : mode === 'arrive' ? t + ARRIVE_MAX_MS : null;
      persist();
      return sendJson(res, 200, { ok: true, share: { mode: me.friends[otherId].share, until: me.friends[otherId].until } });
    }

    if (action === 'pause') {
      me.paused = body.paused === true;
      if (me.paused) locations.delete(account.id); // ghost mode: forget the last spot at once
      persist();
      return sendJson(res, 200, { ok: true, paused: me.paused });
    }

    if (action === 'freeze') {
      if (!otherId || !areFriends(account.id, otherId)) return sendJson(res, 404, { error: 'That friend is no longer in your list.' });
      if (body.frozen === true) me.frozen[otherId] = true;
      else delete me.frozen[otherId];
      persist();
      return sendJson(res, 200, { ok: true, frozen: me.frozen[otherId] === true });
    }

    if (action === 'emergency') {
      if (!otherId || !areFriends(account.id, otherId)) return sendJson(res, 404, { error: 'That friend is no longer in your list.' });
      me.friends[otherId].emergency = body.emergency === true;
      persist();
      return sendJson(res, 200, { ok: true, emergency: me.friends[otherId].emergency === true });
    }

    if (action === 'location') {
      const lng = Number(body.lng);
      const lat = Number(body.lat);
      if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lng) > 180 || Math.abs(lat) > 90) {
        return sendJson(res, 400, { error: 'bad position' });
      }
      const battery = body.battery != null && Number.isFinite(Number(body.battery)) ? Math.min(100, Math.max(0, Math.round(Number(body.battery)))) : null;
      const acc = body.acc != null && Number.isFinite(Number(body.acc)) ? Math.max(0, Math.round(Number(body.acc))) : null;
      const sos = body.sos === true;
      if (sos) sosUntil.set(account.id, now() + SOS_ACTIVE_MS);
      if (me.paused && !sos) return sendJson(res, 200, { ok: true, ignored: 'paused' });
      locations.set(account.id, { lng, lat, battery, acc, at: now() });
      return sendJson(res, 200, { ok: true });
    }

    if (action === 'sos') {
      if (body.active === true) sosUntil.set(account.id, now() + SOS_ACTIVE_MS);
      else sosUntil.delete(account.id);
      if (body.active !== true && me.paused) locations.delete(account.id);
      return sendJson(res, 200, { ok: true, active: sosActive(account.id) });
    }

    return sendJson(res, 404, { error: 'not found' });
  }

  /**
   * Removes a deleted account from the friend graph: its code, friend list, share settings,
   * pause and freeze settings, live position, SOS flag and open requests, and unlinks it from
   * every friend's list.
   */
  function removeAccount(uid) {
    if (!uid || typeof uid !== 'string') return;
    let changed = false;
    if (store.codes[uid] !== undefined) {
      delete store.codes[uid];
      changed = true;
    }
    for (const other of Object.values(store.users)) {
      if (!other || typeof other !== 'object') continue;
      if (other.friends && Object.prototype.hasOwnProperty.call(other.friends, uid)) {
        delete other.friends[uid];
        changed = true;
      }
      if (other.frozen && Object.prototype.hasOwnProperty.call(other.frozen, uid)) {
        delete other.frozen[uid];
        changed = true;
      }
    }
    if (store.users[uid] !== undefined) {
      delete store.users[uid];
      changed = true;
    }
    const kept = store.requests.filter((r) => !r || (r.from !== uid && r.to !== uid));
    if (kept.length !== store.requests.length) {
      store.requests = kept;
      changed = true;
    }
    locations.delete(uid);
    sosUntil.delete(uid);
    if (changed) persist();
  }

  return { handle, view, sosActive, emergencyWatchers, removeAccount };
}
