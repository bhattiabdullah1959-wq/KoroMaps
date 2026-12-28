import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NavigationSession,
  OFF_ROUTE_M,
  angleDelta,
  bandsForSpeed,
  bearingBetween,
  buildSteps,
  compassWord,
  normalizeDeg,
  promptText,
  reachedStops,
  smoothHeading,
  type NavFix,
} from '../src/data/navigation.ts';
import { metresBetween, type LngLat } from '../src/data/geo.ts';
import type { RouteResult } from '../src/data/network.ts';

const BASE: LngLat = [144.96, -37.8];
const COS = Math.cos((BASE[1] * Math.PI) / 180);

/** A point `eastM` metres east and `northM` metres north of BASE. */
function at(eastM: number, northM: number): LngLat {
  return [BASE[0] + eastM / (111_320 * COS), BASE[1] + northM / 111_320];
}

function routeOf(points: LngLat[], speedMps = 10): RouteResult {
  let distanceM = 0;
  for (let i = 1; i < points.length; i++) distanceM += metresBetween(points[i - 1], points[i]);
  return {
    coordinates: points,
    distanceM,
    durationS: distanceM / speedMps,
    freewayM: 0,
    offroadM: 0,
    speedLimits: [],
    speedLimitSpans: [],
    laneSpans: [],
    roadClassSpans: [],
  };
}

/** A fix at a point, with a heading and timestamp that tests control. */
function fixAt(eastM: number, northM: number, extra: Partial<NavFix> = {}): NavFix {
  const [lng, lat] = at(eastM, northM);
  return { lng, lat, heading: 90, at: 1000, ...extra };
}

/** East 100 m, then north 100 m: one left turn at about 100 m, 200 m long. */
function leftRoute(): RouteResult {
  return routeOf([at(0, 0), at(100, 0), at(100, 100)]);
}

test('alongMOf places a stop on the route, so a stop behind the driver is not counted as ahead', () => {
  // East 300 m (the stop), then north 200 m (the destination).
  const route = routeOf([at(0, 0), at(300, 0), at(300, 200)]);
  const stop = at(300, 0);
  const session = new NavigationSession(route, { bands: [500, 150, 40] });
  assert.ok(Math.abs(session.alongMOf(stop) - 300) < 5, `stop along ${session.alongMOf(stop)}`);
  assert.ok(Math.abs(session.alongMOf(at(300, 200)) - 500) < 5, `destination along ${session.alongMOf(at(300, 200))}`);
  const before = new NavigationSession(route, { bands: [500, 150, 40] }).update(fixAt(250, 0));
  assert.ok(session.alongMOf(stop) > before.snapshot.alongM + 30, 'the stop is still ahead 50 m before it');
  const after = new NavigationSession(route, { bands: [500, 150, 40] }).update(fixAt(350, 0));
  assert.ok(session.alongMOf(stop) <= after.snapshot.alongM + 1, 'the stop is behind 50 m after it');
});

test('a stop is reached only from a fix on the route, not from an off-route fix that projects past it', () => {
  // East 300 m (the stop), then north 200 m (the destination).
  const route = routeOf([at(0, 0), at(300, 0), at(300, 200)]);
  const [lng, lat] = at(300, 0);
  const stop = { lng, lat, name: 'Stop 1' };
  const session = new NavigationSession(route, { bands: [500, 150, 40] });
  // On the route, 50 m before the stop: not reached.
  const before = session.update(fixAt(250, 0));
  assert.deepEqual(reachedStops([stop], session, before.snapshot), []);
  // Off the route, 60 m beside the road 80 m past the stop (an early off-route fix: not off
  // route yet): its projection is past the stop, but the car never went to the stop.
  const off = session.update(fixAt(360, 80));
  assert.ok(off.snapshot.offRouteM > OFF_ROUTE_M, `off route distance ${off.snapshot.offRouteM}`);
  assert.equal(off.snapshot.offRoute, false, 'one off-route fix is not off route yet');
  assert.ok(session.alongMOf([stop.lng, stop.lat]) <= off.snapshot.alongM + 1, 'the off-route projection is past the stop');
  assert.deepEqual(reachedStops([stop], session, off.snapshot), []);
  // Back on the route 50 m past the stop: reached.
  const after = session.update(fixAt(300, 50));
  assert.deepEqual(reachedStops([stop], session, after.snapshot), [stop]);
});

