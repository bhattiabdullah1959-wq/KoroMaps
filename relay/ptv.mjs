/**
 * Live public transport check for the relay: the next departures at the stops
 * nearest a point, from the Public Transport Victoria Timetable API v3
 * (CC BY 4.0). Each departure carries the scheduled time, the live estimate
 * when PTV has one, the delay in minutes and the cancelled flag.
 *
 * The relay asks PTV, not the browser: the API key stays on the server and the
 * browser never has to talk to timetableapi.ptv.vic.gov.au (which has no CORS
 * headers). Needs PTV_DEV_ID and PTV_API_KEY in the relay's environment; make
 * both at https://opendata.transport.vic.gov.au. Without them the client is
 * told `not_configured` and the app falls back to the saved timetable.
 *
 * Requests: at most one /v3/routes (cached an hour), one /v3/stops/location and
 * one /v3/departures call per nearby stop (at most four). A full answer for a
 * point and date is cached 30 seconds, so a page that asks again on a re-plan
 * or a second tab does not spend more calls.
 */
import crypto from 'node:crypto';

/** PTV route types kept: 0 train, 1 tram, 2 bus, 3 V/Line train and coach. */
export const ROUTE_TYPES = [0, 1, 2, 3];
const BASE = 'https://timetableapi.ptv.vic.gov.au';
const MAX_STOPS = 4;
const MAX_DEPARTURES_PER_STOP = 8;
const NEARBY_RADIUS_M = 600;
const ROUTES_TTL_MS = 60 * 60_000;
const RESPONSE_TTL_MS = 30_000;
const CACHE_MAX = 200;
const UPSTREAM_TIMEOUT_MS = 8000;
const SOURCE = 'PTV Timetable API v3';

/** Rough land bounds of Victoria, so a stray point cannot spend a PTV call. */
const LAT_MIN = -39.2;
const LAT_MAX = -33.9;
const LNG_MIN = 140.9;
const LNG_MAX = 150.1;

/**
 * Path and query with `devid` added and an HMAC-SHA1 `signature` appended:
 * the signature covers the path and the full query string (uppercase hex,
 * URL-encoded), and the key itself is never sent.
 */
export function signedPath(pathWithQuery, devId, apiKey) {
  const full = `${pathWithQuery}${pathWithQuery.includes('?') ? '&' : '?'}devid=${encodeURIComponent(devId)}`;
  const signature = crypto.createHmac('sha1', apiKey).update(full).digest('hex').toUpperCase();
  return `${full}&signature=${encodeURIComponent(signature)}`;
}

/**
 * Reads the query of GET /api/ptv/live. Returns null when the point is outside
 * Victoria or the date is not DDMMYYYY; `max` is clamped to 1..24 (default 12).
 */
export function parseLiveQuery(params) {
  const lat = Number(params.get('lat'));
  const lng = Number(params.get('lng'));
  const date = String(params.get('date') ?? '').trim();
  const rawMax = params.get('max') === null ? 12 : Number(params.get('max'));
  if (!Number.isFinite(lat) || lat < LAT_MIN || lat > LAT_MAX) return null;
  if (!Number.isFinite(lng) || lng < LNG_MIN || lng > LNG_MAX) return null;
  // DDMMYYYY, the date form the PTV Timetable API takes.
  if (!/^(0[1-9]|[12]\d|3[01])(0[1-9]|1[0-2])20\d{2}$/.test(date)) return null;
  const max = Number.isFinite(rawMax) ? Math.max(1, Math.min(24, Math.round(rawMax))) : 12;
  return { lat, lng, date, max };
}

/** A short sentence for the client about a failed PTV call. */
export function ptvErrorText(err) {
  const status = Number(err?.upstreamStatus);
  if (status) return `PTV Timetable API replied ${status}.`;
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') return 'PTV Timetable API did not reply in time.';
  if (err?.badJson) return 'PTV Timetable API sent a reply that is not JSON.';
  return 'PTV Timetable API could not be reached.';
}

