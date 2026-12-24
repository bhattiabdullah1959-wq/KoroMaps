import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyLive, fetchLive, sameStopName, type LiveDeparture } from '../src/data/ptlive.ts';
import type { TransitLeg, TransitMode, TransitPlan, TransitRideLeg, TransitStop, TransitWalkLeg } from '../src/data/transit.ts';

const stop = (id: number, name: string, lng = 144.96, lat = -37.81): TransitStop => ({ id, name, lng, lat });

function ride(mode: TransitMode, short: string, board: string, alight: string, departMin: number, arriveMin: number): TransitRideLeg {
  return {
    kind: 'ride', mode, route: { id: 1, short, long: `${short} line`, mode, colour: '' },
    board: stop(1, board), alight: stop(2, alight), departMin, arriveMin, stops: 5, metres: 8000, towards: alight,
  };
}

const walk = (): TransitWalkLeg => ({
  kind: 'walk', metres: 250, minutes: 3, fromName: 'Your start', toName: 'Stop', startMin: 8 * 60 + 50, endMin: 8 * 60 + 53,
});

function plan(legs: TransitLeg[], dayIndex: 0 | 1 | 2 = 0): TransitPlan {
  return {
    legs, startMin: 8 * 60 + 50, arriveMin: 9 * 60 + 30, totalS: 2400, walkM: 250, rideM: 8000, rides: 1,
    dayIndex, dayLabel: 'Weekday, 15 Dec 2026', dateNote: null, coordinates: [[144.96, -37.81], [145.0, -37.82]], walkOnly: false,
  };
}

function dep(over: Partial<LiveDeparture>): LiveDeparture {
  return {
    stopId: 1001, stopName: 'Flinders Street Railway Station', routeType: 0, routeNumber: 'Frankston', routeName: 'Frankston',
    headsign: 'Frankston', directionId: 1, scheduled: '09:00', estimated: '09:00', delayMin: 0, cancelled: false,
    atPlatform: true, platform: '4', ...over,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response;
}

test('stop names are compared without generic words', () => {
  assert.ok(sameStopName('Flinders Street Station', 'Flinders Street Railway Station'));
  assert.ok(sameStopName('Melbourne Central', 'Melbourne Central Station'));
  assert.ok(sameStopName('Town Hall', 'town-hall'));
  assert.ok(!sameStopName('Flinders Street Station', 'Richmond Station'));
  assert.ok(!sameStopName('', 'Flinders Street'));
});

test('fetchLive asks the relay for nearby departures and keeps only valid rows', async () => {
  let asked = '';
  const fake = (async (url: string) => {
    asked = url;
    return jsonResponse({
      ok: true, source: 'PTV Timetable API v3', fetchedAt: '2026-12-24T02:00:00Z',
      stops: [{ stopId: 1001, name: 'Flinders Street Railway Station', routeType: 0, distanceM: 40 }],
      departures: [
        dep({}),
        dep({ scheduled: '09:05', estimated: null, delayMin: null, stopName: 'Richmond Station', routeNumber: 'Glen Waverley', routeType: 0 }),
        { nonsense: true },
        dep({ scheduled: 'not a time' }),
      ],
    });
  }) as unknown as typeof fetch;

  const res = await fetchLive(-37.818, 144.967, '20261215', 6, fake, 'https://relay.example/');
  assert.equal(res.status, 'live');
  assert.equal(res.departures.length, 2, 'rows without a valid scheduled time are dropped');
  assert.equal(res.departures[1].estimated, null);
  assert.equal(res.source, 'PTV Timetable API v3');
  assert.equal(asked, 'https://relay.example/api/ptv/live?lat=-37.81800&lng=144.96700&date=15122026&max=6');
});

test('fetchLive reports a relay without a PTV key, an upstream failure, a missing relay and a network error', async () => {
  const notConfigured = (async () => jsonResponse({ ok: false, reason: 'not_configured' })) as unknown as typeof fetch;
  const a = await fetchLive(-37.8, 144.9, '20261215', 12, notConfigured, 'https://relay.example');
  assert.equal(a.status, 'not-configured');
  assert.deepEqual(a.departures, []);
  assert.ok(a.message && a.message.includes('saved timetable only'));

  const upstream = (async () => jsonResponse({ ok: false, reason: 'upstream_error', message: 'PTV answered 503.' }, 502)) as unknown as typeof fetch;
  const b = await fetchLive(-37.8, 144.9, '20261215', 12, upstream, 'https://relay.example');
  assert.equal(b.status, 'unavailable');
  assert.ok(b.message && b.message.includes('PTV answered 503.'));

  const missing = (async () => jsonResponse({ error: 'not found' }, 404)) as unknown as typeof fetch;
  const c = await fetchLive(-37.8, 144.9, '20261215', 12, missing, 'https://relay.example');
  assert.equal(c.status, 'unavailable');
  assert.ok(c.message && c.message.includes('saved timetable only'));

  const down = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch;
  const d = await fetchLive(-37.8, 144.9, '20261215', 12, down, 'https://relay.example');
  assert.equal(d.status, 'unavailable');
  assert.deepEqual(d.departures, []);
  assert.ok(d.message && d.message.includes('Cannot reach the relay'));
});

test('fetchLive never throws on a reply that is not JSON', async () => {
  const garbage = (async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('bad json'); } })) as unknown as typeof fetch;
  const res = await fetchLive(-37.8, 144.9, '20261215', 12, garbage, 'https://relay.example');
  assert.equal(res.status, 'unavailable');
  assert.deepEqual(res.departures, []);
});

