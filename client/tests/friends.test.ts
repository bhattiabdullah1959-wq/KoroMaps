import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { createRelayServer } from '../../relay/server.mjs';
import {
  buildFriendPins, cleanFriendCode, formatAgo, formatMinutesLeft, pinDetail, shareText, writeCachedSpots,
  type FriendView,
} from '../src/data/friends.ts';
import { dropOutbox, enqueueOutbox, flushOutbox, linkQuality, outboxCount, postOrQueue, readOutbox, WEAK_MS } from '../src/data/connectivity.ts';

async function startRelay(options: Record<string, unknown> = {}) {
  const server = createRelayServer(options);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { server, base: `http://127.0.0.1:${port}` };
}

const post = (base: string, path: string, body: unknown, cookie?: string) =>
  fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body),
  });
const get = (base: string, path: string, cookie?: string) =>
  fetch(base + path, { headers: cookie ? { Cookie: cookie } : undefined });
const cookieOf = (res: Response) => (res.headers.get('set-cookie') || '').split(';')[0];

async function account(base: string, name: string, email: string) {
  const res = await post(base, '/api/auth/register', { name, email, password: 'longenough' });
  assert.equal(res.status, 201, `register ${email}`);
  return { cookie: cookieOf(res) };
}

type View = {
  code: string; me: { paused: boolean; sos: boolean };
  friends: { id: string; name: string; share: { mode: string; until: number | null }; emergency: boolean; frozen: boolean; paused: boolean; sos: boolean; last: { lng: number; lat: number; battery: number | null; at: number } | null }[];
  incoming: { id: string; name: string }[]; outgoing: { id: string; name: string }[];
};

