/**
 * Koro Maps relay. Self-hosted, no database, no third-party runtime service: one
 * Node process keeps live group drives in memory while people are connected,
 * saves them to a small JSON file (GROUP_FILE, default relay/.data/groups.json)
 * so a restart does not wipe an active drive, and keeps optional accounts in a
 * small JSON file (relay/.data/accounts.json). Built-ins only.
 *
 *   GET  /api/health
 *   GET  /api/ptv/live?lat=&lng=&date=DDMMYYYY&max=   next departures near a point (needs PTV_DEV_ID, PTV_API_KEY; see relay/ptv.mjs)
 *   GET  /api/group/:room/events?client=&name=&role=   Server-Sent Events stream of the room state
 *   GET  /api/group/:room/status?client=               { joined, full, members } why a stream was refused
 *   POST /api/group/:room/location  { client, lng, lat }
 *   POST /api/group/:room/request   { client, id, type, lng, lat }
 *   POST /api/group/:room/vote      { client, requestId, vote: 'accept' | 'decline' }
 *   POST /api/group/:room/leave     { client }   the tab left (closed plan, offline, tab closed)
 *   GET  /api/push/key
 *   POST /api/push/subscribe        { endpoint, keys: { p256dh, auth } }
 *   POST /api/push/unsubscribe      { endpoint }
 *   POST /api/invites/notify        { to, url, destination }  signed-in host -> friend's devices
 *   … /api/friends/* (see relay/friends.mjs): friend codes, requests, live positions (RAM only), share timers, pause, freeze, emergency contacts
 *   … /api/sos/upload and /api/sos/inbox (see relay/sos.mjs): SOS relay board (RAM only)
 *   GET  /api/hazards?north=&south=&east=&west= and POST /api/hazards (see relay/hazards.mjs): driver road reports (RAM only)
 *   …and /api/auth/* (see relay/auth.mjs): optional accounts, email + password,
 *   plus Google/Facebook sign-in when their keys are set.
 *
 * With STATIC_DIR set it also serves the built web client, so one process runs
 * the whole app (`PORT=3000 STATIC_DIR=client/dist node relay/server.mjs`).
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { evaluateRequest } from './decide.mjs';
import { createAuth } from './auth.mjs';
import { createUpstashStore, restoreRemote, upstashConfigFromEnv } from './remote.mjs';
import { createPushService } from './push.mjs';
import { createPtvClient, parseLiveQuery, ptvErrorText } from './ptv.mjs';
import { createFriends } from './friends.mjs';
import { createSosRelay } from './sos.mjs';
import { createHazardsRelay } from './hazards.mjs';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROOM_RE = /^[a-z0-9]{6,24}$/;
const CLIENT_RE = /^[a-z0-9]{6,24}$/i;
const REQUEST_RE = /^[a-z0-9]{6,24}$/i;
const STOP_TYPES = new Set(['lookout', 'food', 'fuel', 'other']);
const MAX_BODY = 16 * 1024;
const MAX_OPEN_REQUESTS = 12;
const MAX_MEMBERS = 16;
const HEARTBEAT_MS = 20_000;
const CLEANUP_MS = 5 * 60_000;
/** A saved room untouched for a day is dropped when the relay next starts. */
const ROOM_MAX_AGE_MS = 24 * 60 * 60_000;
const REQUEST_STATUSES = new Set(['open', 'accepted', 'declined']);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.geojson': 'application/geo+json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.gz': 'application/gzip',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

/** Names are shown next to a dot on other people's maps: strip control characters and cap the length. */
const cleanText = (value, max) =>
  typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** Heading text in an invite link: an address keeps its locality and postcode (up to "Bridgewater on Loddon 3516"). */
const INVITE_KLASS_MAX = 40;

/**
 * Accepts only an invite link for this site and returns its canonical form.
 * The link must carry a decodable v1/v2/v3/v4 invite payload on the app path.
 */
