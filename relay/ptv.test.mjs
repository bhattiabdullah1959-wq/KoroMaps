/**
 * Tests for the relay's live public transport check (relay/ptv.mjs and its route
 * in relay/server.mjs). No network: a fake PTV upstream and a fake clock stand in
 * for timetableapi.ptv.vic.gov.au.
 *
 *   node --test relay/ptv.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRelayServer } from './server.mjs';
import { createPtvClient, melbourneClock, parseLiveQuery, ptvErrorText, signedPath } from './ptv.mjs';

const UPSTREAM = 'https://timetableapi.ptv.vic.gov.au';
const ENV = { PTV_DEV_ID: 'dev-123', PTV_API_KEY: 'secret-key' };
const LAT = -37.8106;
const LNG = 144.9629;
const DATE = '24122026';

const ROUTES = {
  routes: [
    { route_type: 0, route_id: 100, route_name: 'Mernda', route_number: '' },
    { route_type: 1, route_id: 200, route_name: 'East Coburg - East Brunswick', route_number: '1' },
    { route_type: 2, route_id: 300, route_name: 'City Circle', route_number: '605' },
  ],
};

const STOPS = {
  stops: [
    { stop_id: 1001, stop_name: 'MELBOURNE CENTRAL', stop_distance: 82.3, route_type: 0 },
    { stop_id: 2001, stop_name: 'MELBOURNE CENTRAL/LA TROBE ST', stop_distance: 120.6, route_type: 1 },
    { stop_id: 3001, stop_name: 'MELBOURNE CENTRAL/LA TROBE ST', stop_distance: 131, route_type: 2 },
    { stop_id: 4001, stop_name: 'SOUTHERN CROSS', stop_distance: 400.2, route_type: 3 },
    { stop_id: 9001, stop_name: 'NIGHT BUS STOP', stop_distance: 50, route_type: 4 },
  ],
};

/** PTV departures per stop id. */
const DEPARTURES = {
  1001: {
    departures: [
      // 02:15Z is 13:15 in Melbourne (AEDT, UTC+11); running 4 minutes late.
      { route_id: 100, direction_id: 1, run_ref: 'r1', scheduled_departure_utc: '2026-12-24T02:15:00Z', estimated_departure_utc: '2026-12-24T02:19:00Z', at_platform: true, platform_number: '2', flags: [] },
      // No live estimate yet: scheduled only.
      { route_id: 100, direction_id: 1, run_ref: 'r2', scheduled_departure_utc: '2026-12-24T02:30:00Z', at_platform: true, platform_number: '2', flags: [] },
      // Cancelled (flag 1); estimate equals schedule, so 0 minutes.
      { route_id: 100, direction_id: 3, run_ref: 'r3', scheduled_departure_utc: '2026-12-24T02:40:00Z', estimated_departure_utc: '2026-12-24T02:40:00Z', at_platform: false, platform_number: null, flags: [1] },
    ],
  },
  2001: {
    departures: [
      // 02:10Z = 13:10 Melbourne; running 4 minutes early.
      { route_id: 200, direction_id: 2, run_ref: 'r4', scheduled_departure_utc: '2026-12-24T02:10:00Z', estimated_departure_utc: '2026-12-24T02:06:00Z', at_platform: true, platform_number: '1', flags: [] },
    ],
  },
  3001: { departures: [] },
  4001: { departures: [] },
};

/** Fake fetch for the PTV upstream; records every URL it is given. */
function fakeUpstream(calls, overrides = {}) {
  return async (url) => {
    calls.push(url);
    const path = url.slice(UPSTREAM.length).split('?')[0];
    const reply = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
    if (overrides.failPath && path.startsWith(overrides.failPath)) return reply({ error: 'boom' }, overrides.failStatus ?? 500);
    if (overrides.throwPath && path.startsWith(overrides.throwPath)) throw new TypeError('fetch failed');
    if (path === '/v3/routes') return reply(ROUTES);
    if (path.startsWith('/v3/stops/location/')) return reply(STOPS);
    const m = /^\/v3\/departures\/route_type\/(\d+)\/stop\/(\d+)$/.exec(path);
    if (m) return reply(DEPARTURES[m[2]] ?? { departures: [] });
    return reply({}, 404);
  };
}