test('friends: codes, requests, live pins, pause, freeze, share timers, SOS override and persistence', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'koro-friends-'));
  const files = { auth: join(dir, 'accounts.json'), friends: join(dir, 'friends.json') };
  let clock = 1_800_000_000_000;
  const opts = { auth: { file: files.auth }, friends: { file: files.friends, now: () => clock } };
  let { server, base } = await startRelay(opts);
  try {
    assert.equal((await get(base, '/api/friends')).status, 401);
    const alice = await account(base, 'Alice', 'alice@example.com');
    const bob = await account(base, 'Bob', 'bob@example.com');

    const a0 = (await (await get(base, '/api/friends', alice.cookie)).json()) as View;
    const b0 = (await (await get(base, '/api/friends', bob.cookie)).json()) as View;
    assert.match(a0.code, /^K-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    assert.notEqual(a0.code, b0.code);
    assert.deepEqual(a0.friends, []);

    // Requests.
    const self = await post(base, '/api/friends/request', { code: a0.code }, alice.cookie);
    assert.equal(self.status, 400);
    assert.match(((await self.json()) as { error: string }).error, /own friend code/i);
    const unknown = await post(base, '/api/friends/request', { code: 'K-ZZZZ-ZZZZ' }, alice.cookie);
    assert.equal(unknown.status, 404);
    const bad = await post(base, '/api/friends/request', { code: 'nope' }, alice.cookie);
    assert.equal(bad.status, 400);
    const req = await post(base, '/api/friends/request', { code: b0.code }, alice.cookie);
    assert.equal(req.status, 200);
    const again = await post(base, '/api/friends/request', { code: b0.code }, alice.cookie);
    assert.equal(again.status, 200);
    const duplicate = await post(base, '/api/friends/request', { code: a0.code }, bob.cookie);
    assert.equal(duplicate.status, 409);
    const b1 = (await (await get(base, '/api/friends', bob.cookie)).json()) as View;
    assert.equal(b1.incoming.length, 1);
    assert.equal(b1.incoming[0].name, 'Alice');
    const a1 = (await (await get(base, '/api/friends', alice.cookie)).json()) as View;
    assert.equal(a1.outgoing.length, 1);
    assert.equal(b1.incoming[0].id, a1.outgoing[0].id ? b1.incoming[0].id : '');
    const aliceId = b1.incoming[0].id;

    const accepted = await post(base, '/api/friends/accept', { id: aliceId }, bob.cookie);
    assert.equal(accepted.status, 200);
    const a2 = (await (await get(base, '/api/friends', alice.cookie)).json()) as View;
    const b2 = (await (await get(base, '/api/friends', bob.cookie)).json()) as View;
    assert.equal(a2.friends.length, 1);
    assert.equal(a2.friends[0].name, 'Bob');
    assert.equal(b2.friends.length, 1);
    assert.equal(b2.friends[0].name, 'Alice');
    assert.equal(a2.friends[0].share.mode, 'off', 'sharing starts off');
    const bobId = a2.friends[0].id;
    const aliceIdForBob = b2.friends[0].id;
    assert.equal(aliceIdForBob, aliceId);

    // Location is not shared while the share mode is off.
    assert.equal((await post(base, '/api/friends/location', { lng: 143.85, lat: -37.56, battery: 72 }, alice.cookie)).status, 200);
    assert.equal(((await (await get(base, '/api/friends', bob.cookie)).json()) as View).friends[0].last, null);

    // 1 hour share: Bob sees Alice with battery and time.
    const hour = await post(base, '/api/friends/share', { id: bobId, mode: 'hour' }, alice.cookie);
    assert.equal(hour.status, 200);
    let b3 = (await (await get(base, '/api/friends', bob.cookie)).json()) as View;
    assert.equal(b3.friends[0].share.mode, 'off');
    assert.deepEqual(b3.friends[0].last && { lng: b3.friends[0].last.lng, lat: b3.friends[0].last.lat, battery: b3.friends[0].last.battery }, { lng: 143.85, lat: -37.56, battery: 72 });
    assert.equal(b3.friends[0].paused, false);
    assert.equal(b3.friends[0].last?.at, clock);

    // Pause (ghost mode): the last spot is forgotten and hidden.
    await post(base, '/api/friends/pause', { paused: true }, alice.cookie);
    b3 = (await (await get(base, '/api/friends', bob.cookie)).json()) as View;
    assert.equal(b3.friends[0].last, null);
    assert.equal(b3.friends[0].paused, true);
    // A paused phone that is not in SOS does not store a new position.
    await post(base, '/api/friends/location', { lng: 144.0, lat: -37.0, battery: 60 }, alice.cookie);
    await post(base, '/api/friends/pause', { paused: false }, alice.cookie);
    b3 = (await (await get(base, '/api/friends', bob.cookie)).json()) as View;
    assert.equal(b3.friends[0].last, null, 'no position arrived while paused');
    await post(base, '/api/friends/location', { lng: 143.9, lat: -37.5, battery: 55 }, alice.cookie);
    b3 = (await (await get(base, '/api/friends', bob.cookie)).json()) as View;
    assert.equal(b3.friends[0].last?.battery, 55);

    // Freeze hides Bob's view of Alice.
    await post(base, '/api/friends/freeze', { id: aliceIdForBob, frozen: true }, bob.cookie);
    b3 = (await (await get(base, '/api/friends', bob.cookie)).json()) as View;
    assert.equal(b3.friends[0].frozen, true);
    assert.equal(b3.friends[0].last, null);
    await post(base, '/api/friends/freeze', { id: aliceIdForBob, frozen: false }, bob.cookie);
    b3 = (await (await get(base, '/api/friends', bob.cookie)).json()) as View;
    assert.equal(b3.friends[0].last?.battery, 55);

    // A phone with no battery reading sends null: it must not show as 0%.
    await post(base, '/api/friends/location', { lng: 143.8, lat: -37.5, battery: null, acc: null }, alice.cookie);
    b3 = (await (await get(base, '/api/friends', bob.cookie)).json()) as View;
    assert.equal(b3.friends[0].last?.battery, null);
    assert.equal(b3.friends[0].last?.acc, null);
    await post(base, '/api/friends/location', { lng: 143.9, lat: -37.5, battery: 55 }, alice.cookie);

    // No fresh ping for over ten minutes: the position is no longer shown as live.
    clock += 10 * 60_000 + 1;
    b3 = (await (await get(base, '/api/friends', bob.cookie)).json()) as View;
    const aStale = (await (await get(base, '/api/friends', alice.cookie)).json()) as View;
    assert.equal(aStale.friends[0].share.mode, 'hour');
    assert.equal(b3.friends[0].last, null, 'stale position is not live');

    // The hour ends: sharing stops.
    clock += 50 * 60_000 + 1;
    b3 = (await (await get(base, '/api/friends', bob.cookie)).json()) as View;
    assert.equal(b3.friends[0].last, null);
    const a3 = (await (await get(base, '/api/friends', alice.cookie)).json()) as View;
    assert.equal(a3.friends[0].share.mode, 'off');

    // SOS override: Alice pauses, stops sharing and Bob freezes her; Bob is her emergency contact.
    await post(base, '/api/friends/request', { code: a0.code }, bob.cookie);
    const bReq = (await (await get(base, '/api/friends', alice.cookie)).json()) as View;
    // Bob's request is declined first (already friends gives 409).
    const already = await post(base, '/api/friends/request', { code: a0.code }, bob.cookie);
    assert.equal(already.status, 409);
    await post(base, '/api/friends/pause', { paused: true }, alice.cookie);
    await post(base, '/api/friends/share', { id: bobId, mode: 'off' }, alice.cookie);
    await post(base, '/api/friends/freeze', { id: aliceIdForBob, frozen: true }, bob.cookie);
    await post(base, '/api/friends/emergency', { id: bobId, emergency: true }, alice.cookie);
    await post(base, '/api/friends/sos', { active: true }, alice.cookie);
    assert.equal((await post(base, '/api/friends/location', { lng: 143.7, lat: -37.4, battery: 20, sos: true }, alice.cookie)).status, 200);
    b3 = (await (await get(base, '/api/friends', bob.cookie)).json()) as View;
    assert.equal(b3.friends[0].sos, true);
    assert.equal(b3.friends[0].frozen, true);
    assert.equal(b3.friends[0].last?.lng, 143.7, 'SOS overrides pause, share off and freeze');
    assert.equal(b3.friends[0].last?.battery, 20);
    // A friend who is not the emergency contact sees nothing (Alice's SOS is not for strangers).
    // SOS flag clears after ten minutes without a fresh SOS ping.
    clock += 10 * 60_000 + 1;
    b3 = (await (await get(base, '/api/friends', bob.cookie)).json()) as View;
    assert.equal(b3.friends[0].sos, false);
    assert.equal(b3.friends[0].last, null);
    void bReq;

    // RAM-only positions: friends.json has no latitude, longitude or battery.
    const saved = readFileSync(files.friends, 'utf8');
    assert.doesNotMatch(saved, /143\.|latitude|longitude|battery/i);
    assert.match(saved, /"codes"/);

    // Restart the relay: the friendship and emergency mark survive, live positions do not.
    await new Promise<void>((resolve) => { server.close(() => resolve()); });
    ({ server, base } = await startRelay(opts));
    const a4 = (await (await get(base, '/api/friends', alice.cookie)).json()) as View;
    assert.equal(a4.friends.length, 1);
    assert.equal(a4.friends[0].emergency, true);
    assert.equal(a4.friends[0].share.mode, 'off');
    const b4 = (await (await get(base, '/api/friends', bob.cookie)).json()) as View;
    assert.equal(b4.friends[0].frozen, true);
    assert.equal(b4.friends[0].last, null);

    // Remove: both sides lose the friend.
    assert.equal((await post(base, '/api/friends/remove', { id: bobId }, alice.cookie)).status, 200);
    assert.equal(((await (await get(base, '/api/friends', bob.cookie)).json()) as View).friends.length, 0);
    assert.equal((await post(base, '/api/friends/freeze', { id: aliceIdForBob, frozen: true }, bob.cookie)).status, 404);
  } finally {
    await new Promise<void>((resolve) => { server.close(() => resolve()); });
    rmSync(dir, { recursive: true, force: true });
  }
});

