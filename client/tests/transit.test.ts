import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  calendarCells, departureOnDate, formatClock, formatMonthYear, formatYmd, formatYmdWeekday, inputDateToYmd, inputTimeToMinutes,
  isPastDeparture, melbourneTime, melbourneTimeOn, mykiFareDayYmd, planArriveByTransit, planToRoute, planTransit, planTransitVia, ROLLOVER_ARRIVE_BEFORE_MIN, shiftMonth, stepDeparture, toTransitNetwork, transitServiceDay, tripStartYmd,
  ymdToInputDate, type TransitFile, type TransitPlan, type TransitRideLeg, type TransitWalkLeg,
} from '../src/data/transit.ts';

type Pt = [number, number];

/** Builds a small network in the fixture's own shape. Stops are [name, lat, lng]. */
function network(opts: {
  stops: [number, number][];
  routes: [string, string, string][];
  patterns: { route: number; dir?: number; stops: [number, number][]; wd?: number[]; sat?: number[]; sun?: number[] }[];
  validFrom?: string;
  validTo?: string;
}) {
  const names = ['', ...opts.stops.map((_, i) => `Stop ${i}`)];
  const file: TransitFile = {
    format: 'michi-transit-1',
    source: 'test',
    licence: 'CC-BY-4.0',
    attribution: 'test feed',
    sourceUrl: '',
    exported: '20261211',
    validFrom: opts.validFrom ?? '20261209',
    validTo: opts.validTo ?? '20270314',
    days: { wd: '20261215', sat: '20261219', sun: '20261220' },
    names,
    routes: opts.routes.map((r) => [r[0], r[1], r[2], ''] as [string, string, string, string]),
    stops: opts.stops.map((s, i) => [i + 1, s[1], s[0]]),
    patterns: opts.patterns.map((p) => [p.route, p.dir ?? 0, p.stops, p.wd ?? [], p.sat ?? [], p.sun ?? []]),
  };
  return toTransitNetwork(file);
}

const W = (minutes: number, dayIndex: 0 | 1 | 2 = 0) => ({
  minutes,
  dayIndex,
  ymd: dayIndex === 0 ? '20261215' : dayIndex === 1 ? '20261219' : '20261220',
  weekday: dayIndex === 0 ? 1 : dayIndex === 1 ? 5 : 6,
});
const rides = (plan: TransitPlan) => plan.legs.filter((l): l is TransitRideLeg => l.kind === 'ride');
const walks = (plan: TransitPlan) => plan.legs.filter((l): l is TransitWalkLeg => l.kind === 'walk');

test('clock and date helpers use Melbourne time', () => {
  // 15 Dec 2026 09:30 UTC is 20:30 in Melbourne (daylight saving, UTC+11), a Tuesday.
  const t = melbourneTime(new Date('2026-12-15T09:30:00Z'));
  assert.equal(t.minutes, 20 * 60 + 30);
  assert.equal(t.dayIndex, 0);
  assert.equal(t.ymd, '20261215');
  assert.equal(t.weekday, 1);
  // Saturday 23:05 UTC is Sunday 10:05 in Melbourne.
  const sunday = melbourneTime(new Date('2026-12-19T23:05:00Z'));
  assert.equal(sunday.dayIndex, 2);
  assert.equal(sunday.minutes, 10 * 60 + 5);
  assert.equal(sunday.ymd, '20261220');
  assert.equal(formatClock(9 * 60 + 5), '09:05');
  assert.equal(formatClock(24 * 60 + 10), '00:10');
  assert.equal(formatClock(23 * 60 + 59.6), '00:00');
  assert.equal(formatYmd('20261215'), '15 Dec 2026');
  assert.equal(formatYmd('20270314'), '14 Mar 2027');
});

test('departure date and time helpers accept real calendar values only', () => {
  const sat = melbourneTimeOn('20261219', 10 * 60);
  assert.equal(sat.dayIndex, 1);
  assert.equal(sat.weekday, 5);
  assert.equal(sat.minutes, 600);
  assert.equal(melbourneTimeOn('20261220', 0).dayIndex, 2, 'Sunday');
  const thu = melbourneTimeOn('20261217', 0);
  assert.equal(thu.dayIndex, 0);
  assert.equal(thu.weekday, 3);
  assert.equal(formatYmdWeekday('20261215'), 'Tue 15 Dec 2026');
  assert.equal(formatYmdWeekday('20261220'), 'Sun 20 Dec 2026');
  assert.equal(ymdToInputDate('20261215'), '15/12/2026', 'day/month/year, not US order');
  assert.equal(ymdToInputDate('20261219'), '19/12/2026');
  assert.equal(inputDateToYmd('15/12/2026'), '20261215');
  assert.equal(inputDateToYmd('19/12/2026'), '20261219');
  assert.equal(inputDateToYmd('5/3/2026'), '20260305', 'one-digit day and month');
  assert.equal(inputDateToYmd(' 19/12/2026 '), '20261219');
  assert.equal(inputDateToYmd('2026-12-15'), null, 'US or ISO order is not accepted');
  assert.equal(inputDateToYmd('12/19/2026'), null, 'month 19 does not exist');
  assert.equal(inputDateToYmd('29/02/2026'), null, 'no 29 February 2026');
  assert.equal(inputDateToYmd('29/02/2028'), '20280229', 'leap day');
  assert.equal(inputDateToYmd('30/02/2026'), null, 'no 30 February');
  assert.equal(inputDateToYmd(''), null);
  assert.equal(inputTimeToMinutes('09:30'), 570);
  assert.equal(inputTimeToMinutes('9:30'), 570, 'one-digit hour');
  assert.equal(inputTimeToMinutes('00:00'), 0);
  assert.equal(inputTimeToMinutes('14:30'), 870, '24-hour afternoon time');
  assert.equal(inputTimeToMinutes('23:59'), 1439);
  assert.equal(inputTimeToMinutes('24:00'), null);
  assert.equal(inputTimeToMinutes('09:60'), null);
  assert.equal(inputTimeToMinutes('10:00 AM'), null, 'AM/PM is not accepted');
  assert.equal(inputTimeToMinutes('09:30:00'), null);

  // Calendar popup helpers: Monday-first grid and month shifts over year ends.
  assert.equal(formatMonthYear(2026, 12), 'December 2026');
  assert.equal(formatMonthYear(2027, 1), 'January 2027');
  assert.deepEqual(shiftMonth(2026, 12, 1), { year: 2027, month: 1 });
  assert.deepEqual(shiftMonth(2027, 1, -1), { year: 2026, month: 12 });
  assert.deepEqual(shiftMonth(2026, 6, -6), { year: 2025, month: 12 });
  const dec = calendarCells(2026, 12);
  assert.equal(formatYmdWeekday('20261201'), 'Tue 1 Dec 2026');
  assert.equal(dec.length, 32, 'one blank Monday, then the 31 days');
  assert.equal(dec[0], null);
  assert.equal(dec[1], '20261201');
  assert.equal(dec[31], '20261231');
  const feb26 = calendarCells(2026, 2);
  assert.deepEqual(feb26.slice(0, 7), [null, null, null, null, null, null, '20260201'], '1 Feb 2026 is a Sunday');
  assert.equal(feb26.length, 34);
  assert.equal(calendarCells(2028, 2).filter(Boolean).length, 29, 'leap February');
  assert.equal(calendarCells(2026, 2).filter(Boolean).length, 28);
  const feb27 = calendarCells(2027, 2);
  assert.equal(feb27[0], '20270201', '1 Feb 2027 is a Monday: no leading blanks');
  assert.equal(feb27.length, 28);
});

