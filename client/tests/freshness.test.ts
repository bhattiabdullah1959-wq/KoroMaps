import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createRelayServer } from '../../relay/server.mjs';
import {
  AUTO_CHECK_MS, Freshness, REFRESH_HEADER, STORAGE_KEY, TIMETABLE_URL, FUEL_URL,
  formatCheckedAgo, formatDay, fuelRundown, localDay, overallLevel, parseCompactDay,
  parseIsoDay, readFuelMeta, readTimetableMeta, timetableRundown,
  type FreshnessDeps, type StorageLike,
} from '../src/data/freshness.ts';

/** A small localStorage stand-in: one Map, optional failures. */
function fakeStorage(initial: Record<string, string> = {}): StorageLike & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value); },
  };
}

type FetchCall = { url: string; method: string; cache: string | null; refresh: boolean; headers: Record<string, string> };

type FakeNet = {
  fetchImpl: typeof fetch;
  calls: FetchCall[];
};

function respond(body: string | null, init: { status?: number; headers?: Record<string, string> } = {}): Response {
  return new Response(body, { status: init.status ?? 200, headers: init.headers });
}

/** A fake network keyed by URL and method; an entry may be a function or a thrown error. */
function fakeNet(routes: Record<string, (call: FetchCall) => Response>): FakeNet {
  const calls: FetchCall[] = [];
  const fetchImpl = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const headers: Record<string, string> = {};
    if (init.headers && typeof init.headers === 'object' && !Array.isArray(init.headers)) {
      for (const [k, v] of Object.entries(init.headers as Record<string, string>)) headers[k.toLowerCase()] = v;
    }
    const method = (init.method ?? 'GET').toUpperCase();
    const call: FetchCall = {
      url,
      method,
      cache: typeof init.cache === 'string' ? init.cache : null,
      refresh: headers[REFRESH_HEADER.toLowerCase()] !== undefined,
      headers,
    };
    calls.push(call);
    const route = routes[`${method} ${url}`] ?? routes[url];
    if (!route) throw new Error(`no route for ${method} ${url}`);
    return route(call);
  }) as typeof fetch;
  return { fetchImpl, calls };
}

// 23 Dec 2026, 10:00 UTC. The device is in Melbourne in these tests, so use a local noon
// built from the host clock to keep localDay deterministic anywhere the tests run.
const NOW = new Date(2026, 11, 23, 12, 0, 0).getTime();
const DAY = 86_400_000;

function stored(extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    lastCheckAt: NOW - 2 * DAY,
    lastAttemptAt: NOW - 2 * DAY,
    fuel: { fetched: '2026-12-15', snapshot: '2026-12-14', pricesUpdated: '2026-12-13' },
    timetable: { validFrom: '20261209', validTo: '20270314' },
    timetableTag: 'etag-old',
    newerTimetable: false,
    ...extra,
  });
}

function setup(
  routes: Record<string, (call: FetchCall) => Response>,
  options: { online?: boolean; record?: string | null; now?: number } = {},
) {
  const storage = fakeStorage(options.record === null ? {} : { [STORAGE_KEY]: options.record ?? stored() });
  const net = fakeNet(routes);
  let online = options.online ?? true;
  const deps: FreshnessDeps = {
    fetchImpl: net.fetchImpl,
    online: () => online,
    storage,
    now: () => options.now ?? NOW,
    timeoutMs: 1000,
  };
  const freshness = new Freshness(deps);
  return { freshness, net, storage, setOnline: (value: boolean) => { online = value; } };
}

const transit = (validTo: string) => JSON.stringify({ format: 'michi-transit-1', validFrom: '20261209', validTo });
const fuel = (fetched: string, updated = '2026-12-13') => JSON.stringify({ fetched, snapshot: '2026-12-14', prices_updated: updated, stations: [] });

// ---------- dates and reading the fixtures ----------

