import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createRelayServer } from '../../relay/server.mjs';
import { buildGraph, pointToSegmentM, route, type RoadFeature } from '../src/data/network.ts';
import type { LngLat } from '../src/data/geo.ts';
import {
  HAZARD_BOX, HAZARD_TTL_MIN, fetchHazards, hazardAgo, hazardRelayNote, hazardRouteLine, hazardsAlongRoute, parseHazards, postHazard,
  routeBox, routePassesReport, type HazardBox, type HazardReport,
} from '../src/data/hazards.ts';

async function startRelay(options: Record<string, unknown> = {}) {
  const server = createRelayServer(options);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { server, base: `http://127.0.0.1:${port}` };
}
const stopRelay = (server: { close: (cb: () => void) => void }) => new Promise<void>((resolve) => server.close(() => resolve()));

type Raw = { ok?: boolean; confirmed?: boolean; error?: string; hazards?: HazardReport[]; hazard?: HazardReport };
const postRaw = async (base: string, body: unknown, ip?: string) => {
  const res = await fetch(base + '/api/hazards', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(ip ? { 'X-Forwarded-For': ip } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as Raw };
};
const getRaw = async (base: string, b: HazardBox) => {
  const res = await fetch(`${base}/api/hazards?south=${b.south}&north=${b.north}&west=${b.west}&east=${b.east}`);
  return { status: res.status, body: (await res.json()) as Raw };
};
/** Client helpers call appUrl('/api/hazards'); this sends them to the test relay. */
const viaRelay = (base: string): typeof fetch => ((input: RequestInfo | URL, init?: RequestInit) => fetch(base + String(input), init)) as typeof fetch;

const MEL = { lat: -37.818, lng: 144.969 };
const NEAR: HazardBox = { south: -37.9, north: -37.7, west: 144.8, east: 145.1 };
const FAR: HazardBox = { south: -38.4, north: -38.2, west: 141.0, east: 141.3 };
const T0 = Date.UTC(2026, 11, 27, 0, 0, 0);
const MIN = 60_000;
const HOUR = 60 * MIN;

test('hazards relay: checks, reports, box listing, confirming a nearby report, and expiry', async () => {
  let clock = T0;
  const { server, base } = await startRelay({ hazards: { now: () => clock } });
  try {
    assert.equal((await postRaw(base, { kind: 'police', ...MEL, client: 'driverone1' })).status, 400);
    assert.equal((await postRaw(base, { kind: 'closure', lat: -33.86, lng: 151.2, client: 'driverone1' })).status, 400, 'Sydney is outside Victoria');
    assert.equal((await postRaw(base, { kind: 'closure', ...MEL, client: 'no' })).status, 400, 'client id too short');
    assert.equal((await getRaw(base, MEL as never)).status, 400, 'the box needs numbers');
    assert.equal((await getRaw(base, { south: -40, north: -33, west: 144, east: 147 })).status, 400, 'box outside Victoria');

    const first = await postRaw(base, { kind: 'closure', lat: -37.81812345, lng: 144.969, client: 'driverone1' });
    assert.equal(first.status, 200);
    assert.equal(first.body.ok, true);
    assert.equal(first.body.confirmed, false);
    const closure = first.body.hazard as HazardReport;
    assert.equal(closure.kind, 'closure');
    assert.equal(closure.confirms, 1);
    assert.equal(closure.lat, -37.8181, 'position is rounded to about 11 m');
    assert.equal(closure.at, T0);
    assert.equal(closure.expiresAt, T0 + 60 * MIN, 'a road closure lasts 60 minutes');
    assert.equal('lastAt' in closure, false, 'internal bookkeeping is not sent');

    const near = await getRaw(base, NEAR);
    assert.equal(near.status, 200);
    assert.deepEqual(near.body.hazards?.map((h) => h.id), [closure.id]);
    assert.deepEqual((await getRaw(base, FAR)).body.hazards, [], 'a box elsewhere lists nothing');

    // A different kind 100 m away is its own pin; a hazard lasts 30 minutes.
    const hazard = await postRaw(base, { kind: 'hazard', lat: -37.8171, lng: 144.969, client: 'driverone1' });
    assert.equal(hazard.status, 200);
    assert.equal(hazard.body.confirmed, false);
    assert.notEqual(hazard.body.hazard?.id, closure.id);
    assert.equal(hazard.body.hazard?.expiresAt, T0 + 30 * MIN);

    // A closure 400 m away is a new pin in its own right (it lasts 60 minutes from now).
    const farPin = await postRaw(base, { kind: 'closure', lat: -37.8144, lng: 144.969, client: 'drivertwo2' });
    assert.equal(farPin.body.confirmed, false);
    assert.notEqual(farPin.body.hazard?.id, closure.id);
    assert.equal(farPin.body.hazard?.expiresAt, T0 + 60 * MIN);

    // The same kind 80 m away from the closure, within 10 minutes: confirms the first report.
    clock = T0 + 5 * MIN;
    const again = await postRaw(base, { kind: 'closure', lat: -37.8187, lng: 144.969, client: 'drivertwo2' });
    assert.equal(again.status, 200);
    assert.equal(again.body.confirmed, true);
    assert.equal(again.body.hazard?.id, closure.id);
    assert.equal(again.body.hazard?.confirms, 2);
    assert.equal(again.body.hazard?.at, T0, 'the first report time is kept');
    assert.equal(again.body.hazard?.expiresAt, T0 + 5 * MIN + 60 * MIN, 'a confirmation extends the report');

    // 31 minutes after the first report the hazard is gone; the closures remain.
    clock = T0 + 31 * MIN;
    const later = (await getRaw(base, NEAR)).body.hazards ?? [];
    assert.equal(later.some((h) => h.kind === 'hazard'), false, 'the hazard ended after 30 minutes');
    assert.equal(later.some((h) => h.id === closure.id), true, 'the confirmed closure still shows');
    assert.equal(later.filter((h) => h.kind === 'closure').length, 2);

    // 64 minutes after the first report the unconfirmed closure is gone too.
    clock = T0 + 64 * MIN;
    const latest = (await getRaw(base, NEAR)).body.hazards ?? [];
    assert.deepEqual(latest.map((h) => h.id), [closure.id], 'only the confirmed closure is left');

    // After 3 hours even a confirmed report has ended.
    clock = T0 + 3 * HOUR + 1;
    assert.deepEqual((await getRaw(base, NEAR)).body.hazards, []);
    assert.equal(HAZARD_TTL_MIN.closure, 60);
    assert.equal(HAZARD_TTL_MIN.hazard, 30);
  } finally {
    await stopRelay(server);
  }
});

test('hazards relay: confirmations can extend a report up to three hours after the first report', async () => {
  let clock = T0;
  const { server, base } = await startRelay({ hazards: { now: () => clock } });
  try {
    const first = await postRaw(base, { kind: 'closure', ...MEL, client: 'driverext1' });
    const id = first.body.hazard?.id;
    let last: HazardReport = first.body.hazard as HazardReport;
    // A passing driver confirms it every 9 minutes at the same spot.
    for (let i = 1; i <= 19; i += 1) {
      clock = T0 + i * 9 * MIN;
      const res = await postRaw(base, { kind: 'closure', lat: -37.8182, lng: 144.9691, client: `driverext${(i % 9) + 10}` });
      assert.equal(res.status, 200, `confirm ${i}`);
      assert.equal(res.body.confirmed, true, `confirm ${i} joins the same report`);
      assert.equal(res.body.hazard?.id, id);
      last = res.body.hazard as HazardReport;
      assert.ok(last.expiresAt <= T0 + 3 * HOUR, 'never longer than three hours after the first report');
    }
    assert.equal(last.expiresAt, T0 + 3 * HOUR, 'the confirmations reached the three-hour cap');
    clock = T0 + 3 * HOUR - 1;
    assert.equal(((await getRaw(base, NEAR)).body.hazards ?? []).length, 1, 'still shown just before the three-hour cap');
    clock = T0 + 3 * HOUR;
    assert.deepEqual((await getRaw(base, NEAR)).body.hazards, [], 'gone at the three-hour cap');
  } finally {
    await stopRelay(server);
  }
});

test('hazards relay: per-client and per-address limits, and a full board makes room for new reports', async () => {
  let clock = T0;
  const { server, base } = await startRelay({ hazards: { now: () => clock } });
  try {
    // One client: 5 reports in 10 minutes, the 6th is refused. Points are far apart so none confirms another.
    for (let i = 0; i < 5; i += 1) {
      const res = await postRaw(base, { kind: 'hazard', lat: -37.8 + i * 0.01, lng: 144.9, client: 'spamclient1' }, `10.9.0.${i + 1}`);
      assert.equal(res.status, 200, `report ${i + 1}`);
    }
    const sixth = await postRaw(base, { kind: 'hazard', lat: -37.7, lng: 144.9, client: 'spamclient1' }, '10.9.0.60');
    assert.equal(sixth.status, 429);
    assert.match(String(sixth.body.error), /Too many road reports/);

    // One address: 12 reports from 12 clients, the 13th is refused.
    for (let i = 0; i < 12; i += 1) {
      const res = await postRaw(base, { kind: 'hazard', lat: -37.5 + i * 0.01, lng: 145.5, client: `addrclient${i}`.slice(0, 16) }, '10.9.1.1');
      assert.equal(res.status, 200, `address report ${i + 1}`);
    }
    const thirteenth = await postRaw(base, { kind: 'hazard', lat: -37.3, lng: 145.5, client: 'addrclient99' }, '10.9.1.1');
    assert.equal(thirteenth.status, 429);

    // Ten minutes later the limits have passed.
    clock = T0 + 10 * MIN + 1;
    assert.equal((await postRaw(base, { kind: 'hazard', lat: -37.2, lng: 145.5, client: 'addrclient99' }, '10.9.1.1')).status, 200);
  } finally {
    await stopRelay(server);
  }

  const bigClock = { clock: T0 };
  const big = await startRelay({ hazards: { now: () => bigClock.clock } });
  try {
    const ids: string[] = [];
    for (let i = 0; i < 301; i += 1) {
      bigClock.clock += 1;
      const res = await postRaw(big.base, { kind: 'hazard', lat: -38.2 + (i % 40) * 0.01, lng: 144.0 + Math.floor(i / 40) * 0.1, client: `bulkclient${i}`.padEnd(12, '0') }, `10.${Math.floor(i / 250)}.${i % 250}.1`);
      assert.equal(res.status, 200, `bulk report ${i}`);
      ids.push(res.body.hazard?.id as string);
    }
    const listed = (await getRaw(big.base, { south: -39, north: -37, west: 143, east: 147 })).body.hazards ?? [];
    assert.equal(listed.length, 200, 'the list is capped at 200 reports');
    assert.equal(listed.some((h) => h.id === ids[0]), false, 'the least recently reported pin made room');
    assert.equal(listed.some((h) => h.id === ids[300]), true, 'the newest report is listed');
  } finally {
    await stopRelay(big.server);
  }
});

test('hazards client: parsing, route box, corridor check, wording and the relay round trip', async () => {
  const now = T0;
  const good = { id: 'a1', kind: 'closure', lat: -37.81, lng: 144.97, at: now - 15 * MIN, expiresAt: now + 40 * MIN, confirms: 2 };
  const rows: unknown[] = [
    good,
    { ...good, id: 'b2', kind: 'hazard', expiresAt: now - 1 },
    { ...good, id: '', kind: 'closure' },
    { ...good, id: 'c3', kind: 'police' },
    { ...good, id: 'd4', lat: Number.NaN },
    null,
  ];
  assert.deepEqual(parseHazards({ hazards: rows }, now).map((h) => h.id), ['a1']);
  assert.deepEqual(parseHazards(null, now), []);
  assert.equal(parseHazards({ hazards: [{ ...good, id: 'e5', confirms: undefined }] }, now)[0].confirms, 1);

  // Route box: the route bounds plus a margin, never outside Victoria.
  const small = routeBox([[144.96, -37.81], [144.99, -37.79]]);
  assert.ok(small);
  assert.ok(small.south < -37.81 && small.north > -37.79 && small.west < 144.96 && small.east > 144.99);
  assert.ok(-37.81 - small.south > 0.001 && -37.81 - small.south < 0.01, 'margin is about 150 m');
  const wide = routeBox([[140.6, -37.8], [150.55, -37.8]]);
  assert.ok(wide);
  assert.equal(wide.west, 140.6, 'clamped at the west edge of Victoria');
  assert.equal(wide.east, 150.55, 'clamped at the east edge of Victoria');
  assert.ok(-37.802 - wide.south < 0.0002 && wide.south < -37.801, 'about 150 m south of the line');
  assert.ok(wide.north > -37.799 && wide.north < -37.798, 'about 150 m north of the line');
  assert.equal(routeBox([]), null);
  assert.equal(routeBox([[151.2093, -33.8688], [151.0, -33.815]]), null, 'a route outside Victoria has no report box');

  // The banner sentence for road reports: outside Victoria the check is never made.
  assert.equal(hazardRelayNote(false, 'outside'), 'Road reports cover Victoria only.');
  assert.equal(hazardRelayNote(false, 'ok'), null);
  assert.equal(hazardRelayNote(false, 'none'), 'Road reports need a Koro Maps relay. This copy has no relay.');
  assert.equal(hazardRelayNote(false, 'down'), 'Road reports need a Koro Maps relay, and it is not answering now.');
  assert.equal(hazardRelayNote(false, 'idle'), 'Checking for road reports…');
  assert.equal(hazardRelayNote(true, 'outside'), 'You are offline. Road reports need the internet.');
  assert.equal(hazardRelayNote(true, 'ok'), 'You are offline. Road reports need the internet.');

  // Corridor check on a 2.66 km straight road heading east at lat -37.8.
  const line: LngLat[] = [[144.96, -37.8], [144.99, -37.8]];
  const onLine = (id: string, lng: number, extra: Partial<HazardReport> = {}): HazardReport => ({
    id, kind: 'closure', lat: -37.8, lng, at: now - 15 * MIN, expiresAt: now + 30 * MIN, confirms: 1, ...extra,
  });
  const mid = onLine('mid', 144.975); // about 0.5 of the line, 1330 m along
  const offRoad = onLine('off', 144.975, { lat: -37.7982 }); // about 200 m north of the line
  const expired = onLine('old', 144.98, { expiresAt: now - 1 });
  const along = hazardsAlongRoute([offRoad, expired, mid], line, { now });
  assert.deepEqual(along.map((h) => h.report.id), ['mid'], 'only the live report on the road counts');
  assert.ok(Math.abs(along[0].alongM - 1330) < 30, `alongM ${along[0].alongM}`);
  assert.ok(Math.abs(along[0].aheadM - along[0].alongM) < 0.001);
  const fromCheck = hazardsAlongRoute([mid], line, { fromM: 1000, now });
  assert.equal(fromCheck.length, 1);
  assert.ok(Math.abs(fromCheck[0].aheadM - (along[0].alongM - 1000)) < 0.001, 'ahead is measured from the driver');
  assert.ok(fromCheck[0].aheadM > 250 && fromCheck[0].aheadM < 400);
  assert.deepEqual(hazardsAlongRoute([mid], line, { fromM: along[0].alongM - 10, now }), [], 'a report less than 25 m ahead is not counted');
  assert.deepEqual(hazardsAlongRoute([mid], line, { fromM: along[0].alongM + 30, now }), [], 'a passed report is left out');
  assert.deepEqual(hazardsAlongRoute([mid], line, { now: now + 31 * MIN }), [], 'expired on the device clock, no relay call');
  assert.equal(routePassesReport(mid, line), true);
  assert.equal(routePassesReport(offRoad, line), false);

  assert.equal(hazardAgo(0), 'just now');
  assert.equal(hazardAgo(50_000), 'just now');
  assert.equal(hazardAgo(15 * MIN), '15 min ago');
  assert.equal(hazardAgo(60 * MIN), '1 h ago');
  assert.equal(hazardAgo(125 * MIN), '2 h ago');
  const lineText = hazardRouteLine({ report: { ...mid, confirms: 3 }, alongM: 2400, aheadM: 2400 }, now);
  assert.equal(lineText, 'Road closed 2.4 km ahead · reported 15 min ago · 3 reports.');
  assert.equal(hazardRouteLine({ report: { ...mid, confirms: 1 }, alongM: 10, aheadM: 10 }, now), 'Road closed at the start of the route · reported 15 min ago.');
  assert.equal(hazardRouteLine({ report: { ...mid, kind: 'hazard', expiresAt: now + 10 * MIN }, alongM: 700, aheadM: 700 }, now), 'Hazard 700 m ahead · reported 15 min ago.');

  // Round trip through the client helpers and a real relay.
  let clock = T0;
  const { server, base } = await startRelay({ hazards: { now: () => clock } });
  try {
    const send = viaRelay(base);
    const sent = await postHazard('closure', MEL, 'clienttrip1', send);
    assert.ok(sent.ok);
    assert.equal(sent.confirmed, false);
    assert.equal(sent.report.kind, 'closure');
    const second = await postHazard('closure', { lat: -37.8183, lng: 144.969 }, 'clienttrip2', send);
    assert.ok(second.ok);
    assert.equal(second.confirmed, true);
    assert.equal(second.report.id, sent.report.id);
    assert.equal(second.report.confirms, 2);

    const got = await fetchHazards(NEAR, send, clock);
    assert.ok(got.ok);
    assert.deepEqual(got.hazards.map((h) => h.id), [sent.report.id]);
    assert.deepEqual(await fetchHazards(FAR, send, clock), { ok: true, hazards: [] });

    // After five reports the same client is refused and gets the relay's words.
    for (let i = 0; i < 4; i += 1) {
      const res = await postHazard('hazard', { lat: -37.8 + i * 0.01, lng: 144.9 }, 'clienttrip1', send);
      assert.ok(res.ok, `report ${i + 2}`);
    }
    const limited = await postHazard('hazard', { lat: -37.7, lng: 144.9 }, 'clienttrip1', send);
    assert.equal(limited.ok, false);
    assert.match(limited.ok === false ? limited.error : '', /Too many road reports/);
  } finally {
    await stopRelay(server);
  }

  // A copy with no relay answers 404 (like the hosted copy); a dead relay throws.
  const answer = (status: number, body: unknown = null): typeof fetch => (async () => new Response(body == null ? '' : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })) as typeof fetch;
  assert.deepEqual(await fetchHazards(NEAR, answer(404)), { ok: false, reason: 'no-relay' });
  assert.deepEqual(await fetchHazards(NEAR, answer(200, { ok: true })), { ok: false, reason: 'no-relay' }, 'a web page instead of JSON is no relay');
  assert.deepEqual(await fetchHazards(NEAR, answer(502, { error: 'bad gateway' })), { ok: false, reason: 'unreachable' });
  const down: typeof fetch = (async () => { throw new Error('offline'); }) as typeof fetch;
  assert.deepEqual(await fetchHazards(NEAR, down), { ok: false, reason: 'unreachable' });
  const noRelayPost = await postHazard('hazard', MEL, 'clienttrip1', answer(404));
  assert.equal(noRelayPost.ok, false);
  assert.match(noRelayPost.ok === false ? noRelayPost.error : '', /no relay/);
  const downPost = await postHazard('hazard', MEL, 'clienttrip1', down);
  assert.equal(downPost.ok, false);
  assert.match(downPost.ok === false ? downPost.error : '', /Cannot reach/);
  assert.deepEqual(HAZARD_BOX, { west: 140.6, south: -39.45, east: 150.55, north: -33.75 });
});