test('a departure earlier than the current Melbourne minute is in the past', () => {
  const now = melbourneTimeOn('20261220', 20 * 60 + 22);
  assert.equal(isPastDeparture({ ymd: '20261220', minutes: 20 * 60 + 7 }, now), true, '15 minutes earlier today');
  assert.equal(isPastDeparture({ ymd: '20261219', minutes: 23 * 60 + 59 }, now), true, 'yesterday evening');
  assert.equal(isPastDeparture({ ymd: '20261220', minutes: 20 * 60 + 22 }, now), false, 'the current minute is allowed');
  assert.equal(isPastDeparture({ ymd: '20261220', minutes: 20 * 60 + 37 }, now), false, 'later today');
  assert.equal(isPastDeparture({ ymd: '20261221', minutes: 0 }, now), false, 'tomorrow just after midnight');
});

test('a picked date keeps its time, starts from now when today\'s time has gone, and refuses yesterday', () => {
  const now = melbourneTimeOn('20261220', 20 * 60 + 22);
  assert.equal(departureOnDate('20261219', 8 * 60, now), null, 'yesterday is refused');
  assert.deepEqual(departureOnDate('20261220', 8 * 60, now), { ymd: '20261220', minutes: 20 * 60 + 22 }, 'today with a past time starts from now');
  assert.deepEqual(departureOnDate('20261220', 21 * 60, now), { ymd: '20261220', minutes: 21 * 60 }, 'today with a future time keeps it');
  assert.deepEqual(departureOnDate('20261221', 8 * 60, now), { ymd: '20261221', minutes: 8 * 60 }, 'a future day keeps the time');
});

test('the 15-minute buttons check the live clock, not the clock of the last render', () => {
  const rendered = melbourneTimeOn('20261220', 20 * 60 + 22);
  const later = melbourneTimeOn('20261220', 21 * 60);
  assert.deepEqual(stepDeparture(null, 15, rendered), { ymd: '20261220', minutes: 20 * 60 + 37 }, 'plus from now');
  assert.deepEqual(stepDeparture(null, 15, later), { ymd: '20261220', minutes: 21 * 60 + 15 }, 'plus from now after the sheet sat idle');
  assert.equal(stepDeparture(null, -15, rendered), null, 'minus from now is in the past');
  assert.equal(stepDeparture({ ymd: '20261220', minutes: 20 * 60 + 37 }, -15, later), null, 'a chosen time that has passed cannot step back');
  assert.deepEqual(stepDeparture({ ymd: '20261220', minutes: 20 * 60 + 37 }, 15, later), { ymd: '20261220', minutes: 21 * 60 + 15 }, 'plus from a past chosen time starts from the live clock');
  assert.deepEqual(stepDeparture({ ymd: '20261221', minutes: 23 * 60 + 45 }, 15, later), { ymd: '20261221', minutes: 23 * 60 + 59 }, 'the last step of the day stops at 23:59');
});

test('a direct ride: walk, wait for the next departure, ride, walk', () => {
  const A: Pt = [144.96, -37.81];
  const B: Pt = [144.98, -37.81];
  const C: Pt = [145.02, -37.81];
  const D: Pt = [145.04, -37.81];
  // Stops: 0 = A, 1 = B (board), 2 = C (alight), 3 = D.
  const net = network({
    stops: [A, B, C, D],
    routes: [['5', 'Test line', 'tram']],
    patterns: [{ route: 0, stops: [[1, 0], [2, 12]], wd: [600, 615, 660] }],
  });
  const from: Pt = [144.961, -37.81];
  const to: Pt = [145.039, -37.81];
  const res = planTransit(net, from, to, W(9 * 60), 'The end');
  assert.ok(res.ok, res.ok ? '' : res.error);
  const plan = res.plan;
  assert.equal(plan.walkOnly, false);
  assert.equal(plan.rides, 1);
  assert.equal(plan.startMin, 540);
  const rs = rides(plan);
  assert.equal(rs.length, 1);
  assert.equal(rs[0].mode, 'tram');
  assert.equal(rs[0].route.short, '5');
  assert.equal(rs[0].board.name, 'Stop 1');
  assert.equal(rs[0].alight.name, 'Stop 2');
  assert.equal(rs[0].stops, 1);
  assert.equal(rs[0].departMin, 600, 'takes the 10:00 departure when 09:00 walk + wait lands before it');
  assert.equal(rs[0].arriveMin, 612);
  const ws = walks(plan);
  assert.equal(ws.length, 2);
  assert.equal(ws[0].toName, 'Stop 1');
  assert.equal(ws[0].startMin, 540);
  // 0.1 degree of longitude at -37.81 is about 8.8 km straight? No: 0.02 deg ≈ 1.76 km; detour +25%.
  assert.ok(ws[0].metres > 1700 && ws[0].metres < 2100, `walk to stop about 1.9 km, got ${ws[0].metres}`);
  assert.ok(ws[0].minutes > 20 && ws[0].minutes < 27);
  assert.ok(rs[0].departMin >= ws[0].endMin, 'boarding never happens before arriving at the stop');
  assert.equal(plan.arriveMin, 612 + ws[1].minutes);
  assert.equal(plan.totalS, Math.round((plan.arriveMin - 540) * 60));
  // 0.04 degrees of longitude at -37.81 is about 3.5 km.
  assert.ok(Math.abs(plan.rideM - 3515) < 100, `ride metres follow the stop coordinates, got ${Math.round(plan.rideM)}`);
  const route = planToRoute(plan);
  assert.equal(route.distanceM, plan.walkM + plan.rideM);
  assert.equal(route.durationS, plan.totalS);
  assert.deepEqual(route.speedLimits, []);
  assert.ok(plan.dayLabel.startsWith('Weekday, 15 Dec 2026'));
  assert.equal(plan.dateNote, null);
});

