import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as joinPath } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AddressInfo } from 'node:net';
import { evaluateRequest } from '../../relay/decide.mjs';
import { useGroup } from '../src/useGroup.ts';
import { createRelayServer } from '../../relay/server.mjs';
import { RETRY_FIRST_MS, STOP_TYPES, alongRoute, avatarIndex, cleanName, initials, makeRoomId, nextRetryMs, requesterName, requestRefusedText, stopPhrase, takeNewResults, voteSummary } from '../src/data/group.ts';

const votes = (accept: string[], decline: string[]) => ({ accept, decline });

test('with two people the one other vote decides', () => {
  assert.deepEqual(evaluateRequest({ requesterId: 'a', memberIds: ['a', 'b'], votes: votes(['b'], []) }), { status: 'accepted', accept: 1, decline: 0, waiting: 0 });
  assert.deepEqual(evaluateRequest({ requesterId: 'a', memberIds: ['a', 'b'], votes: votes([], ['b']) }), { status: 'declined', accept: 0, decline: 1, waiting: 0 });
});

test('a request never passes before anyone votes', () => {
  assert.equal(evaluateRequest({ requesterId: 'a', memberIds: ['a'], votes: votes([], []) }).status, 'open');
  assert.equal(evaluateRequest({ requesterId: 'a', memberIds: ['a', 'b', 'c'], votes: votes([], []) }).status, 'open');
});

test('more declines drops the stop, and the requester is not a voter', () => {
  // a asks; b, c and d vote: one accepts, two decline -> declined
  const three = ['a', 'b', 'c', 'd'];
  let outcome = evaluateRequest({ requesterId: 'a', memberIds: three, votes: votes(['b'], []) });
  assert.equal(outcome.status, 'open');
  assert.equal(outcome.waiting, 2);
  outcome = evaluateRequest({ requesterId: 'a', memberIds: three, votes: votes(['b'], ['c']) });
  assert.equal(outcome.status, 'open', 'one accept, one decline, one still to vote');
  assert.deepEqual(evaluateRequest({ requesterId: 'a', memberIds: three, votes: votes(['b'], ['c', 'd']) }), {
    status: 'declined', accept: 1, decline: 2, waiting: 0,
  });
});

test('a stop passes when everyone or more people accept; a tie passes', () => {
  const four = ['a', 'b', 'c', 'd'];
  assert.equal(evaluateRequest({ requesterId: 'a', memberIds: four, votes: votes(['b', 'c'], []) }).status, 'accepted');
  assert.equal(evaluateRequest({ requesterId: 'a', memberIds: four, votes: votes(['b', 'c'], ['d']) }).status, 'accepted');
  // Everyone accepted.
  assert.equal(evaluateRequest({ requesterId: 'a', memberIds: four, votes: votes(['b', 'c', 'd'], []) }).status, 'accepted');
  // Two people: a tie is impossible; in a four-person drive a 1-1 split with nobody left is accepted.
  assert.equal(evaluateRequest({ requesterId: 'a', memberIds: ['a', 'b', 'c'], votes: votes(['b'], ['c']) }).status, 'accepted');
});

test('a vote from someone who is no longer in the drive is not counted', () => {
  // Ann declined, then left. The people still in the drive are a, b and c; Ann's decline is ignored.
  assert.deepEqual(evaluateRequest({ requesterId: 'a', memberIds: ['a', 'b', 'c'], votes: votes([], ['ann']) }), {
    status: 'open', accept: 0, decline: 0, waiting: 2,
  });
  // b accepts: even if c declines, it is 1-0, so the stop passes at once.
  assert.deepEqual(evaluateRequest({ requesterId: 'a', memberIds: ['a', 'b', 'c'], votes: votes(['b'], ['ann']) }), {
    status: 'accepted', accept: 1, decline: 0, waiting: 1,
  });
  // The same with three voters where one who accepted has gone.
  assert.equal(evaluateRequest({ requesterId: 'a', memberIds: ['a', 'b', 'c', 'd'], votes: votes(['ann'], ['b']) }).status, 'open');
  assert.equal(evaluateRequest({ requesterId: 'a', memberIds: ['a', 'b', 'c', 'd'], votes: votes(['ann', 'c'], ['b']) }).status, 'open');
});

test('the vote settles early once the missing votes cannot change the outcome', () => {
  const four = ['a', 'b', 'c', 'd'];
  // Two accepts, one still to vote: even a decline leaves 2-1.
  assert.deepEqual(evaluateRequest({ requesterId: 'a', memberIds: four, votes: votes(['b', 'c'], []) }), {
    status: 'accepted', accept: 2, decline: 0, waiting: 1,
  });
  // Two declines, one still to vote: even an accept leaves 2-1 for decline.
  assert.deepEqual(evaluateRequest({ requesterId: 'a', memberIds: four, votes: votes([], ['b', 'c']) }), {
    status: 'declined', accept: 0, decline: 2, waiting: 1,
  });
});

test('a stream the browser gave up on backs off from 2.5 s to 10 s', () => {
  assert.equal(RETRY_FIRST_MS, 2500);
  assert.equal(nextRetryMs(RETRY_FIRST_MS), 5000);
  assert.equal(nextRetryMs(5000), 10_000);
  assert.equal(nextRetryMs(10_000), 10_000);
});

