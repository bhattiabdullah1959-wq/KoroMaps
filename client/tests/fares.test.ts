import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAP_AFTER_HALF_PRICE, CAP_HALF_PRICE, TICKET_SOURCE, dailyCapAud, fareDay, inFreeTramZone, isPublicHoliday, ticketFor,
  usesWeekendCap,
  type FareDay,
} from '../src/data/fares.ts';
import type { TransitLeg, TransitMode, TransitPlan, TransitRideLeg, TransitStop, TransitWalkLeg } from '../src/data/transit.ts';

const stop = (id: number, name: string, lng: number, lat: number): TransitStop => ({ id, name, lng, lat });

function ride(mode: TransitMode, short: string, board: TransitStop, alight: TransitStop): TransitRideLeg {
  return {
    kind: 'ride', mode, route: { id: 1, short, long: `${short} line`, mode, colour: '' }, board, alight,
    departMin: 9 * 60, arriveMin: 9 * 60 + 20, stops: 4, metres: 6000, towards: 'the end',
  };
}

function walk(): TransitWalkLeg {
  return { kind: 'walk', metres: 300, minutes: 4, fromName: 'Your start', toName: 'Stop', startMin: 9 * 60 - 5, endMin: 9 * 60 };
}

function trip(legs: TransitLeg[], walkOnly = false): TransitPlan {
  const rides = legs.filter((l) => l.kind === 'ride').length;
  return {
    legs, startMin: 9 * 60 - 5, arriveMin: 9 * 60 + 25, totalS: 1800, walkM: 300, rideM: rides ? 6000 : 0, rides,
    dayIndex: 0, dayLabel: 'Weekday, 15 Dec 2026', dateNote: null, coordinates: [[144.96, -37.81], [145.0, -37.82]], walkOnly,
  };
}

const IN_ZONE_A = stop(1, 'Melbourne Central', 144.9631, -37.8100);
const IN_ZONE_B = stop(2, 'Flinders Street', 144.9671, -37.8181);
const OUT_A = stop(3, 'Flinders Street Station', 144.9669, -37.8181);
const OUT_B = stop(4, 'Richmond Station', 145.0001, -37.8199);
const COACH_A = stop(5, 'Southern Cross Coach Terminal', 144.9530, -37.8140);
const COACH_B = stop(6, 'Geelong Station', 144.3550, -38.1460);
const BUS_B = stop(7, 'Melbourne Museum', 144.9710, -37.8030);

test('daily caps follow the 2026 half price period and the 2027 caps', () => {
  assert.deepEqual(fareDay('20261215'), { ymd: '20261215', weekday: 1 }, '15 Dec 2026 is a Tuesday');
  assert.deepEqual(fareDay('20261219'), { ymd: '20261219', weekday: 5 }, '19 Dec 2026 is a Saturday');
  assert.deepEqual(fareDay('20261220'), { ymd: '20261220', weekday: 6 }, '20 Dec 2026 is a Sunday');
  assert.deepEqual(fareDay('20270104'), { ymd: '20270104', weekday: 0 }, '4 Jan 2027 is a Monday');

  assert.equal(dailyCapAud(fareDay('20261215')), CAP_HALF_PRICE.weekday);
  assert.equal(dailyCapAud(fareDay('20261215')), 5.7);
  assert.equal(dailyCapAud(fareDay('20261219')), 4);
  assert.equal(dailyCapAud(fareDay('20261220')), 4);
  assert.equal(dailyCapAud(fareDay('20261231')), 5.7, '31 Dec 2026 is still half price');
  assert.equal(dailyCapAud(fareDay('20270101')), 8, 'New Year\'s Day 2027: public holiday, weekend cap from 2027');
  assert.equal(dailyCapAud(fareDay('20270102')), 8, 'weekend cap from 2027');
  assert.equal(dailyCapAud(fareDay('20270104')), CAP_AFTER_HALF_PRICE.weekday);
  assert.equal(TICKET_SOURCE.url, 'https://transport.vic.gov.au/tickets-and-payments');
});