test('fixture dates parse from both forms and print in a stable day format', () => {
  assert.equal(parseIsoDay('2026-12-15'), Date.UTC(2026, 11, 15));
  assert.equal(parseIsoDay('2026-13-01'), null, 'month 13 is not a date');
  assert.equal(parseIsoDay('15/12/2026'), null);
  assert.equal(parseIsoDay(null), null);
  assert.equal(parseCompactDay('20270314'), Date.UTC(2027, 2, 14));
  assert.equal(parseCompactDay('2027-03-14'), null, 'compact form only');
  assert.equal(formatDay(Date.UTC(2027, 2, 14)), '14 Mar 2027');
  const local = localDay(NOW);
  const d = new Date(NOW);
  assert.equal(local, Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()), 'localDay is local midnight');
});

test('fuel and timetable metadata are read from the real fixture fields', () => {
  const fuelMeta = readFuelMeta(JSON.parse(fuel('2026-12-15', '2026-12-13')));
  assert.deepEqual(fuelMeta, { fetched: '2026-12-15', snapshot: '2026-12-14', pricesUpdated: '2026-12-13' });
  assert.equal(readFuelMeta({ stations: [] }), null, 'no dates at all');
  assert.equal(readFuelMeta(null), null);

  const timetableMeta = readTimetableMeta(JSON.parse(transit('20270314')));
  assert.deepEqual(timetableMeta, { validFrom: '20261209', validTo: '20270314' });
  assert.equal(readTimetableMeta({ routes: [] }), null);
});

test('fuel age is worded by day and flagged fresh, aging or stale', () => {
  const meta = readFuelMeta({ fetched: '2026-12-23' });
  assert.equal(fuelRundown(meta, NOW).summary, 'Fuel prices are from today.');
  assert.equal(fuelRundown(meta, NOW).level, 'fresh');

  const one = fuelRundown(readFuelMeta({ fetched: '2026-12-22' }), NOW);
  assert.equal(one.summary, 'Fuel prices are 1 day old.', 'one day is singular');
  assert.equal(one.level, 'fresh');

  const three = fuelRundown(readFuelMeta({ fetched: '2026-12-20' }), NOW);
  assert.equal(three.summary, 'Fuel prices are 3 days old.');
  assert.equal(three.level, 'aging');
  assert.equal(three.days, 3);

  const ten = fuelRundown(readFuelMeta({ fetched: '2026-12-13' }), NOW);
  assert.equal(ten.summary, 'Fuel prices are 10 days old.');
  assert.equal(ten.level, 'stale');
  assert.match(ten.detail, /out of date/i);

  const unknown = fuelRundown(null, NOW);
  assert.equal(unknown.level, 'aging');
  assert.equal(unknown.days, null);
  assert.equal(unknown.summary, 'Fuel price date is not known.');
});

test('the timetable is worded by its end date, warns within 14 days and fails after it', () => {
  const meta = (to: string) => readTimetableMeta({ validTo: to });

  const far = timetableRundown(meta('20270314'), NOW);
  assert.equal(far.level, 'fresh');
  assert.equal(far.summary, 'Timetable is valid to 14 Mar 2027.');
  assert.equal(far.detail, '');

  const soon = timetableRundown(meta('20261228'), NOW);
  assert.equal(soon.level, 'aging');
  assert.equal(soon.summary, 'The timetable ends in 5 days, on 28 Dec 2026.');
  assert.equal(soon.days, 5);

  const tomorrow = timetableRundown(meta('20261224'), NOW);
  assert.equal(tomorrow.summary, 'The timetable ends in 1 day, on 24 Dec 2026.', 'one day is singular');

  const today = timetableRundown(meta('20261223'), NOW);
  assert.equal(today.level, 'aging');
  assert.equal(today.summary, 'The timetable ends today, 23 Dec 2026.');

  const past = timetableRundown(meta('20261222'), NOW);
  assert.equal(past.level, 'stale');
  assert.equal(past.summary, 'The timetable ended on 22 Dec 2026.');
  assert.match(past.detail, /may be wrong/i);

  const unknown = timetableRundown(null, NOW);
  assert.equal(unknown.level, 'aging');
  assert.equal(unknown.days, null);
  assert.match(unknown.summary, /not known yet/i);

  const none = timetableRundown(null, NOW, false);
  assert.equal(none.level, 'fresh', 'a region without a timetable is not a warning');
  assert.equal(none.days, null);
  assert.equal(none.summary, 'No public transport timetable for this region yet.');
  assert.equal(none.detail, '');
});

