/**
 * Ticket and fare facts for a public transport plan, from Transport Victoria
 * (transport.vic.gov.au/tickets-and-payments), read in December 2026.
 *
 * myki Zone 1+2 daily cap (also the regional myki daily cap) is half price until
 * 31 December 2026: $5.70 on a weekday, $4.00 on a weekend or public holiday.
 * From 1 January 2027 the cap is $11.40 on a weekday and $8.00 on a weekend or
 * public holiday. The 2026-27 Victorian public holidays are built in
 * (VIC_PUBLIC_HOLIDAYS) and use the weekend cap; a weekday after the list ends
 * (HOLIDAY_CALENDAR_LAST) says so on the card.
 */
import { formatYmd, melbourneTimeOn, type TransitPlan, type TransitRideLeg, type TransitStop } from './transit.ts';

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

/**
 * V/Line trains in the saved timetable carry the V/Line purple colour (PTV GTFS route_type 1;
 * metropolitan lines use their own colours). Transport Victoria, December 2026: myki and
 * contactless are accepted on most V/Line trains, but at Albury, Benalla and Euroa stations
 * a V/Line paper ticket or eTicket is still needed (until early 2027).
 */
export const VLINE_TRAIN_COLOUR = '8f1a95';
export const VLINE_TICKET_ONLY_STOPS: ReadonlySet<string> = new Set(['Albury Station', 'Benalla Station', 'Euroa Station']);

function isVlineTrain(ride: TransitRideLeg): boolean {
  return ride.mode === 'train' && ride.route.colour.toLowerCase() === VLINE_TRAIN_COLOUR;
}

export type TicketOptions = {
  /** Concession myki: half the adult cap. */
  concession?: boolean;
};

/**
 * Victorian public holidays for the timetable window and the Easter after it, from
 * Business Victoria (checked December 2026): Christmas Day 25 Dec 2026, Boxing Day
 * 26 Dec 2026 and its extra day on Mon 28 Dec 2026, New Year's Day 1 Jan 2027,
 * Australia Day 26 Jan 2027, Labour Day 8 Mar 2027, and Easter 26-29 Mar 2027.
 * The weekend cap applies on these days, as it does on a Saturday or Sunday.
 */
/** Last day on the built-in holiday list; later weekdays may be holidays the list does not hold. */
export const HOLIDAY_CALENDAR_LAST = '20270329';

export const VIC_PUBLIC_HOLIDAYS: ReadonlySet<string> = new Set([
  '20261225',
  '20261226',
  '20261228',
  '20270101',
  '20270126',
  '20270308',
  '20270326',
  '20270327',
  '20270328',
  '20270329',
]);

/** True for a Victorian public holiday on the built-in list (YYYYMMDD). */
export function isPublicHoliday(ymd: string): boolean {
  return VIC_PUBLIC_HOLIDAYS.has(ymd);
}

/**
 * Public holidays in the Australian Capital Territory inside the ACT timetable window
 * (31 Jul 2026 to 29 Jul 2027), from the ACT Government holiday list: the same national
 * days as Victoria, Easter 26-29 Mar 2027, Anzac Day, Reconciliation Day on Mon 31 May
 * 2027 and the King's Birthday on Mon 14 Jun 2027. Used for the timetable day choice
 * only; it does not change the Victorian fare caps.
 */
export const ACT_PUBLIC_HOLIDAYS: ReadonlySet<string> = new Set([
  '20261225',
  '20261226',
  '20261228',
  '20270101',
  '20270126',
  '20270308',
  '20270326',
  '20270327',
  '20270328',
  '20270329',
  '20270425',
  '20270531',
  '20270614',
]);

/**
 * State-wide public holidays in Tasmania inside the Tasmania timetable window
 * (Dec 2026 to Apr 2027 and the wider 2027 list), from WorkSafe Tasmania and the
 * Transport Services public holiday timetable page: Christmas Day, the Boxing Day
 * holiday on Mon 28 Dec 2026, New Year's Day, Australia Day, Eight Hours Day, Good
 * Friday, Easter Monday, Anzac Day (Sun 25 Apr 2027) and the King's Birthday. Regional
 * days (Royal Hobart Regatta, the cup days, show days) are not in this list. Used for
 * the timetable day choice only.
 */