test('signedPath adds devid and an uppercase hex HMAC-SHA1 signature over path and query', () => {
  // Reference vector computed here directly with node:crypto.
  const expected = crypto.createHmac('sha1', 'secret').update('/v3/health?devid=42').digest('hex').toUpperCase();
  const signed = signedPath('/v3/health', '42', 'secret');
  assert.equal(signed, `/v3/health?devid=42&signature=${encodeURIComponent(expected)}`);

  const withQuery = signedPath('/v3/stops/location/-37.81,144.96?route_types=0,1,2,3', 'dev id', 'k&y');
  assert.ok(withQuery.startsWith('/v3/stops/location/-37.81,144.96?route_types=0,1,2,3&devid=dev%20id&signature='));
  const signedPart = withQuery.slice('/v3/stops/location/-37.81,144.96?route_types=0,1,2,3&devid=dev%20id&signature='.length);
  const want = crypto.createHmac('sha1', 'k&y').update('/v3/stops/location/-37.81,144.96?route_types=0,1,2,3&devid=dev%20id').digest('hex').toUpperCase();
  assert.equal(decodeURIComponent(signedPart), want);
  assert.ok(/^[0-9A-F]{40}$/.test(want));
});

test('parseLiveQuery accepts a Victorian point and DDMMYYYY date, and refuses the rest', () => {
  const ok = parseLiveQuery(new URLSearchParams({ lat: '-37.81', lng: '144.96', date: DATE }));
  assert.deepEqual(ok, { lat: -37.81, lng: 144.96, date: DATE, max: 12 });
  assert.equal(parseLiveQuery(new URLSearchParams({ lat: String(LAT), lng: String(LNG), date: DATE, max: '5' })).max, 5);
  assert.equal(parseLiveQuery(new URLSearchParams({ lat: String(LAT), lng: String(LNG), date: DATE, max: '99' })).max, 24);
  assert.equal(parseLiveQuery(new URLSearchParams({ lat: '51.5', lng: '-0.12', date: DATE })), null, 'London is outside Victoria');
  assert.equal(parseLiveQuery(new URLSearchParams({ lat: String(LAT), lng: String(LNG), date: '2026-12-24' })), null);
  assert.equal(parseLiveQuery(new URLSearchParams({ lat: String(LAT), lng: String(LNG), date: '24132026' })), null);
  assert.equal(parseLiveQuery(new URLSearchParams({ lng: String(LNG), date: DATE })), null);
  assert.equal(parseLiveQuery(new URLSearchParams()), null);
});

test('melbourneClock converts UTC to Melbourne local time and rejects bad input', () => {
  assert.equal(melbourneClock('2026-12-24T02:15:00Z'), '13:15');
  assert.equal(melbourneClock('2026-06-24T02:15:00Z'), '12:15');
  assert.equal(melbourneClock(''), null);
  assert.equal(melbourneClock(null), null);
  assert.equal(melbourneClock('not a time'), null);
});