test('a trip boarded mid-route leaves when it reaches that stop, not when it left the first stop', () => {
  // Line 5 runs Stop 0 -> Stop 1 (4 min in) -> Stop 2 (12 min in). The timetable times
  // are for Stop 0, so the trip that leaves Stop 0 at 10:00 is at Stop 1 at 10:04.
  const S0: Pt = [144.92, -37.81];
  const S1: Pt = [144.96, -37.81];
  const S2: Pt = [145.00, -37.81];
  const net = network({
    stops: [S0, S1, S2],
    routes: [['5', 'Test line', 'tram']],
    patterns: [{ route: 0, stops: [[0, 0], [1, 4], [2, 12]], wd: [600, 630] }],
  });
  const at = planTransit(net, S1, S2, W(9 * 60 + 58), 'The end');
  assert.ok(at.ok, at.ok ? '' : at.error);
  if (at.ok) {
    const r = rides(at.plan)[0];
    assert.equal(r.board.name, 'Stop 1');
    assert.equal(r.departMin, 604, 'the 10:00 trip from Stop 0 is at Stop 1 at 10:04');
    assert.equal(r.arriveMin, 612, 'and reaches Stop 2 at 10:12');
    assert.equal(at.plan.arriveMin, 612);
  }
  // One minute after the first stop has gone, the same trip is still at Stop 1 at 10:04.
  const after = planTransit(net, S1, S2, W(10 * 60 + 1), 'The end');
  assert.ok(after.ok, after.ok ? '' : after.error);
  if (after.ok) assert.equal(rides(after.plan)[0].departMin, 604, 'a trip still to come at this stop is not skipped');
  // After-midnight trips keep their stop offsets on the next day's clock (24:00 + n),
  // while the table time is the early-morning departure (00:03). Stop 1 is 4 min later.
  const late = network({
    stops: [S0, S1, S2],
    routes: [['5', 'Test line', 'tram']],
    patterns: [{ route: 0, stops: [[0, 1440], [1, 1444], [2, 1452]], wd: [3] }],
  });
  const early = planTransit(late, S1, S2, W(5), 'The end');
  assert.ok(early.ok, early.ok ? '' : early.error);
  if (early.ok) {
    const r = rides(early.plan)[0];
    assert.equal(r.departMin, 7, 'the 00:03 trip from Stop 0 is at Stop 1 at 00:07');
    assert.equal(r.arriveMin, 15, 'and reaches Stop 2 at 00:15');
  }
});

test('a later start misses the 10:00 departure and waits for the next one; a late night finds nothing', () => {
  const A: Pt = [144.96, -37.81];
  const C: Pt = [145.02, -37.81];
  const net = network({
    stops: [A, [144.97, -37.81], C, [145.03, -37.81]],
    routes: [['5', 'Test line', 'tram']],
    patterns: [{ route: 0, stops: [[1, 0], [2, 12]], wd: [600, 660] }],
  });
  const r1 = planTransit(net, [144.961, -37.81], [145.029, -37.81], W(10 * 60));
  assert.ok(r1.ok);
  assert.equal(rides(r1.plan)[0].departMin, 660, 'the 10:00 trip is missed after walking to the stop');
  const late = planTransit(net, [144.961, -37.81], [145.029, -37.81], W(23 * 60));
  assert.equal(late.ok, false);
  if (!late.ok) assert.match(late.error, /No public transport route/);
  const sunday = planTransit(net, [144.961, -37.81], [145.029, -37.81], W(9 * 60, 2));
  assert.equal(sunday.ok, false, 'no Sunday departures in the fixture');
});

test('one change: a second ride from the same stop or a short walk away', () => {
  // Line 1 runs Stop 0 -> Stop 1. Stop 2 is about 60 m from Stop 1 (too far to walk
  // from the start, which keeps the change necessary), and Line 2 runs Stop 2 -> Stop 3.
  const S0: Pt = [144.96, -37.80];
  const S1: Pt = [145.00, -37.80];
  const S2: Pt = [145.0007, -37.80];
  const S3: Pt = [145.05, -37.80];
  const net = network({
    stops: [S0, S1, S2, S3],
    routes: [['1', 'First', 'train'], ['2', 'Second', 'tram']],
    patterns: [
      { route: 0, stops: [[0, 0], [1, 10]], wd: [600] },
      { route: 1, stops: [[2, 0], [3, 15]], wd: [620] },
    ],
  });
  const res = planTransit(net, [144.9605, -37.80], [145.0505, -37.80], W(9 * 60));
  assert.ok(res.ok, res.ok ? '' : res.error);
  const rs = rides(res.plan);
  assert.equal(rs.length, 2);
  assert.equal(rs[0].route.short, '1');
  assert.equal(rs[1].route.short, '2');
  assert.equal(rs[0].alight.name, 'Stop 1');
  assert.equal(rs[1].board.name, 'Stop 2');
  const between = walks(res.plan).find((w) => w.fromName === 'Stop 1' && w.toName === 'Stop 2');
  assert.ok(between, 'a short walk leg links the two stops');
  assert.ok(between.minutes < 3);
  // The second ride leaves at 10:20 (620) only if boarding is possible after the 2 minute buffer.
  assert.equal(rs[1].departMin, 620);
});

test('short trips walk when no ride is quicker; long trips with no stop in reach say why', () => {
  const net = network({
    stops: [[144.96, -37.81], [144.97, -37.81], [145.05, -37.81], [145.06, -37.81]],
    routes: [['9', 'Slow loop', 'bus']],
    // A ride that leaves the stop, loops far east and comes back is never quicker than walking 700 m.
    patterns: [
      { route: 0, stops: [[0, 0], [2, 40], [3, 45], [1, 90]], wd: [600] },
    ],
  });
  const short = planTransit(net, [144.9605, -37.81], [144.968, -37.81], W(9 * 60), 'Nearby Street');
  assert.ok(short.ok);
  assert.equal(short.plan.walkOnly, true);
  assert.equal(short.plan.legs.length, 1);
  assert.equal(short.plan.legs[0].kind, 'walk');
  assert.equal(short.plan.rides, 0);
  assert.ok(short.plan.walkM > 600 && short.plan.walkM < 900);
  // A far-away place with no stop within 2.5 km.
  const far = planTransit(net, [144.9605, -37.81], [146.5, -36.5], W(9 * 60), 'Nowhere');
  assert.equal(far.ok, false);
  if (!far.ok) assert.match(far.error, /within 2.5 km of Nowhere/);
});