test('Victorian public holidays use the weekend cap on a weekday', () => {
  // Business Victoria list, checked December 2026.
  for (const ymd of ['20261225', '20261226', '20261228', '20270101', '20270126', '20270308']) {
    assert.ok(isPublicHoliday(ymd), `${ymd} is a public holiday`);
    assert.ok(usesWeekendCap(fareDay(ymd)), `${ymd} uses the weekend cap`);
  }
  assert.ok(!isPublicHoliday('20261224'), 'Christmas Eve 2026 is not a public holiday');
  assert.ok(!isPublicHoliday('20270127'), 'the day after Australia Day is a normal weekday');

  const christmas = ticketFor(trip([ride('train', 'Frankston', OUT_A, OUT_B)]), fareDay('20261225'));
  assert.equal(christmas.capAud, 4, '25 Dec 2026 (half price, weekend cap)');
  assert.ok(christmas.lines[0].includes('$4.00'));
  assert.ok(christmas.lines[0].includes('public holiday'));
  assert.ok(christmas.lines.join(' ').includes('public holiday: the weekend cap applies'));

  const australia = ticketFor(trip([ride('train', 'Frankston', OUT_A, OUT_B)]), fareDay('20270126'));
  assert.equal(australia.capAud, 8, '26 Jan 2027 is after the half price period');
  assert.ok(australia.lines[0].includes('$8.00'));
  assert.ok(!australia.lines.join(' ').includes('Half price'));

  const eve = ticketFor(trip([ride('train', 'Frankston', OUT_A, OUT_B)]), fareDay('20261224'));
  assert.equal(eve.capAud, 5.7, 'Christmas Eve is a normal weekday');
  assert.ok(eve.lines[0].includes('weekday'));
});

test('concession myki pays half the adult cap', () => {
  const plan = trip([ride('train', 'Frankston', OUT_A, OUT_B)]);
  const dec = ticketFor(plan, fareDay('20261215'), { concession: true });
  assert.equal(dec.capAud, 2.85, 'half of $5.70');
  assert.equal(dec.title, 'Concession myki card');
  assert.ok(dec.lines[0].includes('concession myki daily cap: $2.85 (weekday)'));
  assert.ok(dec.lines[0].includes('$5.70'));
  assert.ok(dec.lines[0].includes('$4.00'));
  assert.ok(dec.lines.join(' ').includes('half the adult cap'));

  const weekend = ticketFor(plan, fareDay('20261219'), { concession: true });
  assert.equal(weekend.capAud, 2, 'half of $4.00');

  const jan = ticketFor(plan, fareDay('20270104'), { concession: true });
  assert.equal(jan.capAud, 5.7, 'half of $11.40 from 1 Jan 2027');
  assert.ok(jan.lines[0].includes('$5.70 (weekday)'));
  const janSat = ticketFor(plan, fareDay('20270102'), { concession: true });
  assert.equal(janSat.capAud, 4, 'half of $8.00 on a weekend in 2027');
  assert.ok(janSat.lines[0].includes('$4.00 (weekend)'));

  const holiday = ticketFor(plan, fareDay('20261225'), { concession: true });
  assert.equal(holiday.capAud, 2, 'concession on a public holiday');

  const adult = ticketFor(plan, fareDay('20261215'), { concession: false });
  assert.equal(adult.capAud, 5.7, 'an explicit adult choice keeps the full cap');
  assert.equal(adult.title, 'myki card');
});

test('the Free Tram Zone is the CBD grid and the Docklands edge', () => {
  assert.ok(inFreeTramZone(IN_ZONE_A));
  assert.ok(inFreeTramZone(IN_ZONE_B));
  assert.ok(!inFreeTramZone(OUT_B), 'Richmond is outside the zone');
  assert.ok(!inFreeTramZone({ lat: -37.803, lng: 144.96 }), 'just north of La Trobe Street is outside');
  assert.ok(!inFreeTramZone({ lat: -37.82, lng: 144.96 }), 'south of Flinders Street is outside');
});

test('a walk-only plan needs no ticket', () => {
  const info = ticketFor(trip([walk()], true), fareDay('20261215'));
  assert.equal(info.kind, 'none');
  assert.equal(info.title, 'No ticket needed');
  assert.equal(info.capAud, null);
  assert.deepEqual(info.lines, ['Walking only.']);
});

test('a weekday train trip in December 2026 shows the half price myki cap and the 2027 cap', () => {
  const info = ticketFor(trip([walk(), ride('train', 'Frankston', OUT_A, OUT_B)]), fareDay('20261215'));
  assert.equal(info.kind, 'myki');
  assert.equal(info.title, 'myki card');
  assert.equal(info.capAud, 5.7);
  const text = info.lines.join(' ');
  assert.ok(text.includes('$5.70'));
  assert.ok(text.includes('weekday'));
  assert.ok(text.includes('Half price until 31 Dec 2026'));
  assert.ok(text.includes('$11.40'));
  assert.ok(text.includes('$8.00'));
  assert.ok(text.includes('Touch on before you board'));
  assert.ok(text.includes('Public holidays use the weekend cap'));
});