test('live() maps stops, routes, delays, cancellations and platforms, and caps the stops at four', async () => {
  const calls = [];
  let t = Date.parse('2026-12-24T02:00:00Z');
  const client = createPtvClient({ env: ENV, fetchImpl: fakeUpstream(calls), now: () => t });
  assert.equal(client.configured, true);

  const body = await client.live({ lat: LAT, lng: LNG, date: DATE, max: 12 });
  assert.equal(body.ok, true);
  assert.equal(body.source, 'PTV Timetable API v3');
  assert.equal(body.fetchedAt, '2026-12-24T02:00:00.000Z');
  assert.deepEqual(body.stops.map((s) => s.stopId), [1001, 2001, 3001, 4001], 'four stops kept, the night bus (route type 4) is dropped');
  assert.equal(body.stops[0].name, 'MELBOURNE CENTRAL');
  assert.equal(body.stops[0].distanceM, 82);
  assert.equal(body.stops[0].routeType, 0);

  assert.equal(body.departures.length, 4);
  assert.deepEqual(body.departures.map((d) => d.scheduled), ['13:10', '13:15', '13:30', '13:40'], 'sorted by scheduled time');

  const late = body.departures[1];
  assert.deepEqual(late, {
    stopId: 1001, stopName: 'MELBOURNE CENTRAL', routeType: 0, routeNumber: '', routeName: 'Mernda',
    headsign: '', directionId: 1, scheduled: '13:15', estimated: '13:19', delayMin: 4,
    cancelled: false, atPlatform: true, platform: '2',
  });
  const scheduledOnly = body.departures[2];
  assert.equal(scheduledOnly.estimated, null, 'no live estimate stays null');
  assert.equal(scheduledOnly.delayMin, null);
  const cancelled = body.departures[3];
  assert.equal(cancelled.cancelled, true);
  assert.equal(cancelled.delayMin, 0);
  assert.equal(cancelled.platform, null);
  assert.equal(cancelled.atPlatform, false);
  const early = body.departures[0];
  assert.equal(early.routeNumber, '1');
  assert.equal(early.routeName, 'East Coburg - East Brunswick');
  assert.equal(early.scheduled, '13:10');
  assert.equal(early.estimated, '13:06');
  assert.equal(early.delayMin, -4);
  assert.equal(early.platform, '1');

  // Every upstream URL is signed, carries the devid and asks only for the kept route types.
  assert.equal(calls.length, 1 + 1 + 4, 'routes, stops and one departures call per kept stop');
  for (const url of calls) {
    assert.ok(url.startsWith(UPSTREAM + '/v3/'), url);
    assert.ok(/[?&]devid=dev-123&signature=[0-9A-F]{40}$/.test(url), `signed: ${url}`);
    assert.ok(!url.includes('secret-key'), 'the API key is never sent');
  }
  const departuresCall = calls.find((u) => u.includes('/v3/departures/route_type/0/stop/1001'));
  assert.ok(departuresCall.includes('expand=Departure'));
  assert.ok(departuresCall.includes('include_cancelled=true'));
  assert.ok(departuresCall.includes(`date=${DATE}`));

  // max only trims the reply; the cache keeps the full list.
  const short = await client.live({ lat: LAT, lng: LNG, date: DATE, max: 2 });
  assert.equal(short.departures.length, 2);
  assert.equal(calls.length, 6, 'a second call within 30 s makes no upstream call');
});

test('live() caches the answer for 30 seconds and the route names for an hour', async () => {
  const calls = [];
  let t = Date.parse('2026-12-24T02:00:00Z');
  const client = createPtvClient({ env: ENV, fetchImpl: fakeUpstream(calls), now: () => t });
  await client.live({ lat: LAT, lng: LNG, date: DATE });
  assert.equal(calls.length, 6);

  t += 29_000;
  await client.live({ lat: LAT, lng: LNG, date: DATE });
  assert.equal(calls.length, 6, 'still cached at 29 s');

  t += 2_000; // 31 s after the first answer
  const second = await client.live({ lat: LAT, lng: LNG, date: DATE });
  assert.equal(second.departures.length, 4);
  assert.equal(calls.filter((u) => u.includes('/v3/routes')).length, 1, 'route names are cached for an hour');
  assert.equal(calls.filter((u) => u.includes('/v3/stops/location/')).length, 2, 'the stops are fetched again');
  assert.equal(calls.length, 6 + 5, 'stops and departures again, no second routes call');

  // A different date is a different cache key.
  await client.live({ lat: LAT, lng: LNG, date: '25122026' });
  assert.equal(calls.filter((u) => u.includes('/v3/stops/location/')).length, 3);

  // A different point is a different cache key and gets its own coordinates.
  await client.live({ lat: -37.82, lng: 144.97, date: DATE });
  assert.ok(calls.some((u) => u.includes('/v3/stops/location/-37.82000,144.97000?')));

  t += 61 * 60_000;
  await client.live({ lat: LAT, lng: LNG, date: DATE });
  assert.equal(calls.filter((u) => u.includes('/v3/routes')).length, 2, 'route names are fetched again after an hour');
});

test('an unconfigured client has no PTV calls and reports an error', async () => {
  const calls = [];
  const client = createPtvClient({ env: {}, fetchImpl: fakeUpstream(calls) });
  assert.equal(client.configured, false);
  await assert.rejects(() => client.live({ lat: LAT, lng: LNG, date: DATE }), /not configured/);
  const half = createPtvClient({ env: { PTV_DEV_ID: 'only-id' }, fetchImpl: fakeUpstream(calls) });
  assert.equal(half.configured, false);
  assert.equal(calls.length, 0);
});