test('a left turn route becomes depart, left, arrive', () => {
  const steps = buildSteps(leftRoute());
  assert.deepEqual(steps.map((s) => s.kind), ['depart', 'left', 'arrive']);
  assert.equal(steps[0].instruction, 'Head east');
  assert.equal(steps[1].instruction, 'Turn left');
  assert.equal(steps[1].spoken, 'turn left');
  assert.ok(Math.abs(steps[1].alongM - 100) < 6, `left turn is at about 100 m, got ${steps[1].alongM}`);
  assert.ok(Math.abs(steps[2].alongM - 200) < 3, `arrival is at about 200 m, got ${steps[2].alongM}`);
  assert.equal(steps[2].instruction, 'Arrive at your destination');
});

test('turning south off an eastward road is a right turn', () => {
  const steps = buildSteps(routeOf([at(0, 0), at(100, 0), at(100, -100)]));
  assert.deepEqual(steps.map((s) => s.kind), ['depart', 'right', 'arrive']);
  assert.equal(steps[1].instruction, 'Turn right');
});

test('gentle bends are bear left or right, sharp bends are sharp, reversal is a U-turn', () => {
  // 30 degrees right of east: bearing 120.
  const slight = buildSteps(routeOf([at(0, 0), at(100, 0), at(100 + 86.6, -50)]));
  assert.deepEqual(slight.map((s) => s.kind), ['depart', 'slightRight', 'arrive']);
  assert.equal(slight[1].instruction, 'Bear right');

  // 150 degrees left of east: bearing 300.
  const sharp = buildSteps(routeOf([at(0, 0), at(100, 0), at(100 - 86.6, 50)]));
  assert.deepEqual(sharp.map((s) => s.kind), ['depart', 'sharpLeft', 'arrive']);
  assert.equal(sharp[1].instruction, 'Sharp left');

  const uTurn = buildSteps(routeOf([at(0, 0), at(100, 0), at(0, 0)]));
  assert.deepEqual(uTurn.map((s) => s.kind), ['depart', 'uturn', 'arrive']);
  assert.equal(uTurn[1].instruction, 'Make a U-turn');
});

test('a straight road has no turns', () => {
  const steps = buildSteps(routeOf([at(0, 0), at(200, 0)]));
  assert.deepEqual(steps.map((s) => s.kind), ['depart', 'arrive']);
  assert.equal(steps[0].instruction, 'Head east');
});

test('two bends 14 m apart merge into one turn, not two', () => {
  // East, then 45 degrees left for 14 m, then north: a rounded corner.
  const steps = buildSteps(routeOf([at(0, 0), at(100, 0), at(110, 10), at(110, 110)]));
  assert.deepEqual(steps.map((s) => s.kind), ['depart', 'left', 'arrive']);
  assert.ok(Math.abs(steps[1].alongM - 107) < 15, `the corner is at about 107 m, got ${steps[1].alongM}`);
});

test('bearings, compass words and turn angles use the short way round the circle', () => {
  assert.ok(Math.abs(bearingBetween(at(0, 0), at(100, 0)) - 90) < 0.5);
  assert.ok(bearingBetween(at(0, 0), at(0, 100)) < 0.5 || bearingBetween(at(0, 0), at(0, 100)) > 359.5);
  assert.equal(compassWord(90), 'east');
  assert.equal(compassWord(45), 'north-east');
  assert.equal(compassWord(350), 'north');
  assert.equal(angleDelta(350, 10), 20);
  assert.equal(angleDelta(10, 350), -20);
  assert.equal(angleDelta(0, 180), 180);
  assert.equal(normalizeDeg(-10), 350);
  assert.equal(normalizeDeg(720), 0);
});

test('heading smoothing turns the short way across north', () => {
  assert.ok(Math.abs(smoothHeading(350, 10, 0.5) - 0) < 1e-6);
  assert.ok(Math.abs(smoothHeading(10, 350, 0.5) - 0) < 1e-6);
  assert.ok(Math.abs(smoothHeading(90, 130, 0.5) - 110) < 1e-6);
  assert.equal(smoothHeading(45, 90, 0), 45, 'factor 0 keeps the old heading');
  assert.equal(smoothHeading(45, 90, 1), 90, 'factor 1 takes the new heading');
});