const clockFmt = new Intl.DateTimeFormat('en-AU', {
  timeZone: 'Australia/Melbourne',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** UTC ISO timestamp to Melbourne local "HH:MM"; null when it is not a time. */
export function melbourneClock(iso) {
  if (typeof iso !== 'string' || iso === '') return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const parts = {};
  for (const p of clockFmt.formatToParts(new Date(ms))) parts[p.type] = p.value;
  return `${parts.hour}:${parts.minute}`;
}

function delayMinutes(scheduledIso, estimatedIso) {
  if (!scheduledIso || !estimatedIso) return null;
  const s = Date.parse(scheduledIso);
  const e = Date.parse(estimatedIso);
  if (!Number.isFinite(s) || !Number.isFinite(e)) return null;
  return Math.round((e - s) / 60_000);
}

/**
 * PTV client. `env` (PTV_DEV_ID, PTV_API_KEY), `fetchImpl` and `now` can be
 * passed in, so tests run with a fake upstream and a fake clock.
 */
export function createPtvClient({ env = {}, fetchImpl = globalThis.fetch, now = () => Date.now() } = {}) {
  const devId = String(env?.PTV_DEV_ID ?? '').trim();
  const apiKey = String(env?.PTV_API_KEY ?? '').trim();
  const configured = Boolean(devId && apiKey);

  /** `${lat},${lng},${date}` -> { at, body } for 30 seconds. */
  const responses = new Map();
  /** { at, byId: Map<route_id, { number, name }> } for an hour. */
  let routesCache = null;

  function upstreamError(message, extra = {}) {
    const err = new Error(message);
    Object.assign(err, extra);
    return err;
  }

  async function get(pathWithQuery) {
    const url = `${BASE}${signedPath(pathWithQuery, devId, apiKey)}`;
    let res;
    try {
      res = await fetchImpl(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') throw err;
      throw upstreamError('PTV Timetable API could not be reached.', { cause: err });
    }
    if (!res || !res.ok) {
      const status = Number(res?.status) || 0;
      throw upstreamError(`PTV Timetable API replied ${status}.`, { upstreamStatus: status });
    }
    try {
      return await res.json();
    } catch {
      throw upstreamError('PTV Timetable API sent a reply that is not JSON.', { badJson: true });
    }
  }

  /** route_id -> { number, name }. A failure here leaves names blank; departures still show. */
  async function routesById() {
    if (routesCache && now() - routesCache.at < ROUTES_TTL_MS) return routesCache.byId;
    let data;
    try {
      data = await get(`/v3/routes?route_types=${ROUTE_TYPES.join(',')}`);
    } catch {
      return new Map();
    }
    const byId = new Map();
    for (const r of Array.isArray(data?.routes) ? data.routes : []) {
      const id = Number(r?.route_id);
      if (!Number.isFinite(id)) continue;
      byId.set(id, {
        number: String(r.route_number ?? '').trim(),
        name: String(r.route_name ?? '').trim(),
      });
    }
    routesCache = { at: now(), byId };
    return byId;
  }

  async function fetchLive(lat, lng, date) {
    const latS = lat.toFixed(5);
    const lngS = lng.toFixed(5);
    const [nearby, routes] = await Promise.all([
      get(`/v3/stops/location/${latS},${lngS}?route_types=${ROUTE_TYPES.join(',')}&max_results=5&max_distance=${NEARBY_RADIUS_M}`),
      routesById(),
    ]);
    const stops = (Array.isArray(nearby?.stops) ? nearby.stops : [])
      .filter((s) => s && ROUTE_TYPES.includes(Number(s.route_type)) && Number.isFinite(Number(s.stop_id)))
      .slice(0, MAX_STOPS)
      .map((s) => ({
        stopId: Number(s.stop_id),
        name: String(s.stop_name ?? '').trim() || `Stop ${s.stop_id}`,
        routeType: Number(s.route_type),
        distanceM: Math.round(Number(s.stop_distance) || 0),
      }));

    const lists = await Promise.all(
      stops.map((s) =>
        get(
          `/v3/departures/route_type/${s.routeType}/stop/${s.stopId}?expand=Departure` +
            `&max_results=${MAX_DEPARTURES_PER_STOP}&date=${date}&include_cancelled=true`,
        ),
      ),
    );

    const departures = [];
    stops.forEach((stop, i) => {
      const list = Array.isArray(lists[i]?.departures) ? lists[i].departures : [];
      for (const d of list) {
        if (!d || typeof d !== 'object') continue;
        const schedIso = typeof d.scheduled_departure_utc === 'string' ? d.scheduled_departure_utc : null;
        const estIso = typeof d.estimated_departure_utc === 'string' && d.estimated_departure_utc !== '' ? d.estimated_departure_utc : null;
        const scheduled = melbourneClock(schedIso);
        if (!scheduled) continue;
        const route = routes.get(Number(d.route_id)) ?? null;
        const flags = Array.isArray(d.flags) ? d.flags.map(Number) : [];
        const platform = d.platform_number === null || d.platform_number === undefined ? '' : String(d.platform_number).trim();
        departures.push({
          stopId: stop.stopId,
          stopName: stop.name,
          routeType: stop.routeType,
          routeNumber: route?.number ?? '',
          routeName: route?.name ?? '',
          headsign: typeof d.headsign === 'string' ? d.headsign.trim() : '',
          directionId: Number.isFinite(Number(d.direction_id)) ? Number(d.direction_id) : null,
          scheduled,
          estimated: melbourneClock(estIso),
          delayMin: delayMinutes(schedIso, estIso),
          cancelled: flags.includes(1),
          atPlatform: Boolean(d.at_platform),
          platform: platform === '' ? null : platform,
        });
      }
    });
    departures.sort(
      (a, b) =>
        (a.scheduled < b.scheduled ? -1 : a.scheduled > b.scheduled ? 1 : 0) ||
        a.stopName.localeCompare(b.stopName) ||
        a.routeNumber.localeCompare(b.routeNumber),
    );

    return {
      ok: true,
      source: SOURCE,
      fetchedAt: new Date(now()).toISOString(),
      stops,
      departures,
    };
  }

  /**
   * The live check for a point and date: { ok, source, fetchedAt, stops, departures }.
   * Throws an Error with `upstreamStatus` (or a timeout / bad-JSON name) when PTV
   * cannot be read.
   */
  async function live({ lat, lng, date, max = 12 }) {
    if (!configured) throw upstreamError('PTV live check is not configured on this relay.');
    const key = `${lat.toFixed(5)},${lng.toFixed(5)},${date}`;
    let hit = responses.get(key);
    if (!hit || now() - hit.at >= RESPONSE_TTL_MS) {
      const body = await fetchLive(lat, lng, date);
      if (responses.size >= CACHE_MAX) responses.delete(responses.keys().next().value);
      hit = { at: now(), body };
      responses.set(key, hit);
    }
    return { ...hit.body, departures: hit.body.departures.slice(0, Math.max(1, Math.min(24, max))) };
  }

  return { configured, live };
}
