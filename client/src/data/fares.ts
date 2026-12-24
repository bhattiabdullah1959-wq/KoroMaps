/**
 * Ticket and fare facts for a public transport plan, from Transport Victoria
 * (transport.vic.gov.au/tickets-and-payments), read in December 2026.
 *
 * myki Zone 1+2 daily cap (also the regional myki daily cap) is half price until
 * 31 December 2026: $5.70 on a weekday, $4.00 on a weekend or public holiday.
 * From 1 January 2027 the cap is $11.40 on a weekday and $8.00 on a weekend or
 * public holiday. The app does not carry the public holiday calendar, so a
 * weekday is treated as a weekday and the card says so.
 */
import { melbourneTimeOn, type TransitPlan, type TransitRideLeg, type TransitStop } from './transit.ts';

/** A travel day: local date as YYYYMMDD and 0 Monday … 6 Sunday. */
export type FareDay = { ymd: string; weekday: number };

export const HALF_PRICE_LAST_DAY = '20261231';
export const CAP_HALF_PRICE = { weekday: 5.7, weekend: 4 } as const;
export const CAP_AFTER_HALF_PRICE = { weekday: 11.4, weekend: 8 } as const;

export const TICKET_SOURCE = {
  label: 'Transport Victoria - tickets and payments',
  url: 'https://transport.vic.gov.au/tickets-and-payments',
};

export type TicketKind = 'none' | 'myki' | 'vline' | 'mixed';

export type TicketInfo = {
  kind: TicketKind;
  title: string;
  /** Adult daily cap in dollars when a myki day applies; 0 inside the Free Tram Zone; null otherwise. */
  capAud: number | null;
  lines: string[];
};

/**
 * Melbourne Free Tram Zone: Flinders Street to La Trobe Street, Spring Street to the
 * Docklands edge (Victoria Harbour). The box is kept a little tight so a stop just
 * outside it is never called free.
 */
const FREE_TRAM_ZONE = { minLat: -37.8186, maxLat: -37.8074, minLng: 144.945, maxLng: 144.9736 };

export function isWeekendDay(weekday: number): boolean {
  return weekday === 5 || weekday === 6;
}

/** True on or before 31 Dec 2026, when the half price cap applies. */
export function isHalfPrice(when: FareDay): boolean {
  return /^\d{8}$/.test(when.ymd) && when.ymd <= HALF_PRICE_LAST_DAY;
}

/** Adult myki daily cap in dollars for the day, from the date. */
export function dailyCapAud(when: FareDay): number {
  const caps = isHalfPrice(when) ? CAP_HALF_PRICE : CAP_AFTER_HALF_PRICE;
  return isWeekendDay(when.weekday) ? caps.weekend : caps.weekday;
}

/** The fare day for a YYYYMMDD date. */
export function fareDay(ymd: string): FareDay {
  return { ymd, weekday: melbourneTimeOn(ymd, 0).weekday };
}

/** True when a stop is inside the Melbourne Free Tram Zone. */
export function inFreeTramZone(stop: Pick<TransitStop, 'lat' | 'lng'>): boolean {
  return (
    stop.lat >= FREE_TRAM_ZONE.minLat &&
    stop.lat <= FREE_TRAM_ZONE.maxLat &&
    stop.lng >= FREE_TRAM_ZONE.minLng &&
    stop.lng <= FREE_TRAM_ZONE.maxLng
  );
}

function aud(value: number): string {
  return `$${value.toFixed(2)}`;
}

/** Ticket and cap lines for a plan, worked from its ride legs and the travel day. */
export function ticketFor(plan: TransitPlan, when: FareDay): TicketInfo {
  const rides = plan.legs.filter((l): l is TransitRideLeg => l.kind === 'ride');
  if (plan.walkOnly || rides.length === 0) {
    return { kind: 'none', title: 'No ticket needed', capAud: null, lines: ['Walking only.'] };
  }

  const weekend = isWeekendDay(when.weekday);
  const half = isHalfPrice(when);
  const dayWord = weekend ? 'weekend' : 'weekday';
  const cap = dailyCapAud(when);
  const metro = rides.filter((r) => r.mode !== 'coach');
  const coach = rides.filter((r) => r.mode === 'coach');
  const hasMetro = metro.length > 0;
  const hasCoach = coach.length > 0;

  const coachLine =
    'V/Line coach: buy a paper ticket or eTicket at a staffed station or online before you travel. myki is not used on V/Line coaches.';

  if (hasCoach && !hasMetro) {
    return {
      kind: 'vline',
      title: 'V/Line coach ticket',
      capAud: null,
      lines: [coachLine, 'Seat reservations are booked with the ticket.'],
    };
  }

  const insideZone =
    !hasCoach &&
    metro.every((r) => r.mode === 'tram' && inFreeTramZone(r.board) && inFreeTramZone(r.alight));

  if (insideZone) {
    return {
      kind: 'myki',
      title: 'Free Tram Zone',
      capAud: 0,
      lines: [
        'This tram trip stays inside the Melbourne Free Tram Zone. No fare and no touch on needed.',
        `If you travel outside the zone, touch on with myki: the adult daily cap is ${aud(cap)} (${dayWord}).`,
      ],
    };
  }

  const capLine = half
    ? `myki daily cap: ${aud(cap)} (${dayWord}). Half price until 31 Dec 2026; from 1 Jan 2027 it is ${aud(CAP_AFTER_HALF_PRICE.weekday)} on a weekday and ${aud(CAP_AFTER_HALF_PRICE.weekend)} on a weekend.`
    : `myki daily cap: ${aud(cap)} (${dayWord}).`;
  const lines: string[] = [capLine];

  lines.push('Touch on before you board and touch off after you get off. The one daily cap covers every metropolitan train, tram and bus you take that day.');
  if (!weekend) lines.push('Public holidays use the weekend cap. This app does not read the public holiday calendar, so check before a holiday.');
  lines.push('Concession myki cards cost less. Check if you are eligible before you travel.');
  if (hasCoach) lines.push(coachLine);

  return {
    kind: hasCoach ? 'mixed' : 'myki',
    title: hasCoach ? 'myki card and a V/Line coach ticket' : 'myki card',
    capAud: cap,
    lines,
  };
}