test('a turn is announced at 500, 150 and 40 metres, once per band', () => {
  const session = new NavigationSession(leftRoute());
  const spoken: string[] = [];
  // Heading east from the start: the turn at 100 m is 100 m ahead.
  for (const x of [0, 40, 70, 80]) {
    const update = session.update(fixAt(x, 0, { at: 1000 + x * 10 }));
    spoken.push(...update.announce);
  }
  // At 100 m out the 150 m band is the nearest crossed one (not 500), and the
  // next lines wait for the 40 m band.
  assert.deepEqual(spoken, ['In 100 metres, turn left.', 'Turn left.']);
});

test('a late first fix only speaks the nearest band, not all of them at once', () => {
  const session = new NavigationSession(leftRoute());
  // First fix 35 m before the turn.
  const first = session.update(fixAt(65, 0, { at: 1000 }));
  assert.deepEqual(first.announce, ['Turn left.']);
  // The 150 and 500 m bands are spent: moving a little does not bring them back.
  assert.deepEqual(session.update(fixAt(50, 0, { at: 2000 })).announce, []);
});

test('passing the turn moves the card to the approach to the destination', () => {
  const session = new NavigationSession(leftRoute());
  session.update(fixAt(50, 0, { at: 1000 }));
  const afterTurn = session.update(fixAt(100, 20, { heading: 0, at: 2000 }));
  assert.equal(afterTurn.snapshot.current.kind, 'left');
  assert.equal(afterTurn.snapshot.next?.kind, 'arrive');
  assert.ok(afterTurn.snapshot.distanceToNextM != null && Math.abs(afterTurn.snapshot.distanceToNextM - 80) < 3);
  assert.deepEqual(afterTurn.announce, ['Your destination is in 80 metres.']);
  const near = session.update(fixAt(100, 70, { heading: 0, at: 3000 }));
  assert.equal(near.arrived, false, '30 m from the destination is still driving');
  assert.deepEqual(near.announce, [], 'the arrival band was already spoken');
});

test('arrival is announced once and then nothing else is spoken or requested', () => {
  const session = new NavigationSession(leftRoute());
  session.update(fixAt(50, 0, { at: 1000 }));
  const arrived = session.update(fixAt(100, 100, { heading: 0, at: 2000 }));
  assert.equal(arrived.arrived, true);
  assert.deepEqual(arrived.announce, ['You have arrived at your destination.']);
  assert.equal(arrived.snapshot.status, 'arrived');
  assert.equal(arrived.snapshot.progress, 1);
  assert.equal(arrived.snapshot.remainingM, 0);
  assert.equal(arrived.snapshot.next, null);

  const later = session.update(fixAt(0, 200, { at: 3000 }));
  assert.deepEqual(later.announce, []);
  assert.equal(later.reroute, false);
  assert.equal(later.arrived, true);
});

test('arriving counts at a destination pin that sits off the road, where the road route ends', () => {
  // The road route runs east 100 m and ends on the road at (100, 0); the destination pin is 60 m north.
  const route = routeOf([at(0, 0), at(100, 0)]);
  const pin = at(100, 60);
  const session = new NavigationSession(route, { destination: pin });
  session.update(fixAt(50, 0, { at: 1000 }));
  const atPin = session.update(fixAt(100, 60, { at: 2000 }));
  assert.equal(atPin.arrived, true, 'standing at the pin is arriving even 60 m from the road end');
  assert.deepEqual(atPin.announce, ['You have arrived at your destination.']);
  assert.equal(atPin.snapshot.remainingM, 0);
  // 30 m from the pin (and 30 m from the road end) is still driving.
  const near = new NavigationSession(route, { destination: pin }).update(fixAt(100, 30, { at: 1000 }));
  assert.equal(near.arrived, false, '30 m from the pin is still driving');
  // Without the pin the old rule holds: only the route's last point counts.
  const old = new NavigationSession(route).update(fixAt(100, 60, { at: 1000 }));
  assert.equal(old.arrived, false);
});