export const TAS_PUBLIC_HOLIDAYS: ReadonlySet<string> = new Set([
  '20261225',
  '20261228',
  '20270101',
  '20270126',
  '20270308',
  '20270326',
  '20270329',
  '20270425',
  '20270614',
]);

/**
 * Northern Territory public holidays inside the 2026-27 bus timetable window, from
 * nt.gov.au/nt-public-holidays: Christmas Day, Boxing Day, the additional Christmas
 * holiday on Mon 28 Dec 2026, New Year's Day, Australia Day, Good Friday, Easter
 * Saturday, Easter Monday, Anzac Day (moved to Mon 26 Apr 2027), May Day, the King's
 * Birthday and Picnic Day. Regional show days are not in this list. Used for the
 * timetable day choice only.
 */
export const NT_PUBLIC_HOLIDAYS: ReadonlySet<string> = new Set([
  '20261225',
  '20261226',
  '20261228',
  '20270101',
  '20270126',
  '20270326',
  '20270327',
  '20270329',
  '20270426',
  '20270503',
  '20270614',
  '20270802',
]);

/**
 * South Australia public holidays inside the Adelaide Metro timetable window (24 Dec 2026
 * to 9 Apr 2027) and the wider 2027 list, from WE ARE.SA and SafeWork SA: Christmas Day,
 * Proclamation Day, the additional Proclamation Day holiday on Mon 28 Dec 2026, New
 * Year's Day, Australia Day, Adelaide Cup Day, Good Friday, Easter Saturday, Easter
 * Monday, Anzac Day (Sun 25 Apr 2027) and the King's Birthday. Used for the timetable day
 * choice only.
 */
export const SA_PUBLIC_HOLIDAYS: ReadonlySet<string> = new Set([
  '20261225',
  '20261226',
  '20261228',
  '20270101',
  '20270126',
  '20270308',
  '20270326',
  '20270327',
  '20270329',
  '20270425',
  '20270614',
]);

/**
 * Western Australia public holidays inside the Transperth timetable window (21 Dec 2026
 * to 21 Mar 2027) and the wider 2027 list, from wa.gov.au: Christmas Day, Boxing Day,
 * the additional Boxing Day holiday on Mon 28 Dec 2026, New Year's Day, Australia Day,
 * Labour Day, Good Friday, Easter Monday, Anzac Day (Sun 25 Apr 2027) with its additional
 * day on Mon 26 Apr, and Western Australia Day. Used for the timetable day choice only.
 */
export const WA_PUBLIC_HOLIDAYS: ReadonlySet<string> = new Set([
  '20261225',
  '20261226',
  '20261228',
  '20270101',
  '20270126',
  '20270301',
  '20270326',
  '20270329',
  '20270425',
  '20270426',
  '20270607',
]);

/**
 * Queensland public holidays inside the Translink timetable window (27 Dec 2026 to 25 Feb
 * 2027) and the wider 2027 list, from qld.gov.au: Christmas Day, Boxing Day, the additional
 * Boxing Day holiday on Mon 28 Dec 2026, New Year's Day, Australia Day, Good Friday, the
 * day after Good Friday, Easter Monday, Anzac Day (moved to Mon 26 Apr 2027), Labour Day
 * and the King's Birthday. The Royal Queensland Show day (Brisbane area only) and other
 * regional show days are not in this list. Used for the timetable day choice only.
 */
export const QLD_PUBLIC_HOLIDAYS: ReadonlySet<string> = new Set([
  '20261225',
  '20261226',
  '20261228',
  '20270101',
  '20270126',
  '20270326',
  '20270327',
  '20270329',
  '20270426',
  '20270503',
  '20271004',
]);