test('a date outside the saved timetable window still plans, with a note', () => {
  const net = network({
    stops: [[144.96, -37.81], [144.97, -37.81], [145.05, -37.81], [145.06, -37.81]],
    routes: [['1', 'Line', 'train']],
    patterns: [{ route: 0, stops: [[0, 0], [2, 30]], wd: [600] }],
  });
  const res = planTransit(net, [144.9605, -37.81], [145.055, -37.81], { minutes: 560, dayIndex: 0, ymd: '20270401', weekday: 3 });
  assert.ok(res.ok);
  assert.match(res.plan.dateNote ?? '', /covers 9 Dec 2026 to 14 Mar 2027/);
  assert.match(res.plan.dateNote ?? '', /This date is outside that window/);
  // With no service left at the chosen time, the error says the same thing.
  const late = planTransit(net, [144.9605, -37.81], [145.055, -37.81], { minutes: 23 * 60, dayIndex: 0, ymd: '20270401', weekday: 3 });
  assert.equal(late.ok, false);
  if (!late.ok) assert.match(late.error, /covers 9 Dec 2026 to 14 Mar 2027/);
});

test('no service left today: the error names the first trip tomorrow', () => {
  const net = network({
    stops: [[144.96, -37.81], [144.97, -37.81], [145.05, -37.81], [145.06, -37.81]],
    routes: [['1', 'Line', 'train']],
    patterns: [{ route: 0, stops: [[0, 0], [2, 30]], wd: [600], sat: [420] }],
  });
  const res = planTransit(net, [144.9605, -37.81], [145.055, -37.81], W(23 * 60, 0));
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.match(res.error, /No service is left today\. Tomorrow \(Wed 16 Dec 2026\) the first trip leaves .+ at 10:\d\d and arrives at \d\d:\d\d\./);
    assert.doesNotMatch(res.error, /outside that window/);
  }
  // When neither today nor tomorrow has a service, the message stays as it was.
  const late = planTransit(net, [144.9605, -37.81], [145.055, -37.81], W(23 * 60, 1));
  assert.equal(late.ok, false);
  if (!late.ok) assert.doesNotMatch(late.error, /Tomorrow/);
});

test('a weekday public holiday uses the Sunday timetable, with Saturday as fallback', () => {
  assert.equal(transitServiceDay(melbourneTimeOn('20261215', 0)), 0, 'normal Tuesday is weekday');
  assert.equal(transitServiceDay(melbourneTimeOn('20261219', 0)), 1, 'Saturday');
  assert.equal(transitServiceDay(melbourneTimeOn('20261220', 0)), 2, 'Sunday');
  assert.equal(transitServiceDay(melbourneTimeOn('20261225', 0)), 2, 'Friday public holiday uses Sunday');
  assert.equal(melbourneTimeOn('20261225', 0).dayIndex, 0, 'global dayIndex stays weekday for fares');

  const net = network({
    stops: [[144.96, -37.81], [144.97, -37.81], [145.05, -37.81], [145.06, -37.81]],
    routes: [['1', 'Line', 'train']],
    patterns: [{ route: 0, stops: [[0, 0], [2, 30]], wd: [555], sat: [600], sun: [615] }],
  });
  const from: Pt = [144.9605, -37.81];
  const to: Pt = [145.055, -37.81];
  // Friday 25 December 2026 is a weekday public holiday: the 10:15 Sunday trip runs,
  // not the 09:15 weekday trip or the 10:00 Saturday trip.
  const holiday = planTransit(net, from, to, melbourneTimeOn('20261225', 9 * 60), 'End');
  assert.ok(holiday.ok, holiday.ok ? '' : holiday.error);
  if (holiday.ok) {
    assert.equal(rides(holiday.plan)[0].departMin, 615, 'uses the Sunday pattern');
    assert.equal(holiday.plan.dayIndex, 2);
    assert.ok(holiday.plan.dayLabel.startsWith('Sunday, 20 Dec 2026'), holiday.plan.dayLabel);
    assert.match(holiday.plan.dateNote ?? '', /25 Dec 2026 is a Victorian public holiday: this plan uses the Sunday timetable\./);
  }
  // A normal Tuesday still uses the weekday pattern.
  const tue = planTransit(net, from, to, melbourneTimeOn('20261215', 9 * 60), 'End');
  assert.ok(tue.ok, tue.ok ? '' : tue.error);
  if (tue.ok) {
    assert.equal(rides(tue.plan)[0].departMin, 555);
    assert.equal(tue.plan.dayIndex, 0);
    assert.equal(tue.plan.dateNote, null);
  }

  // Monday 28 December 2026 has no Sunday trips in this network: the Saturday table
  // is used, and the note names the Saturday timetable.
  const satOnly = network({
    stops: [[144.96, -37.81], [144.97, -37.81], [145.05, -37.81], [145.06, -37.81]],
    routes: [['1', 'Line', 'train']],
    patterns: [{ route: 0, stops: [[0, 0], [2, 30]], wd: [555], sat: [600] }],
  });
  const mon = planTransit(satOnly, from, to, melbourneTimeOn('20261228', 9 * 60), 'End');
  assert.ok(mon.ok, mon.ok ? '' : mon.error);
  if (mon.ok) {
    assert.equal(rides(mon.plan)[0].departMin, 600, 'falls back to the Saturday pattern');
    assert.equal(mon.plan.dayIndex, 1);
    assert.ok(mon.plan.dayLabel.startsWith('Saturday, 19 Dec 2026'), mon.plan.dayLabel);
    assert.match(mon.plan.dateNote ?? '', /28 Dec 2026 is a Victorian public holiday: this plan uses the Saturday timetable\./);
  }
  // Saturday 26 December 2026 already uses the Saturday pattern: no holiday note.
  const sat = planTransit(satOnly, from, to, melbourneTimeOn('20261226', 9 * 60), 'End');
  assert.ok(sat.ok);
  assert.equal(sat.ok ? sat.plan.dateNote : 'x', null);
});

test('a holiday multi-leg trip reports the holiday service day and timetable note', () => {
  const net = network({
    stops: [[144.96, -37.81], [144.99, -37.81], [145.02, -37.81]],
    routes: [['1', 'First', 'train'], ['2', 'Second', 'bus']],
    patterns: [
      { route: 0, dir: 0, stops: [[0, 0], [1, 10]], wd: [555], sat: [580], sun: [600] },
      { route: 1, dir: 0, stops: [[1, 0], [2, 10]], wd: [580], sat: [600], sun: [620] },
    ],
  });
  const res = planTransitVia(
    net,
    [144.9605, -37.81],
    [[144.9895, -37.81]],
    [145.0205, -37.81],
    melbourneTimeOn('20261225', 9 * 60),
    'End',
    'Start',
    ['Mid'],
  );
  assert.ok(res.ok, res.ok ? '' : res.error);
  if (res.ok) {
    assert.deepEqual(rides(res.plan).map((r) => r.departMin), [600, 620]);
    assert.equal(res.plan.dayIndex, 2);
    assert.ok(res.plan.dayLabel.startsWith('Sunday, 20 Dec 2026'), res.plan.dayLabel);
    assert.match(res.plan.dateNote ?? '', /25 Dec 2026 is a Victorian public holiday: this plan uses the Sunday timetable\./);
  }
});