test('off route needs four fixes in a row, and reroutes wait for the cooldown', () => {
  const session = new NavigationSession(routeOf([at(0, 0), at(300, 0)]));
  const off = (at: number) => session.update(fixAt(10, 100, { heading: 90, at }));

  for (const t of [1000, 2000, 3000]) {
    const u = off(t);
    assert.equal(u.reroute, false);
    assert.equal(u.snapshot.offRoute, false, 'three bad fixes are not enough');
  }
  const fourth = off(4000);
  assert.equal(fourth.reroute, true);
  assert.equal(fourth.snapshot.offRoute, true);

  assert.equal(off(5000).reroute, false, 'no second request during the cooldown');
  assert.equal(off(8000).reroute, false, 'still inside five seconds of the first request');
  assert.equal(off(9500).reroute, true, 'still off route after the cooldown: ask again');

  // Back on the route: the count resets, so the next excursion starts from zero.
  const back = session.update(fixAt(20, 0, { heading: 90, at: 10000 }));
  assert.equal(back.reroute, false);
  assert.equal(back.snapshot.offRoute, false);
  for (const t of [11000, 12000, 13000]) assert.equal(off(t).reroute, false);
  assert.equal(off(15500).reroute, true);
});

test('"Keep my route" stops reroute requests, and adopting the planned route guides the driver back to it', () => {
  const planned = routeOf([at(0, 0), at(300, 0)]);
  const detour = routeOf([at(10, 20), at(10, 100), at(300, 100)]);
  const offAt = (session: NavigationSession, atMs: number) => session.update(fixAt(10, 100, { heading: 0, at: atMs }));

  // With Keep my route on, six off-route fixes mark the driver off route but ask for no new route.
  const kept = new NavigationSession(planned);
  kept.setKeepRoute(true);
  let last = offAt(kept, 1000);
  for (const t of [2000, 3000, 4000, 5000, 9000]) last = offAt(kept, t);
  assert.equal(last.snapshot.offRoute, true);
  assert.equal(last.reroute, false, 'no reroute while Keep my route is on');

  // Without Keep my route the same drive asks for a new route after four off-route fixes.
  const auto = new NavigationSession(planned);
  let asked = false;
  for (const t of [1000, 2000, 3000, 4000]) asked = offAt(auto, t).reroute || asked;
  assert.equal(asked, true);

  // A new route was adopted, then the driver picks Keep my route: the planned route is adopted
  // again from where the driver is. The first fix is not off route yet, and four off-route
  // fixes later the session still asks for nothing.
  kept.adopt(detour, fixAt(10, 40, { heading: 0, at: 10000 }));
  const back = kept.adopt(planned, fixAt(10, 100, { heading: 0, at: 11000 }));
  assert.equal(back.offRoute, false, 'one off-route fix does not call it off route');
  assert.equal(back.next?.kind, 'arrive', 'guided along the planned route again');
  assert.ok(back.remainingM > 250 && back.remainingM < 300, `remaining is measured on the planned route, got ${back.remainingM}`);
  assert.equal(offAt(kept, 12000).reroute, false);
  assert.equal(offAt(kept, 13000).reroute, false);
  const held = offAt(kept, 14000);
  assert.equal(held.snapshot.offRoute, true);
  assert.equal(held.reroute, false, 'still no reroute while the route is kept');

  // Back on the planned route: guided normally again.
  const joined = kept.update(fixAt(150, 0, { heading: 90, at: 15000 }));
  assert.equal(joined.snapshot.offRoute, false);
  assert.ok(Math.abs(joined.snapshot.alongM - 150) < 10, `back at 150 m along the route, got ${joined.snapshot.alongM}`);

  // Turning Keep my route off while off the route asks for a new route again.
  kept.setKeepRoute(false);
  let again = false;
  for (const t of [20000, 21000, 22000, 23000]) again = offAt(kept, t).reroute || again;
  assert.equal(again, true);
});

test('one good fix between bad ones clears the off-route count', () => {
  const session = new NavigationSession(routeOf([at(0, 0), at(300, 0)]));
  for (const t of [1000, 2000, 3000]) session.update(fixAt(10, 100, { heading: 90, at: t }));
  session.update(fixAt(20, 0, { heading: 90, at: 3500 }));
  const again = session.update(fixAt(10, 100, { heading: 90, at: 4000 }));
  assert.equal(again.reroute, false);
  assert.equal(again.snapshot.offRoute, false);
});