test('a region with no timetable asks the server for no timetable file', async () => {
  const net = fakeNet({
    [`GET ${FUEL_URL}`]: () => respond(fuel('2026-12-15')),
  });
  const storage = fakeStorage({ [STORAGE_KEY]: stored({ timetable: null, timetableTag: null }) });
  const freshness = new Freshness({
    fetchImpl: net.fetchImpl, online: () => true, storage, now: () => NOW, timeoutMs: 1000, hasTimetable: false,
  });
  assert.equal(freshness.state().timetable.summary, 'No public transport timetable for this region yet.');
  const outcome = await freshness.check({ manual: true });
  assert.equal(outcome.status, 'up_to_date');
  assert.equal(outcome.message, 'You have the latest saved data.');
  assert.deepEqual(net.calls.map((c) => c.url), [FUEL_URL], 'only the fuel file is requested');
  assert.equal(outcome.state.timetable.summary, 'No public transport timetable for this region yet.');
  assert.equal(outcome.state.newerTimetable, false);
});

test('a region with no fuel price list says so and asks the server for no fuel file', async () => {
  const net = fakeNet({
    [`HEAD ${TIMETABLE_URL}`]: () => respond(null, { headers: { etag: '"same"' } }),
  });
  const storage = fakeStorage({
    [STORAGE_KEY]: stored({
      fuel: { fetched: '2026-12-01', snapshot: '2026-12-01', pricesUpdated: '2026-11-30' },
      timetable: { validFrom: '20261228', validTo: '20270328' },
      timetableTag: '"same"',
    }),
  });
  const freshness = new Freshness({
    fetchImpl: net.fetchImpl, online: () => true, storage, now: () => NOW, timeoutMs: 1000, hasFuelPrices: false,
  });
  assert.equal(freshness.state().fuel.summary, 'Fuel prices cover Victoria only.');
  assert.equal(freshness.state().fuel.detail, 'Drives here show fuel use without prices or fuel stops.');
  assert.equal(freshness.state().fuel.level, 'fresh');
  const outcome = await freshness.check({ manual: true });
  assert.equal(outcome.status, 'up_to_date');
  assert.equal(outcome.message, 'You have the latest saved data.');
  assert.ok(net.calls.every((c) => c.url !== FUEL_URL), 'the fuel file is not requested');
  assert.equal(outcome.state.fuel.summary, 'Fuel prices cover Victoria only.');
});

test('the overall level is the worst of the two, and the checked-ago line reads plainly', () => {
  assert.equal(overallLevel({
    fuel: { level: 'fresh', days: 0, summary: '', detail: '' },
    timetable: { level: 'fresh', days: 80, summary: '', detail: '' },
  }), 'fresh');
  assert.equal(overallLevel({
    fuel: { level: 'fresh', days: 0, summary: '', detail: '' },
    timetable: { level: 'aging', days: 5, summary: '', detail: '' },
  }), 'aging');
  assert.equal(overallLevel({
    fuel: { level: 'stale', days: 20, summary: '', detail: '' },
    timetable: { level: 'aging', days: 5, summary: '', detail: '' },
  }), 'stale');

  assert.equal(formatCheckedAgo(null, NOW), 'Not checked for updates yet.');
  assert.equal(formatCheckedAgo(NOW - 20_000, NOW), 'Checked just now.');
  assert.equal(formatCheckedAgo(NOW - 5 * 60_000, NOW), 'Checked 5 min ago.');
  assert.equal(formatCheckedAgo(NOW - 2 * 3_600_000, NOW), 'Checked 2 h ago.');
  assert.equal(formatCheckedAgo(NOW - 1 * DAY, NOW), 'Checked 1 day ago.');
  assert.equal(formatCheckedAgo(NOW - 3 * DAY, NOW), 'Checked 3 days ago.');
});