test('two changes are used when nothing works with one', () => {
  // A train, then a tram, then a bus: three rides with two changes, same-stop transfers.
  const net = network({
    // Stops about 2.6 km apart: only the first is near the start and only the last is near the end.
    stops: [[144.96, -37.81], [144.99, -37.81], [145.02, -37.81], [145.05, -37.81]],
    routes: [['1', 'Line 1', 'train'], ['2', 'Line 2', 'tram'], ['3', 'Line 3', 'bus']],
    patterns: [
      { route: 0, stops: [[0, 0], [1, 10]], wd: [600] },
      { route: 1, stops: [[1, 0], [2, 10]], wd: [615] },
      { route: 2, stops: [[2, 0], [3, 10]], wd: [630] },
    ],
  });
  const res = planTransit(net, [144.9605, -37.81], [145.0495, -37.81], W(9 * 60), 'End');
  assert.ok(res.ok, res.ok ? '' : res.error);
  if (res.ok) {
    assert.equal(res.plan.rides, 3);
    const rs = rides(res.plan);
    assert.deepEqual(rs.map((r) => r.route.short), ['1', '2', '3']);
    assert.deepEqual(rs.map((r) => r.departMin), [600, 615, 630]);
    assert.deepEqual(res.plan.legs.map((l) => l.kind), ['walk', 'ride', 'ride', 'ride', 'walk']);
  }
});

test('a direct ride still wins over a faster chain with two changes', () => {
  const net = network({
    stops: [[144.96, -37.81], [144.99, -37.81], [145.02, -37.81], [145.05, -37.81]],
    routes: [['D', 'Direct', 'train'], ['1', 'Line 1', 'tram'], ['2', 'Line 2', 'bus'], ['3', 'Line 3', 'bus']],
    patterns: [
      { route: 0, stops: [[0, 0], [3, 40]], wd: [600] },
      { route: 1, stops: [[0, 0], [1, 5]], wd: [600] },
      { route: 2, stops: [[1, 0], [2, 5]], wd: [610] },
      { route: 3, stops: [[2, 0], [3, 5]], wd: [620] },
    ],
  });
  const res = planTransit(net, [144.9605, -37.81], [145.0495, -37.81], W(9 * 60), 'End');
  assert.ok(res.ok, res.ok ? '' : res.error);
  if (res.ok) {
    // The chain would arrive about 14 minutes sooner, but a direct ride exists: no second change is tried.
    assert.equal(res.plan.rides, 1);
    assert.equal(rides(res.plan)[0].route.short, 'D');
  }
});

test('after the last trip of the day, the next morning\'s early service is offered', () => {
  const A: Pt = [144.96, -37.81];
  const B: Pt = [144.98, -37.81];
  const C: Pt = [145.02, -37.81];
  const D: Pt = [145.04, -37.81];
  const next = network({
    stops: [A, B, C, D],
    routes: [['5', 'Test line', 'tram']],
    patterns: [{ route: 0, stops: [[1, 0], [2, 12]], wd: [10, 600] }],
  });
  const from: Pt = [144.979, -37.81];
  const to: Pt = [145.021, -37.81];
  // Tuesday 23:50: both trips on the weekday table have gone. Wednesday's table (also the
  // weekday table) has the 00:10 trip: the walk starts at 23:50 and the ride at 00:10.
  const late = planTransit(next, from, to, W(23 * 60 + 50));
  assert.ok(late.ok, late.ok ? '' : late.error);
  if (late.ok) {
    assert.equal(late.plan.walkOnly, false);
    assert.equal(late.plan.startMin, 23 * 60 + 50);
    assert.equal(rides(late.plan)[0].departMin, 24 * 60 + 10);
    assert.equal(formatClock(rides(late.plan)[0].departMin), '00:10');
    assert.ok(late.plan.arriveMin > 24 * 60 + 22 && late.plan.arriveMin < 24 * 60 + 25, `arrives about 00:23 (${late.plan.arriveMin})`);
    const first = walks(late.plan)[0];
    assert.equal(first.startMin, 23 * 60 + 50);
    assert.ok(first.endMin < 24 * 60, 'the walk to the stop ends before midnight');
    assert.equal(late.plan.dayIndex, 0);
    assert.equal(planToRoute(late.plan).durationS, late.plan.totalS);
  }
  // When the next morning's first trip is at 05:00 (after 04:00), it is not offered as
  // part of tonight; the error names it instead.
  const morning = network({
    stops: [A, B, C, D],
    routes: [['5', 'Test line', 'tram']],
    patterns: [{ route: 0, stops: [[1, 0], [2, 12]], wd: [300] }],
  });
  const none = planTransit(morning, from, to, W(23 * 60 + 50));
  assert.equal(none.ok, false);
  if (!none.ok) {
    assert.match(none.error, /No service is left today\. Tomorrow \(Wed 16 Dec 2026\) the first trip leaves Stop 1 at 05:00 and arrives at 05:\d\d\./);
  }
});

test('arrive by: leaves on the last trip that still arrives in time', () => {
  // One line, 30 minutes end to end, leaving at 09:00, 10:00 and 11:00. Stops 2.6 km apart,
  // so only stop 0 is near the start and only stop 1 is near the end.
  const net = network({
    stops: [[144.96, -37.81], [145.05, -37.81]],
    routes: [['5', 'Line 5', 'train']],
    patterns: [{ route: 0, stops: [[0, 0], [1, 30]], wd: [540, 600, 660] }],
  });
  const from: Pt = [144.9605, -37.81];
  const to: Pt = [145.0495, -37.81];
  // Arrive by 10:35: the 10:00 train arrives 10:30, so the walk (about 0.8 min) starts at 09:59.
  const res = planArriveByTransit(net, from, [], to, { ymd: '20261215', minutes: 10 * 60 + 35 }, 'End');
  assert.ok(res.ok, res.ok ? '' : res.error);
  if (res.ok) {
    const rs = rides(res.plan);
    assert.equal(rs.length, 1);
    assert.equal(rs[0].departMin, 600);
    assert.equal(rs[0].arriveMin, 630);
    assert.equal(res.plan.startMin, 599, 'leaves the start one walk before 10:00');
    assert.ok(res.plan.arriveMin <= 10 * 60 + 35, 'arrives by the chosen time');
  }
  // Arrive by 10:20: the 10:00 train is too late, so the 09:00 train is the last one in time.
  const early = planArriveByTransit(net, from, [], to, { ymd: '20261215', minutes: 10 * 60 + 20 }, 'End');
  assert.ok(early.ok, early.ok ? '' : early.error);
  if (early.ok) {
    assert.equal(rides(early.plan)[0].departMin, 540);
    assert.equal(rides(early.plan)[0].arriveMin, 570);
    assert.equal(early.plan.startMin, 539);
    assert.equal(early.plan.dateNote, null, 'a date inside the timetable window carries no note');
  }
});