test('a vague fix is ignored and does not move the position or the prompts', () => {
  const session = new NavigationSession(routeOf([at(0, 0), at(300, 0)]));
  const good = session.update(fixAt(50, 0, { heading: 90, at: 1000, accuracyM: 8 }));
  const before = good.snapshot;
  const vague = session.update(fixAt(250, 100, { heading: 0, at: 2000, accuracyM: 150 }));
  assert.equal(vague.announce.length, 0);
  assert.equal(vague.reroute, false);
  assert.equal(vague.snapshot.alongM, before.alongM);
  assert.equal(vague.snapshot.offRouteM, before.offRouteM);
});

test('adopting a new route clears old prompts and guides from the new line', () => {
  const session = new NavigationSession(leftRoute());
  session.update(fixAt(20, 0, { at: 1000 }));
  for (const t of [2000, 3000, 4000, 5000]) {
    session.update(fixAt(10, 100, { heading: 0, at: t, accuracyM: 5 }));
  }
  // New route from where the driver left the old one: north, then east into the destination.
  const fresh = routeOf([at(10, 30), at(10, 100), at(100, 100)]);
  const snap = session.adopt(fresh, fixAt(10, 30, { heading: 0, at: 6000, accuracyM: 5 }));
  assert.equal(snap.next?.kind, 'right', 'the new route turns right where the old one turned left');
  assert.ok(snap.remainingM > 150 && snap.remainingM < 190, `remaining is the new route, got ${snap.remainingM}`);
  assert.equal(snap.offRoute, false);

  // 60 m before the new turn: the old "turn left" prompt is gone, the new one speaks.
  const u = session.update(fixAt(10, 40, { heading: 0, at: 7000, accuracyM: 5 }));
  assert.deepEqual(u.announce, ['In 60 metres, turn right.']);
  assert.equal(u.reroute, false);
});

test('heading follows the device and the way the fixes move', () => {
  const session = new NavigationSession(routeOf([at(0, 0), at(300, 0)]));
  // No device heading: the first fix alone cannot say which way the car faces.
  const first = session.update(fixAt(10, 0, { heading: null, at: 1000 }));
  assert.equal(first.heading, null);
  const moving = session.update(fixAt(30, 0, { heading: null, at: 1500 }));
  assert.ok(moving.heading != null && Math.abs(moving.heading - 90) < 1, `moving east gives about 90, got ${moving.heading}`);

  const turned = session.update(fixAt(30, 20, { heading: 100, at: 2000 }));
  assert.ok(turned.heading != null && turned.heading > 90 && turned.heading < 100, 'the device heading takes over, smoothed toward 100');

  // A heading that crosses north: 350 then 10 must not swing through the south.
  const north = new NavigationSession(routeOf([at(0, 0), at(300, 0)]));
  const a = north.update(fixAt(10, 0, { heading: 350, at: 1000 }));
  assert.ok(a.heading != null && Math.abs(a.heading - 350) < 1);
  const b = north.update(fixAt(20, 0, { heading: 10, at: 2000 }));
  assert.ok(b.heading != null && b.heading > 350 && b.heading < 360, `smoothing crosses north: 350 toward 10 gives about 357, got ${b.heading}`);
});

test('progress and time left follow the distance along the route', () => {
  const session = new NavigationSession(routeOf([at(0, 0), at(300, 0)], 10));
  const half = session.update(fixAt(150, 0, { heading: 90, at: 1000 }));
  assert.ok(Math.abs(half.snapshot.progress - 0.5) < 0.01);
  assert.ok(Math.abs(half.snapshot.remainingM - 150) < 2);
  assert.ok(Math.abs(half.snapshot.remainingS - 15) < 0.5);
  assert.ok(Math.abs(half.snapshot.alongM - 150) < 2);
});

test('a one-point or zero-length route still has a depart and an arrive step', () => {
  const here = at(0, 0);
  const session = new NavigationSession(routeOf([here]));
  const snap = session.snapshot();
  assert.equal(snap.current.kind, 'depart');
  assert.equal(snap.next?.kind, 'arrive');
  const arrived = session.update({ lng: here[0], lat: here[1], heading: 0, at: 1000 });
  assert.equal(arrived.arrived, true);
  assert.deepEqual(arrived.announce, ['You have arrived at your destination.']);
});

test('prompt text rounds the distance the way a driver hears it', () => {
  const turn = { kind: 'left' as const, alongM: 0, instruction: 'Turn left', spoken: 'turn left' };
  assert.equal(promptText(turn, 470, 500), 'In 450 metres, turn left.');
  assert.equal(promptText(turn, 140, 150), 'In 150 metres, turn left.');
  assert.equal(promptText(turn, 12, 40), 'Turn left.');
  const arrive = { kind: 'arrive' as const, alongM: 0, instruction: 'Arrive at your destination', spoken: 'arrive at your destination' };
  assert.equal(promptText(arrive, 130, 150), 'Your destination is in 150 metres.');
});