/**
 * New South Wales public holidays inside the 28 Dec 2026 to 28 Mar 2027 NSW timetable
 * window and the wider 2027 list, from nsw.gov.au: Christmas Day, Boxing Day and the
 * additional Boxing Day holiday on Mon 28 Dec 2026, New Year's Day, Australia Day, Good
 * Friday, Easter Saturday, Easter Sunday, Easter Monday, Anzac Day (Sun 25 Apr 2027)
 * with its additional day on Mon 26 Apr, the King's Birthday, Labour Day, and Christmas
 * Day, Boxing Day and their two additional days. The Bank Holiday (banks only) is not a
 * declared public holiday. Used for the timetable day choice only.
 */
export const NSW_PUBLIC_HOLIDAYS: ReadonlySet<string> = new Set([
  '20261225',
  '20261226',
  '20261228',
  '20270101',
  '20270126',
  '20270326',
  '20270327',
  '20270328',
  '20270329',
  '20270425',
  '20270426',
  '20270614',
  '20271004',
  '20271225',
  '20271226',
  '20271227',
  '20271228',
]);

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

/** True when the weekend cap applies: a Saturday, a Sunday or a public holiday. */
export function usesWeekendCap(when: FareDay): boolean {
  return isWeekendDay(when.weekday) || isPublicHoliday(when.ymd);
}