function inviteLinkFor(rawUrl, origin) {
  if (typeof rawUrl !== 'string' || rawUrl.length > 8000) return null;
  let link;
  try {
    link = new URL(rawUrl);
  } catch {
    return null;
  }
  if (link.origin !== origin || link.username || link.password || link.search) return null;
  if (link.pathname !== '/' && link.pathname !== '/index.html') return null;
  const match = /^#drive=([A-Za-z0-9_-]{4,6000})$/.exec(link.hash);
  if (!match) return null;
  let invite;
  try {
    invite = JSON.parse(Buffer.from(match[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!Array.isArray(invite) || typeof invite[1] !== 'string' || !invite[1] || !['s', 't', 'r', 'a'].includes(invite[2])) return null;
  const version = invite[0];
  if (version === 1 ? invite.length !== 6 && invite.length !== 7
    : version === 2 ? invite.length !== 8
      : version === 3 ? invite.length !== 9
        : version === 4 ? invite.length !== 10
          : true) return null;
  if (version === 4) {
    const [, , , , , , klass, room, activity, stops] = invite;
    if (typeof klass !== 'string' || klass.length > INVITE_KLASS_MAX) return null;
    if (typeof room !== 'string' || (room !== '' && !/^[a-z0-9]{6,24}$/.test(room))) return null;
    if (typeof activity !== 'string' || (activity !== '' && !['car', 'mtb', 'roadbike', 'walk', 'pt'].includes(activity))) return null;
    if (!Array.isArray(stops) || stops.length > 20) return null;
    for (const stop of stops) {
      if (!Array.isArray(stop) || stop.length !== 5) return null;
      const [stopName, stopKind, stopLng, stopLat, stopKlass] = stop;
      if (typeof stopName !== 'string' || !stopName || stopName.length > 80) return null;
      if (!['s', 't', 'r', 'a'].includes(stopKind)) return null;
      if (typeof stopLng !== 'number' || !Number.isFinite(stopLng) || Math.abs(stopLng) > 180) return null;
      if (typeof stopLat !== 'number' || !Number.isFinite(stopLat) || Math.abs(stopLat) > 90) return null;
      if (typeof stopKlass !== 'string' || stopKlass.length > INVITE_KLASS_MAX) return null;
    }
  }
  return `${origin}/#drive=${match[1]}`;
}

export function createRelayServer({ staticDir = null, idleMs = 30 * 60_000, auth = {}, push = {}, group = {}, ptv = null, friends = {}, sos = {}, hazards = {} } = {}) {
  /** room id -> { id, members: Map<clientId, member>, requests: Map<requestId, request>, hostId, lastActive } */
  const rooms = new Map();
  /** Where live group drives are saved so a relay restart keeps them. Null = memory only. */
  const groupFile = group?.file ? path.resolve(group.file) : null;
  /** Optional accounts (email + password, Google, Facebook). Memory-only unless auth.file is set. */
  const accounts = createAuth(auth ?? {});
  /** Web Push subscriptions and keys; no disk writes unless push.file / push.vapidFile is set. */
  const pushService = createPushService({ ...push, publicUrl: push.publicUrl ?? auth?.publicUrl ?? null });
  /** Friends, share timers and live pins; positions stay in RAM, the social graph is saved to friends.file. */
  const friendsService = createFriends({ accounts, file: friends?.file ?? null, now: friends.now, onPersist: friends?.onPersist ?? null });
  // Deleting an account also removes its friend links, friend code and push subscriptions.
  accounts.onAccountDeleted((id) => {
    friendsService.removeAccount(id);
    pushService.removeAccount(id);
  });
  /** SOS codes that already sent an emergency-contact push, so retries do not repeat it. */
  const sosAlerted = new Set();
  /** SOS relay board: RAM only, hands SOS codes between phones and pushes emergency contacts. */
  const sosRelay = createSosRelay({
    now: sos?.now,
    onUpload: (info) => {
      if (info.via === 'self') void alertEmergencyContacts(info.code, info.req);
    },
  });
  /** Driver road reports (road closed or hazard): RAM only, see relay/hazards.mjs. */
  const hazardsRelay = createHazardsRelay({ now: hazards.now });
  /**
   * Live public transport check (relay/ptv.mjs). Reads PTV_DEV_ID and PTV_API_KEY from
   * the environment unless a caller passes its own env / fetch / clock (tests do).
   */
  const ptvClient = createPtvClient(
    ptv
      ? { env: ptv.env ?? {}, fetchImpl: ptv.fetchImpl, now: ptv.now }
      : { env: { PTV_DEV_ID: process.env.PTV_DEV_ID, PTV_API_KEY: process.env.PTV_API_KEY } },
  );
  /** Recent invite notification times per host account (ten per ten minutes). */
  const inviteNotices = new Map();

  function allowInviteNotice(userId) {
    const now = Date.now();
    const recent = (inviteNotices.get(userId) ?? []).filter((at) => now - at < 10 * 60_000);
    if (recent.length >= 10) {
      inviteNotices.set(userId, recent);
      return false;
    }
    recent.push(now);
    inviteNotices.set(userId, recent);
    return true;
  }

  function externalOrigin(req) {
    if (auth?.publicUrl) return new URL(auth.publicUrl.replace(/\/+$/, '')).origin;
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim();
    const secure = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
    return `${secure ? 'https' : 'http'}://${host}`;
  }

  /** Pushes a new SOS to the mutual friends the signed-in uploader marked as emergency contacts. */
  async function alertEmergencyContacts(code, req) {
    if (sosAlerted.has(code)) return;
    const uploader = accounts.currentAccount(req);
    if (!uploader) return;
    const watchers = friendsService.emergencyWatchers(uploader.id).filter((id) => id !== uploader.id);
    if (watchers.length === 0) return;
    sosAlerted.add(code);
    if (sosAlerted.size > 500) {
      const oldest = sosAlerted.values().next().value;
      if (oldest != null) sosAlerted.delete(oldest);
    }
    let path = '/';
    try {
      const ref = new URL(String(req.headers.referer || ''));
      if (ref.origin === externalOrigin(req)) {
        path = ref.pathname.endsWith('/') ? ref.pathname : ref.pathname.replace(/[^/]*$/, '') || '/';
      }
    } catch {
      // No referer: the app is served from the site root.
    }
    const name = typeof uploader.name === 'string' && uploader.name.trim() ? uploader.name.trim().slice(0, 80) : 'A Koro Maps user';
    const payload = {
      kind: 'sos',
      title: `SOS from ${name}`,
      body: 'An emergency contact started an SOS. Tap to see their position and details.',
      url: `${path}#sos=${code}`,
      code,
    };
    await Promise.all(watchers.map(async (id) => {
      try {
        await pushService.notify(id, payload, { urgency: 'high', ttlSeconds: 48 * 60 * 60 });
      } catch {
        // One failed device must not stop the other emergency contacts.
      }
    }));
  }

  const sendJson = (res, code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  /**
   * Saves every room, member position and request to the group file. Written to a
   * temp file and renamed, so a crash mid-write cannot leave a half file behind.
   * When remote storage is on, the same JSON is queued for the remote copy.
   */
  function persistRooms() {
    if (!groupFile && !group?.onPersist) return;
    const body = {
      v: 1,
      savedAt: Date.now(),
      rooms: [...rooms.values()].map((room) => ({
        id: room.id,
        hostId: room.hostId,
        lastActive: room.lastActive,
        members: [...room.members.values()].map(({ res, ...member }) => member),
        requests: [...room.requests.values()],
      })),
    };
    if (groupFile) {
      try {
        fs.mkdirSync(path.dirname(groupFile), { recursive: true });
        const tmp = `${groupFile}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(body));
        fs.renameSync(tmp, groupFile);
      } catch {
        // Read-only disk: live drives still work for this run.
      }
    }
    if (group?.onPersist) {
      try {
        group.onPersist(JSON.stringify(body));
      } catch {
        // Remote storage is best effort; the local copy was written above.
      }
    }
  }

  /**
   * Reads the saved rooms on start. Anything malformed is skipped rather than trusted,
   * a member whose last position is older than the idle window is dropped (a restart
   * must not show hours-old dots as live), and rooms untouched for a day are dropped.
   */
  function loadRooms() {
    if (!groupFile) return;
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(groupFile, 'utf8'));
    } catch {
      return;
    }
    if (!parsed || !Array.isArray(parsed.rooms)) return;
    const t = Date.now();
    for (const raw of parsed.rooms) {
      if (!raw || typeof raw.id !== 'string' || !ROOM_RE.test(raw.id)) continue;
      if (typeof raw.lastActive !== 'number' || !Number.isFinite(raw.lastActive) || t - raw.lastActive > ROOM_MAX_AGE_MS) continue;
      const members = new Map();
      for (const m of Array.isArray(raw.members) ? raw.members : []) {
        if (!m || typeof m.id !== 'string' || !CLIENT_RE.test(m.id)) continue;
        if (typeof m.at !== 'number' || !Number.isFinite(m.at) || t - m.at > idleMs) continue;
        members.set(m.id, {
          id: m.id,
          name: cleanText(m.name, 20) || 'Guest',
          role: m.role === 'host' ? 'host' : 'member',
          lng: typeof m.lng === 'number' && Number.isFinite(m.lng) && Math.abs(m.lng) <= 180 ? m.lng : null,
          lat: typeof m.lat === 'number' && Number.isFinite(m.lat) && Math.abs(m.lat) <= 90 ? m.lat : null,
          at: m.at,
          res: null,
        });
      }
      const requests = new Map();
      for (const r of Array.isArray(raw.requests) ? raw.requests : []) {
        if (!r || typeof r.id !== 'string' || !REQUEST_RE.test(r.id)) continue;
        if (typeof r.by !== 'string' || !CLIENT_RE.test(r.by)) continue;
        if (!STOP_TYPES.has(r.type)) continue;
        const lng = Number(r.lng);
        const lat = Number(r.lat);
        if (!Number.isFinite(lng) || Math.abs(lng) > 180 || !Number.isFinite(lat) || Math.abs(lat) > 90) continue;
        const accept = (Array.isArray(r.votes?.accept) ? r.votes.accept : []).filter((c) => typeof c === 'string' && CLIENT_RE.test(c));
        const decline = (Array.isArray(r.votes?.decline) ? r.votes.decline : []).filter((c) => typeof c === 'string' && CLIENT_RE.test(c));
        const request = {
          id: r.id,
          by: r.by,
          byName: cleanText(r.byName, 20) || 'Guest',
          type: r.type,
          lng,
          lat,
          status: REQUEST_STATUSES.has(r.status) ? r.status : 'open',
          votes: { accept, decline },
          createdAt: typeof r.createdAt === 'number' && Number.isFinite(r.createdAt) ? r.createdAt : t,
        };
        if (typeof r.decidedAt === 'number' && Number.isFinite(r.decidedAt)) request.decidedAt = r.decidedAt;
        requests.set(r.id, request);
      }
      if (members.size === 0 && requests.size === 0) continue;
      rooms.set(raw.id, {
        id: raw.id,
        members,
        requests,
        hostId: typeof raw.hostId === 'string' && CLIENT_RE.test(raw.hostId) ? raw.hostId : null,
        lastActive: raw.lastActive,
      });
    }
  }

  function snapshot(room) {
    return {
      room: room.id,
      members: [...room.members.values()].map((m) => ({ id: m.id, name: m.name, role: m.role, lng: m.lng, lat: m.lat, at: m.at })),
      requests: [...room.requests.values()],
      serverTime: Date.now(),
    };
  }

  function broadcast(room) {
    room.lastActive = Date.now();
    persistRooms();
    const frame = `event: state\ndata: ${JSON.stringify(snapshot(room))}\n\n`;
    for (const m of room.members.values()) {
      try {
        m.res.write(frame);
      } catch {
        // The socket is gone; its close handler removes the member.
      }
    }
  }

  /** Settle every open request that the current members and votes already decide. */
  function settleRoom(room) {
    const memberIds = [...room.members.keys()];
    let changed = false;
    for (const r of room.requests.values()) {
      if (r.status !== 'open') continue;
      const outcome = evaluateRequest({ requesterId: r.by, memberIds, votes: r.votes });
      if (outcome.status !== 'open') {
        r.status = outcome.status;
        r.decidedAt = Date.now();
        changed = true;
      }
    }
    return changed;
  }

  /**
   * Removes a member, settles any vote the change decides, and tells the rest.
   * With closedRes, only that stream's member is removed (a newer stream may have
   * replaced it); without it the member is leaving on purpose, so their stream ends too.
   */
  function dropMember(room, client, closedRes = null) {
    const member = room.members.get(client);
    if (!member || (closedRes && member.res !== closedRes)) return false;
    room.members.delete(client);
    if (!closedRes && member.res) {
      try {
        member.res.end();
      } catch {
        // The stream is already closed.
      }
    }
    // A member who left is no longer part of the vote: take their vote back out of
    // every open request so the people still in the drive decide it. An open request
    // goes with the member who asked for it: the rest do not add a stop for someone
    // who is no longer in the drive. Settled requests stay in the history.
    for (const [id, r] of room.requests) {
      if (r.status !== 'open') continue;
      if (r.by === client) {
        room.requests.delete(id);
        continue;
      }
      r.votes.accept = r.votes.accept.filter((c) => c !== client);
      r.votes.decline = r.votes.decline.filter((c) => c !== client);
    }
    room.lastActive = Date.now();
    settleRoom(room);
    if (room.members.size === 0 && room.requests.size === 0) {
      rooms.delete(room.id);
      persistRooms();
    } else broadcast(room);
    return true;
  }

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
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch {
          resolve(null);
        }
      });
      req.on('error', () => resolve(null));
    });
  }

  function joinEvents(req, res, url, roomId) {
    const client = url.searchParams.get('client') ?? '';
    if (!CLIENT_RE.test(client)) return sendJson(res, 400, { error: 'bad client' });
    let room = rooms.get(roomId);
    if (!room) {
      room = { id: roomId, members: new Map(), requests: new Map(), hostId: null, lastActive: Date.now() };
      rooms.set(roomId, room);
    }
    const existing = room.members.get(client);
    if (!existing && room.members.size >= MAX_MEMBERS) return sendJson(res, 409, { error: 'group full' });

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 2500\n\n');

    const name = cleanText(url.searchParams.get('name'), 20) || existing?.name || 'Guest';
    const askedRole = url.searchParams.get('role') === 'host' ? 'host' : 'member';
    // The host is remembered for the life of the room: the same tab that left the
    // drive gets the host back when it reopens the invite link, and a host's browser
    // that claims the room while no host is in it takes the badge. A claim made while
    // a host is present is ignored, so other people who open the link are members.
    const hostPresent = [...room.members.values()].some((m) => m.role === 'host' && m.id !== client);
    if (askedRole === 'host' && !hostPresent) room.hostId = client;
    const role = existing?.role === 'host' || room.hostId === client ? 'host' : 'member';
    const member = existing ?? { id: client, name, role, lng: null, lat: null, at: Date.now(), res: null };
    // A rename or reconnect replaces the old stream with the same member: point the
    // member at the new stream before closing the old one, so the old stream's close
    // handler cannot remove the member that just reconnected (and prune their votes
    // from open stop requests).
    const oldRes = existing?.res ?? null;
    member.name = name;
    member.role = role;
    member.res = res;
    if (oldRes && oldRes !== res) {
      try {
        oldRes.end();
      } catch {
        // Old stream already closed.
      }
    }
    room.members.set(client, member);
    broadcast(room);

    const beat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        // Closed.
      }
    }, HEARTBEAT_MS);

    req.on('close', () => {
      clearInterval(beat);
      // Nothing to do when the stream was replaced by a newer connection or the room is already gone.
      const currentRoom = rooms.get(roomId);
      if (currentRoom) dropMember(currentRoom, client, res);
    });
  }

  async function handleApi(req, res, url) {
    const parts = url.pathname.split('/').filter(Boolean); // api / group / :room / :action
    if (parts.length === 2 && parts[1] === 'health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, rooms: rooms.size });
    }
    if (parts.length === 3 && parts[1] === 'ptv' && parts[2] === 'live') {
      if (req.method !== 'GET') return sendJson(res, 405, { ok: false, reason: 'method_not_allowed' });
      const query = parseLiveQuery(url.searchParams);
      if (!query) return sendJson(res, 400, { ok: false, reason: 'bad_request' });
      if (!ptvClient.configured) return sendJson(res, 200, { ok: false, reason: 'not_configured' });
      try {
        return sendJson(res, 200, await ptvClient.live(query));
      } catch (err) {
        return sendJson(res, 502, { ok: false, reason: 'upstream_error', message: ptvErrorText(err) });
      }
    }
    if (parts.length >= 2 && parts[1] === 'auth') return accounts.handle(req, res, url);
    if (parts.length >= 2 && parts[1] === 'friends') return friendsService.handle(req, res, url);
    if (parts.length >= 2 && parts[1] === 'sos') return sosRelay.handle(req, res, url);
    if (parts.length >= 2 && parts[1] === 'hazards') return hazardsRelay.handle(req, res, url);

    if (parts.length === 3 && parts[1] === 'push' && parts[2] === 'key') {
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'method not allowed' });
      return sendJson(res, 200, { ok: true, key: pushService.publicKey });
    }

    if (parts.length === 3 && parts[1] === 'push' && (parts[2] === 'subscribe' || parts[2] === 'unsubscribe')) {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' });
      const account = accounts.currentAccount(req);
      if (!account) return sendJson(res, 401, { error: 'Sign in to turn on drive notifications.' });
      const body = await readJson(req);
      if (!body || typeof body !== 'object') return sendJson(res, 400, { error: 'bad body' });
      if (parts[2] === 'subscribe') {
        const count = pushService.subscribe(account.id, body);
        if (count === null) return sendJson(res, 400, { error: 'This browser sent a notification subscription the relay cannot use.' });
        return sendJson(res, 200, { ok: true, count });
      }
      const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
      if (!endpoint) return sendJson(res, 400, { error: 'bad endpoint' });
      return sendJson(res, 200, { ok: true, count: pushService.unsubscribe(account.id, endpoint) });
    }

    if (parts.length === 3 && parts[1] === 'invites' && parts[2] === 'notify') {
      if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' });
      const host = accounts.currentAccount(req);
      if (!host) return sendJson(res, 401, { error: 'Sign in to send a drive notification.' });
      const body = await readJson(req);
      if (!body || typeof body !== 'object') return sendJson(res, 400, { error: 'bad body' });
      const email = typeof body.to === 'string' ? body.to.trim().toLowerCase() : '';
      if (!EMAIL_RE.test(email) || email.length > 120) return sendJson(res, 400, { error: 'Enter a valid email address.' });
      const target = accounts.findByEmail(email);
      if (!target) return sendJson(res, 404, { error: 'No Koro Maps account uses that email address.' });
      if (target.id === host.id) return sendJson(res, 400, { error: "That is your own account. Enter your friend's email." });
      const link = inviteLinkFor(body.url, externalOrigin(req));
      if (!link) {
        return sendJson(res, 400, { error: 'The invite link is not for this Koro Maps site. Reload Koro Maps and try again.' });
      }
      if (pushService.subscriberCount(target.id) === 0) {
        return sendJson(res, 409, { error: 'That account has no drive notifications turned on. Ask them to turn on Drive notifications in Account, or copy the link instead.' });
      }
      if (!allowInviteNotice(host.id)) {
        return sendJson(res, 429, { error: 'Too many notifications. Wait a few minutes and try again.' });
      }
      const destination = cleanText(body.destination, 80) || 'a destination';
      try {
        const result = await pushService.notify(target.id, {
          title: `${host.name} invited you to a drive`,
          body: `Drive to ${destination}. Tap to open the invite.`,
          url: link,
        });
        if (result.sent > 0) return sendJson(res, 200, { ok: true, sent: result.sent });
        if (result.removed > 0) {
          return sendJson(res, 409, { error: 'Their notifications have expired. Ask them to open Koro Maps and turn drive notifications on again.' });
        }
        return sendJson(res, 502, { error: 'The notification service could not be reached. Try again or copy the link.' });
      } catch {
        return sendJson(res, 502, { error: 'The notification service could not be reached. Try again or copy the link.' });
      }
    }

    if (parts.length !== 4 || parts[1] !== 'group') return sendJson(res, 404, { error: 'not found' });
    const roomId = parts[2];
    const action = parts[3];
    if (!ROOM_RE.test(roomId)) return sendJson(res, 400, { error: 'bad room' });
    if (req.method === 'GET' && action === 'events') return joinEvents(req, res, url, roomId);
    if (req.method === 'GET' && action === 'status') {
      // A refused event stream (409, group full) looks like a dead relay to the browser.
      // The tab asks here so it can tell the person the drive is full instead.
      const statusRoom = rooms.get(roomId);
      const statusClient = url.searchParams.get('client') ?? '';
      const joined = !!statusRoom?.members.has(statusClient);
      return sendJson(res, 200, {
        ok: true,
        joined,
        full: !!statusRoom && !joined && statusRoom.members.size >= MAX_MEMBERS,
        members: statusRoom ? statusRoom.members.size : 0,
      });
    }
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' });

    const body = await readJson(req);
    if (!body || typeof body !== 'object') return sendJson(res, 400, { error: 'bad body' });
    const room = rooms.get(roomId);
    if (!room) return sendJson(res, 404, { error: 'no such group drive' });
    const client = typeof body.client === 'string' ? body.client : '';
    if (action === 'leave') {
      // The tab left on purpose. Some proxies keep the event stream open after a tab
      // closes, so do not wait for the socket to drop: remove the member now.
      dropMember(room, client);
      return sendJson(res, 200, { ok: true });
    }
    const member = room.members.get(client);
    if (!member) return sendJson(res, 403, { error: 'join the group drive first' });

    if (action === 'location') {
      const lng = Number(body.lng);
      const lat = Number(body.lat);
      if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lng) > 180 || Math.abs(lat) > 90) {
        return sendJson(res, 400, { error: 'bad position' });
      }
      member.lng = lng;
      member.lat = lat;
      member.at = Date.now();
      broadcast(room);
      return sendJson(res, 200, { ok: true });
    }

    if (action === 'request') {
      const id = typeof body.id === 'string' ? body.id : '';
      if (!REQUEST_RE.test(id)) return sendJson(res, 400, { error: 'bad request id' });
      if (room.requests.has(id)) return sendJson(res, 409, { error: 'duplicate request' });
      const open = [...room.requests.values()].filter((r) => r.status === 'open').length;
      if (open >= MAX_OPEN_REQUESTS) return sendJson(res, 409, { error: 'too many open requests' });
      const type = STOP_TYPES.has(body.type) ? body.type : null;
      const lng = Number(body.lng);
      const lat = Number(body.lat);
      if (!type || !Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lng) > 180 || Math.abs(lat) > 90) {
        return sendJson(res, 400, { error: 'bad stop' });
      }
      room.requests.set(id, {
        id,
        by: client,
        byName: member.name,
        type,
        lng,
        lat,
        status: 'open',
        votes: { accept: [], decline: [] },
        createdAt: Date.now(),
      });
      broadcast(room);
      return sendJson(res, 200, { ok: true });
    }

    if (action === 'vote') {
      const id = typeof body.requestId === 'string' ? body.requestId : '';
      const vote = body.vote === 'accept' || body.vote === 'decline' ? body.vote : null;
      if (!vote) return sendJson(res, 400, { error: 'bad vote' });
      const r = room.requests.get(id);
      if (!r) return sendJson(res, 404, { error: 'no such request' });
      if (r.status !== 'open') return sendJson(res, 409, { error: 'request already settled' });
      if (r.by === client) return sendJson(res, 403, { error: 'the requester does not vote on their own stop' });
      // One vote per member; a member may change it while the request is open.
      r.votes.accept = r.votes.accept.filter((c) => c !== client);
      r.votes.decline = r.votes.decline.filter((c) => c !== client);
      r.votes[vote].push(client);
      const outcome = evaluateRequest({ requesterId: r.by, memberIds: [...room.members.keys()], votes: r.votes });
      if (outcome.status !== 'open') {
        r.status = outcome.status;
        r.decidedAt = Date.now();
      }
      broadcast(room);
      return sendJson(res, 200, { ok: true, status: r.status });
    }

    return sendJson(res, 404, { error: 'not found' });
  }

  function serveStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method not allowed');
      return;
    }
    let rel;
    try {
      rel = decodeURIComponent(pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad request');
      return;
    }
    if (rel === '/') rel = '/index.html';
    const root = path.resolve(staticDir);
    const file = path.resolve(root, '.' + rel);
    if (file !== root && !file.startsWith(root + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }
    fs.stat(file, (err, stat) => {
      if (err || !stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      const ext = path.extname(file).toLowerCase();
      const noCache = file.endsWith('index.html') || file.endsWith('sw.js');
      // The app's "Check for updates" reads the file tag from a HEAD to the timetable:
      // without ETag or Last-Modified it cannot tell that a newer file was put here.
      res.writeHead(200, {
        'Content-Type': MIME[ext] ?? 'application/octet-stream',
        'Content-Length': stat.size,
        'Cache-Control': noCache ? 'no-cache' : 'public, max-age=3600',
        'ETag': `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`,
        'Last-Modified': stat.mtime.toUTCString(),
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(file).pipe(res);
    });
  }

  const server = http.createServer((req, res) => {
    let url;
    try {
      url = new URL(req.url ?? '/', 'http://relay.local');
    } catch {
      res.writeHead(400);
      res.end();
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      handleApi(req, res, url).catch(() => {
        if (!res.headersSent) sendJson(res, 500, { error: 'server error' });
        else {
          try {
            res.end();
          } catch {
            // Already closed.
          }
        }
      });
      return;
    }
    if (staticDir) {
      serveStatic(req, res, url.pathname);
      return;
    }
    sendJson(res, 404, { error: 'not found' });
  });

  loadRooms();

  const cleanup = setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const [id, room] of rooms) {
      if (room.members.size === 0 && now - room.lastActive > idleMs) {
        rooms.delete(id);
        changed = true;
      } else if (now - room.lastActive > ROOM_MAX_AGE_MS) {
        rooms.delete(id);
        changed = true;
      }
    }
    if (changed) persistRooms();
  }, CLEANUP_MS);
  cleanup.unref();
  server.on('close', () => clearInterval(cleanup));

  return server;
}

const isMain = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isMain) {
  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || '0.0.0.0';
  const staticDir = process.env.STATIC_DIR ? path.resolve(process.env.STATIC_DIR) : null;
  const here = path.dirname(fileURLToPath(import.meta.url));
  const accountsFile = process.env.ACCOUNTS_FILE ? path.resolve(process.env.ACCOUNTS_FILE) : path.join(here, '.data', 'accounts.json');
  const friendsFile = process.env.FRIENDS_FILE ? path.resolve(process.env.FRIENDS_FILE) : path.join(here, '.data', 'friends.json');
  const groupFile = process.env.GROUP_FILE ? path.resolve(process.env.GROUP_FILE) : path.join(here, '.data', 'groups.json');
  const pushFile = process.env.PUSH_FILE ? path.resolve(process.env.PUSH_FILE) : path.join(here, '.data', 'push.json');
  const vapidFile = process.env.VAPID_FILE ? path.resolve(process.env.VAPID_FILE) : path.join(here, '.data', 'vapid.json');
  // Optional free remote storage (Upstash Redis REST): on a host without a disk,
  // restore the state files before the services read them and mirror every save.
  let remote = null;
  try {
    const remoteConfig = upstashConfigFromEnv(process.env);
    if (remoteConfig) {
      remote = createUpstashStore(remoteConfig);
      const restored = await restoreRemote(remote, {
        'accounts.json': accountsFile,
        'friends.json': friendsFile,
        'groups.json': groupFile,
        'push.json': pushFile,
        'vapid.json': vapidFile,
      });
      if (restored.seeded.length > 0) await remote.flush(8000);
      console.log(`remote store: on · ${restored.restored} file(s) restored${restored.seeded.length ? ` · ${restored.seeded.length} local file(s) sent` : ''}`);
    } else {
      console.log('remote store: off (set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN to keep data across restarts)');
    }
  } catch (err) {
    console.error(`remote store failed: ${err?.message ?? err}`);
    process.exit(1);
  }
  // Account emails (verification codes, password reset): POST them as JSON to
  // MAIL_WEBHOOK_URL when set (an operator's own mail bridge), else print them so a
  // self-hoster without a mail service can copy the code from the relay log.
  const mailWebhook = process.env.MAIL_WEBHOOK_URL || '';
  const mailToken = process.env.MAIL_WEBHOOK_TOKEN || '';
  const mail = mailWebhook ? async (message) => {
    const res = await fetch(mailWebhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(mailToken ? { Authorization: `Bearer ${mailToken}` } : {}) },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`mail webhook replied ${res.status}`);
  } : null;
  const auth = {
    file: accountsFile,
    publicUrl: process.env.PUBLIC_URL || null,
    google: { clientId: process.env.GOOGLE_CLIENT_ID || '', clientSecret: process.env.GOOGLE_CLIENT_SECRET || '' },
    facebook: { clientId: process.env.FACEBOOK_CLIENT_ID || '', clientSecret: process.env.FACEBOOK_CLIENT_SECRET || '' },
    mail,
    onPersist: remote ? (body) => remote.put('accounts.json', body) : null,
  };
  const push = {
    file: pushFile,
    vapidFile,
    subject: process.env.VAPID_SUBJECT || null,
    onPersist: remote ? (body) => remote.put('push.json', body) : null,
    onVapidPersist: remote ? (body) => remote.put('vapid.json', body) : null,
  };
  const group = {
    file: groupFile,
    onPersist: remote ? (body) => remote.put('groups.json', body) : null,
  };
  const friends = {
    file: friendsFile,
    onPersist: remote ? (body) => remote.put('friends.json', body) : null,
  };
  const server = createRelayServer({ staticDir, auth, push, group, friends });
  server.listen(port, host, () => {
    const id = Boolean(auth.google.clientId && auth.google.clientSecret);
    const fb = Boolean(auth.facebook.clientId && auth.facebook.clientSecret);
    const livePtv = Boolean((process.env.PTV_DEV_ID || '').trim() && (process.env.PTV_API_KEY || '').trim());
    console.log(`michi relay on http://${host}:${port}${staticDir ? ` · serving ${staticDir}` : ''} · accounts: email + password${id ? ', Google' : ''}${fb ? ', Facebook' : ''} · PTV live check: ${livePtv ? 'on' : 'off'} · remote store: ${remote ? 'on' : 'off'}`);
  });
  // On a deploy or spin-down, give queued remote writes a short chance to finish.
  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const finish = () => {
      remote?.close();
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 1_500).unref();
    };
    if (remote) Promise.resolve(remote.flush(6_000)).then(finish, finish);
    else finish();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