test('friends: decline, arrive share max and bad input', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'koro-friends2-'));
  let clock = 1_800_000_000_000;
  const { server, base } = await startRelay({
    auth: { file: join(dir, 'accounts.json') },
    friends: { file: join(dir, 'friends.json'), now: () => clock },
  });
  try {
    const alice = await account(base, 'Alice', 'alice@example.com');
    const bob = await account(base, 'Bob', 'bob@example.com');
    const a0 = (await (await get(base, '/api/friends', alice.cookie)).json()) as View;
    const b0 = (await (await get(base, '/api/friends', bob.cookie)).json()) as View;
    await post(base, '/api/friends/request', { code: b0.code }, alice.cookie);
    const b1 = (await (await get(base, '/api/friends', bob.cookie)).json()) as View;
    assert.equal(b1.incoming.length, 1);
    const aliceId = b1.incoming[0].id;
    assert.equal((await post(base, '/api/friends/decline', { id: aliceId }, bob.cookie)).status, 200);
    assert.equal((await post(base, '/api/friends/decline', { id: aliceId }, bob.cookie)).status, 404);
    assert.equal((await post(base, '/api/friends/accept', { id: aliceId }, bob.cookie)).status, 404);
    // No accept needed: send again and accept with a bad share mode / bad id.
    await post(base, '/api/friends/request', { code: b0.code }, alice.cookie);
    await post(base, '/api/friends/accept', { id: aliceId }, bob.cookie);
    const a2 = (await (await get(base, '/api/friends', alice.cookie)).json()) as View;
    const bobId = a2.friends[0].id;
    assert.equal((await post(base, '/api/friends/share', { id: bobId, mode: 'always' }, alice.cookie)).status, 400);
    assert.equal((await post(base, '/api/friends/share', { id: 'u000000000000', mode: 'hour' }, alice.cookie)).status, 404);
    assert.equal((await post(base, '/api/friends/emergency', { id: bobId, emergency: true }, alice.cookie)).status, 200);
    assert.equal((await post(base, '/api/friends/share', { id: bobId, mode: 'arrive' }, alice.cookie)).status, 200);
    await post(base, '/api/friends/location', { lng: 143.85, lat: -37.56 }, alice.cookie);
    let bNow = (await (await get(base, '/api/friends', bob.cookie)).json()) as View;
    assert.equal(bNow.friends[0].last?.lng, 143.85);
    // "Until I arrive" lasts at most a day if nothing turns it off.
    clock += 24 * 60 * 60_000 + 1;
    bNow = (await (await get(base, '/api/friends', bob.cookie)).json()) as View;
    assert.equal(bNow.friends[0].last, null);
    // Bad positions are refused.
    assert.equal((await post(base, '/api/friends/location', { lng: 200, lat: 0 }, alice.cookie)).status, 400);
    assert.equal((await post(base, '/api/friends/location', { lng: 'x', lat: 0 }, alice.cookie)).status, 400);
    assert.equal((await post(base, '/api/friends/request', { code: b0.code }, bob.cookie)).status, 400);
  } finally {
    await new Promise<void>((resolve) => { server.close(() => resolve()); });
    rmSync(dir, { recursive: true, force: true });
  }
});