test('arrive by: says so when nothing in the window arrives in time', () => {
  const net = network({
    stops: [[144.96, -37.81], [145.05, -37.81]],
    routes: [['5', 'Line 5', 'train']],
    patterns: [{ route: 0, stops: [[0, 0], [1, 30]], wd: [540, 600, 660] }],
  });
  const from: Pt = [144.9605, -37.81];
  const to: Pt = [145.0495, -37.81];
  // Arrive by 08:20: the first train leaves at 09:00.
  const res = planArriveByTransit(net, from, [], to, { ymd: '20261215', minutes: 8 * 60 + 20 }, 'End');
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.match(res.error, /No public transport route arrives by 08:20 on Tue 15 Dec 2026 on the saved timetable, leaving after 00:20\. Try a later arrival time\./);
  }
});

test('arrive by: never offers a departure that has already gone', () => {
  // One line, 30 minutes end to end, leaving at 09:00, 10:00 and 11:00.
  const net = network({
    stops: [[144.96, -37.81], [145.05, -37.81]],
    routes: [['5', 'Line 5', 'train']],
    patterns: [{ route: 0, stops: [[0, 0], [1, 30]], wd: [540, 600, 660] }],
  });
  const from: Pt = [144.9605, -37.81];
  const to: Pt = [145.0495, -37.81];
  // At 09:00, arrive by 10:35: the 10:00 train still works and the walk starts at 09:59.
  const ok = planArriveByTransit(net, from, [], to, { ymd: '20261215', minutes: 10 * 60 + 35 }, 'End', 'your start point', [], { ymd: '20261215', minutes: 9 * 60 });
  assert.ok(ok.ok, ok.ok ? '' : ok.error);
  if (ok.ok) {
    assert.equal(ok.plan.startMin, 599);
    assert.equal(rides(ok.plan)[0].departMin, 600);
  }
  // At 10:20, arrive by 10:35: the walk to the stop takes until 10:21, so the 10:00 train has
  // gone and the next one arrives 11:30. Nothing works, and the message starts from 10:20.
  const late = planArriveByTransit(net, from, [], to, { ymd: '20261215', minutes: 10 * 60 + 35 }, 'End', 'your start point', [], { ymd: '20261215', minutes: 10 * 60 + 20 });
  assert.equal(late.ok, false);
  if (!late.ok) {
    assert.match(late.error, /No public transport route arrives by 10:35 on Tue 15 Dec 2026 on the saved timetable, leaving after 10:20\. Try a later arrival time\./);
  }
});

// ---- the real fixture ------------------------------------------------------

const fixtures = '../public/fixtures/';
const real = () => {
  const file = JSON.parse(readFileSync(new URL(`${fixtures}victoria-transit.json`, import.meta.url), 'utf8')) as TransitFile;
  return toTransitNetwork(file);
};
const ORIGIN: Pt = [144.969, -37.8165];
const towns = JSON.parse(readFileSync(new URL(`${fixtures}victoria-towns.geojson`, import.meta.url), 'utf8')).features as {
  properties: { name: string };
  geometry: { coordinates: Pt };
}[];
const town = (name: string): Pt => {
  const t = towns.find((x) => x.properties.name === name);
  assert.ok(t, `${name} is in the town list`);
  return t.geometry.coordinates;
};
const CBD = JSON.parse(readFileSync(new URL(`${fixtures}melbourne.geojson`, import.meta.url), 'utf8')).features as {
  properties: { name: string };
  geometry: { coordinates: Pt[] };
}[];
const street = (name: string): Pt => {
  const f = CBD.find((x) => x.properties.name === name);
  assert.ok(f, `${name} is in the CBD fixture`);
  const c = f.geometry.coordinates;
  return c[Math.floor(c.length / 2)];
};
const wd = W(9 * 60);

test('real timetable: trains from the city to Geelong, and the name of the line', () => {
  const net = real();
  assert.ok(net.routes.length > 900 && net.stops.length > 20_000, 'trains, trams, city and town buses, coaches and regional buses are in the fixture');
  assert.ok(net.routes.filter((r) => r.mode === 'bus').length > 700, 'the city and town bus network is in the fixture');
  assert.ok(net.routes.some((r) => r.mode === 'bus' && r.short === '200'), 'a Melbourne city bus route is kept');
  const res = planTransit(net, ORIGIN, town('Geelong'), wd, 'Geelong');
  assert.ok(res.ok, res.ok ? '' : res.error);
  const rs = rides(res.plan);
  assert.ok(rs.length >= 1 && rs.length <= 2);
  const toGeelong = rs[rs.length - 1];
  assert.equal(toGeelong.mode, 'train');
  assert.match(toGeelong.alight.name, /Geelong Station/);
  assert.match(toGeelong.board.name, /Southern Cross|Footscray/, `boards at Southern Cross or Footscray, got ${toGeelong.board.name}`);
  assert.ok(res.plan.arriveMin > 9 * 60 + 60 && res.plan.arriveMin < 9 * 60 + 180, 'arrives in Geelong between 10:00 and 12:00');
  assert.ok(planToRoute(res.plan).coordinates.length > 5, 'the map line follows the stops');
});

test('real timetable: regional coaches extend it to towns without a train', () => {
  const net = real();
  for (const name of ['Bright', 'Mildura', 'Mansfield']) {
    const res = planTransit(net, ORIGIN, town(name), wd, name);
    assert.ok(res.ok, `${name}: ${res.ok ? '' : res.error}`);
    const rs = rides(res.plan);
    assert.ok(rs.some((r) => r.mode === 'coach'), `${name} needs a coach leg`);
    assert.ok(res.plan.walkM < 6000, `${name}: walking legs stay short`);
  }
  // Bright: train to Wangaratta, then the coach up the valley.
  const bright = planTransit(net, ORIGIN, town('Bright'), wd, 'Bright');
  assert.ok(bright.ok);
  const rs = rides(bright.plan);
  assert.match(rs[rs.length - 1].alight.name, /Alpine Hotel|Anderson St/);
});