test('upstream failures throw errors that read as short sentences', async () => {
  const client500 = createPtvClient({ env: ENV, fetchImpl: fakeUpstream([], { failPath: '/v3/stops/location/', failStatus: 500 }) });
  await assert.rejects(
    () => client500.live({ lat: LAT, lng: LNG, date: DATE }),
    (err) => err.upstreamStatus === 500 && ptvErrorText(err) === 'PTV Timetable API replied 500.',
  );
  const clientNet = createPtvClient({ env: ENV, fetchImpl: fakeUpstream([], { throwPath: '/v3/departures/' }) });
  await assert.rejects(
    () => clientNet.live({ lat: LAT, lng: LNG, date: DATE }),
    (err) => ptvErrorText(err) === 'PTV Timetable API could not be reached.',
  );
  // A failed route-name lookup does not stop the departures; the names are just blank.
  const calls = [];
  const clientRoutes = createPtvClient({ env: ENV, fetchImpl: fakeUpstream(calls, { failPath: '/v3/routes', failStatus: 503 }) });
  const body = await clientRoutes.live({ lat: LAT, lng: LNG, date: DATE });
  assert.equal(body.ok, true);
  assert.equal(body.departures.length, 4);
  assert.equal(body.departures[1].routeName, '');
  assert.equal(body.departures[1].routeNumber, '');
});

test('GET /api/ptv/live through the relay: not configured, bad input, method, live reply and upstream error', async () => {
  async function listen(ptv) {
    const server = createRelayServer({ ptv });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const call = async (path, init) => {
      const res = await globalThis.fetch(`${base}${path}`, init);
      return { status: res.status, body: await res.json() };
    };
    return { server, call };
  }

  // No keys: the app is told the live check is off.
  const off = await listen({ env: {} });
  try {
    const r = await off.call(`/api/ptv/live?lat=${LAT}&lng=${LNG}&date=${DATE}`);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { ok: false, reason: 'not_configured' });
    assert.equal((await off.call('/api/health')).body.ok, true, 'the rest of the relay is unchanged');
    const bad = await off.call('/api/ptv/live?lat=51.5&lng=-0.12&date=24122026');
    assert.equal(bad.status, 400);
    assert.deepEqual(bad.body, { ok: false, reason: 'bad_request' });
    const method = await off.call(`/api/ptv/live?lat=${LAT}&lng=${LNG}&date=${DATE}`, { method: 'POST' });
    assert.equal(method.status, 405);
  } finally {
    off.server.close();
  }

  // With keys and a fake upstream: the live reply.
  const calls = [];
  const t = Date.parse('2026-12-24T02:00:00Z');
  const on = await listen({ env: ENV, fetchImpl: fakeUpstream(calls), now: () => t });
  try {
    const r = await on.call(`/api/ptv/live?lat=${LAT}&lng=${LNG}&date=${DATE}&max=3`);
    assert.equal(r.status, 200);
    assert.equal(r.body.ok, true);
    assert.equal(r.body.source, 'PTV Timetable API v3');
    assert.equal(r.body.fetchedAt, '2026-12-24T02:00:00.000Z');
    assert.equal(r.body.stops.length, 4);
    assert.equal(r.body.departures.length, 3, 'max trims the list');
    assert.equal(r.body.departures[0].scheduled, '13:10');
    const again = await on.call(`/api/ptv/live?lat=${LAT}&lng=${LNG}&date=${DATE}`);
    assert.equal(again.body.departures.length, 4);
    assert.equal(calls.length, 6, 'the 30 s cache also serves the relay route');
  } finally {
    on.server.close();
  }

  // PTV down: 502 with a short sentence.
  const down = await listen({ env: ENV, fetchImpl: fakeUpstream([], { failPath: '/v3/stops/location/', failStatus: 503 }) });
  try {
    const r = await down.call(`/api/ptv/live?lat=${LAT}&lng=${LNG}&date=${DATE}`);
    assert.equal(r.status, 502);
    assert.deepEqual(r.body, { ok: false, reason: 'upstream_error', message: 'PTV Timetable API replied 503.' });
  } finally {
    down.server.close();
  }
});