test('ids, names and stop helpers behave', () => {
  const room = makeRoomId();
  assert.match(room, /^[a-z0-9]{12}$/);
  assert.equal(cleanName('  Sam   the  Driver  '), 'Sam the Driver');
  assert.equal(cleanName('x'.repeat(40)).length, 20);
  assert.equal(initials('Sam'), 'SA');
  assert.equal(initials('Uncle Joe'), 'UJ');
  assert.equal(initials(''), '?');
  assert.ok([0, 1, 2, 3].includes(avatarIndex('abcdef123456')));
  assert.equal(STOP_TYPES.length, 4);
  assert.equal(voteSummary({ id: 'r', by: 'a', byName: 'A', type: 'fuel', lng: 0, lat: 0, status: 'open', votes: votes(['b'], []), createdAt: 0 }, [
    { id: 'a', name: 'A', role: 'host', lng: null, lat: null, at: 0 },
    { id: 'b', name: 'B', role: 'member', lng: null, lat: null, at: 0 },
    { id: 'c', name: 'C', role: 'member', lng: null, lat: null, at: 0 },
  ]), '1 accepted · 0 declined · 1 waiting');
});

test('names follow a rename and the generic stop reads as "stop", not "Stop stop"', () => {
  assert.equal(stopPhrase('other'), 'stop');
  assert.equal(stopPhrase('lookout'), 'Lookout stop');
  assert.equal(stopPhrase('fuel'), 'Fuel station stop');
  assert.equal(stopPhrase('food'), 'Food stop');
  const req = { id: 'r', by: 'a', byName: 'Old Name', type: 'other' as const, lng: 0, lat: 0, status: 'open' as const, votes: votes([], []), createdAt: 0 };
  const member = { id: 'a', name: 'Ana', role: 'member' as const, lng: null, lat: null, at: 0 };
  assert.equal(requesterName(req, [member]), 'Ana', 'a rename shows on open cards, history and group stops');
  assert.equal(requesterName(req, []), 'Old Name', 'the name saved with the request stays when the member has left');
});

test('a refused stop request says why when the drive has too many open requests', () => {
  assert.equal(requestRefusedText('too many open requests'), 'This drive has too many open stop requests. Wait for a vote to finish, then try again.');
  // A network failure or any other refusal keeps the connection message.
  assert.equal(requestRefusedText(null), 'The group relay could not take the request. Check the connection and try again.');
  assert.equal(requestRefusedText('join the group drive first'), 'The group relay could not take the request. Check the connection and try again.');
});

test('two stop requests that settle together give two popups, once each', () => {
  const req = (id: string, by: string, status: 'open' | 'accepted' | 'declined', decidedAt?: number) => ({
    id, by, byName: by, type: 'food' as const, lng: 0, lat: 0, status, votes: votes([], []), createdAt: 0,
    ...(decidedAt === undefined ? {} : { decidedAt }),
  });
  const seen = new Set<string>();
  const requests = [
    req('r1', 'me', 'accepted', 200),
    req('r2', 'me', 'declined', 100),
    req('r3', 'me', 'open'),
    req('r4', 'other', 'accepted', 150),
  ];
  // Both of my settled results come back, oldest first. My open request and another
  // person's result are not mine to show yet.
  const first = takeNewResults(requests, 'me', seen);
  assert.deepEqual(first.map((r) => `${r.id}:${r.status}`), ['r2:declined', 'r1:accepted']);
  assert.deepEqual([...seen].sort(), ['r1', 'r2']);
  // Nothing is shown twice.
  assert.deepEqual(takeNewResults(requests, 'me', seen), []);
  // My open request shows its result when it settles later.
  const later = [...requests.filter((r) => r.id !== 'r3'), req('r3', 'me', 'accepted', 300)];
  assert.deepEqual(takeNewResults(later, 'me', seen).map((r) => r.id), ['r3']);
});

test('a stop snaps onto the route at the right distance along it', () => {
  const route: [number, number][] = [[144.96, -37.81], [144.97, -37.81], [144.97, -37.80]];
  const onFirst = alongRoute(route, [144.965, -37.8105]);
  assert.ok(onFirst);
  assert.ok(Math.abs(onFirst.point[0] - 144.965) < 1e-6);
  assert.ok(Math.abs(onFirst.point[1] - -37.81) < 1e-6);
  assert.ok(Math.abs(onFirst.alongM - 440) < 25, `about 440 m along, got ${onFirst.alongM}`);
  assert.ok(onFirst.offRouteM > 40 && onFirst.offRouteM < 70);
  const onSecond = alongRoute(route, [144.9705, -37.805]);
  assert.ok(onSecond);
  // 880 m along the first leg, then 556 m up the second leg.
  assert.ok(Math.abs(onSecond.alongM - 1436) < 30, `about 1.44 km along, got ${onSecond.alongM}`);
  assert.equal(alongRoute([], [144.96, -37.81]), null);
});

// ---- the relay, end to end -------------------------------------------------

