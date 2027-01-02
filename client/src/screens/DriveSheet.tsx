import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { CLASS_LABEL, TRAIL_KIND_LABEL, placeKindLabel, type Destination } from '../data/streets';
import { carFigureNote, carTitle, effectiveL100, fuelLabel, fuelRequirement, loadLabel, FUEL_NAMES, type Car, type FuelPlan } from '../data/fuel';
import { formatAud, formatCents, formatDistance, formatDuration, formatSpeedLimits } from '../data/geo';
import type { RouteResult } from '../data/network';
import type { TrackWarning } from '../data/tracks4wd';
import { hazardRouteLine, type HazardOnRoute } from '../data/hazards';
import { climbPerKm, type RouteElevation } from '../data/elevation';
import type { StopType } from '../data/group';
import { activityProfile, type Activity } from '../data/activity';
import { formatClock, formatYmd, formatYmdWeekday, melbourneTime, mykiFareDayYmd, TRANSIT_MODE_LABEL, tripStartYmd, type LeaveAt, type TransitPlan, type TransitRideLeg } from '../data/transit';
import { fareDay, ticketFor, TICKET_SOURCE } from '../data/fares';
import type { LiveUpdate } from '../data/ptlive';
import { loadConcession, saveConcession } from '../data/ptMode';
import { activeRegion, placeStateLabel } from '../data/region';
import { AlertIcon, CarIcon, ChevronIcon, CloseIcon, DestPinIcon, LocateIcon, PlusIcon, StopGlyph, TransitIcon, UsersIcon, WalkIcon } from '../components/icons';
import { ActivityRow, LeavePicker } from '../components/TravelControls';

/** "14:20" for a planned arrival time in ms, on the device's clock. */
function arrivalClock(ms: number): string {
  const d = new Date(ms);
  return formatClock(d.getHours() * 60 + d.getMinutes());
}

/** What the live PTV check has for the plan on screen. */
export type LiveCheck = {
  status: 'idle' | 'checking' | 'live' | 'not-configured' | 'unavailable' | 'offline';
  /** One entry per ride leg that was matched in the live departures. */
  updates: LiveUpdate[];
  message?: string;
  source?: string;
};

type Props = {
  destination: Destination;
  route: RouteResult;
  /** How you travel: car, mountain bike, road bike, walk or public transport. */
  activity: Activity;
  onChangeActivity: (activity: Activity) => void;
  /** Itinerary for public transport (legs, times, saved-timetable notes). */
  transit?: TransitPlan | null;
  /** Public transport mode: the sheet is a public transport planner (steps, ticket, live status). */
  ptMode?: boolean;
  /** Live PTV check for the plan on screen. */
  live?: LiveCheck;
  onTogglePtMode?: (on: boolean) => void;
  /** Chosen departure date and time for public transport; null means leave now. */
  leaveAt: LeaveAt | null;
  onChangeLeaveAt: (next: LeaveAt | null, focusLabel?: string) => void;
  /** True when the chosen time is the latest arrival ("Arrive by"), not the departure. */
  arriveBy?: boolean;
  onChangeArriveBy?: (next: boolean) => void;
  /** Control in the public transport picker to focus after a replan; consumed on mount. */
  pickerReturnRef?: React.RefObject<string | null>;
  /** How far the plan body was scrolled before a sheet opened from the plan; cleared once used. */
  planScroll?: React.RefObject<{ id: string; top: number } | null>;
  avoidBack: boolean;
  onToggleBack: () => void;
  /** "Prefer main roads": keeps the car on motorways and main roads over local streets. */
  preferMain: boolean;
  onToggleMain: () => void;
  car: Car | null;
  fuelPlan: FuelPlan | null;
  fuelFailed: boolean;
  priceNote: string | null;
  invited: boolean;
  offline: boolean;
  stopsAccepted: boolean;
  rootRef?: React.RefObject<HTMLElement | null>;
  /** Stops the group accepted, already placed along the route. */
  groupStops?: { id: string; type: StopType; label: string; byName: string; alongM: number }[];
  groupCount?: number;
  /** The room is at its member limit, so this tab is not in it yet. */
  groupFull?: boolean;
  /** Ordered intermediate stops. */
  stops?: Destination[];
  onAddStop?: () => void;
  onRemoveStop?: (index: number) => void;
  maxStops?: number;
  onOpenGroup?: () => void;
  onOpenGarage: () => void;
  /** Opens the Safety sheet (SOS and field guide) from the plan footer. */
  onOpenSafety: () => void;
  onInvite: () => void;
  onShowStops: () => void;
  /** Starts live guidance. On short screens Start sits in this sheet's head instead of floating. */
  onStart?: () => void;
  onClose: () => void;
  /** Goes back to the search results this plan came from. The plan stays as it is. */
  onBackToResults?: (() => void) | null;
  /** Warnings when the route uses rough 4WD tracks (car only). */
  trackWarnings?: TrackWarning[];
  /** Driver road reports ("Road closed" / "Hazard") that lie on this route, nearest first. */
  hazards?: HazardOnRoute[];
  /** Climb, descent and steepness of the route from the elevation grid. */
  elevation?: RouteElevation | null;
  /** Where the route starts: "My location", "Melbourne CBD" or the chosen place name. */
  startName: string;
  /** True when the route starts at the device position. */
  startIsMyLocation: boolean;
  /** True when the browser knows the device position, so My location can be chosen. */
  hasMyLocation: boolean;
  /** True when no place was chosen: the start is My location, or Melbourne CBD without location. */
  startIsDefault: boolean;
  /** Opens the search box to pick a different start point. */
  onPickStart: () => void;
  /** Puts the start back to My location (or Melbourne CBD when location is unknown). */
  onUseMyLocation: () => void;
  /** Makes this destination the start and asks for a new destination. */
  onStartFromHere: () => void;
};

function kindLine(d: Destination): string {
  if (d.kind === 'trail') return `${TRAIL_KIND_LABEL[d.klass] ?? 'Trail'}, ${placeStateLabel(d.lng, d.lat)}`;
  if (d.kind === 'town') return `${placeKindLabel(d.klass)}, ${placeStateLabel(d.lng, d.lat)}`;
  if (d.kind === 'address') return `Address, ${d.klass}`;
  if (d.kind === 'poi') return d.klass;
  if (d.kind === 'pin') return d.klass;
  return `${CLASS_LABEL[d.klass] ?? 'Road'}, Melbourne`;
}