/** East 1000 m, then north 100 m: one left turn about 1000 m out. */
function longLeftRoute(): RouteResult {
  return routeOf([at(0, 0), at(1000, 0), at(1000, 100)]);
}

/** A fix `beforeM` metres before the long left turn, driving east at `speedMps`. */
function fixBeforeTurn(turnM: number, beforeM: number, atMs: number, speedMps?: number | null): NavFix {
  return fixAt(turnM - beforeM, 0, { heading: 90, at: atMs, speedMps });
}

test('spoken bands scale with speed and stay 500/150/40 m when the speed is unknown', () => {
  assert.deepEqual(bandsForSpeed(null), [500, 150, 40]);
  assert.deepEqual(bandsForSpeed(undefined), [500, 150, 40]);
  assert.deepEqual(bandsForSpeed(Number.NaN), [500, 150, 40]);
  assert.deepEqual(bandsForSpeed(-5), [500, 150, 40]);
  assert.deepEqual(bandsForSpeed(0), [500, 150, 40]);
  assert.deepEqual(bandsForSpeed(50), [500, 150, 40]);
  assert.deepEqual(bandsForSpeed(59), [500, 150, 40]);
  assert.deepEqual(bandsForSpeed(60), [600, 200, 60]);
  assert.deepEqual(bandsForSpeed(79), [600, 200, 60]);
  assert.deepEqual(bandsForSpeed(80), [800, 300, 80]);
  assert.deepEqual(bandsForSpeed(110), [800, 300, 80]);

  // The near band of the set in use is the bare instruction: never "In 80 metres, turn left".
  const turn = { kind: 'left' as const, alongM: 0, instruction: 'Turn left', spoken: 'turn left' };
  assert.equal(promptText(turn, 470, 500, 40), 'In 450 metres, turn left.');
  assert.equal(promptText(turn, 280, 300, 80), 'In 300 metres, turn left.');
  assert.equal(promptText(turn, 70, 80, 80), 'Turn left.');
});

test('at 90 km/h the same turn is announced at 800, 300 and 80 metres, once per band', () => {
  const route = longLeftRoute();
  const turnM = buildSteps(route)[1].alongM;
  const session = new NavigationSession(route);
  const fast = 25; // 90 km/h
  const said: string[] = [];
  const speak = (u: { announce: string[] }) => said.push(...u.announce);

  speak(session.update(fixBeforeTurn(turnM, 880, 1000, fast)));
  assert.deepEqual(said, [], '880 m before the turn is outside the 800 m band');
  speak(session.update(fixBeforeTurn(turnM, 770, 2000, fast)));
  assert.deepEqual(said, ['In 750 metres, turn left.']);
  speak(session.update(fixBeforeTurn(turnM, 500, 3000, fast)));
  assert.deepEqual(said, ['In 750 metres, turn left.'], 'the 800 m band is spoken once');
  speak(session.update(fixBeforeTurn(turnM, 270, 4000, fast)));
  assert.deepEqual(said, ['In 750 metres, turn left.', 'In 250 metres, turn left.']);
  speak(session.update(fixBeforeTurn(turnM, 200, 4500, fast)));
  assert.equal(said.length, 2, 'the 300 m band is spoken once');
  speak(session.update(fixBeforeTurn(turnM, 65, 5000, fast)));
  assert.deepEqual(said, ['In 750 metres, turn left.', 'In 250 metres, turn left.', 'Turn left.']);
  speak(session.update(fixBeforeTurn(turnM, 20, 5500, fast)));
  assert.equal(said.length, 3, 'the 80 m band is spoken once');
});

