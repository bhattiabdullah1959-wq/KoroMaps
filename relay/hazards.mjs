/**
 * Driver road reports for a self-hosted Koro Maps relay. Built-ins only, memory only.
 * A driver reports a road that is closed or a hazard at the position of their phone.
 * Other drivers on the same relay see the report while it lasts, and Koro Maps warns
 * them when it lies on their route.
 *
 *   GET  /api/hazards?north=&south=&east=&west=   active reports in a box, newest first, up to 200
 *   POST /api/hazards  { kind: 'closure' | 'hazard', lat, lng, client }   add a report
 *
 * A road closure lasts 60 minutes and a hazard lasts 30 minutes. A second report of
 * the same kind within 150 m and 10 minutes of a live report confirms it: the count
 * goes up and the report lasts longer, up to 3 hours after the first report. Reports
 * stay in RAM only; a relay restart clears them. A report carries only its kind, a
 * position rounded to about 11 m, and times: no name, account or IP address is
 * stored with it. Limits: 5 reports per client and 12 per IP address per 10 minutes.
 * The relay is not an official road authority and never closes or opens a road.
 */
import { randomBytes } from 'node:crypto';

const MAX_BODY = 2 * 1024;
const KINDS = new Set(['closure', 'hazard']);
/** How long a report lasts from the time it was made or last confirmed. */
const TTL_MS = { closure: 60 * 60_000, hazard: 30 * 60_000 };
/** Confirmations can extend a report up to this long after the first report. */
const MAX_LIFE_MS = 3 * 60 * 60_000;
const MAX_HAZARDS = 300;
const MAX_LIST = 200;
/** A second report this close to a live report of the same kind confirms it. */
const CONFIRM_M = 150;
const CONFIRM_WINDOW_MS = 10 * 60_000;
const CLIENT_LIMIT = 5;
const IP_LIMIT = 12;
const LIMIT_WINDOW_MS = 10 * 60_000;
const CLIENT_RE = /^[a-z0-9]{6,24}$/i;
/** The roads Koro Maps has: Victoria, with a small border margin (same box as the client). */
const BOX = { west: 140.6, south: -39.45, east: 150.55, north: -33.75 };

/** Position rounded to 4 decimal places, about 11 m: enough for a road, not for a person. */
const round4 = (v) => Math.round(v * 10_000) / 10_000;

function metresBetween(a, b) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(Math.max(0, s))));
}

function ipOf(req) {
  const raw = req.headers['x-forwarded-for'];
  const first = String(Array.isArray(raw) ? raw[0] : raw || '').split(',')[0].trim();
  return first || req.socket?.remoteAddress || 'unknown';
}