// ---------- reading and writing the saved record ----------

test('a damaged or missing saved record does not stop the screen from working', () => {
  for (const record of [null, 'not json', '[]', '{"fuel":"x","timetable":5}']) {
    const { freshness } = setup({}, { record });
    const state = freshness.state();
    assert.equal(state.fuel.days, null);
    assert.equal(state.timetable.days, null);
    assert.equal(state.lastCheckAt, null);
    assert.equal(state.newerTimetable, false);
  }
  // A blocked localStorage (throws on read and write) is also survivable.
  const throwing: StorageLike = {
    getItem: () => { throw new Error('blocked'); },
    setItem: () => { throw new Error('full'); },
  };
  const net = fakeNet({});
  const freshness = new Freshness({ fetchImpl: net.fetchImpl, storage: throwing, now: () => NOW, timeoutMs: 1000 });
  assert.equal(freshness.state().fuel.summary, 'Fuel price date is not known.');
});

test('the saved record is kept across instances, so the next launch knows the dates', () => {
  const storage = fakeStorage();
  const net = fakeNet({
    [`GET ${FUEL_URL}`]: () => respond(fuel('2026-12-22')),
    [`GET ${TIMETABLE_URL}`]: () => respond(transit('20270314')),
    [`HEAD ${TIMETABLE_URL}`]: () => respond(null, { headers: { etag: '"v1"' } }),
  });
  const first = new Freshness({ fetchImpl: net.fetchImpl, storage, now: () => NOW, timeoutMs: 1000 });
  return first.check({ manual: true }).then((outcome) => {
    assert.equal(outcome.status, 'up_to_date');
    const second = new Freshness({ fetchImpl: net.fetchImpl, storage, now: () => NOW, timeoutMs: 1000 });
    const state = second.state();
    assert.equal(state.fuel.summary, 'Fuel prices are 1 day old.');
    assert.equal(state.timetable.summary, 'Timetable is valid to 14 Mar 2027.');
    assert.equal(state.lastCheckAt, NOW);
  });
});

// ---------- the check ----------

test('offline: the check says so, makes no request and keeps the saved data', async () => {
  const { freshness, net, setOnline } = setup({}, { online: false });
  const before = freshness.state();
  assert.equal(before.online, false);
  assert.equal(freshness.needsAutoCheck(), false, 'no automatic checks without a network');

  const outcome = await freshness.check({ manual: true });
  assert.equal(outcome.status, 'offline');
  assert.equal(outcome.message, 'You are offline. Using the saved copy.');
  assert.equal(net.calls.length, 0);
  assert.equal(outcome.state.online, false);
  assert.equal(outcome.state.fuel.summary, before.fuel.summary, 'the saved fuel date is unchanged');
  assert.equal(outcome.state.timetable.summary, before.timetable.summary);

  // The check must not start the six-hour cooldown: getting the network back has to
  // let the next automatic check run at once.
  assert.equal(freshness.needsAutoCheck(), false);
  setOnline(true);
  assert.equal(freshness.needsAutoCheck(), true, 'back online, the automatic check is due');
});