/** Ordered stops on the route. They stay in the order added; nothing reorders them. */
export function RouteStops({
  stops, onAddStop, onRemoveStop, maxStops,
}: {
  stops: Destination[];
  onAddStop: () => void;
  onRemoveStop: (index: number) => void;
  maxStops: number;
}) {
  const full = stops.length >= maxStops;
  return (
    <div className="route-stops" aria-label="Stops in order">
      <div className="route-stops__head">
        <span className="t-micro faint">
          Stops in order{stops.length > 0 ? ` (${stops.length})` : ''}
        </span>
        <button className="btn btn--ghost btn--sm route-stops__add" type="button" onClick={onAddStop} disabled={full}>
          <PlusIcon size={16} /> Add stop
        </button>
      </div>
      {stops.length > 0 ? (
        <ol className="route-stops__list">
          {stops.map((stop, i) => (
            <li key={`${stop.id}-${i}`} className="route-stop">
              <span className="route-stop__num" aria-hidden="true">{i + 1}</span>
              <span className="route-stop__name">{stop.name}</span>
              <button
                className="route-stop__remove"
                type="button"
                aria-label={`Remove stop ${stop.name}`}
                onClick={() => onRemoveStop(i)}
              >
                <CloseIcon size={16} />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="t-caption route-stops__hint">Stops stay in the order you add them.</p>
      )}
      {full && <p className="t-caption">This route has the most stops it can hold ({maxStops}).</p>}
    </div>
  );
}

/** "Train Geelong towards Waurn Ponds", "Tram 96 towards St Kilda Beach" or "Train Fremantle Line". */
function rideTitle(leg: TransitRideLeg): string {
  const mode = TRANSIT_MODE_LABEL[leg.mode];
  const short = leg.route.short.trim();
  // Some feeds give trains and named buses only a long name (Perth's "Fremantle Line" and
  // "Blue CAT"), so fall back to it rather than showing the mode alone.
  const line = short && short.toLowerCase() !== leg.mode ? short : leg.route.long.trim();
  const towards = leg.towards && leg.towards !== leg.alight.name && !line.toLowerCase().includes(leg.towards.toLowerCase())
    ? leg.towards
    : '';
  return `${mode} ${line}${towards ? ` towards ${towards}` : ''}`.replace(/\s+/g, ' ').trim();
}

const RIDE_CHIP_LABEL: Record<TransitRideLeg['mode'], string> = { train: 'Train', tram: 'Tram', bus: 'Bus', coach: 'Coach' };

/** White or black ink on a GTFS route colour, whichever gives the stronger contrast. */
function routeInk(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return '';
  const n = parseInt(m[1], 16);
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  // White ink, or black ink, on the route colour: take the stronger. A fixed
  // luminance limit gave white text on mid-tone line colours such as the pink
  // Werribee line (2.6:1) and the orange bus routes (2.5:1). The near-black
  // #14212E ink (luminance 0.014) still failed on mid-tone colours such as
  // Transperth green #009645 (4.23:1); black gives 5.45:1.
  const onWhite = 1.05 / (lum + 0.05);
  const onBlack = (lum + 0.05) / 0.05;
  return onBlack > onWhite ? '#000000' : '#FFFFFF';
}

/** Plain words for what the live feed says about one ride. */
export function liveText(u: LiveUpdate): string {
  const mins = u.delayMin == null ? 0 : Math.abs(u.delayMin);
  switch (u.status) {
    case 'on-time':
      return u.estimated ? `Live: on time, ${u.estimated}` : 'Live: on time';
    case 'late':
      return `Live: ${mins} min late${u.estimated ? `, now ${u.estimated}` : ''}`;
    case 'early':
      return `Live: ${mins} min early${u.estimated ? `, now ${u.estimated}` : ''}`;
    case 'cancelled':
      return 'Cancelled in the live feed';
    case 'scheduled':
      return 'Timetable time only: no live estimate yet';
    default:
      return 'Not in the live feed: check at the stop';
  }
}

/** Live PTV updates keyed by the plan.legs index of the ride they belong to (live check only). */
function liveUpdatesByLeg(live?: LiveCheck): Map<number, LiveUpdate> {
  const updates = new Map<number, LiveUpdate>();
  if (live?.status === 'live') for (const u of live.updates) updates.set(u.legIndex, u);
  return updates;
}

/** Cancelled and late notices for the rides of a plan, from the live PTV check. */
function LiveRideAlerts({ plan, updates }: { plan: TransitPlan; updates: Map<number, LiveUpdate> }) {
  const rides = plan.legs.map((leg, i) => ({ leg, i })).filter((x): x is { leg: TransitRideLeg; i: number } => x.leg.kind === 'ride');
  const cancelled = rides.filter((r) => updates.get(r.i)?.status === 'cancelled');
  const late = rides.filter((r) => updates.get(r.i)?.status === 'late');
  return (
    <>
      {cancelled.length > 0 && (
        <p className="pt-alert pt-alert--stop" role="status">
          <AlertIcon className="notice__icon" />
          <span>
            {cancelled.map((r) => rideTitle(r.leg)).join(', ')} {cancelled.length === 1 ? 'is' : 'are'} cancelled in the live
            feed. Choose another departure time or check with the operator before you go.
          </span>
        </p>
      )}
      {late.length > 0 && (
        <p className="pt-alert pt-alert--note" role="status">
          <AlertIcon className="notice__icon" />
          <span>A ride on this plan is running late. The live time is shown on that step.</span>
        </p>
      )}
    </>
  );
}

/**
 * The public transport planner: every step from the door to the stop, each ride with
 * its line, times and live status, then the ticket. A timetable time is never shown
 * as live: a step only says "Live" when the PTV check matched it.
 */
function PtPlan({ plan, live, leaveAt, arriveBy = false }: { plan: TransitPlan; live?: LiveCheck; leaveAt: LeaveAt | null; arriveBy?: boolean }) {
  const [concession, setConcession] = useState<boolean>(() => loadConcession());
  const chooseConcession = (on: boolean) => {
    saveConcession(on);
    setConcession(on);
  };
  const status = live?.status ?? 'idle';
  const isLive = status === 'live';
  const updates = liveUpdatesByLeg(live);
  const todayYmd = melbourneTime().ymd;
  // The plan's calendar start day: an "Arrive by" trip that arrives after midnight left the
  // day before. The myki fare day then follows the first touch-on: a new myki day starts at
  // 3am, so a first ride between midnight and 3am belongs to the day before.
  const planYmd = tripStartYmd(arriveBy, leaveAt, plan, todayYmd);
  const dayYmd = mykiFareDayYmd(planYmd, plan);
  const ticket = ticketFor(plan, fareDay(dayYmd), { concession });
  // The cap follows the travel day, so say which day it is for when it is not today.
  const capText = (aud: number) => (dayYmd === todayYmd ? `Up to $${aud.toFixed(2)} today` : `Up to $${aud.toFixed(2)} on ${formatYmd(dayYmd)}`);

  const statusLine =
    status === 'checking' ? (
      <p className="pt-pill" role="status"><span className="spinner" aria-hidden="true" /> Checking live PTV departures…</p>
    ) : status === 'live' ? (
      <>
        <p className="pt-pill pt-pill--live"><span className="pt-pill__dot" aria-hidden="true" /> Live times from PTV</p>
        <p className="t-caption">
          Live estimates and delays come from the PTV Timetable API for stops near your start. A step with no live match
          shows the saved timetable time.
        </p>
      </>
    ) : status === 'not-configured' ? (
      <>
        <p className="pt-pill pt-pill--info">Saved timetable</p>
        <p className="t-caption">{live?.message ?? 'Live times are not connected on this server.'}</p>
      </>
    ) : status === 'offline' ? (
      <>
        <p className="pt-pill pt-pill--info">Offline: saved timetable</p>
        <p className="t-caption">Live delays were not checked. Times are from the saved timetable on this device.</p>
      </>
    ) : status === 'unavailable' ? (
      <>
        <p className="pt-pill pt-pill--info">Saved timetable</p>
        <p className="t-caption">{live?.message ?? 'Live times could not be checked.'}</p>
      </>
    ) : null;

  return (
    <div className="pt-plan">
      {!plan.walkOnly && statusLine}
      {plan.dateNote && !plan.walkOnly && <p className="pt-alert pt-alert--note" role="status">{plan.dateNote}</p>}
      <LiveRideAlerts plan={plan} updates={updates} />
      <ol className="pt-timeline" aria-label="Public transport steps">
        {plan.legs.map((leg, i) =>
          leg.kind === 'walk' ? (
            <li key={`walk-${i}`} className="pt-leg pt-leg--walk">
              <span className="pt-leg__rail" aria-hidden="true"><span className="pt-leg__dot pt-leg__dot--walk" /></span>
              <div className="pt-leg__main">
                <span className="pt-leg__title">
                  <WalkIcon size={16} />{' '}
                  {leg.fromName === leg.toName ? `Change at ${leg.toName}` : `Walk ${formatDistance(leg.metres)} to ${leg.toName}`}
                </span>
                <span className="pt-leg__sub">
                  {leg.fromName === leg.toName
                    ? `At ${formatClock(leg.startMin)} · about ${Math.max(1, Math.round(leg.minutes))} min`
                    : `${formatClock(leg.startMin)}–${formatClock(leg.endMin)} · about ${Math.max(1, Math.round(leg.minutes))} min`}
                </span>
              </div>
            </li>
          ) : (
            (() => {
              const u = updates.get(i);
              const lv = isLive ? u?.status : undefined;
              const ink = routeInk(leg.route.colour);
              const colour = ink ? `#${leg.route.colour.replace(/^#/, '')}` : '';
              const depClock = u?.estimated && (lv === 'late' || lv === 'on-time' || lv === 'early') ? u.estimated : formatClock(leg.departMin);
              const short =
                leg.route.short && leg.route.short.toLowerCase() !== leg.mode ? leg.route.short : RIDE_CHIP_LABEL[leg.mode];
              return (
                <li key={`ride-${i}`} className={`pt-leg pt-leg--ride${lv === 'cancelled' ? ' pt-leg--cancelled' : ''}`}>
                  <span className="pt-leg__rail" aria-hidden="true">
                    <span className="pt-leg__dot" style={colour ? { background: colour } : undefined} />
                  </span>
                  <div className="pt-leg__main">
                    <div className="pt-leg__head">
                      <span className={`pt-chip pt-chip--${leg.mode}`} style={colour ? { background: colour, color: ink } : undefined}>
                        {short}
                      </span>
                      <span className="pt-leg__title">{rideTitle(leg)}</span>
                    </div>
                    <span className="pt-leg__times">
                      <b>{depClock}</b> {leg.board.name} <span aria-hidden="true">→</span> <b>{formatClock(leg.arriveMin)}</b> {leg.alight.name}
                    </span>
                    <span className="pt-leg__sub">
                      {leg.stops} {leg.stops === 1 ? 'stop' : 'stops'} · {Math.max(1, Math.round(leg.arriveMin - leg.departMin))} min ·{' '}
                      {formatDistance(leg.metres)}
                    </span>
                    {lv && u && <span className={`pt-live pt-live--${lv}`}>{liveText(u)}</span>}
                  </div>
                </li>
              );
            })()
          ),
        )}
      </ol>
      {activeRegion.id !== 'vic' ? (activeRegion.faresNote && (
        <section className="pt-ticket" aria-label="Ticket">
          <div className="pt-ticket__top">
            <span className="t-micro faint">Ticket</span>
          </div>
          <div className="pt-ticket__head">
            <span className="pt-ticket__title">{activeRegion.faresNote.title}</span>
          </div>
          <ul className="pt-ticket__lines">
            <li>{activeRegion.faresNote.text}</li>
          </ul>
          <a className="pt-ticket__src" href={activeRegion.faresNote.url} target="_blank" rel="noreferrer">
            Fares: {activeRegion.faresNote.label}
          </a>
        </section>
      )) : (
      <section className="pt-ticket" aria-label="Ticket">
        <div className="pt-ticket__top">
          <span className="t-micro faint">Ticket</span>
          {ticket.kind !== 'none' && (
            <div className="seg seg--sm" role="group" aria-label="Ticket type">
              <button
                type="button"
                className="seg__btn"
                aria-pressed={!concession}
                onClick={() => chooseConcession(false)}
              >
                Adult
              </button>
              <button
                type="button"
                className="seg__btn"
                aria-pressed={concession}
                onClick={() => chooseConcession(true)}
              >
                Concession
              </button>
            </div>
          )}
        </div>
        <div className="pt-ticket__head">
          <span className="pt-ticket__title">{ticket.title}</span>
          {ticket.capAud != null && (
            <span className="pt-ticket__cap">{ticket.capAud === 0 ? 'Free' : capText(ticket.capAud)}</span>
          )}
        </div>
        <ul className="pt-ticket__lines">
          {ticket.lines.map((line, i) => <li key={i}>{line}</li>)}
        </ul>
        <a className="pt-ticket__src" href={TICKET_SOURCE.url} target="_blank" rel="noreferrer">
          Fares: {TICKET_SOURCE.label}
        </a>
      </section>
      )}
      {!plan.walkOnly && (
        <p className="t-caption">
          Timetable: {activeRegion.transitCredit}.
          {isLive ? ' Live times: PTV Timetable API.' : ''}
        </p>
      )}
    </div>
  );
}

/** A quiet row above the plan body: goes back to the search results the plan came from. */
export function BackToResultsBar({ onBack }: { onBack: () => void }) {
  return (
    <div className="sheet__backbar">
      <button
        className="sheet__back"
        type="button"
        onClick={onBack}
        title="Back to the search results. The plan stays as it is."
      >
        <ChevronIcon dir="left" size={18} />
        <span>Back to results</span>
      </button>
    </div>
  );
}

export function DriveSheet({
  destination, route, activity, onChangeActivity, transit, ptMode = false, live, onTogglePtMode, leaveAt, onChangeLeaveAt, pickerReturnRef, planScroll, arriveBy = false, onChangeArriveBy, avoidBack, onToggleBack, preferMain, onToggleMain, car, fuelPlan,
  fuelFailed, priceNote, invited, offline, stopsAccepted, rootRef, groupStops, groupCount, groupFull, stops = [], onAddStop, onRemoveStop, maxStops = 20,
  onOpenGroup, onOpenGarage, onOpenSafety, onInvite, onShowStops, onStart, onClose, onBackToResults = null, trackWarnings = [], hazards = [], elevation = null,
  startName, startIsMyLocation, hasMyLocation, startIsDefault, onPickStart, onUseMyLocation, onStartFromHere,
}: Props) {
  const profile = activityProfile(activity);
  const isCar = profile.id === 'car';
  const isPt = profile.id === 'pt';
  const plan = isPt ? transit ?? null : null;
  // Live PTV updates for the rides shown in the short plan (the planner has its own copy).
  const liveUpdates = liveUpdatesByLeg(live);
  const liveOn = live?.status === 'live';
  // The plan caption says when the trip leaves; with "Arrive by" it also names the target
  // and the day it leaves when the trip starts the day before that target.
  const arriveStartYmd = arriveBy && leaveAt && plan ? tripStartYmd(true, leaveAt, plan, leaveAt.ymd) : null;
  const ptLead = !plan || plan.walkOnly
    ? ''
    : arriveBy && leaveAt
      ? `Arrives by ${formatClock(leaveAt.minutes)} on ${formatYmdWeekday(leaveAt.ymd)}. Leaves at ${formatClock(plan.startMin)}` +
        (arriveStartYmd && arriveStartYmd !== leaveAt.ymd ? ` on ${formatYmdWeekday(arriveStartYmd)}` : '')
      : leaveAt
        ? `Leaves at ${formatClock(plan.startMin)} on ${formatYmdWeekday(leaveAt.ymd)}`
        : `Leaves now at ${formatClock(plan.startMin)}`;
  const fuelName = car ? fuelLabel(car.fuel) : '';
  const buyTotal = fuelPlan ? fuelPlan.stops.reduce((sum, s) => sum + s.costAud, 0) : 0;
  const stopPlanReady = Boolean(fuelPlan && fuelPlan.needsStop && !fuelPlan.failure && fuelPlan.stops.length > 0);
  const needsPrimaryStop = Boolean(car && stopPlanReady && !stopsAccepted);
  const closeRef = useRef<HTMLButtonElement>(null);
  const stopsRef = useRef<HTMLOListElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Back from a sheet opened from the plan (Garage, Safety, Invite, Group): put the plan
    // body back where the driver left it instead of the top.
    const back = planScroll?.current ?? null;
    if (planScroll) planScroll.current = null;
    if (back && back.id === destination.id && bodyRef.current) bodyRef.current.scrollTop = back.top;
    // A change in the public transport picker plans the trip again, so the sheet is
    // rebuilt. On a phone the picker sits far below the top of the sheet body: put it
    // back in view and focus the control that was used, not the top of the plan.
    const focusLabel = pickerReturnRef?.current ?? null;
    if (focusLabel !== null) {
      if (pickerReturnRef) pickerReturnRef.current = null;
      const body = bodyRef.current;
      const picker = body?.querySelector<HTMLElement>('.leave-picker');
      if (body && picker) {
        const top = picker.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - 8;
        body.scrollTop = Math.max(0, top);
        const controls = [...picker.querySelectorAll<HTMLElement>('button, input')];
        const byLabel = controls.find((el) => (el.getAttribute('aria-label') || el.textContent || '').trim() === focusLabel);
        const target = byLabel && !(byLabel as HTMLButtonElement).disabled
          ? byLabel
          : picker.querySelector<HTMLElement>('.seg__btn[aria-pressed="true"]');
        (target ?? closeRef.current)?.focus({ preventScroll: true });
        return;
      }
    }
    closeRef.current?.focus();
  }, []);

  // Accepting the stop plan ("Plan the stops" in the fuel alert, or "Show the fuel stop plan"
  // in the sheet) must bring the stops into view: on a phone the list sits far below the top of
  // the sheet body. Scroll the body so the first stop is near its top.
  const acceptedStops = stopsAccepted && fuelPlan ? fuelPlan.stops.length : 0;
  // Late-night warnings name the planned stops when the plan is shown; otherwise every
  // untagged station on the route reached between 22:00 and 06:00.
  const lateUntagged = fuelPlan?.lateUntagged ?? [];
  const lateShown = acceptedStops > 0
    ? lateUntagged.filter((s) => fuelPlan?.stops.some((stop) => stop.station.id === s.station.id))
    : lateUntagged;
  const prevAcceptedRef = useRef(acceptedStops);
  useEffect(() => {
    const was = prevAcceptedRef.current;
    prevAcceptedRef.current = acceptedStops;
    if (acceptedStops === 0 || !stopsRef.current) return;
    const list = stopsRef.current;
    // Accepting the plan removes the pressed button, so move focus onto the stops
    // list now in view instead of letting it fall to the page body.
    if (was === 0) list.focus({ preventScroll: true });
    const body = list.closest('.sheet__body');
    if (!body) return;
    const top = list.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop - 12;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    body.scrollTo({ top: Math.max(0, top), behavior: reduce ? 'auto' : 'smooth' });
  }, [acceptedStops]);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Escape') return;
    // Escape inside the departure calendar closes only the calendar, not the plan.
    if ((e.target as HTMLElement | null)?.closest?.('[role="dialog"]')) return;
    e.stopPropagation();
    onClose();
  };

  // Escape still closes the plan when focus has fallen to the page body (for example
  // after clicking text in the sheet). An Escape from inside the sheet is handled by the
  // section and stopped there; while a calendar or dialog is open over the sheet, Escape
  // closes only that popup.
  useEffect(() => {
    const onDocKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('[role="alertdialog"], [role="dialog"]')) return;
      onClose();
    };
    document.addEventListener('keydown', onDocKey);
    return () => document.removeEventListener('keydown', onDocKey);
  }, [onClose]);

  return (
    <section ref={rootRef} className="sheet sheet--drive" aria-label="Drive plan" onKeyDown={onKeyDown}>
      <div className="sheet__head">
        <div className="sheet__titles">
          <h2 className="t-title sheet__title">
            <DestPinIcon size={20} className="sheet__title-pin" />
            <span>{destination.name}</span>
          </h2>
          <p className="t-caption">
            {kindLine(destination)} · {formatDistance(destination.distance ?? 0)} from {startIsMyLocation ? 'you' : startName}
          </p>
        </div>
        {onStart && (
          <button className="sheet__start" type="button" onClick={onStart}>
            <LocateIcon size={18} />
            <span>Start</span>
          </button>
        )}
        {onOpenGroup && (
          <button
            className="sheet__group"
            type="button"
            onClick={onOpenGroup}
            aria-label={groupFull ? 'Group drive, full' : `Group drive, ${groupCount ?? 1} in the drive`}
          >
            <UsersIcon size={18} />
            <span>{groupFull ? 'Full' : (groupCount ?? 1)}</span>
          </button>
        )}
        <button ref={closeRef} className="sheet__close" type="button" onClick={onClose} aria-label="Close drive plan">
          <CloseIcon />
        </button>
      </div>

      {onBackToResults && <BackToResultsBar onBack={onBackToResults} />}

      <div ref={bodyRef} className="sheet__body">
        {invited && (
          <p className="invite-note" role="status">
            <UsersIcon size={18} />
            You were invited to this drive.
          </p>
        )}

        {ptMode ? (
          <div className="pt-modebar">
            <span className="pt-modebar__badge"><TransitIcon size={16} /> Public transport planner</span>
            {onTogglePtMode && (
              <button className="btn btn--ghost btn--sm" type="button" onClick={() => onTogglePtMode(false)}>
                Turn off
              </button>
            )}
          </div>
        ) : (
          <ActivityRow activity={activity} onChange={onChangeActivity} />
        )}

        <div className="from-row" role="group" aria-label="Start point">
          <div className="from-row__main">
            <span className="t-micro faint">START FROM</span>
            <span className="from-row__name">{startName}</span>
          </div>
          <div className="from-row__actions">
            {!startIsDefault && (
              <button className="btn btn--ghost btn--sm" type="button" onClick={onUseMyLocation}>
                {hasMyLocation ? 'My location' : activeRegion.originLabel}
              </button>
            )}
            <button className="btn btn--secondary btn--sm" type="button" onClick={onPickStart}>Change</button>
          </div>
          <button
            className="from-row__here"
            type="button"
            aria-label={`Start from this place instead: ${destination.name}`}
            onClick={onStartFromHere}
          >
            Start from this place instead
          </button>
        </div>

        {!ptMode && onAddStop && onRemoveStop && (
          <RouteStops stops={stops} onAddStop={onAddStop} onRemoveStop={onRemoveStop} maxStops={maxStops} />
        )}

        <div className="drive-summary">
          {plan ? (
            <>
              <span className="drive-summary__num">{formatDuration(route.durationS)}</span>
              <span className="drive-summary__time">arrive {formatClock(plan.arriveMin)}</span>
            </>
          ) : (
            <>
              <span className="drive-summary__num">{formatDistance(route.distanceM)}</span>
              <span className="drive-summary__time">{formatDuration(route.durationS)}</span>
            </>
          )}
        </div>
        {isCar ? (
          <p className="t-caption">
            {route.freewayM > 100
              ? `Uses ${formatDistance(route.freewayM)} of freeway.`
              : 'No freeways on this route.'}{' '}
            Time is worked out from road speed limits. No live traffic.
          </p>
        ) : plan ? (
          <p className="t-caption">
            {plan.walkOnly
              ? 'Walking is quicker than waiting for a train, tram, bus or coach for this short trip. About ' +
                `${Math.max(1, Math.round(route.durationS / 60))} min at 4.8 km/h; a straight-line estimate, not a footpath route.`
              : live?.status === 'live'
                ? `${ptLead}. ` +
                  `Departures are checked live on the PTV timetable API against the saved ${plan.dayLabel} timetable. ` +
                  'Walking legs are estimates: straight-line distance plus 25% at 4.8 km/h, not footpath routes.'
                : live?.status === 'checking'
                  ? `${ptLead}. ` +
                    `Checking live PTV departures; the times below are from the saved ${plan.dayLabel} timetable.`
                  : `${ptLead}. ` +
                    `Times are from the saved ${plan.dayLabel} timetable, not a live feed. ` +
                    'Walking legs are estimates: straight-line distance plus 25% at 4.8 km/h, not footpath routes.'}
          </p>
        ) : (
          <p className="t-caption">{profile.note}</p>
        )}

        {isCar && hazards.length > 0 && (
          <div className="hazard-notice" role="status">
            <AlertIcon className="hazard-notice__icon" />
            <div>
              <b className="hazard-notice__title">Driver reports on this route</b>
              <ul className="hazard-notice__list">
                {hazards.slice(0, 3).map((h) => (
                  <li key={h.report.id}>{hazardRouteLine(h, Date.now())}</li>
                ))}
              </ul>
              {hazards.length > 3 && <p className="hazard-notice__note">And {hazards.length - 3} more further along.</p>}
              <p className="hazard-notice__note">
                Reported by other drivers on this Koro Maps relay. These are not official road closures or warnings, and a report can be wrong.
              </p>
            </div>
          </div>
        )}

        {!plan && elevation && (
          <div className="fuel-block terrain-block">
            <span className="t-micro faint">Elevation on this route</span>
            <dl className="fuel-stats">
              <div><dt>Climb</dt><dd>{elevation.gainM} m</dd></div>
              <div><dt>Descent</dt><dd>{elevation.lossM} m</dd></div>
              <div><dt>Steepest</dt><dd>{elevation.maxGradePct}%</dd></div>
              <div><dt>High point</dt><dd>{elevation.maxM} m</dd></div>
            </dl>
            <p className="t-caption">
              {climbPerKm(elevation)} m climbed per km. From a 250 m terrain grid; rises under 3 m are ignored.
            </p>
          </div>
        )}

        {trackWarnings.length > 0 && (
          <div className="track-warnings">
            {trackWarnings.map((w, i) => (
              <div key={i} className={`fuel-warn track-warning track-warning--${w.level}`} role="status">
                <AlertIcon className="fuel-warn__icon" />
                <div>
                  <b>{w.title}</b>
                  <p>{w.detail}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        {isPt && (
          <LeavePicker
            leaveAt={leaveAt}
            onChange={onChangeLeaveAt}
            mode={arriveBy ? 'arrive' : 'leave'}
            onModeChange={onChangeArriveBy ? (m) => onChangeArriveBy(m === 'arrive') : undefined}
          />
        )}

        {isCar && (
          <p className="speed-limits">
            <span className="t-micro faint">Speed limits on this drive</span>
            <span className="speed-limits__value">{formatSpeedLimits(route.speedLimits)}</span>
          </p>
        )}

        {isCar && (
          <div className="toggle-row">
            <div className="toggle-row__text">
              <span className="toggle-row__label" id="back-roads-label">Scenic / back roads</span>
              <span className="toggle-row__sub">Favours winding and hilly roads over straight runs, and avoids motorways where the map has another way through.</span>
            </div>
            <button
              className="toggle"
              type="button"
              role="switch"
              aria-checked={avoidBack}
              aria-labelledby="back-roads-label"
              onClick={onToggleBack}
            />
          </div>
        )}

        {isCar && (
          <div className="toggle-row">
            <div className="toggle-row__text">
              <span className="toggle-row__label" id="main-roads-label">Prefer main roads</span>
              <span className="toggle-row__sub">Keeps to motorways and main roads, and uses local streets only to reach them. Turning this on turns off Scenic / back roads.</span>
            </div>
            <button
              className="toggle"
              type="button"
              role="switch"
              aria-checked={preferMain}
              aria-labelledby="main-roads-label"
              onClick={onToggleMain}
            />
          </div>
        )}

        {!isCar && !plan && (
          <div className="fuel-block">
            <span className="t-micro faint">{profile.label}</span>
            <dl className="fuel-stats">
              <div>
                <dt>Average pace</dt>
                <dd>{profile.avgKph} km/h</dd>
              </div>
              <div>
                {/* Road bikes leave out rough tracks, so this distance is on sealed paths, not dirt. */}
                <dt>{profile.id === 'roadbike' ? 'Sealed paths' : 'Off-road'}</dt>
                <dd>{formatDistance(route.offroadM)}</dd>
              </div>
            </dl>
            <p className="t-caption">
              Motorways are left out.
              {profile.id === 'roadbike'
                ? ' Rough tracks, steps and rough trails are left out too.'
                : ' Cycleways, paths, shared footpaths and tracks come from OpenStreetMap.'}
            </p>
          </div>
        )}

        {plan && (ptMode ? (
          <PtPlan plan={plan} live={live} leaveAt={leaveAt} arriveBy={arriveBy} />
        ) : (
          <div className="fuel-block transit-block">
            <span className="t-micro faint">Public transport plan</span>
            <LiveRideAlerts plan={plan} updates={liveUpdates} />
            <ol className="itinerary">
              {plan.legs.map((leg, i) =>
                leg.kind === 'walk' ? (
                  <li key={`walk-${i}`} className="itinerary__leg">
                    <span className="itinerary__icon"><WalkIcon size={18} /></span>
                    <div className="itinerary__main">
                      <span className="itinerary__title">
                        {leg.fromName === leg.toName ? `Change at ${leg.toName}` : `Walk ${formatDistance(leg.metres)} to ${leg.toName}`}
                      </span>
                      <span className="itinerary__sub">
                        {leg.fromName === leg.toName
                          ? `At ${formatClock(leg.startMin)} · about ${Math.max(1, Math.round(leg.minutes))} min`
                          : `${formatClock(leg.startMin)}–${formatClock(leg.endMin)} · about ${Math.max(1, Math.round(leg.minutes))} min`}
                      </span>
                    </div>
                  </li>
                ) : (
                  (() => {
                    const u = liveUpdates.get(i);
                    const lv = liveOn ? u?.status : undefined;
                    const depClock = u?.estimated && (lv === 'late' || lv === 'on-time' || lv === 'early') ? u.estimated : formatClock(leg.departMin);
                    return (
                      <li key={`ride-${i}`} className={`itinerary__leg${lv === 'cancelled' ? ' itinerary__leg--cancelled' : ''}`}>
                        <span className="itinerary__icon itinerary__icon--ride"><TransitIcon size={18} /></span>
                        <div className="itinerary__main">
                          <span className="itinerary__title">{rideTitle(leg)}</span>
                          <span className="itinerary__sub itinerary__sub--times">
                            Board {depClock} at {leg.board.name} · get off {formatClock(leg.arriveMin)} at {leg.alight.name}
                          </span>
                          <span className="itinerary__sub">
                            {leg.stops} {leg.stops === 1 ? 'stop' : 'stops'} · {Math.max(1, Math.round(leg.arriveMin - leg.departMin))} min · {formatDistance(leg.metres)}
                          </span>
                          {lv && u && <span className={`pt-live pt-live--${lv}`}>{liveText(u)}</span>}
                        </div>
                      </li>
                    );
                  })()
                ),
              )}
            </ol>
            <dl className="fuel-stats">
              <div>
                <dt>Walking</dt>
                <dd>{formatDistance(plan.walkM)}</dd>
              </div>
              <div>
                <dt>On board</dt>
                <dd>{formatDistance(plan.rideM)}</dd>
              </div>
            </dl>
            {plan.dateNote && !plan.walkOnly && <p className="t-caption">{plan.dateNote}</p>}
            {!plan.walkOnly && (
              <>
                <p className="t-caption">
                  Walking legs are estimates: straight-line distance plus 25% at 4.8 km/h, not footpath routes. Allow extra
                  time for station crossings, creeks and rail fences.
                </p>
                <p className="t-caption">
                  Timetable: {activeRegion.transitCredit}.
                  {liveOn ? ' Live times: PTV Timetable API.' : ' No live delays.'}
                </p>
              </>
            )}
          </div>
        ))}

        {isCar && (
          <>
        <hr className="rule" />

        <div className="fuel-block">
          <span className="t-micro faint">Your car</span>

          {!car ? (
            <>
              <p className="t-body fuel-block__none">No car in your garage yet.</p>
              <p className="t-caption">
                Add one and every drive shows its fuel use, how far a tank goes, and where to stop when one tank is not enough.
              </p>
              <button className="btn btn--secondary" type="button" onClick={onOpenGarage}>
                <CarIcon size={18} /> Add your car
              </button>
            </>
          ) : (
            <>
              <div className="car-line">
                <CarIcon className="car-line__icon" />
                <div className="car-line__main">
                  <span className="car-line__title">{carTitle(car)}</span>
                  <span className="car-line__sub">
                    {fuelName} · {car.l100.toFixed(1)} L/100 km{carFigureNote(car)}
                    {car.load ? ` · with ${loadLabel(car)} about ${effectiveL100(car).toFixed(1)} L/100 km` : ''} · {car.tankL} L tank
                  </span>
                </div>
                <button className="btn btn--ghost btn--sm" type="button" onClick={onOpenGarage}>Garage</button>
              </div>
              {((car.minOctane ?? 91) > 91 || car.premiumDiesel === true || (car.brands?.length ?? 0) > 0) && (
                <p className="t-caption">
                  Fuel stops must sell {fuelRequirement(car)}
                  {car.brands && car.brands.length > 0 ? ` and be ${car.brands.join(', ')}` : ''}.
                </p>
              )}

              {fuelFailed ? (
                <p className="fuel-warn" role="status">
                  <AlertIcon className="fuel-warn__icon" />
                  <span>The fuel price list could not load, so fuel stops cannot be planned.</span>
                </p>
              ) : !fuelPlan ? (
                <p className="t-caption garage-wait" role="status">
                  <span className="spinner" aria-hidden="true" /> Working out fuel for this drive…
                </p>
              ) : (
                <>
                  <dl className="fuel-stats">
                    <div>
                      <dt>Range on a full tank</dt>
                      <dd>{formatDistance(fuelPlan.rangeM)}</dd>
                    </div>
                    <div>
                      <dt>Fuel this drive uses</dt>
                      <dd>{fuelPlan.tripFuelL.toFixed(1)} L</dd>
                    </div>
                  </dl>

                  {!fuelPlan.needsStop ? (
                    <p className="fuel-ok">
                      <span className="fuel-ok__dot" aria-hidden="true" />
                      <span>
                        One full tank covers this drive, arriving with about{' '}
                        {(fuelPlan.arriveFuelL ?? Math.max(0, car.tankL - fuelPlan.tripFuelL)).toFixed(1)} L.
                      </span>
                    </p>
                  ) : acceptedStops > 0 ? (
                    // Once the stop plan is shown, the amber warning is replaced by the plan's outcome.
                    <p className="fuel-ok">
                      <span className="fuel-ok__dot" aria-hidden="true" />
                      <span>
                        One tank is not enough, so the plan adds {acceptedStops === 1 ? '1 fuel stop' : `${acceptedStops} fuel stops`} on the way.
                      </span>
                    </p>
                  ) : (
                    <div className="fuel-warn" role="status">
                      <AlertIcon className="fuel-warn__icon" />
                      <div>
                        <b>One tank is not enough</b>
                        <p>
                          This drive uses {fuelPlan.tripFuelL.toFixed(1)} L of {fuelPlan.fuelLabel}; the tank holds {car.tankL} L.
                        </p>
                        {fuelPlan.failure && <p>{fuelPlan.failure}</p>}
                        {!fuelPlan.failure && (
                          <button className="btn btn--secondary btn--sm fuel-warn__btn" type="button" onClick={onShowStops}>
                            Show the fuel stop plan
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {fuelPlan.belowReserve && !fuelPlan.needsStop && (
                    <p className="fuel-warn" role="status">
                      <AlertIcon className="fuel-warn__icon" />
                      <span>
                        That is below your {fuelPlan.reserveL.toFixed(1)} L reserve (15% of the tank). Fill up before you leave.
                      </span>
                    </p>
                  )}

                  {fuelPlan.gaps.length > 0 && (
                    <div className="fuel-warn" role="status">
                      <AlertIcon className="fuel-warn__icon" />
                      <div>
                        <b>Point of no return</b>
                        <p>
                          No station selling {fuelPlan.fuelLabel} with a published price for{' '}
                          {formatDistance(fuelPlan.gaps[0].lengthM)} between {fuelPlan.gaps[0].from} and {fuelPlan.gaps[0].to}.
                          {' '}A full tank with a {fuelPlan.reserveL.toFixed(1)} L reserve covers about {formatDistance(fuelPlan.safeRangeM)}.
                        </p>
                        {fuelPlan.noReturn && (
                          <p>
                            From about {formatDistance(fuelPlan.noReturn.atM)} along, the next matching station is out of reach
                            without dipping into the reserve. Fill up {fuelPlan.gaps[0].from === 'the start' ? 'before you leave' : `at ${fuelPlan.gaps[0].from}`};
                            {' '}{fuelPlan.noReturn.nextName === 'the finish'
                              ? <>there is none before the finish at {formatDistance(fuelPlan.noReturn.nextAtM)}.</>
                              : <>the next one is {fuelPlan.noReturn.nextName} at {formatDistance(fuelPlan.noReturn.nextAtM)}.</>}
                          </p>
                        )}
                        {fuelPlan.gaps.length > 1 && (
                          <p>
                            Also long: {fuelPlan.gaps.slice(1).map((g) => `${formatDistance(g.lengthM)} (${g.from} to ${g.to})`).join(', ')}.
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {fuelPlan.cheapest && fuelPlan.tripCostAud != null && (
                    <p className="t-caption">
                      Cheapest {fuelPlan.fuelLabel} on this route: {formatCents(fuelPlan.cheapest.price)} at{' '}
                      {fuelPlan.cheapest.station.name}. The fuel this drive uses would cost about{' '}
                      {formatAud(fuelPlan.tripCostAud)} at that price.
                    </p>
                  )}

                  {fuelPlan.closed.length > 0 && (fuelPlan.stops.length > 0 || fuelPlan.failure) && (
                    <p className="t-caption fuel-closed" role="status">
                      Closed when you arrive, so left out of the stops:{' '}
                      {fuelPlan.closed.slice(0, 3).map((s) =>
                        `${s.station.name}${s.arriveMs != null ? ` (about ${arrivalClock(s.arriveMs)})` : ''}`,
                      ).join(', ')}
                      {fuelPlan.closed.length > 3 ? ` and ${fuelPlan.closed.length - 3} more` : ''}.
                    </p>
                  )}

                  {lateShown.length > 0 && (
                    <div className="fuel-warn fuel-warn--late" role="status">
                      <AlertIcon className="fuel-warn__icon" />
                      <div>
                        <b>Late-night stop: opening hours not tagged</b>
                        <p>
                          {stopsAccepted && fuelPlan.stops.length > 0 ? 'The stop plan includes' : 'On this route late at night:'}{' '}
                          {lateShown.slice(0, 3).map((s) =>
                            `${s.station.name}${s.arriveMs != null ? ` (about ${arrivalClock(s.arriveMs)})` : ''}`,
                          ).join(', ')}
                          {lateShown.length > 3 ? ` and ${lateShown.length - 3} more` : ''}.
                          {' '}Opening hours are not tagged for {lateShown.length === 1 ? 'this station' : 'these stations'}, so
                          {' '}{lateShown.length === 1 ? 'it' : 'they'} may be closed between 10 PM and 6 AM.
                          Confirm before you rely on {lateShown.length === 1 ? 'it' : 'them'}.
                        </p>
                      </div>
                    </div>
                  )}

                  {stopsAccepted && fuelPlan.stops.length > 0 && fuelPlan.stops.some((s) => s.open == null) && lateShown.length === 0 && (
                    <p className="t-caption fuel-unknown" role="status">
                      Opening hours not tagged for:{' '}
                      {fuelPlan.stops
                        .filter((s) => s.open == null)
                        .slice(0, 3)
                        .map((s) => s.station.name)
                        .join(', ')}
                      {fuelPlan.stops.filter((s) => s.open == null).length > 3
                        ? ` and ${fuelPlan.stops.filter((s) => s.open == null).length - 3} more`
                        : ''}
                      . These stops count as open.
                    </p>
                  )}

                  {stopsAccepted && fuelPlan.stops.length > 0 && fuelPlan.belowReserve && (
                    <p className="fuel-warn" role="status">
                      <AlertIcon className="fuel-warn__icon" />
                      <span>
                        The plan arrives with about {(fuelPlan.arriveFuelL ?? 0).toFixed(1)} L, below the {fuelPlan.reserveL.toFixed(1)} L reserve.
                        Fill up more before the last stretch.
                      </span>
                    </p>
                  )}

                  {stopsAccepted && fuelPlan.stops.length > 0 && (
                    <>
                      <ol ref={stopsRef} className="stops" aria-label="Fuel stops" tabIndex={-1}>
                        {fuelPlan.stops.map((stop, i) => (
                          <li key={`${stop.station.id}-${i}`} className="stop">
                            <span className="stop__num" aria-hidden="true">{i + 1}</span>
                            <div className="stop__main">
                              <span className="stop__name">{stop.station.name}</span>
                              <span className="stop__sub">{stop.station.address}</span>
                              <span className="stop__sub">
                                {FUEL_NAMES[stop.fuelCode] ?? stop.fuelCode} {formatCents(stop.price)} · {formatDistance(stop.alongM)} along ·{' '}
                                {Math.round(stop.offRouteM)} m off route
                              </span>
                              {stop.open === true && (
                                <span className="stop__sub stop__open">
                                  Open when you arrive{stop.arriveMs != null ? ` (about ${arrivalClock(stop.arriveMs)})` : ''}
                                </span>
                              )}
                              {stop.open === null && lateUntagged.some((s) => s.station.id === stop.station.id) && (
                                <span className="stop__sub stop__late">
                                  Hours not tagged — may be closed late at night
                                  {stop.arriveMs != null ? ` (about ${arrivalClock(stop.arriveMs)})` : ''}
                                </span>
                              )}
                              <span className="stop__buy">
                                Put in {stop.fillL.toFixed(1)} L for {formatAud(stop.costAud)}
                              </span>
                            </div>
                          </li>
                        ))}
                      </ol>
                      <p className="t-caption">
                        Fuel bought on the way: {formatAud(buyTotal)}. The car starts on a full tank.
                      </p>
                    </>
                  )}

                  {priceNote && <p className="t-caption fuel-note">{priceNote}</p>}
                </>
              )}
            </>
          )}
        </div>
          </>
        )}

        {groupStops && groupStops.length > 0 && (
          <div className="group-stops" aria-label="Stops from the group">
            <span className="t-micro faint">Stops from the group</span>
            <ul className="group-stops__list">
              {groupStops.map((s) => (
                <li key={s.id} className="group-stop">
                  <span className="group-stop__icon"><StopGlyph type={s.type} size={16} /></span>
                  <span className="group-stop__main">
                    <span className="group-stop__name">{s.label}</span>
                    <span className="group-stop__sub">{formatDistance(s.alongM)} along · asked by {s.byName}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {offline && (
        <p className="sheet__offline t-caption" role="status">
          Offline. It uses the map, trails, saved timetable, fuel prices and speed limits on this device.
          Group drives need the internet.
        </p>
      )}

      {/* The footer keeps the Safety button on every plan, including public transport. */}
      <div className="sheet__foot">
        {!ptMode && needsPrimaryStop && (
          <button className="btn btn--secondary btn--lg" type="button" disabled={offline} onClick={onInvite}>
            <UsersIcon size={18} /> Invite
          </button>
        )}
        {!ptMode && (needsPrimaryStop ? (
          <button className="btn btn--primary btn--lg" type="button" onClick={onShowStops}>
            Plan the fuel stops
          </button>
        ) : (
          <button className="btn btn--primary btn--lg" type="button" disabled={offline} onClick={onInvite}>
            <UsersIcon size={18} /> Invite friends to this {profile.verb}
          </button>
        ))}
        <button
          className="btn btn--secondary btn--lg safety-foot"
          type="button"
          onClick={onOpenSafety}
          aria-label="Safety and SOS"
          title="Safety and SOS"
        >
          <AlertIcon size={20} />
        </button>
      </div>
    </section>
  );
}