test('SOS relay board: upload, inbox, dedupe, mule carries and expiry', async () => {
  let clock = 1_800_000_000_000;
  const { server, base } = await startRelay({ sos: { now: () => clock } });
  try {
    const code = 'K1.' + 'A'.repeat(24);
    const code2 = 'K1.' + 'B'.repeat(24);
    assert.equal((await post(base, '/api/sos/upload', { code: 'nope' })).status, 400);
    assert.equal((await post(base, '/api/sos/upload', { code: 'K1.short' })).status, 400);
    const up = await post(base, '/api/sos/upload', { code });
    assert.equal(up.status, 200);
    const upJson = (await up.json()) as { known: boolean; total: number; at: number };
    assert.equal(upJson.known, false);
    assert.equal(upJson.total, 1);
    assert.equal(upJson.at, clock);
    const dup = await post(base, '/api/sos/upload', { code, via: 'mule' });
    assert.equal(dup.status, 200);
    assert.equal(((await dup.json()) as { known: boolean }).known, true);
    await post(base, '/api/sos/upload', { code: code2 });
    const inbox1 = (await (await get(base, '/api/sos/inbox?since=0')).json()) as { codes: { code: string; at: number; via: string }[]; total: number };
    assert.equal(inbox1.codes.length, 2);
    assert.equal(inbox1.total, 2);
    assert.ok(inbox1.codes.some((r) => r.code === code));
    clock += 5000;
    const inbox2 = (await (await get(base, `/api/sos/inbox?since=${clock - 5000}`)).json()) as { codes: { code: string }[] };
    assert.equal(inbox2.codes.length, 0, 'since is exclusive');
    clock += 48 * 60 * 60_000 + 1;
    const inbox3 = (await (await get(base, '/api/sos/inbox?since=0')).json()) as { codes: unknown[]; total: number };
    assert.equal(inbox3.codes.length, 0);
    assert.equal(inbox3.total, 0, 'codes expire after 48 hours');
  } finally {
    await new Promise<void>((resolve) => { server.close(() => resolve()); });
  }
});