test('a weekend trip uses the weekend cap and drops the weekday holiday note', () => {
  const sat = ticketFor(trip([ride('train', 'Frankston', OUT_A, OUT_B)]), fareDay('20261219'));
  assert.equal(sat.capAud, 4);
  const text = sat.lines.join(' ');
  assert.ok(text.includes('$4.00'));
  assert.ok(text.includes('weekend'));
  assert.ok(!text.includes('Public holidays'));
});

test('from 1 January 2027 the ticket card shows the new caps without the half price note', () => {
  const day: FareDay = fareDay('20270104');
  const weekday = ticketFor(trip([ride('bus', '250', OUT_A, BUS_B)]), day);
  assert.equal(weekday.capAud, 11.4);
  assert.ok(weekday.lines[0].includes('$11.40'));
  assert.ok(!weekday.lines.join(' ').includes('Half price'));
  const sat = ticketFor(trip([ride('bus', '250', OUT_A, BUS_B)]), fareDay('20270102'));
  assert.equal(sat.capAud, 8);
  assert.ok(sat.lines[0].includes('$8.00'));
});

test('a tram trip that stays in the Free Tram Zone has no fare, and a tram leaving it does', () => {
  const inside = ticketFor(trip([walk(), ride('tram', '19', IN_ZONE_A, IN_ZONE_B)]), fareDay('20261215'));
  assert.equal(inside.kind, 'myki');
  assert.equal(inside.title, 'Free Tram Zone');
  assert.equal(inside.capAud, 0);
  assert.ok(inside.lines[0].includes('Free Tram Zone'));

  const leaving = ticketFor(trip([ride('tram', '70', IN_ZONE_B, OUT_B)]), fareDay('20261215'));
  assert.equal(leaving.title, 'myki card');
  assert.equal(leaving.capAud, 5.7);
  assert.ok(!leaving.lines.join(' ').includes('stays inside the Melbourne Free Tram Zone'));
});

test('a V/Line coach needs a paper ticket, and a mixed trip shows both tickets', () => {
  const coach = ticketFor(trip([ride('coach', 'Geelong', COACH_A, COACH_B)]), fareDay('20261215'));
  assert.equal(coach.kind, 'vline');
  assert.equal(coach.title, 'V/Line coach ticket');
  assert.equal(coach.capAud, null);
  assert.ok(coach.lines[0].includes('paper ticket or eTicket'));
  assert.ok(coach.lines[0].includes('myki is not used on V/Line coaches'));

  const mixed = ticketFor(trip([ride('train', 'Werribee', OUT_A, OUT_B), ride('coach', 'Geelong', COACH_A, COACH_B)]), fareDay('20261215'));
  assert.equal(mixed.kind, 'mixed');
  assert.equal(mixed.capAud, 5.7);
  assert.ok(mixed.title.includes('myki'));
  assert.ok(mixed.title.includes('V/Line'));
  const text = mixed.lines.join(' ');
  assert.ok(text.includes('myki daily cap'));
  assert.ok(text.includes('paper ticket or eTicket'));
});

test('a weekday after the built-in holiday list says the list has ended', () => {
  const plan = trip([ride('train', 'Frankston', OUT_A, OUT_B)]);
  // Monday 14 June 2027 (King's Birthday in Victoria) is after the list ends on 29 Mar 2027.
  const later = ticketFor(plan, fareDay('20270614'));
  assert.ok(
    later.lines.some((l) => l === 'The built-in holiday list ends on 29 Mar 2027. If this day is a Victorian public holiday, the weekend cap applies, not the weekday cap shown here.'),
    later.lines.join(' | '),
  );
  assert.equal(later.capAud, 11.4);
  // Inside the list and on a weekend there is no such line.
  assert.ok(!ticketFor(plan, fareDay('20261215')).lines.some((l) => l.includes('holiday list ends')));
  assert.ok(!ticketFor(plan, fareDay('20270619')).lines.some((l) => l.includes('holiday list ends')));
  // A weekend after the list keeps the weekend cap and needs no warning.
  assert.equal(ticketFor(plan, fareDay('20270619')).capAud, 8);
});