export function createHazardsRelay({ now = () => Date.now() } = {}) {
  /** id -> { id, kind, lat, lng, at, lastAt, expiresAt, confirms } */
  const hazards = new Map();
  /** Rate-limit stamps: client id -> [times], IP address -> [times]. */
  const clientHits = new Map();
  const ipHits = new Map();

  const view = (row) => ({
    id: row.id, kind: row.kind, lat: row.lat, lng: row.lng,
    at: row.at, expiresAt: row.expiresAt, confirms: row.confirms,
  });

  function prune() {
    const t = now();
    for (const [id, row] of hazards) if (row.expiresAt <= t) hazards.delete(id);
    for (const [key, hits] of clientHits) {
      const recent = hits.filter((at) => t - at < LIMIT_WINDOW_MS);
      if (recent.length === 0) clientHits.delete(key);
      else clientHits.set(key, recent);
    }
    for (const [key, hits] of ipHits) {
      const recent = hits.filter((at) => t - at < LIMIT_WINDOW_MS);
      if (recent.length === 0) ipHits.delete(key);
      else ipHits.set(key, recent);
    }
  }

  /** Counts one report against a key's limit; false when the limit is already reached. */
  function allow(map, key, limit, t) {
    const recent = (map.get(key) ?? []).filter((at) => t - at < LIMIT_WINDOW_MS);
    if (recent.length >= limit) {
      map.set(key, recent);
      return false;
    }
    recent.push(t);
    map.set(key, recent);
    return true;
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

  async function handle(req, res, url) {
    prune();
    const parts = url.pathname.split('/').filter(Boolean); // api / hazards
    if (parts.length !== 2 || parts[1] !== 'hazards') return sendJson(res, 404, { error: 'not found' });
    const t = now();

    if (req.method === 'GET') {
      const num = (name) => {
        const raw = url.searchParams.get(name);
        if (raw == null || raw === '') return NaN;
        const value = Number(raw);
        return Number.isFinite(value) ? value : NaN;
      };
      const south = num('south');
      const north = num('north');
      const west = num('west');
      const east = num('east');
      if (
        !(south < north) || !(west < east)
        || south < BOX.south || north > BOX.north || west < BOX.west || east > BOX.east
      ) {
        return sendJson(res, 400, { error: 'The area is not a box inside Victoria.' });
      }
      const rows = [...hazards.values()]
        .filter((row) => row.lat >= south && row.lat <= north && row.lng >= west && row.lng <= east)
        .sort((a, b) => b.at - a.at)
        .slice(0, MAX_LIST)
        .map(view);
      return sendJson(res, 200, { ok: true, hazards: rows, serverTime: t });
    }

    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method not allowed' });
    const body = await readJson(req);
    if (!body) return sendJson(res, 400, { error: 'bad body' });
    const kind = typeof body.kind === 'string' ? body.kind : '';
    if (!KINDS.has(kind)) return sendJson(res, 400, { error: 'Choose road closed or hazard.' });
    const lat = typeof body.lat === 'number' && Number.isFinite(body.lat) ? body.lat : NaN;
    const lng = typeof body.lng === 'number' && Number.isFinite(body.lng) ? body.lng : NaN;
    if (!(lat >= BOX.south && lat <= BOX.north && lng >= BOX.west && lng <= BOX.east)) {
      return sendJson(res, 400, { error: 'Koro Maps takes road reports inside Victoria only.' });
    }
    const client = typeof body.client === 'string' ? body.client : '';
    if (!CLIENT_RE.test(client)) return sendJson(res, 400, { error: 'bad client' });

    const ip = ipOf(req);
    if (!allow(clientHits, client, CLIENT_LIMIT, t) || !allow(ipHits, ip, IP_LIMIT, t)) {
      return sendJson(res, 429, { error: 'Too many road reports. Wait a few minutes and try again.' });
    }

    const pos = { lat: round4(lat), lng: round4(lng) };
    // Two drivers reporting the same thing within 150 m and 10 minutes is normal:
    // the second report confirms the first instead of adding a second pin.
    let existing = null;
    for (const row of hazards.values()) {
      if (row.kind !== kind) continue;
      if (t - row.lastAt > CONFIRM_WINDOW_MS) continue;
      if (metresBetween(pos, row) <= CONFIRM_M) {
        existing = row;
        break;
      }
    }
    if (existing) {
      existing.confirms += 1;
      existing.lastAt = t;
      existing.expiresAt = Math.min(existing.at + MAX_LIFE_MS, t + TTL_MS[kind]);
      return sendJson(res, 200, { ok: true, confirmed: true, hazard: view(existing), serverTime: t });
    }

    // The board has a fixed size: when it is full the least recently reported pin makes room.
    if (hazards.size >= MAX_HAZARDS) {
      const oldest = [...hazards.values()].sort((a, b) => a.lastAt - b.lastAt)[0];
      if (oldest) hazards.delete(oldest.id);
    }
    const row = {
      id: randomBytes(8).toString('hex'),
      kind,
      lat: pos.lat,
      lng: pos.lng,
      at: t,
      lastAt: t,
      expiresAt: t + TTL_MS[kind],
      confirms: 1,
    };
    hazards.set(row.id, row);
    return sendJson(res, 200, { ok: true, confirmed: false, hazard: view(row), serverTime: t });
  }

  return { handle, count: () => hazards.size };
}