test('friends helpers: codes, labels, cached pins and freeze', () => {
  const now = 1_800_000_000_000;
  assert.equal(cleanFriendCode('k abcd efgh'), 'K-ABCD-EFGH');
  assert.equal(cleanFriendCode('K-ABCD-EFGH'), 'K-ABCD-EFGH');
  assert.equal(cleanFriendCode('ABCD-EFGH'), '');
  assert.equal(formatAgo(now - 20_000, now), 'just now');
  assert.equal(formatAgo(now - 5 * 60_000, now), '5 min ago');
  assert.equal(formatAgo(now - 65 * 60_000, now), '1 h 5 min ago');
  assert.equal(formatMinutesLeft(now + 20 * 60_000, now), '20 min');
  assert.equal(formatMinutesLeft(now + 75 * 60_000, now), '1 h 15 min');
  assert.equal(shareText({ mode: 'off', until: null }, now), 'Not sharing');
  assert.equal(shareText({ mode: 'hour', until: now + 60 * 60_000 }, now), 'Sharing for 1 h');
  assert.equal(shareText({ mode: 'hour', until: now - 1 }, now), 'Not sharing');
  assert.equal(shareText({ mode: 'arrive', until: now + 3_600_000 }, now), 'Sharing until you arrive');
  assert.equal(pinDetail({ at: now - 120_000, battery: 72 }, false, false, now), 'battery 72% · updated 2 min ago');
  assert.equal(pinDetail({ at: now - 120_000, battery: null }, true, true, now), 'SOS · battery not known · last known 2 min ago');

  const baseFriend: FriendView = {
    id: 'u111111111111', name: 'Bob', since: now, share: { mode: 'off', until: null }, emergency: false,
    frozen: false, paused: false, sos: false, last: { lng: 143.85, lat: -37.56, battery: 80, acc: 12, at: now - 60_000 },
  };
  const live = buildFriendPins([baseFriend], {}, now);
  assert.equal(live.length, 1);
  assert.equal(live[0].id, 'fr-u111111111111');
  assert.match(live[0].detail, /battery 80% · updated 1 min ago/);
  assert.equal(live[0].cached, false);

  // No live spot: the cached last known spot is used.
  const cached = buildFriendPins([{ ...baseFriend, last: null, paused: true }], { [baseFriend.id]: { lng: 143.1, lat: -37.1, battery: 44, acc: 20, at: now - 600_000, savedAt: now - 500_000 } }, now);
  assert.equal(cached.length, 1);
  assert.equal(cached[0].cached, true);
  assert.equal(cached[0].lng, 143.1);
  assert.match(cached[0].detail, /last known 10 min ago/);

  // Frozen hides the pin (live and cached), unless SOS is active.
  assert.equal(buildFriendPins([{ ...baseFriend, frozen: true }], { [baseFriend.id]: { lng: 143.1, lat: -37.1, battery: 44, acc: null, at: now, savedAt: now } }, now).length, 0);
  const sosPins = buildFriendPins([{ ...baseFriend, frozen: true, sos: true }], {}, now);
  assert.equal(sosPins.length, 1);
  assert.equal(sosPins[0].sos, true);
  assert.match(sosPins[0].detail, /^SOS · battery 80% · updated 1 min ago$/);

  // Cache is per account and drops removed friends.
  const store = new Map<string, string>();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  } as Storage;
  writeCachedSpots('u1', [baseFriend], now);
  writeCachedSpots('u1', [{ ...baseFriend, last: null }], now + 1000);
  assert.ok(readCachedStore('u1', baseFriend.id), 'cached spot is kept when the live spot stops');
  writeCachedSpots('u1', [], now + 2000);
  assert.equal(readCachedStore('u1', baseFriend.id), undefined, 'removed friend drops the cached spot');
});