test('real timetable: city and town buses reach places beyond the rail lines', () => {
  const net = real();
  // Geelong is the end of the train line; bus 52 runs on to Torquay from Marshall or Geelong Station.
  const torquay = planTransit(net, ORIGIN, town('Torquay'), wd, 'Torquay');
  assert.ok(torquay.ok, torquay.ok ? '' : torquay.error);
  const tRides = rides(torquay.plan);
  assert.equal(tRides[0].mode, 'train');
  const tBus = tRides[tRides.length - 1];
  assert.equal(tBus.mode, 'bus', 'the last leg to Torquay is a town bus');
  assert.equal(tBus.route.short, '52');
  assert.match(tBus.board.name, /Geelong Station|Marshall Station/);
  assert.match(tBus.alight.name, /Beach Rd/);
  assert.ok(torquay.plan.arriveMin < 9 * 60 + 180, 'reaches Torquay before noon');

  // Warburton and Healesville: train to Lilydale, then a town bus up the valley.
  for (const [name, bus, alight] of [
    ['Warburton', '683', /Warburton/],
    ['Healesville', '685', /Healesville|Maroondah/],
  ] as const) {
    const res = planTransit(net, ORIGIN, town(name), wd, name);
    assert.ok(res.ok, `${name}: ${res.ok ? '' : res.error}`);
    const rs = rides(res.plan);
    assert.equal(rs[0].mode, 'train');
    assert.equal(rs[0].alight.name, 'Lilydale Station');
    assert.equal(rs[rs.length - 1].mode, 'bus');
    assert.equal(rs[rs.length - 1].route.short, bus);
    assert.match(rs[rs.length - 1].alight.name, alight);
  }

  // Melton: a city bus (456) from Sunshine Station after the train.
  const melton = planTransit(net, ORIGIN, town('Melton'), wd, 'Melton');
  assert.ok(melton.ok, melton.ok ? '' : melton.error);
  const mRides = rides(melton.plan);
  assert.equal(mRides[0].mode, 'train');
  assert.equal(mRides[mRides.length - 1].mode, 'bus');
  assert.equal(mRides[mRides.length - 1].route.short, '456');
  assert.match(mRides[mRides.length - 1].board.name, /Sunshine Station/);
});

test('real timetable: a chosen date and time plans on that day and from that hour', () => {
  // The fixture is rebuilt monthly, so the days come from the fixture itself: the
  // representative Saturday and weekday it keeps inside the feed's date window.
  const net = real();
  const satYmd = net.meta.days.sat;
  const sat = planTransit(net, ORIGIN, town('Torquay'), melbourneTimeOn(satYmd, 10 * 60), 'Torquay');
  assert.ok(sat.ok, sat.ok ? '' : sat.error);
  assert.ok(sat.plan.dayLabel.startsWith(`Saturday, ${formatYmd(satYmd)}`), sat.plan.dayLabel);
  assert.equal(sat.plan.startMin, 600);
  assert.ok(sat.plan.arriveMin > 600 + 60, 'arrives well after the chosen departure');
  assert.equal(rides(sat.plan)[rides(sat.plan).length - 1].mode, 'bus');
  assert.equal(sat.plan.dateNote, null);

  // A weekday evening chosen in advance: the 20:00 start still reaches Geelong by train.
  const wdYmd = net.meta.days.wd;
  const evening = planTransit(net, ORIGIN, town('Geelong'), melbourneTimeOn(wdYmd, 20 * 60), 'Geelong');
  assert.ok(evening.ok, evening.ok ? '' : evening.error);
  assert.equal(evening.plan.startMin, 1200);
  assert.ok(rides(evening.plan).some((r) => r.mode === 'train'));
  assert.ok(rides(evening.plan)[0].departMin >= 1200, 'no ride leaves before the walk to the stop');
  assert.ok(evening.plan.arriveMin > 1200 + 30);
});

test('real timetable: after-midnight trips are stored as early-morning departures of the next day', () => {
  // The PTV feed writes a 00:10 trip as 24:10 on the service day before. The builder moves
  // it back 24 hours and files it under the next morning's table, so no departure sits at
  // or past 24:00 and every day table has services between 00:00 and 04:00.
  const net = real();
  for (const day of [0, 1, 2]) {
    let early = 0;
    for (const pattern of net.patterns) {
      const deps = pattern.deps[day] ?? [];
      assert.ok(deps.every((d) => d >= 0 && d < 1440), 'every departure is inside the day');
      early += deps.filter((d) => d < 240).length;
    }
    assert.ok(early > 100, `day table ${day} has after-midnight services at 00:00 to 04:00 (${early} departures)`);
  }
});

test('real timetable: a trip just after midnight finds the early-morning services', () => {
  const net = real();
  for (const ymd of [net.meta.days.wd, net.meta.days.sat, net.meta.days.sun]) {
    const res = planTransit(net, ORIGIN, town('Footscray'), melbourneTimeOn(ymd, 5), 'Footscray');
    assert.ok(res.ok, res.ok ? '' : res.error);
    if (!res.ok) continue;
    assert.equal(res.plan.walkOnly, false, `${ymd}: a ride is found after midnight`);
    const r = rides(res.plan);
    assert.ok(r.length >= 1);
    assert.ok(r[0].departMin >= 5 && r[0].departMin < 60, `${ymd}: the first ride leaves in the first hour of the day (${formatClock(r[0].departMin)})`);
    assert.ok(res.plan.arriveMin > r[0].departMin && res.plan.arriveMin < 180, `${ymd}: arrives before 03:00 (${formatClock(res.plan.arriveMin)})`);
    assert.match(formatClock(r[0].departMin), /^0\d:\d\d$/, 'a time after midnight keeps its leading zero');
  }
});

test('real timetable: arrive by a time after midnight uses the early-morning services', () => {
  const net = real();
  const satYmd = net.meta.days.sat;
  const d = new Date(Date.UTC(Number(satYmd.slice(0, 4)), Number(satYmd.slice(4, 6)) - 1, Number(satYmd.slice(6, 8)) - 1));
  const prevYmd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  const res = planArriveByTransit(net, ORIGIN, [], town('Footscray'), { ymd: satYmd, minutes: 40 }, 'Footscray', 'your start point', [], { ymd: prevYmd, minutes: 23 * 60 });
  assert.ok(res.ok, res.ok ? '' : res.error);
  if (!res.ok) return;
  assert.equal(res.plan.walkOnly, false);
  assert.equal(res.plan.dayIndex, 1, 'the ride comes from the Saturday table');
  assert.ok(res.plan.arriveMin <= 40 && res.plan.arriveMin > 30, `arrives by 00:40 (${formatClock(res.plan.arriveMin)})`);
  const r = rides(res.plan);
  assert.ok(r.length >= 1);
  assert.ok(r[0].departMin >= res.plan.startMin && r[0].departMin < 60, `the ride leaves in the first hour (${formatClock(r[0].departMin)})`);
  assert.equal(planToRoute(res.plan).durationS, res.plan.totalS);
});

test('real timetable: a short city street is quicker on foot than waiting for a ride', () => {
  const net = real();
  const res = planTransit(net, ORIGIN, street('Exhibition Street'), wd, 'Exhibition Street');
  assert.ok(res.ok);
  assert.equal(res.plan.walkOnly, true, 'Exhibition Street is about 400 m away');
  assert.equal(res.plan.legs.length, 1);
});