test('at 50 km/h the same turn keeps the town bands: 500, 150 and 40 metres', () => {
  const route = longLeftRoute();
  const turnM = buildSteps(route)[1].alongM;
  const session = new NavigationSession(route);
  const town = 14; // 50.4 km/h
  const said: string[] = [];
  const speak = (u: { announce: string[] }) => said.push(...u.announce);

  speak(session.update(fixBeforeTurn(turnM, 880, 1000, town)));
  speak(session.update(fixBeforeTurn(turnM, 770, 2000, town)));
  assert.deepEqual(said, [], '770 m before the turn is outside the town bands');
  speak(session.update(fixBeforeTurn(turnM, 480, 3000, town)));
  assert.deepEqual(said, ['In 500 metres, turn left.']);
  speak(session.update(fixBeforeTurn(turnM, 140, 4000, town)));
  assert.deepEqual(said, ['In 500 metres, turn left.', 'In 150 metres, turn left.']);
  speak(session.update(fixBeforeTurn(turnM, 30, 5000, town)));
  assert.deepEqual(said, ['In 500 metres, turn left.', 'In 150 metres, turn left.', 'Turn left.']);
  speak(session.update(fixBeforeTurn(turnM, 12, 5500, town)));
  assert.equal(said.length, 3, 'the 40 m band is spoken once');
});

test('a speed change mid-approach moves the bands without repeating a spoken band', () => {
  const route = longLeftRoute();
  const turnM = buildSteps(route)[1].alongM;
  const session = new NavigationSession(route);
  const said: string[] = [];
  const speak = (u: { announce: string[] }) => said.push(...u.announce);

  // In town at 50 km/h: the far band (500 m) is spoken.
  speak(session.update(fixBeforeTurn(turnM, 480, 1000, 14)));
  assert.deepEqual(said, ['In 500 metres, turn left.']);
  // The car speeds up to 90 km/h at 420 m out: the 800 m band is the far band again and
  // counts as already spoken, so nothing is said until the band in the middle of the set.
  speak(session.update(fixBeforeTurn(turnM, 420, 2000, 25)));
  assert.equal(said.length, 1, 'no second far-band prompt after speeding up');
  speak(session.update(fixBeforeTurn(turnM, 265, 3000, 25)));
  assert.deepEqual(said, ['In 500 metres, turn left.', 'In 250 metres, turn left.']);
  speak(session.update(fixBeforeTurn(turnM, 60, 4000, 25)));
  assert.deepEqual(said, ['In 500 metres, turn left.', 'In 250 metres, turn left.', 'Turn left.']);
});

test('when the device gives no speed, the posted limit of the road sets the bands', () => {
  const route = longLeftRoute();
  const turnM = buildSteps(route)[1].alongM;
  // 100 km/h posted all the way: like 90 km/h, the far band is 800 m.
  const limited: RouteResult = { ...route, speedLimitSpans: [{ fromM: 0, toM: route.distanceM, kph: 100 }] };
  const session = new NavigationSession(limited);
  assert.deepEqual(session.update(fixBeforeTurn(turnM, 770, 1000)).announce, ['In 750 metres, turn left.']);
  // No speed and no posted limit: the town bands, so 770 m out stays quiet.
  const plain = new NavigationSession(longLeftRoute());
  assert.deepEqual(plain.update(fixBeforeTurn(turnM, 770, 1000)).announce, []);
});

test('at highway speed the arrival keeps its last prompt at the band before the near band', () => {
  const route = routeOf([at(0, 0), at(1200, 0)]);
  const session = new NavigationSession(route);
  const said: string[] = [];
  const speak = (u: { announce: string[] }) => said.push(...u.announce);
  const fast = 25; // 90 km/h: arrivals at 800 and 300 m, never at 80 m
  for (const [x, atMs] of [[100, 1000], [450, 2000], [700, 3000], [950, 4000], [1150, 5000]] as const) {
    speak(session.update(fixAt(x, 0, { heading: 90, at: atMs, speedMps: fast })));
  }
  assert.deepEqual(said, ['Your destination is in 750 metres.', 'Your destination is in 250 metres.']);
});

test('the guidance snapshot shows the device speed in km/h when known and never guesses', () => {
  const session = new NavigationSession(leftRoute());
  assert.equal(session.snapshot().speedKph, null, 'no fix yet: no speed');
  assert.equal(session.update(fixAt(10, 0, { speedMps: 11.1 })).snapshot.speedKph, 40);
  assert.equal(session.update(fixAt(20, 0, { speedMps: 0 })).snapshot.speedKph, 0, 'a stopped car shows 0 km/h');
  assert.equal(session.update(fixAt(30, 0, { speedMps: null })).snapshot.speedKph, null, 'a device that does not report speed shows nothing');
  assert.equal(session.update(fixAt(40, 0, { speedMps: Number.NaN })).snapshot.speedKph, null);
  assert.equal(session.update(fixAt(50, 0, { speedMps: -3 })).snapshot.speedKph, null);
  assert.equal(session.update(fixAt(60, 0, { speedMps: 200 })).snapshot.speedKph, null, 'an impossible speed is not shown');
  assert.equal(session.update(fixAt(70, 0, { speedMps: 10 })).snapshot.speedKph, 36);
});