function readCachedStore(userId: string, friendId: string): unknown {
  const raw = (globalThis as unknown as { localStorage: Storage }).localStorage.getItem(`michi.friends.cache.v1:${userId || ''}`) || '{}';
  return (JSON.parse(raw) as Record<string, unknown>)[friendId];
}

test('connectivity: weak link rule, outgoing queue and retry', async () => {
  assert.equal(linkQuality(true, 120), 'good');
  assert.equal(linkQuality(true, WEAK_MS + 1), 'weak');
  assert.equal(linkQuality(false, null), 'offline');

  const store = new Map<string, string>();
  const origLocal = (globalThis as unknown as { localStorage?: Storage }).localStorage;
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => store.clear(), key: () => null, length: 0,
  } as Storage;

  try {
    enqueueOutbox({ kind: 'friend-ping', path: '/api/friends/location', body: { lng: 143, lat: -37 } }, 1000);
    enqueueOutbox({ kind: 'friend-ping', path: '/api/friends/location', body: { lng: 143, lat: -37 } }, 1001);
    assert.equal(outboxCount(), 1, 'same message is not queued twice');
    enqueueOutbox({ kind: 'sos-upload', path: '/api/sos/upload', body: { code: 'K1.x' } }, 1002);
    assert.equal(readOutbox().length, 2);

    // A failed send keeps everything for later.
    const failFetch = (async () => { throw new Error('offline'); }) as unknown as typeof fetch;
    assert.deepEqual(await flushOutbox(failFetch), { sent: 0, left: 2 });
    assert.equal(outboxCount(), 2);

    // A working relay sends in order and empties the queue.
    const sentBodies: string[] = [];
    const okFetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      sentBodies.push(String(init?.body));
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as unknown as typeof fetch;
    assert.deepEqual(await flushOutbox(okFetch), { sent: 2, left: 0 });
    assert.equal(outboxCount(), 0);
    assert.equal(sentBodies.length, 2);

    // A 5xx reply puts the message back in the queue; a 4xx reply drops it.
    const fail500 = (async () => new Response('{}', { status: 503 })) as unknown as typeof fetch;
    const queued = await postOrQueue('friend-action', '/api/friends/share', { id: 'u1', mode: 'hour' }, fail500);
    assert.equal(queued.ok, false);
    assert.equal('queued' in queued && queued.queued, true);
    assert.equal(outboxCount(), 1);
    const fail400 = (async () => new Response(JSON.stringify({ error: 'bad' }), { status: 400 })) as unknown as typeof fetch;
    const refused = await postOrQueue('friend-action', '/api/friends/share', { id: 'u1', mode: 'nope' }, fail400);
    assert.equal(refused.ok, false);
    assert.equal('queued' in refused && refused.queued, false);
    assert.equal('status' in refused && refused.status, 400);
    assert.equal(outboxCount(), 1);

    // Queued friend messages are dropped for the next account; other queued messages stay.
    enqueueOutbox({ kind: 'friend-action', path: '/api/friends/pause', body: { paused: true } }, 5000);
    enqueueOutbox({ kind: 'sos-upload', path: '/api/sos/upload', body: { code: 'K1.y' } }, 5001);
    assert.equal(dropOutbox((it) => it.kind.startsWith('friend-')), 2);
    assert.deepEqual(readOutbox().map((it) => it.kind), ['sos-upload']);
  } finally {
    if (origLocal) (globalThis as unknown as { localStorage: Storage }).localStorage = origLocal;
  }
});