test('applyLive marks late, on time, early, cancelled and timetable-only rides', () => {
  const p = plan([walk(), ride('train', 'Frankston', 'Flinders Street Station', 'Richmond Station', 9 * 60, 9 * 60 + 18)]);
  const legIndex = 1; // the walk leg comes first

  const late = applyLive(p, [dep({ delayMin: 5, estimated: '09:05' })], 0);
  assert.deepEqual(late, [{ legIndex, status: 'late', delayMin: 5, estimated: '09:05', stopName: 'Flinders Street Railway Station' }]);

  const onTime = applyLive(p, [dep({ delayMin: 0, estimated: '09:01' })], 0);
  assert.equal(onTime[0].status, 'on-time');
  assert.equal(onTime[0].delayMin, 0);

  const early = applyLive(p, [dep({ delayMin: -3, estimated: '08:57' })], 0);
  assert.equal(early[0].status, 'early');
  assert.equal(early[0].delayMin, -3);

  const cancelled = applyLive(p, [dep({ cancelled: true, delayMin: null, estimated: null })], 0);
  assert.equal(cancelled[0].status, 'cancelled');

  const scheduled = applyLive(p, [dep({ estimated: null, delayMin: null })], 0);
  assert.equal(scheduled[0].status, 'scheduled', 'a feed row with no estimate is timetable only');
  assert.equal(scheduled[0].delayMin, null);
  assert.equal(scheduled[0].estimated, null);
});

test('applyLive works the delay from the estimate when the relay gives no delay figure', () => {
  const p = plan([ride('tram', '96', 'Bourke Street Mall', 'Southern Cross', 10 * 60, 10 * 60 + 8)]);
  // The tram stop names differ ("Bourke Street Mall" and "Bourke St Mall/Swanston St"), so the route number joins them.
  const late = applyLive(p, [dep({
    routeType: 1, routeNumber: '96', stopName: 'Bourke St Mall/Swanston St', scheduled: '10:03', estimated: '10:07', delayMin: null,
  })], 0);
  assert.equal(late.length, 1);
  assert.equal(late[0].status, 'late');
  assert.equal(late[0].delayMin, 4);

  const early = applyLive(p, [dep({
    routeType: 1, routeNumber: '96', stopName: 'Bourke St Mall/Swanston St', scheduled: '10:03', estimated: '10:00', delayMin: null,
  })], 0);
  assert.equal(early[0].status, 'early');
  assert.equal(early[0].delayMin, -3);
});

test('applyLive ignores other modes, far-off times and other days', () => {
  const p = plan([ride('train', 'Frankston', 'Flinders Street Station', 'Richmond Station', 9 * 60, 9 * 60 + 18)]);

  const wrongMode = applyLive(p, [dep({ routeType: 1 })], 0);
  assert.deepEqual(wrongMode, [{ legIndex: 0, status: 'unmatched', delayMin: null, estimated: null }]);

  const wrongTime = applyLive(p, [dep({ scheduled: '09:40', estimated: '09:40' })], 0);
  assert.equal(wrongTime[0].status, 'unmatched');

  const wrongStop = applyLive(p, [dep({ stopName: 'Northcote Station', routeNumber: 'Mernda' })], 0);
  assert.equal(wrongStop[0].status, 'unmatched');

  const otherDay = applyLive(p, [dep({ delayMin: 4, estimated: '09:04' })], 1);
  assert.equal(otherDay[0].status, 'unmatched', 'live times describe one day only');

  const empty = applyLive(p, [], 0);
  assert.equal(empty[0].status, 'unmatched');
});

test('applyLive prefers the departure that matches both the stop and the route, and handles two ride legs', () => {
  const p = plan([
    ride('train', 'Frankston', 'Flinders Street Station', 'Richmond Station', 9 * 60, 9 * 60 + 18),
    ride('bus', '246', 'Richmond Station', 'Clifton Hill Station', 9 * 60 + 30, 9 * 60 + 48),
  ]);
  const updates = applyLive(p, [
    dep({ routeType: 0, routeNumber: 'Frankston', stopName: 'Flinders Street Railway Station', scheduled: '09:02', estimated: '09:02', delayMin: 0 }),
    dep({ routeType: 0, routeNumber: 'Frankston', stopName: 'Flinders Street Station', scheduled: '09:00', estimated: '09:06', delayMin: 6 }),
    dep({ routeType: 2, routeNumber: '246', stopName: 'Richmond Station', scheduled: '09:30', estimated: null, delayMin: null, cancelled: true }),
  ], 0);
  assert.equal(updates.length, 2);
  assert.equal(updates[0].legIndex, 0);
  assert.equal(updates[0].status, 'late', 'the 09:00 run on the same stop and route wins over the 09:02 run');
  assert.equal(updates[0].delayMin, 6);
  assert.equal(updates[1].legIndex, 1);
  assert.equal(updates[1].status, 'cancelled');
});