test('a dead network never throws and reports that the check failed', async () => {
  const { freshness, net } = setup({}); // no routes: every fetch rejects
  const outcome = await freshness.check({ manual: true });
  assert.equal(outcome.status, 'failed');
  assert.equal(outcome.message, 'Could not check for updates. Try again when you have internet.');
  assert.ok(net.calls.length >= 1);
  assert.equal(outcome.state.fuel.summary, 'Fuel prices are 8 days old.', 'the saved dates stay');
  assert.equal(outcome.state.timetable.summary, 'Timetable is valid to 14 Mar 2027.');
  assert.equal(freshness.needsAutoCheck(), true, 'a failed check does not start the cooldown');
});

test('a check with no newer data says the saved data is the latest', async () => {
  const { freshness, net } = setup({
    [`GET ${FUEL_URL}`]: () => respond(fuel('2026-12-15')),
    [`HEAD ${TIMETABLE_URL}`]: () => respond(null, { headers: { etag: 'etag-old' } }),
  });
  const outcome = await freshness.check({ manual: true });
  assert.equal(outcome.status, 'up_to_date');
  assert.equal(outcome.message, 'You have the latest saved data.');
  assert.equal(outcome.state.newerTimetable, false);
  // The timetable dates were already saved, so the 5 MB file was not downloaded.
  assert.ok(!net.calls.some((c) => c.method === 'GET' && c.url === TIMETABLE_URL));
  // The fuel file is asked for with no-store so a proxy cache cannot answer with an old copy.
  const fuelCall = net.calls.find((c) => c.url === FUEL_URL);
  assert.equal(fuelCall?.cache, 'no-store');
});

test('a newer fuel snapshot is reported and saved for the next load', async () => {
  const { freshness, storage } = setup({
    [`GET ${FUEL_URL}`]: () => respond(fuel('2026-12-22', '2026-12-21')),
    [`HEAD ${TIMETABLE_URL}`]: () => respond(null, { headers: { etag: 'etag-old' } }),
  });
  const outcome = await freshness.check({ manual: true });
  assert.equal(outcome.status, 'updated');
  assert.equal(outcome.message, 'Newer fuel prices are saved. Reload Koro Maps to use them.');
  assert.equal(outcome.state.fuel.summary, 'Fuel prices are 1 day old.');
  const saved = JSON.parse(storage.data.get(STORAGE_KEY)!);
  assert.equal(saved.fuel.fetched, '2026-12-22');
});

test('the first check reads the timetable dates from the saved copy and does not call it newer', async () => {
  const { freshness, net } = setup({
    [`GET ${FUEL_URL}`]: () => respond(fuel('2026-12-22')),
    [`GET ${TIMETABLE_URL}`]: () => respond(transit('20270314')),
    [`HEAD ${TIMETABLE_URL}`]: () => respond(null, { headers: { etag: '"v1"' } }),
  }, { record: null });
  const outcome = await freshness.check({ manual: true });
  assert.equal(outcome.status, 'up_to_date', 'nothing was newer on a first run');
  assert.equal(outcome.state.timetable.summary, 'Timetable is valid to 14 Mar 2027.');
  assert.equal(outcome.state.newerTimetable, false);
  assert.ok(net.calls.some((c) => c.method === 'HEAD'), 'a HEAD reads the file tag cheaply');
});

test('a changed timetable on the server is noticed by ETag; a manual check downloads it', async () => {
  const { freshness, net } = setup({
    [`GET ${FUEL_URL}`]: () => respond(fuel('2026-12-15')),
    [`HEAD ${TIMETABLE_URL}`]: () => respond(null, { headers: { etag: '"v2"' } }),
    [`GET ${TIMETABLE_URL}`]: () => respond(transit('20270630'), { headers: { etag: '"v2"' } }),
  });
  const outcome = await freshness.check({ manual: true });
  assert.equal(outcome.status, 'updated');
  assert.equal(outcome.message, 'A newer timetable is saved. Reload Koro Maps to use it.');
  assert.equal(outcome.state.timetable.summary, 'Timetable is valid to 30 Jun 2027.');
  assert.equal(outcome.state.newerTimetable, false);
  const download = net.calls.find((c) => c.method === 'GET' && c.url === TIMETABLE_URL);
  assert.ok(download, 'the manual check asked for the newer timetable');
  assert.equal(download?.refresh, true, 'it carries the refresh header so the worker goes to the network');
  assert.equal(download?.cache, 'no-store');
});