test('real timetable: a trip with no service left tonight explains itself', () => {
  const net = real();
  // Torquay is served by buses only: nothing runs there between midnight and 04:00, so
  // even the next morning's early table has nothing and the message names tomorrow's
  // first trip instead of only saying no.
  const res = planTransit(net, ORIGIN, town('Torquay'), W(23 * 60 + 20), 'Torquay');
  assert.equal(res.ok, false, 'no bus to Torquay is left tonight and none runs before 04:00');
  if (!res.ok) {
    assert.match(res.error, /No public transport route to Torquay at this time/);
    assert.match(res.error, /No service is left today\. Tomorrow \(\w{3} \d{1,2} \w{3} \d{4}\) the first trip leaves .+ at \d\d:\d\d and arrives at \d\d:\d\d\./);
  }
});

test('real timetable: a trip with no service left tonight rolls into the early morning', () => {
  const net = real();
  // At 23:20 the last weekday train to Geelong has gone, but the 00:10 train (kept from
  // the night before) is found: the walk starts now and the ride leaves after midnight.
  const res = planTransit(net, ORIGIN, town('Geelong'), W(23 * 60 + 20), 'Geelong');
  assert.ok(res.ok, res.ok ? '' : res.error);
  if (!res.ok) return;
  assert.equal(res.plan.walkOnly, false);
  assert.equal(res.plan.startMin, 23 * 60 + 20);
  const r = rides(res.plan);
  assert.ok(r.length >= 1);
  assert.ok(r[0].departMin >= 1440, `the first ride leaves after midnight (${formatClock(r[0].departMin)})`);
  assert.equal(formatClock(r[0].departMin), '00:10', 'the 00:10 train to Geelong');
  assert.ok(res.plan.arriveMin > 1440 && res.plan.arriveMin < ROLLOVER_ARRIVE_BEFORE_MIN + 1440, 'arrives before 04:00');
  assert.match(formatClock(res.plan.arriveMin), /^0[01]:\d\d$/);
  assert.ok(walks(res.plan)[0].startMin === 23 * 60 + 20, 'the walk to the stop still starts at 23:20');
  assert.equal(planToRoute(res.plan).durationS, res.plan.totalS);
});

test('trip start day: an arrive-by trip past midnight starts the day before', () => {
  // Fare caps follow the day of the first touch-on. An "Arrive by" plan that arrives after
  // midnight leaves (and touches on) the day before the chosen arrival date.
  const arrive = { ymd: '20270109', minutes: 20 };
  assert.equal(tripStartYmd(true, arrive, { arriveMin: 1451 }, '20270102'), '20270108', 'leaves Fri 8 Jan for a Sat 9 Jan arrival');
  assert.equal(tripStartYmd(true, arrive, { arriveMin: 714 }, '20270102'), '20270109', 'a same-day arrival keeps the chosen day');
  assert.equal(tripStartYmd(false, { ymd: '20270108', minutes: 23 * 60 + 50 }, { arriveMin: 1451 }, '20270102'), '20270108', 'a leave-at trip starts on its chosen day even past midnight');
  assert.equal(tripStartYmd(true, null, { arriveMin: 700 }, '20270102'), '20270102', 'no chosen time follows today');
  assert.equal(tripStartYmd(true, { ymd: '20270101', minutes: 20 }, { arriveMin: 1451 }, '20270102'), '20261231', 'across the year end');
});

test('myki fare day: a first ride before 3am belongs to the day before', () => {
  const p = (departMin: number): Pick<TransitPlan, 'legs'> => ({ legs: [{ kind: 'ride', departMin } as unknown as TransitRideLeg] });
  assert.equal(mykiFareDayYmd('20270109', p(25)), '20270108', 'Sat 00:25 is in the Friday myki day');
  assert.equal(mykiFareDayYmd('20270109', p(179)), '20270108', '02:59 is still before the 3am change');
  assert.equal(mykiFareDayYmd('20270109', p(180)), '20270109', '03:00 starts the Saturday myki day');
  assert.equal(mykiFareDayYmd('20270109', p(25 + 1440)), '20270109', '00:25 counted from Saturday midnight is still Saturday');
  assert.equal(mykiFareDayYmd('20270108', p(1440 + 4)), '20270108', 'a 00:04 ride after a 23:50 start stays on Friday');
  assert.equal(mykiFareDayYmd('20270108', p(1440 + 4 + 1440)), '20270109', 'a ride past 24:00 next day has rolled into Saturday');
  assert.equal(mykiFareDayYmd('20270101', p(25)), '20261231', 'Sat 00:25 on 1 Jan is the 31 Dec half-price day');
  assert.equal(mykiFareDayYmd('20270126', p(25)), '20270125', 'Tue 26 Jan 00:25 is the Mon 25 Jan weekday');
  assert.equal(mykiFareDayYmd('20270125', p(1440 + 4)), '20270125', 'Mon 25 Jan 23:50 with a 00:04 ride stays on the holiday');
  assert.equal(mykiFareDayYmd('20270109', { legs: [{ kind: 'walk' } as unknown as TransitWalkLeg] }), '20270109', 'no ride follows the plan day');
});

test('real timetable: myki fare day around midnight follows the 3am start', () => {
  const net = real();
  const satYmd = net.meta.days.sat;
  const d = new Date(Date.UTC(Number(satYmd.slice(0, 4)), Number(satYmd.slice(4, 6)) - 1, Number(satYmd.slice(6, 8)) - 1));
  const prevYmd = `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
  // Leaving at 00:10 on Saturday finds an early-morning ride before 03:00: the fare day is Friday.
  const early = planTransit(net, ORIGIN, town('Footscray'), melbourneTimeOn(satYmd, 10), 'Footscray');
  assert.ok(early.ok, early.ok ? '' : early.error);
  if (early.ok) {
    const r = rides(early.plan);
    assert.ok(r.length >= 1 && r[0].departMin < 180, 'the first ride leaves before 03:00');
    assert.equal(mykiFareDayYmd(satYmd, early.plan), prevYmd, 'touching on before 3am on Saturday uses the Friday myki day');
  }
  // Arriving by 00:40 on Saturday leaves after midnight, so the plan day is Saturday but the
  // first touch-on is still before 03:00 and belongs to Friday.
  const arr = planArriveByTransit(net, ORIGIN, [], town('Footscray'), { ymd: satYmd, minutes: 40 }, 'Footscray', 'your start point', [], { ymd: prevYmd, minutes: 23 * 60 });
  assert.ok(arr.ok, arr.ok ? '' : arr.error);
  if (arr.ok) {
    const base = tripStartYmd(true, { ymd: satYmd, minutes: 40 }, arr.plan, satYmd);
    assert.equal(base, satYmd, 'the plan starts on Saturday');
    const r = rides(arr.plan);
    assert.ok(r.length >= 1 && r[0].departMin < 180, 'the first ride leaves before 03:00');
    assert.equal(mykiFareDayYmd(base, arr.plan), prevYmd, 'the early Saturday touch-on uses the Friday myki day');
  }
});