type Snapshot = {
  room: string;
  members: { id: string; name: string; role: string; lng: number | null; lat: number | null }[];
  requests: { id: string; by: string; status: string; votes: { accept: string[]; decline: string[] } }[];
};

async function startRelay(options: Record<string, unknown> = {}) {
  const server = createRelayServer(options);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { server, base: `http://127.0.0.1:${port}` };
}

async function post(base: string, path: string, body: unknown) {
  const res = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

async function join(base: string, room: string, client: string, name: string, role: 'host' | 'member') {
  const ctrl = new AbortController();
  const res = await fetch(`${base}/api/group/${room}/events?client=${client}&name=${encodeURIComponent(name)}&role=${role}`, { signal: ctrl.signal });
  assert.equal(res.status, 200);
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let last: Snapshot | null = null;
  const listeners = new Set<() => void>();
  void (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let cut = buffer.indexOf('\n\n');
        while (cut >= 0) {
          const frame = buffer.slice(0, cut);
          buffer = buffer.slice(cut + 2);
          const line = frame.split('\n').find((l) => l.startsWith('data: '));
          if (line) {
            last = JSON.parse(line.slice(6)) as Snapshot;
            for (const fn of [...listeners]) fn();
          }
          cut = buffer.indexOf('\n\n');
        }
      }
    } catch {
      // Aborted in cleanup.
    }
  })();
  const until = async (pred: (s: Snapshot) => boolean) => {
    const deadline = Date.now() + 3000;
    for (;;) {
      if (last && pred(last)) return last;
      if (Date.now() > deadline) throw new Error(`timed out; last state: ${JSON.stringify(last)}`);
      await new Promise<void>((resolve) => {
        const done = () => {
          listeners.delete(done);
          resolve();
        };
        listeners.add(done);
        setTimeout(done, 50);
      });
    }
  };
  return { until, close: () => ctrl.abort(), state: () => last };
}