test('an automatic check only notes a newer timetable; the manual check downloads it', async () => {
  const routes: Record<string, (call: FetchCall) => Response> = {
    [`GET ${FUEL_URL}`]: () => respond(fuel('2026-12-15')),
    [`HEAD ${TIMETABLE_URL}`]: () => respond(null, { headers: { etag: 'etag-new' } }),
    [`GET ${TIMETABLE_URL}`]: () => respond(transit('20270630'), { headers: { etag: 'etag-new' } }),
  };
  const { freshness, net } = setup(routes);
  const auto = await freshness.check({ manual: false });
  assert.equal(auto.status, 'up_to_date');
  assert.equal(auto.message, 'A newer timetable is available. Check for updates to download it.');
  assert.equal(auto.state.newerTimetable, true);
  assert.ok(!net.calls.some((c) => c.method === 'GET' && c.url === TIMETABLE_URL),
    'no 5 MB download on an automatic check when the saved timetable is not near its end');

  const manual = await freshness.check({ manual: true });
  assert.equal(manual.status, 'updated');
  assert.equal(manual.state.timetable.summary, 'Timetable is valid to 30 Jun 2027.');
});

test('a timetable close to ending is refreshed by itself when the server has a newer one', async () => {
  const nearEnd = stored({ timetable: { validFrom: '20261209', validTo: '20261228' } });
  const { freshness, net } = setup({
    [`GET ${FUEL_URL}`]: () => respond(fuel('2026-12-15')),
    [`HEAD ${TIMETABLE_URL}`]: () => respond(null, { headers: { etag: 'etag-new' } }),
    [`GET ${TIMETABLE_URL}`]: () => respond(transit('20270630'), { headers: { etag: 'etag-new' } }),
  }, { record: nearEnd });
  assert.equal(freshness.state().timetable.level, 'aging', '5 days left is already aging');

  const outcome = await freshness.check({ manual: false });
  assert.equal(outcome.status, 'updated');
  assert.equal(outcome.message, 'A newer timetable is saved. Reload Koro Maps to use it.');
  assert.ok(net.calls.some((c) => c.method === 'GET' && c.url === TIMETABLE_URL && c.refresh));
  assert.equal(outcome.state.timetable.summary, 'Timetable is valid to 30 Jun 2027.');
});

test('a failed newer-timetable download keeps the saved dates and asks for a retry later', async () => {
  const { freshness } = setup({
    [`GET ${FUEL_URL}`]: () => respond(fuel('2026-12-15')),
    [`HEAD ${TIMETABLE_URL}`]: () => respond(null, { headers: { etag: 'etag-new' } }),
    [`GET ${TIMETABLE_URL}`]: () => respond('nope', { status: 500 }),
  });
  const outcome = await freshness.check({ manual: true });
  assert.equal(outcome.status, 'up_to_date');
  assert.equal(outcome.state.newerTimetable, true, 'still known to be newer');
  assert.equal(outcome.state.timetable.summary, 'Timetable is valid to 14 Mar 2027.');
});