test('router: "avoid" keeps the car away from a reported spot, but still routes when there is no other way', () => {
  const way = (osm_id: number, coords: LngLat[]): RoadFeature => ({
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: coords },
    properties: { osm_id, highway: 'residential', class: 'local', oneway: false, maxspeed: '50' },
  });
  const a: LngLat = [144.96, -37.8];
  const b: LngLat = [144.99, -37.8];
  const n1: LngLat = [144.96, -37.789];
  const n2: LngLat = [144.99, -37.789];
  const graph = buildGraph([
    way(1, [a, b]), // direct road, 2.66 km
    way(2, [a, n1]), // detour around the block, about 5.1 km
    way(3, [n1, n2]),
    way(4, [n2, b]),
  ]);
  const mid: LngLat = [144.975, -37.8];

  // Distance from a point to a road segment.
  assert.ok(pointToSegmentM(mid, a, b) < 1, 'a point on the road is 0 m from it');
  assert.ok(Math.abs(pointToSegmentM([144.975, -37.7991], a, b) - 100) < 2, 'about 100 m north of the road');
  assert.ok(Math.abs(pointToSegmentM([144.955, -37.8], a, b) - 441) < 6, 'beyond the road end, measured to the end point');

  const plain = route(graph, a, b);
  assert.ok(plain);
  assert.ok(plain.distanceM < 2800, `the plain route uses the direct road (${Math.round(plain.distanceM)} m)`);

  const around = route(graph, a, b, { avoid: { points: [mid], radiusM: 150 } });
  assert.ok(around);
  assert.ok(around.distanceM > 4500, `the route goes around the closed spot (${Math.round(around.distanceM)} m)`);
  assert.equal(routePassesReport({ id: 'x', kind: 'closure', lat: mid[1], lng: mid[0], at: T0, expiresAt: T0 + HOUR, confirms: 1 }, around.coordinates), false);

  // No other way through: the direct road is used anyway rather than failing.
  const sealed = route(graph, a, b, { avoid: { points: [mid], radiusM: 6000 } });
  assert.ok(sealed);
  assert.ok(sealed.distanceM < 2800, 'with no way around, the route still takes the only road');
  assert.ok(sealed.durationS > 0);
});