/** Adult myki daily cap in dollars for the day, from the date. */
export function dailyCapAud(when: FareDay): number {
  const caps = isHalfPrice(when) ? CAP_HALF_PRICE : CAP_AFTER_HALF_PRICE;
  return usesWeekendCap(when) ? caps.weekend : caps.weekday;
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
export function ticketFor(plan: TransitPlan, when: FareDay, options: TicketOptions = {}): TicketInfo {
  const rides = plan.legs.filter((l): l is TransitRideLeg => l.kind === 'ride');
  if (plan.walkOnly || rides.length === 0) {
    return { kind: 'none', title: 'No ticket needed', capAud: null, lines: ['Walking only.'] };
  }

  const concession = options.concession === true;
  // A new myki day starts at 3am, so a first ride before 3am is in the day before.
  const firstClock = ((rides[0].departMin % 1440) + 1440) % 1440;
  const earlyTouchLine = firstClock < 3 * 60 ? 'A new myki day starts at 3am, so a touch-on before 3am is charged to the day before.' : null;
  const weekend = usesWeekendCap(when);
  const holiday = isPublicHoliday(when.ymd);
  const half = isHalfPrice(when);
  const dayWord = isWeekendDay(when.weekday) ? 'weekend' : holiday ? 'public holiday' : 'weekday';
  const adultCap = dailyCapAud(when);
  const cap = concession ? Math.round(adultCap * 50) / 100 : adultCap;
  const capName = concession ? 'concession myki daily cap' : 'myki daily cap';
  const coach = rides.filter((r) => r.mode === 'coach');
  const coachLine =
    'V/Line coach: buy a paper ticket or eTicket at a staffed station or online before you travel. myki is not used on V/Line coaches.';
  const ticketOnlyTrain = rides.filter(
    (r) => isVlineTrain(r) && (VLINE_TICKET_ONLY_STOPS.has(r.board.name) || VLINE_TICKET_ONLY_STOPS.has(r.alight.name)),
  );
  const tapTrain = rides.filter((r) => isVlineTrain(r) && !ticketOnlyTrain.includes(r));
  const trainTicketLine =
    'V/Line train: myki and contactless are not accepted at Albury, Benalla or Euroa yet. Buy a paper ticket or eTicket at a staffed station or online before you travel.';
  const tapTrainLine =
    'This trip includes a V/Line train. You can tap on and off with myki or contactless, or use a V/Line paper ticket or eTicket. The same daily cap applies. A seat reservation needs a V/Line ticket.';
  const metro = rides.filter((r) => r.mode !== 'coach' && !ticketOnlyTrain.includes(r));
  const hasMetro = metro.length > 0;
  const hasCoach = coach.length > 0;

  if (hasCoach && !hasMetro && ticketOnlyTrain.length === 0) {
    return {
      kind: 'vline',
      title: 'V/Line coach ticket',
      capAud: null,
      lines: [coachLine, 'Seat reservations are booked with the ticket.'],
    };
  }

  if (!hasMetro && (ticketOnlyTrain.length > 0 || hasCoach)) {
    const lines: string[] = [];
    if (ticketOnlyTrain.length > 0) {
      lines.push(trainTicketLine, 'V/Line fares are capped at the same price as a metropolitan daily fare.');
    }
    if (hasCoach) lines.push(coachLine, 'Seat reservations are booked with the ticket.');
    const title =
      ticketOnlyTrain.length > 0 && hasCoach
        ? 'V/Line train and coach tickets'
        : ticketOnlyTrain.length > 0
          ? 'V/Line train ticket'
          : 'V/Line coach ticket';
    return { kind: 'vline', title, capAud: null, lines };
  }

  const listEndLine = `The built-in holiday list ends on ${formatYmd(HOLIDAY_CALENDAR_LAST)}. If this day is a Victorian public holiday, the weekend cap applies, not the weekday cap shown here.`;
  const insideZone =
    !hasCoach &&
    metro.every((r) => r.mode === 'tram' && inFreeTramZone(r.board) && inFreeTramZone(r.alight));

  if (insideZone) {
    const lines = [
      'This tram trip stays inside the Melbourne Free Tram Zone. No fare and no touch on needed.',
      `If you travel outside the zone, touch on with myki: the ${concession ? 'concession' : 'adult'} daily cap is ${aud(cap)} (${dayWord}).`,
    ];
    if (earlyTouchLine) lines.push(earlyTouchLine);
    if (!weekend && when.ymd > HOLIDAY_CALENDAR_LAST) lines.push(listEndLine);
    return { kind: 'myki', title: 'Free Tram Zone', capAud: 0, lines };
  }

  const share = concession ? 0.5 : 1;
  const capLine = half
    ? `${capName}: ${aud(cap)} (${dayWord}). Half price until 31 Dec 2026; from 1 Jan 2027 it is ${aud(CAP_AFTER_HALF_PRICE.weekday * share)} on a weekday and ${aud(CAP_AFTER_HALF_PRICE.weekend * share)} on a weekend.`
    : `${capName}: ${aud(cap)} (${dayWord}).`;
  const lines: string[] = [capLine];
  if (earlyTouchLine) lines.push(earlyTouchLine);

  lines.push('Touch on before you board and touch off after you get off. The one daily cap covers every metropolitan train, tram and bus you take that day.');
  if (tapTrain.length > 0) lines.push(tapTrainLine);
  if (holiday) lines.push('A Victorian public holiday: the weekend cap applies all day.');
  else if (!weekend) {
    lines.push('Public holidays use the weekend cap (Victorian public holidays are built in).');
    if (when.ymd > HOLIDAY_CALENDAR_LAST) lines.push(listEndLine);
  }
  lines.push(
    concession
      ? 'Concession myki: half the adult cap. Check that you are eligible (for example a Health Care Card or a student card) before you travel.'
      : 'Concession myki cards cost half the adult cap. Switch to Concession on this card if you are eligible.',
  );
  if (hasCoach) lines.push(coachLine);
  if (ticketOnlyTrain.length > 0) lines.push(trainTicketLine);

  const mykiTitle = concession ? 'Concession myki card' : 'myki card';
  const extra =
    hasCoach && ticketOnlyTrain.length > 0
      ? ' and V/Line coach and train tickets'
      : hasCoach
        ? ' and a V/Line coach ticket'
        : ticketOnlyTrain.length > 0
          ? ' and a V/Line train ticket'
          : '';
  return {
    kind: hasCoach || ticketOnlyTrain.length > 0 ? 'mixed' : 'myki',
    title: `${mykiTitle}${extra}`,
    capAud: cap,
    lines,
  };
}