test('relay: live positions reach the whole group', async () => {
  const { server, base } = await startRelay();
  const room = 'roomlivetest';
  const host = await join(base, room, 'host000001', 'Driver', 'host');
  const sam = await join(base, room, 'sam0000002', 'Sam', 'member');
  try {
    await host.until((s) => s.members.length === 2);
    assert.deepEqual(sam.state()!.members.map((m) => m.name).sort(), ['Driver', 'Sam']);
    const pos = await post(base, `/api/group/${room}/location`, { client: 'sam0000002', lng: 144.8, lat: -37.85 });
    assert.equal(pos.status, 200);
    const seen = await host.until((s) => s.members.some((m) => m.id === 'sam0000002' && m.lng === 144.8 && m.lat === -37.85));
    assert.equal(seen.members.find((m) => m.id === 'host000001')!.lng, null, 'host has not shared a position yet');
    await post(base, `/api/group/${room}/location`, { client: 'host000001', lng: 144.969, lat: -37.8165 });
    const samSeesHost = await sam.until((s) => s.members.some((m) => m.id === 'host000001' && m.lng === 144.969));
    assert.equal(samSeesHost.members.find((m) => m.id === 'host000001')!.role, 'host');
  } finally {
    host.close();
    sam.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('relay: a rename that joins again keeps the member, their position and their vote', async () => {
  // The app reconnects the room stream with the new name and closes the old stream only
  // after the new one is open. The relay must treat that as the same member, not as a
  // leave and a rejoin (which would drop their vote and their open stop request).
  const { server, base } = await startRelay();
  const room = 'roomrename01';
  const host = await join(base, room, 'host000001', 'Driver', 'host');
  const sam = await join(base, room, 'sam0000002', 'Sam', 'member');
  const alex = await join(base, room, 'alex000003', 'Alex', 'member');
  const jo = await join(base, room, 'jo00000004', 'Jo', 'member');
  try {
    await host.until((s) => s.members.length === 4);
    await post(base, `/api/group/${room}/location`, { client: 'host000001', lng: 144.969, lat: -37.8165 });
    await post(base, `/api/group/${room}/request`, { client: 'sam0000002', id: 'reqrename001', type: 'food', lng: 144.965, lat: -37.808 });
    await jo.until((s) => s.requests.length === 1);
    await post(base, `/api/group/${room}/vote`, { client: 'host000001', requestId: 'reqrename001', vote: 'accept' });
    const voted = await sam.until((s) => s.requests[0].votes.accept.includes('host000001'));
    assert.equal(voted.requests[0].status, 'open');
    const again = await join(base, room, 'host000001', 'Driver B', 'host');
    try {
      const renamed = await jo.until((s) => s.members.some((m) => m.id === 'host000001' && m.name === 'Driver B'));
      assert.deepEqual(renamed.members.map((m) => m.id), ['host000001', 'sam0000002', 'alex000003', 'jo00000004'], 'the member keeps their place in the list');
      const me = renamed.members.find((m) => m.id === 'host000001')!;
      assert.equal(me.role, 'host');
      assert.equal(me.lng, 144.969, 'the position stays');
      assert.equal(me.lat, -37.8165);
      assert.deepEqual(renamed.requests[0].votes, { accept: ['host000001'], decline: [] }, 'the vote stays');
      // The old stream closes after the new one is open: the member is still in the drive.
      host.close();
      await new Promise<void>((resolve) => setTimeout(resolve, 250));
      const after = jo.state()!;
      assert.equal(after.members.length, 4, 'closing the old stream does not drop the renamed member');
      assert.deepEqual(after.requests[0].votes.accept, ['host000001']);
      assert.equal((await post(base, `/api/group/${room}/location`, { client: 'host000001', lng: 144.97, lat: -37.817 })).status, 200, 'the renamed member can still post');
    } finally {
      again.close();
    }
  } finally {
    host.close();
    sam.close();
    alex.close();
    jo.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('relay: the host keeps the host badge after leaving and reopening the invite link', async () => {
  const { server, base } = await startRelay();
  const room = 'roomhostback1';
  const host = await join(base, room, 'host000001', 'Driver', 'host');
  const sam = await join(base, room, 'sam0000002', 'Sam', 'member');
  try {
    const two = await sam.until((s) => s.members.length === 2);
    assert.equal(two.members.find((m) => m.id === 'host000001')!.role, 'host');
    // A member who claims the host role while the host is in the drive stays a member.
    const claimed = await join(base, room, 'alex0000003', 'Alex', 'host');
    try {
      const three = await claimed.until((s) => s.members.length === 3);
      assert.equal(three.members.find((m) => m.id === 'alex0000003')!.role, 'member');
    } finally {
      claimed.close();
    }
    await host.until((s) => s.members.length === 2);
    // The host leaves the live drive: the others carry on as members.
    assert.equal((await post(base, `/api/group/${room}/leave`, { client: 'host000001' })).status, 200);
    const alone = await sam.until((s) => s.members.length === 1);
    assert.equal(alone.members[0].role, 'member');
    // The host reopens the invite link in the same tab (same client id, role member in the link).
    const back = await join(base, room, 'host000001', 'Driver', 'member');
    try {
      const again = await back.until((s) => s.members.length === 2);
      assert.equal(again.members.find((m) => m.id === 'host000001')!.role, 'host', 'the host badge comes back');
      assert.equal(again.members.find((m) => m.id === 'sam0000002')!.role, 'member');
    } finally {
      back.close();
    }
  } finally {
    host.close();
    sam.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('relay: a host claim moves the host badge only when no host is in the drive', async () => {
  const { server, base } = await startRelay();
  const room = 'roomhostmove1';
  const host = await join(base, room, 'host000001', 'Driver', 'host');
  const sam = await join(base, room, 'sam0000002', 'Sam', 'member');
  try {
    await host.until((s) => s.members.length === 2);
    assert.equal((await post(base, `/api/group/${room}/leave`, { client: 'host000001' })).status, 200);
    await sam.until((s) => s.members.length === 1);
    // Another tab of the host's browser reopens the link while the host is away.
    const hostTab2 = await join(base, room, 'host000009', 'Driver', 'host');
    try {
      const moved = await sam.until((s) => s.members.length === 2);
      assert.equal(moved.members.find((m) => m.id === 'host000009')!.role, 'host');
      assert.equal(moved.members.find((m) => m.id === 'sam0000002')!.role, 'member');
      // The old tab returns: it joins as a member so only one host badge shows.
      const old = await join(base, room, 'host000001', 'Driver', 'host');
      try {
        const three = await sam.until((s) => s.members.length === 3);
        assert.deepEqual(
          three.members.filter((m) => m.role === 'host').map((m) => m.id),
          ['host000009'],
        );
      } finally {
        old.close();
      }
    } finally {
      hostTab2.close();
    }
  } finally {
    host.close();
    sam.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('relay: a stop request passes when more people accept, and lands in the state', async () => {
  const { server, base } = await startRelay();
  const room = 'roomvoteyes1';
  const host = await join(base, room, 'host000001', 'Driver', 'host');
  const sam = await join(base, room, 'sam0000002', 'Sam', 'member');
  try {
    await host.until((s) => s.members.length === 2);
    const made = await post(base, `/api/group/${room}/request`, { client: 'host000001', id: 'req0000001', type: 'lookout', lng: 144.9, lat: -37.7 });
    assert.equal(made.status, 200);
    await sam.until((s) => s.requests.length === 1 && s.requests[0].status === 'open');
    // The requester cannot vote on their own stop.
    const self = await post(base, `/api/group/${room}/vote`, { client: 'host000001', requestId: 'req0000001', vote: 'accept' });
    assert.equal(self.status, 403);
    const accepted = await post(base, `/api/group/${room}/vote`, { client: 'sam0000002', requestId: 'req0000001', vote: 'accept' });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.body.status, 'accepted');
    const seen = await host.until((s) => s.requests[0].status === 'accepted');
    assert.deepEqual(seen.requests[0].votes, { accept: ['sam0000002'], decline: [] });
    // A settled request no longer takes votes.
    const late = await post(base, `/api/group/${room}/vote`, { client: 'sam0000002', requestId: 'req0000001', vote: 'decline' });
    assert.equal(late.status, 409);
  } finally {
    host.close();
    sam.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('relay: with four people a stop is declined only when more people decline', async () => {
  const { server, base } = await startRelay();
  const room = 'roomvoteno12';
  const host = await join(base, room, 'host000001', 'Driver', 'host');
  const sam = await join(base, room, 'sam0000002', 'Sam', 'member');
  const alex = await join(base, room, 'alex000003', 'Alex', 'member');
  const jo = await join(base, room, 'jo00000004', 'Jo', 'member');
  try {
    await host.until((s) => s.members.length === 4);
    await post(base, `/api/group/${room}/request`, { client: 'host000001', id: 'req0000002', type: 'fuel', lng: 144.9, lat: -37.7 });
    await sam.until((s) => s.requests.length === 1);
    await post(base, `/api/group/${room}/vote`, { client: 'sam0000002', requestId: 'req0000002', vote: 'accept' });
    const oneOne = await jo.until((s) => s.requests[0].votes.accept.length === 1);
    assert.equal(oneOne.requests[0].status, 'open');
    await post(base, `/api/group/${room}/vote`, { client: 'alex000003', requestId: 'req0000002', vote: 'decline' });
    const middle = await jo.until((s) => s.requests[0].votes.decline.length === 1);
    assert.equal(middle.requests[0].status, 'open', 'one accept, one decline, one left to vote');
    await post(base, `/api/group/${room}/vote`, { client: 'jo00000004', requestId: 'req0000002', vote: 'decline' });
    const declined = await host.until((s) => s.requests[0].status === 'declined');
    assert.deepEqual(declined.requests[0].votes, { accept: ['sam0000002'], decline: ['alex000003', 'jo00000004'] });

    // While the vote is still open a voter can change their mind.
    await post(base, `/api/group/${room}/request`, { client: 'host000001', id: 'req0000005', type: 'food', lng: 144.9, lat: -37.7 });
    await sam.until((s) => s.requests.length === 2);
    await post(base, `/api/group/${room}/vote`, { client: 'sam0000002', requestId: 'req0000005', vote: 'accept' });
    await post(base, `/api/group/${room}/vote`, { client: 'alex000003', requestId: 'req0000005', vote: 'decline' });
    const changed = await post(base, `/api/group/${room}/vote`, { client: 'alex000003', requestId: 'req0000005', vote: 'accept' });
    assert.equal(changed.status, 200);
    const accepted = await host.until((s) => s.requests.find((r) => r.id === 'req0000005')!.status === 'accepted');
    assert.deepEqual(accepted.requests.find((r) => r.id === 'req0000005')!.votes, {
      accept: ['sam0000002', 'alex000003'], decline: [],
    });
  } finally {
    host.close();
    sam.close();
    alex.close();
    jo.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('relay: leave drops the member at once and settles a vote that the departure decides', async () => {
  const { server, base } = await startRelay();
  const room = 'roomleave001';
  const host = await join(base, room, 'host000001', 'Driver', 'host');
  const sam = await join(base, room, 'sam0000002', 'Sam', 'member');
  const alex = await join(base, room, 'alex000003', 'Alex', 'member');
  const jo = await join(base, room, 'jo00000004', 'Jo', 'member');
  try {
    await host.until((s) => s.members.length === 4);
    await post(base, `/api/group/${room}/request`, { client: 'host000001', id: 'req0000006', type: 'food', lng: 144.9, lat: -37.7 });
    await jo.until((s) => s.requests.length === 1);
    await post(base, `/api/group/${room}/vote`, { client: 'sam0000002', requestId: 'req0000006', vote: 'accept' });
    await post(base, `/api/group/${room}/vote`, { client: 'alex000003', requestId: 'req0000006', vote: 'decline' });
    const open = await host.until((s) => s.requests[0].votes.decline.length === 1);
    assert.equal(open.requests[0].status, 'open', 'one accept, one decline, one member not heard from');
    // Jo leaves without voting: the 1-1 tie passes, and Jo is gone from the room at once.
    const left = await post(base, `/api/group/${room}/leave`, { client: 'jo00000004' });
    assert.equal(left.status, 200);
    const settled = await host.until((s) => s.members.length === 3 && s.requests[0].status === 'accepted');
    assert.deepEqual(settled.members.map((m) => m.id).sort(), ['alex000003', 'host000001', 'sam0000002']);
    assert.equal((await post(base, `/api/group/${room}/leave`, { client: 'jo00000004' })).status, 200, 'a second leave call is harmless');
    assert.equal((await post(base, `/api/group/${room}/leave`, { client: 'sam0000002' })).status, 200);
    const fewer = await host.until((s) => s.members.length === 2);
    assert.deepEqual(fewer.members.map((m) => m.id).sort(), ['alex000003', 'host000001']);
  } finally {
    host.close();
    sam.close();
    alex.close();
    jo.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('relay: a member who leaves no longer decides an open vote', async () => {
  const { server, base } = await startRelay();
  const room = 'roomleftvote';
  const host = await join(base, room, 'host000001', 'Driver', 'host');
  const sam = await join(base, room, 'sam0000002', 'Sam', 'member');
  const alex = await join(base, room, 'alex000003', 'Alex', 'member');
  const jo = await join(base, room, 'jo00000004', 'Jo', 'member');
  try {
    await host.until((s) => s.members.length === 4);
    await post(base, `/api/group/${room}/request`, { client: 'host000001', id: 'req0000007', type: 'lookout', lng: 143.86, lat: -37.56 });
    await jo.until((s) => s.requests.length === 1);
    await post(base, `/api/group/${room}/vote`, { client: 'sam0000002', requestId: 'req0000007', vote: 'decline' });
    const declined = await host.until((s) => s.requests[0].votes.decline.length === 1);
    assert.equal(declined.requests[0].status, 'open');
    // Sam leaves: the decline goes with Sam and the request is back to no votes.
    assert.equal((await post(base, `/api/group/${room}/leave`, { client: 'sam0000002' })).status, 200);
    const clean = await jo.until((s) => s.members.length === 3 && s.requests[0].votes.decline.length === 0);
    assert.equal(clean.requests[0].status, 'open');
    assert.deepEqual(clean.requests[0].votes, { accept: [], decline: [] });
    // Alex accepts. Jo has not voted, but even a decline from Jo cannot beat 1-0.
    await post(base, `/api/group/${room}/vote`, { client: 'alex000003', requestId: 'req0000007', vote: 'accept' });
    const accepted = await host.until((s) => s.requests[0].status !== 'open');
    assert.equal(accepted.requests[0].status, 'accepted');
    assert.deepEqual(accepted.requests[0].votes, { accept: ['alex000003'], decline: [] });
    // Jo's late decline is refused because the request is settled.
    assert.equal((await post(base, `/api/group/${room}/vote`, { client: 'jo00000004', requestId: 'req0000007', vote: 'decline' })).status, 409);
  } finally {
    host.close();
    sam.close();
    alex.close();
    jo.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('relay: an open request goes when the member who asked leaves the drive', async () => {
  const { server, base } = await startRelay();
  const room = 'roomreqleave';
  const host = await join(base, room, 'host000001', 'Driver', 'host');
  const sam = await join(base, room, 'sam0000002', 'Sam', 'member');
  const alex = await join(base, room, 'alex000003', 'Alex', 'member');
  const jo = await join(base, room, 'jo00000004', 'Jo', 'member');
  try {
    await host.until((s) => s.members.length === 4);
    // Jo asks; Sam accepts and two people have not voted, so the request stays open.
    await post(base, `/api/group/${room}/request`, { client: 'jo00000004', id: 'req0000011', type: 'food', lng: 144.9, lat: -37.7 });
    await host.until((s) => s.requests.length === 1);
    await post(base, `/api/group/${room}/vote`, { client: 'sam0000002', requestId: 'req0000011', vote: 'accept' });
    const open = await host.until((s) => s.requests[0].votes.accept.length === 1);
    assert.equal(open.requests[0].status, 'open');
    // Jo leaves: Jo's open request is removed with them, and the others stay in the drive.
    assert.equal((await post(base, `/api/group/${room}/leave`, { client: 'jo00000004' })).status, 200);
    const gone = await host.until((s) => s.members.length === 3);
    assert.deepEqual(gone.requests, [], 'the open request by the member who left is removed');
    assert.equal((await post(base, `/api/group/${room}/vote`, { client: 'alex000003', requestId: 'req0000011', vote: 'accept' })).status, 404, 'a removed request takes no more votes');
    // A request by someone who stays keeps its votes and can still settle; when that
    // person leaves later, the open request goes too.
    await post(base, `/api/group/${room}/request`, { client: 'sam0000002', id: 'req0000012', type: 'lookout', lng: 144.9, lat: -37.7 });
    await host.until((s) => s.requests.length === 1);
    await post(base, `/api/group/${room}/vote`, { client: 'alex000003', requestId: 'req0000012', vote: 'decline' });
    const stillOpen = await host.until((s) => s.requests[0].votes.decline.length === 1);
    assert.equal(stillOpen.requests[0].status, 'open');
    assert.equal((await post(base, `/api/group/${room}/leave`, { client: 'sam0000002' })).status, 200);
    const goneToo = await host.until((s) => s.members.length === 2);
    assert.deepEqual(goneToo.requests, [], 'a later request by a member who leaves is removed too');
  } finally {
    host.close();
    sam.close();
    alex.close();
    jo.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('relay: a renamed member keeps their place and vote; a closed stream drops them at once', async () => {
  const { server, base } = await startRelay();
  const room = 'roomrename01';
  const host = await join(base, room, 'host000001', 'Driver', 'host');
  const sam = await join(base, room, 'sam0000002', 'Sam', 'member');
  const alex = await join(base, room, 'alex000003', 'Alex', 'member');
  const jo = await join(base, room, 'jo00000004', 'Jo', 'member');
  let sam2: Awaited<ReturnType<typeof join>> | null = null;
  try {
    await host.until((s) => s.members.length === 4);
    await post(base, `/api/group/${room}/request`, { client: 'host000001', id: 'req0000008', type: 'lookout', lng: 143.86, lat: -37.56 });
    await jo.until((s) => s.requests.length === 1);
    // Sam accepts while Alex and Jo have not voted: 1 accepted, 2 waiting, still open.
    await post(base, `/api/group/${room}/vote`, { client: 'sam0000002', requestId: 'req0000008', vote: 'accept' });
    const voted = await host.until((s) => s.requests[0].votes.accept.length === 1);
    assert.equal(voted.requests[0].status, 'open');
    // Sam renames: the stream reconnects with the same client id and a new name.
    sam.close();
    sam2 = await join(base, room, 'sam0000002', 'Sammy', 'member');
    const renamed = await host.until((s) => s.members.some((m) => m.id === 'sam0000002' && m.name === 'Sammy'));
    assert.equal(renamed.members.length, 4);
    assert.deepEqual(renamed.requests[0].votes, { accept: ['sam0000002'], decline: [] }, 'the vote stays with the member through the rename');
    assert.equal(renamed.requests[0].status, 'open');
    // A moment later the old stream's close must not drop the member or the vote.
    await new Promise<void>((resolve) => setTimeout(resolve, 250));
    const kept = await host.until((s) => s.members.length === 4);
    assert.equal(kept.members.length, 4);
    assert.deepEqual(kept.requests[0].votes, { accept: ['sam0000002'], decline: [] });
    // Without a reconnect the member is dropped at once, and the vote with them.
    sam2.close();
    const gone = await host.until((s) => s.members.length === 3 && !s.members.some((m) => m.id === 'sam0000002'));
    assert.deepEqual(gone.requests[0].votes, { accept: [], decline: [] }, 'a member who left no longer counts in the open vote');
    assert.equal(gone.requests[0].status, 'open');
  } finally {
    host.close();
    sam.close();
    sam2?.close();
    alex.close();
    jo.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('relay: strangers cannot vote, request without joining, or reach a bad room', async () => {
  const { server, base } = await startRelay();
  const room = 'roomguard123';
  const host = await join(base, room, 'host000001', 'Driver', 'host');
  try {
    await host.until((s) => s.members.length === 1);
    assert.equal((await post(base, `/api/group/${room}/request`, { client: 'stranger001', id: 'req0000003', type: 'food', lng: 144.9, lat: -37.7 })).status, 403);
    assert.equal((await post(base, `/api/group/${room}/location`, { client: 'host000001', lng: 999, lat: -37.7 })).status, 400);
    assert.equal((await post(base, `/api/group/${room}/request`, { client: 'host000001', id: 'req0000004', type: 'casino', lng: 144.9, lat: -37.7 })).status, 400);
    assert.equal((await post(base, '/api/group/BAD!/location', { client: 'host000001', lng: 144.9, lat: -37.7 })).status, 400);
    assert.equal((await fetch(`${base}/api/health`)).status, 200);
    assert.equal((await post(base, `/api/group/${room}/leave`, { client: 'stranger001' })).status, 200, 'leaving without being in the room changes nothing');
    assert.equal((await post(base, '/api/group/nosuchroom1/leave', { client: 'host000001' })).status, 404);
    const stillThere = await host.until((s) => s.members.length === 1);
    assert.equal(stillThere.members[0].id, 'host000001', 'a stranger cannot remove the host');
  } finally {
    host.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('relay: a refused 17th member sees "full", not a relay error, and joins when a place frees up', async () => {
  const { server, base } = await startRelay();
  const room = 'roomfull0001';
  const people = [];
  for (let i = 1; i <= 16; i++) {
    const id = `member0000${String(i).padStart(2, '0')}`;
    people.push(await join(base, room, id, `Person ${i}`, i === 1 ? 'host' : 'member'));
  }
  const status = async (client: string) =>
    (await (await fetch(`${base}/api/group/${room}/status?client=${client}`)).json()) as {
      joined: boolean; full: boolean; members: number;
    };
  try {
    await people[0].until((s) => s.members.length === 16);
    const refused = await fetch(`${base}/api/group/${room}/events?client=latecomer01&name=Late&role=member`);
    assert.equal(refused.status, 409);
    assert.equal(((await refused.json()) as { error: string }).error, 'group full');
    assert.deepEqual(await status('latecomer01'), { ok: true, joined: false, full: true, members: 16 });
    assert.equal((await status('member000001')).full, false, 'a member already in the room is not refused');
    // One person leaves: the room has a free place and the refused tab gets in.
    assert.equal((await post(base, `/api/group/${room}/leave`, { client: 'member000016' })).status, 200);
    await people[0].until((s) => s.members.length === 15);
    assert.deepEqual(await status('latecomer01'), { ok: true, joined: false, full: false, members: 15 });
    const late = await join(base, room, 'latecomer01', 'Late', 'member');
    try {
      const joined = await late.until((s) => s.members.length === 16);
      assert.ok(joined, 'the 17th tab takes the free place');
      assert.equal((await status('latecomer01')).joined, true);
      assert.equal((await status('latecomer01')).full, false);
    } finally {
      late.close();
    }
  } finally {
    for (const p of people) p.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('a screen outside a group drive gets the same empty lists on every render', () => {
  // Fresh empty arrays made the map overlay change on every render; the map refreshed
  // its labels and set state, which re-rendered the screen and looped without end
  // while a drive plan was open.
  const seen: { members: unknown[]; requests: unknown[] }[] = [];
  function Probe() {
    const g = useGroup({ room: null, clientId: 'c123456', name: 'Driver', role: 'host', enabled: false, fallback: [144.96, -37.81] });
    seen.push({ members: g.members, requests: g.requests });
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  renderToStaticMarkup(createElement(Probe));
  assert.equal(seen.length, 2);
  assert.equal(seen[0].members, seen[1].members, 'members keep the same empty list');
  assert.equal(seen[0].requests, seen[1].requests, 'requests keep the same empty list');
});

test('relay: a group drive, its positions, host and stop requests survive a relay restart', async () => {
  const dir = mkdtempSync(joinPath(tmpdir(), 'michi-groups-'));
  const file = joinPath(dir, 'groups.json');
  const room = 'roomrestart1';
  const first = await startRelay({ group: { file } });
  const host = await join(first.base, room, 'host000001', 'Driver', 'host');
  const sam = await join(first.base, room, 'sam0000002', 'Sam', 'member');
  let second: Awaited<ReturnType<typeof startRelay>> | null = null;
  let back: Awaited<ReturnType<typeof join>> | null = null;
  let hostBack: Awaited<ReturnType<typeof join>> | null = null;
  try {
    await host.until((s) => s.members.length === 2);
    assert.equal((await post(first.base, `/api/group/${room}/location`, { client: 'sam0000002', lng: 144.9, lat: -37.7 })).status, 200);
    assert.equal((await post(first.base, `/api/group/${room}/request`, { client: 'host000001', id: 'req0000010', type: 'fuel', lng: 144.8, lat: -37.6 })).status, 200);
    await sam.until((s) => s.requests.length === 1);

    // The first relay stops listening without its members leaving (the state a crash
    // leaves on disk); a second relay pointed at the same file is the next start.
    first.server.close();
    second = await startRelay({ group: { file } });

    const status = (await (await fetch(second.base + `/api/group/${room}/status?client=sam0000002`)).json()) as { joined: boolean; members: number };
    assert.equal(status.joined, true, 'the member is still in the room after the restart');
    assert.equal(status.members, 2);

    back = await join(second.base, room, 'sam0000002', 'Sam', 'member');
    const seen = await back.until((s) => s.members.length === 2 && s.requests.length === 1);
    const samSeen = seen.members.find((m) => m.id === 'sam0000002')!;
    assert.equal(samSeen.name, 'Sam');
    assert.equal(samSeen.role, 'member');
    assert.equal(samSeen.lng, 144.9, 'the saved position comes back');
    assert.equal(samSeen.lat, -37.7);
    const savedRequest = seen.requests[0] as unknown as { id: string; by: string; type: string; status: string };
    assert.equal(savedRequest.id, 'req0000010');
    assert.equal(savedRequest.by, 'host000001');
    assert.equal(savedRequest.type, 'fuel');
    assert.equal(savedRequest.status, 'open', 'an open request is still open after the restart');

    // The host badge is remembered too: the same tab rejoining gets it back even if it
    // asks as a member.
    hostBack = await join(second.base, room, 'host000001', 'Driver', 'member');
    const hostSeen = await hostBack.until((s) => s.members.some((m) => m.id === 'host000001' && m.role === 'host'));
    assert.equal(hostSeen.members.find((m) => m.id === 'host000001')!.role, 'host');
  } finally {
    back?.close();
    hostBack?.close();
    host.close();
    sam.close();
    if (second) await new Promise<void>((resolve) => second.server.close(() => resolve()));
    first.server.closeAllConnections?.();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('relay: stale members and expired rooms are dropped when saved drives are loaded', async () => {
  const dir = mkdtempSync(joinPath(tmpdir(), 'michi-groups-'));
  const file = joinPath(dir, 'groups.json');
  const now = Date.now();
  writeFileSync(file, JSON.stringify({
    v: 1,
    savedAt: now,
    rooms: [
      {
        id: 'roomfreshtest', hostId: 'host000001', lastActive: now,
        members: [
          { id: 'host000001', name: 'Driver', role: 'host', lng: 144.9, lat: -37.8, at: now - 5_000 },
          { id: 'old00000001', name: 'Old', role: 'member', lng: 145.0, lat: -37.9, at: now - 2 * 60 * 60_000 },
        ],
        requests: [],
      },
      {
        id: 'roomexpired12', hostId: null, lastActive: now - 25 * 60 * 60_000,
        members: [{ id: 'host000002', name: 'Gone', role: 'host', lng: 144.9, lat: -37.8, at: now - 25 * 60 * 60_000 }],
        requests: [],
      },
    ],
  }));
  const { server, base } = await startRelay({ group: { file } });
  try {
    const fresh = (await (await fetch(base + '/api/group/roomfreshtest/status?client=host000001')).json()) as { joined: boolean; members: number };
    assert.equal(fresh.joined, true, 'a recent member is kept');
    assert.equal(fresh.members, 1, 'a position from two hours ago is not shown as live');
    const expired = (await (await fetch(base + '/api/group/roomexpired12/status?client=host000002')).json()) as { joined: boolean; members: number };
    assert.equal(expired.joined, false, 'a room untouched for a day is gone');
    assert.equal(expired.members, 0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(dir, { recursive: true, force: true });
  }
});