test('the guidance snapshot shows the posted speed limit of the road under the driver, and nothing when unknown', () => {
  const base = routeOf([at(0, 0), at(100, 0), at(200, 0), at(300, 0)]);
  // 100 m at a posted 50 km/h, then an unsigned stretch, then 100 m at a posted 80 km/h.
  const withLimits: RouteResult = {
    ...base,
    speedLimitSpans: [{ fromM: 0, toM: 100, kph: 50 }, { fromM: 200, toM: 300, kph: 80 }],
  };
  const session = new NavigationSession(withLimits);
  assert.equal(session.snapshot().speedLimitKph, 50, 'at the start: the first posted limit');
  assert.equal(session.update(fixAt(50, 0)).snapshot.speedLimitKph, 50);
  assert.equal(session.update(fixAt(150, 0)).snapshot.speedLimitKph, null, 'an unsigned stretch shows nothing, never a default');
  assert.equal(session.update(fixAt(250, 0)).snapshot.speedLimitKph, 80);
  assert.equal(new NavigationSession(routeOf([at(0, 0), at(100, 0)])).snapshot().speedLimitKph, null, 'a route with no posted limits shows nothing');
  // After a reroute the limit comes from the new route.
  const next: RouteResult = { ...base, speedLimitSpans: [{ fromM: 0, toM: 300, kph: 60 }] };
  assert.equal(session.adopt(next, fixAt(10, 0)).speedLimitKph, 60);
});

test('lane guidance shows the tagged lanes near a turn, and nothing where the road is untagged', () => {
  const base = longLeftRoute(); // east 1000 m, then north 100 m: one left turn
  const turnM = buildSteps(base)[1].alongM;
  const lanes = [['left'], ['through'], ['through', 'right']];
  const tagged: RouteResult = { ...base, laneSpans: [{ fromM: 0, toM: turnM, lanes }] };
  const session = new NavigationSession(tagged);
  // 600 m out: the lane strip has not started.
  assert.equal(session.update(fixBeforeTurn(turnM, 600, 1000)).snapshot.nextLanes, null);
  // 450 m out: the lanes of the road under the driver show for the turn, and stay to the turn.
  assert.deepEqual(session.update(fixBeforeTurn(turnM, 450, 2000)).snapshot.nextLanes, lanes);
  assert.deepEqual(session.update(fixBeforeTurn(turnM, 60, 3000)).snapshot.nextLanes, lanes);
  // Past the turn the next maneuver is the arrival: no lane strip.
  assert.equal(session.update(fixAt(turnM, 30, { heading: 0, at: 4000 })).snapshot.nextLanes, null);
  // An untagged route never shows a lane strip.
  const plain = new NavigationSession(base);
  assert.equal(plain.update(fixBeforeTurn(turnM, 450, 1000)).snapshot.nextLanes, null);
  // Lanes of a road that does not end at the next turn are not used for that turn.
  const other: RouteResult = { ...base, laneSpans: [{ fromM: 0, toM: turnM - 120, lanes }] };
  assert.equal(new NavigationSession(other).update(fixBeforeTurn(turnM, 450, 1000)).snapshot.nextLanes, null);
  // Off the route, no lane strip is shown.
  const off = new NavigationSession(tagged);
  let snap = off.snapshot();
  for (let i = 0; i < 4; i++) snap = off.update(fixAt(200, 120, { heading: 90, at: 5000 + i * 1000 })).snapshot;
  assert.equal(snap.offRoute, true);
  assert.equal(snap.nextLanes, null);
  // After a reroute the lanes come from the new route.
  const swapped: RouteResult = { ...base, laneSpans: [{ fromM: 0, toM: turnM, lanes: [['through'], ['right']] }] };
  assert.deepEqual(session.adopt(swapped, fixBeforeTurn(turnM, 450, 9000)).nextLanes, [['through'], ['right']]);
});