test('automatic checks wait for the cooldown; manual checks always run; calls share one run', async () => {
  const { freshness, net } = setup({
    [`GET ${FUEL_URL}`]: () => respond(fuel('2026-12-15')),
    [`HEAD ${TIMETABLE_URL}`]: () => respond(null, { headers: { etag: 'etag-old' } }),
  });
  // The stored record's last attempt was 2 days ago, so an automatic check is due.
  assert.equal(freshness.needsAutoCheck(), true);
  const [a, b] = await Promise.all([freshness.check({ manual: false }), freshness.check({ manual: true })]);
  assert.equal(a.message, b.message, 'a second call during a run joins it');
  assert.equal(a.message, 'You have the latest saved data.');
  const fuelCalls = net.calls.filter((c) => c.url === FUEL_URL).length;
  assert.equal(fuelCalls, 1, 'the second call did not fetch again');

  const skipped = await freshness.check({ manual: false });
  assert.equal(skipped.status, 'skipped');
  assert.equal(skipped.message, '');
  assert.equal(freshness.needsAutoCheck(), false, 'checked just now');

  const manual = await freshness.check({ manual: true });
  assert.equal(manual.status, 'up_to_date');
  assert.equal(net.calls.filter((c) => c.url === FUEL_URL).length, 2, 'the manual check ran anyway');
});

test('the automatic check comes due again after the cooldown', async () => {
  const net = fakeNet({
    [`GET ${FUEL_URL}`]: () => respond(fuel('2026-12-15')),
    [`HEAD ${TIMETABLE_URL}`]: () => respond(null, { headers: { etag: 'etag-old' } }),
  });
  const storage = fakeStorage({ [STORAGE_KEY]: stored() });
  const startedAt = NOW - 3 * 3_600_000;
  let clock = startedAt;
  // The cooldown is measured from a check at `startedAt`; stored lastAttemptAt is older.
  const freshness = new Freshness({ fetchImpl: net.fetchImpl, storage, now: () => clock, timeoutMs: 1000 });
  assert.equal(freshness.needsAutoCheck(), true);
  const outcome = await freshness.check({ manual: false });
  assert.equal(outcome.message, 'You have the latest saved data.');
  clock = startedAt + AUTO_CHECK_MS - 1;
  assert.equal(freshness.needsAutoCheck(), false);
  clock = startedAt + AUTO_CHECK_MS;
  assert.equal(freshness.needsAutoCheck(), true, 'due again after a full cooldown');
});

test('the relay static server tags the timetable, so a changed file on the relay is noticed', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'michi-fresh-'));
  const fixtures = path.join(dir, 'fixtures');
  mkdirSync(fixtures, { recursive: true });
  writeFileSync(path.join(fixtures, 'fuel-prices.json'), fuel('2026-12-15'));
  const timetableFile = path.join(fixtures, 'victoria-transit.json');
  writeFileSync(timetableFile, transit('20270314'));
  const server = createRelayServer({ staticDir: dir });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;
  try {
    const head = await fetch(base + TIMETABLE_URL, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.ok(head.headers.get('etag'), 'the relay sends an ETag for a static file');
    assert.ok(head.headers.get('last-modified'), 'the relay sends Last-Modified for a static file');

    const storage = fakeStorage({ [STORAGE_KEY]: stored({ timetableTag: null }) });
    const fetchImpl = ((input: string | URL | Request, init?: RequestInit) =>
      fetch(new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, base), init)) as typeof fetch;
    const freshness = new Freshness({ fetchImpl, online: () => true, storage, now: () => NOW, timeoutMs: 5000 });

    // The first check saves the tag the relay gave and calls nothing newer.
    const first = await freshness.check({ manual: true });
    assert.equal(first.status, 'up_to_date');
    const savedTag = JSON.parse(storage.data.get(STORAGE_KEY)!).timetableTag;
    assert.ok(savedTag, 'the tag from the relay was saved');

    // Replace the timetable on the server as the operator would: new bytes and a new time.
    writeFileSync(timetableFile, transit('20270630'));
    const later = new Date(Date.now() + 5000);
    utimesSync(timetableFile, later, later);

    const second = await freshness.check({ manual: true });
    assert.equal(second.status, 'updated', 'the changed file is noticed through the relay');
    assert.equal(second.message, 'A newer timetable is saved. Reload Koro Maps to use it.');
    assert.equal(second.state.timetable.summary, 'Timetable is valid to 30 Jun 2027.');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(dir, { recursive: true, force: true });
  }
});
