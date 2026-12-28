/**
 * Live turn-by-turn guidance over a planned route, with no DOM and no map.
 *
 * The dev router returns a line and its length, not a list of maneuvers, so the
 * maneuvers are worked out from the line itself: each place where the heading
 * changes by about 25 degrees or more becomes a turn, bends less than 40 m apart
 * become one maneuver (a corner, a roundabout or a U-turn), and the rest of the
 * line is "keep going". Everything here is pure so it can be tested in Node.
 */
import { metresBetween, type LngLat } from './geo.ts';
import { projectOntoRoute, type LaneSpan, type RouteResult, type SpeedLimitSpan, type TurnLane } from './network.ts';

export type ManeuverKind =
  | 'depart' | 'left' | 'right' | 'slightLeft' | 'slightRight'
  | 'sharpLeft' | 'sharpRight' | 'uturn' | 'arrive';

export type NavStep = {
  kind: ManeuverKind;
  /** Metres along the route where the maneuver happens (in route metres). */
  alongM: number;
  /** Display text, e.g. "Turn left" or "Arrive at your destination". */
  instruction: string;
  /** Text spoken after a distance, e.g. "turn left". */
  spoken: string;
};

export type NavFix = {
  lng: number;
  lat: number;
  /** Degrees clockwise from north, or null/undefined when the device does not know. */
  heading?: number | null;
  speedMps?: number | null;
  accuracyM?: number | null;
  /** Milliseconds since the epoch; defaults to Date.now(). */
  at?: number;
};

export type NavSnapshot = {
  status: 'navigating' | 'arrived';
  /** Metres along the route. */
  alongM: number;
  remainingM: number;
  remainingS: number;
  /** Metres between the last fix and the route. */
  offRouteM: number;
  /** True once enough fixes in a row are off the route. */
  offRoute: boolean;
  /** 0..1 along the route. */
  progress: number;
  /** Smoothed heading in degrees, or null before any heading is known. */
  heading: number | null;
  /** The step being driven now. */
  current: NavStep;
  /** The next maneuver ahead, or null after the last one. */
  next: NavStep | null;
  distanceToNextM: number | null;
  arrived: boolean;
  /** Current speed from the device in km/h, or null when the device does not report speed. Never guessed. */
  speedKph: number | null;
  /** Posted speed limit from map data at the current position in km/h, or null when the road has no signed limit. Never guessed. */
  speedLimitKph: number | null;
  /**
   * Turn lanes for the next maneuver from OpenStreetMap `turn:lanes`, left to right from
   * the driver's view, when the road under the driver is tagged, it ends at the next
   * maneuver, the maneuver is a turn, and it is at most `LANE_GUIDE_M` ahead. Null when the
   * road has no lane tag or the strip does not apply: the app shows nothing rather than a guess.
   */
  nextLanes: TurnLane[] | null;
};

export type NavUpdate = {
  /** Lines to speak now; empty when nothing new is due. */
  announce: string[];
  /** True when the driver is off the route and a new route should be requested. */
  reroute: boolean;
  arrived: boolean;
  snapshot: NavSnapshot;
  heading: number | null;
};

export type NavOptions = {
  /** A fix farther than this from the line counts as off route. Default 45 m. */
  offRouteM?: number;
  /** Consecutive off-route fixes before a reroute is asked for. Default 4. */
  offRouteFixes?: number;
  /** Fixes with a worse reported accuracy are ignored. Default 80 m. */
  accuracyMaxM?: number;
  /** Straight-line distance to the destination that counts as arrived. Default 25 m. */
  arriveM?: number;
  /**
   * The destination's own point when it can sit off a road (a town label, a place pin, a park).
   * Arrival then counts within arriveM of this point as well as of the route's last point.
   */
  destination?: LngLat;
  /** Minimum time between reroute requests while still off route. Default 5000 ms. */
  rerouteCooldownMs?: number;
  /**
   * Fixed distance bands in metres, largest first. When left out, the bands scale with
   * the driver's speed (see `bandsForSpeed`). Default: speed-scaled.
   */
  bands?: number[];
  /** 0..1 heading smoothing: how far the shown heading moves toward each new fix. Default 0.35. */
  smooth?: number;
};

/** A fix farther than this from the route counts as off route. */
export const OFF_ROUTE_M = 45;
/**
 * The stops a fix has reached: the driver is on the route (within OFF_ROUTE_M of it) and the
 * route is at or past the stop. An off-route fix still projects onto the route wherever is
 * nearest, which can be past a stop the car never went to; it does not count as reached.
 */
export function reachedStops<T extends { lng: number; lat: number }>(
  stops: T[],
  session: { alongMOf(point: LngLat): number },
  snap: { alongM: number; offRouteM: number },
): T[] {
  if (stops.length === 0 || snap.offRouteM > OFF_ROUTE_M) return [];
  return stops.filter((stop) => session.alongMOf([stop.lng, stop.lat]) <= snap.alongM + 1);
}
/** The lane strip shows only this far before the turn: farther out the driver has not reached the lanes. */
export const LANE_GUIDE_M = 500;
/** The tagged road's end and the next maneuver must agree this closely for the strip to belong to that turn. */
const LANE_JOIN_M = 40;

const DEFAULTS = {
  offRouteM: OFF_ROUTE_M,
  offRouteFixes: 4,
  accuracyMaxM: 80,
  arriveM: 25,
  rerouteCooldownMs: 5000,
  bands: [500, 150, 40],
  smooth: 0.35,
};

/** Spoken distance bands in metres, largest first, for town speeds and when the speed is unknown. */
export const TOWN_BANDS: readonly number[] = [500, 150, 40];
/** Spoken distance bands for 60 to 79 km/h. */
export const MID_BANDS: readonly number[] = [600, 200, 60];
/** Spoken distance bands for 80 km/h and above: about 36 s, 13 s and 3.6 s before the turn. */
export const FAST_BANDS: readonly number[] = [800, 300, 80];

/**
 * The spoken distance bands for a speed in km/h. Bands scale with speed, so the same
 * prompt comes at about the same time, in seconds, on a highway and in town:
 * 800/300/80 m from 80 km/h up, 600/200/60 m from 60 km/h, and 500/150/40 m below
 * that or when the speed is unknown (null, NaN or below zero).
 */
export function bandsForSpeed(speedKph: number | null | undefined): number[] {
  if (speedKph == null || !Number.isFinite(speedKph) || speedKph < 0) return [...TOWN_BANDS];
  if (speedKph >= 80) return [...FAST_BANDS];
  if (speedKph >= 60) return [...MID_BANDS];
  return [...TOWN_BANDS];
}

const SAMPLE_STEP_M = 6;
const HALF_WINDOW_M = 16;
const FLAG_DEG = 14;
const MIN_TURN_DEG = 25;
/** The near band, where the prompt is the bare instruction ("Turn left"). */
const NOW_BAND_M = 40;

export function normalizeDeg(deg: number): number {
  const d = deg % 360;
  return d < 0 ? d + 360 : d;
}

/** Signed turn from one bearing to another: positive is clockwise (right), in (-180, 180]. */
export function angleDelta(fromDeg: number, toDeg: number): number {
  let d = normalizeDeg(toDeg) - normalizeDeg(fromDeg);
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

export function bearingBetween(a: LngLat, b: LngLat): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const dLng = toRad(b[0] - a[0]);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return normalizeDeg((Math.atan2(y, x) * 180) / Math.PI);
}

/** Moves a heading toward a new one by `factor` of the shortest way round the circle. */
export function smoothHeading(previous: number, next: number, factor = 0.35): number {
  const f = Math.max(0, Math.min(1, factor));
  return normalizeDeg(previous + angleDelta(previous, next) * f);
}

export function compassWord(bearing: number): string {
  const names = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  return names[Math.round(normalizeDeg(bearing) / 45) % 8];
}

type Geometry = {
  coords: LngLat[];
  /** Distance from the start to each coordinate, in metres. */
  cum: number[];
  total: number;
  /** Route metres per geometric metre: 1 unless the route length differs from the line. */
  scale: number;
  routeTotal: number;
};

function measure(coords: LngLat[], routeDistanceM: number): Geometry {
  const cum: number[] = [0];
  for (let i = 1; i < coords.length; i++) {
    cum.push(cum[i - 1] + metresBetween(coords[i - 1], coords[i]));
  }
  const total = cum[cum.length - 1] ?? 0;
  const routeTotal = routeDistanceM > 0 ? routeDistanceM : total;
  const scale = total > 0 && routeTotal > 0 ? routeTotal / total : 1;
  return { coords, cum, total, scale, routeTotal };
}

/** Bearing of the line at `d` metres from its start. */
function headingAt(geo: Geometry, d: number): number {
  const { coords, cum, total } = geo;
  if (coords.length < 2 || total <= 0) return 0;
  const target = Math.max(0, Math.min(total - 1e-6, d));
  let lo = 0;
  let hi = coords.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (cum[mid] <= target) lo = mid;
    else hi = mid - 1;
  }
  let i = lo;
  while (i < coords.length - 2 && cum[i + 1] - cum[i] <= 0) i++;
  return bearingBetween(coords[i], coords[i + 1]);
}

type Turn = { alongM: number; angle: number };

/** Finds heading changes along the line, merging bends closer than about 40 m. */
function findTurns(geo: Geometry): Turn[] {
  const turns: Turn[] = [];
  if (geo.coords.length < 2 || geo.total <= 0) return turns;
  const total = geo.total;
  const deltaAt = (d: number) =>
    angleDelta(headingAt(geo, Math.max(0, d - HALF_WINDOW_M)), headingAt(geo, Math.min(total, d + HALF_WINDOW_M)));
  let d = 0;
  while (d <= total) {
    if (Math.abs(deltaAt(d)) >= FLAG_DEG) {
      let start = d;
      let end = d;
      while (end + SAMPLE_STEP_M <= total && Math.abs(deltaAt(end + SAMPLE_STEP_M)) >= FLAG_DEG) {
        end += SAMPLE_STEP_M;
      }
      const before = headingAt(geo, Math.max(0, start - HALF_WINDOW_M));
      const after = headingAt(geo, Math.min(total, end + HALF_WINDOW_M));
      const angle = angleDelta(before, after);
      if (Math.abs(angle) >= MIN_TURN_DEG) {
        turns.push({ alongM: (start + end) / 2, angle });
      }
      d = end + HALF_WINDOW_M + SAMPLE_STEP_M;
    } else {
      d += SAMPLE_STEP_M;
    }
  }
  return turns;
}

function turnStep(angle: number, alongM: number): NavStep {
  const a = Math.abs(angle);
  const right = angle > 0;
  if (a >= 170) return { kind: 'uturn', alongM, instruction: 'Make a U-turn', spoken: 'make a U-turn' };
  if (a >= 135) {
    return right
      ? { kind: 'sharpRight', alongM, instruction: 'Sharp right', spoken: 'make a sharp right turn' }
      : { kind: 'sharpLeft', alongM, instruction: 'Sharp left', spoken: 'make a sharp left turn' };
  }
  if (a >= 50) {
    return right
      ? { kind: 'right', alongM, instruction: 'Turn right', spoken: 'turn right' }
      : { kind: 'left', alongM, instruction: 'Turn left', spoken: 'turn left' };
  }
  return right
    ? { kind: 'slightRight', alongM, instruction: 'Bear right', spoken: 'bear right' }
    : { kind: 'slightLeft', alongM, instruction: 'Bear left', spoken: 'bear left' };
}

/**
 * Turns a route line into the steps guidance uses: a departure, one step per turn,
 * and the arrival. Positions are in route metres, the same units as the route length.
 */
export function buildSteps(route: RouteResult): NavStep[] {
  const geo = measure(route.coordinates, route.distanceM);
  const steps: NavStep[] = [];
  if (geo.coords.length < 2 || geo.total <= 0) {
    steps.push({ kind: 'depart', alongM: 0, instruction: 'Start', spoken: 'start' });
    steps.push({ kind: 'arrive', alongM: geo.routeTotal, instruction: 'Arrive at your destination', spoken: 'arrive at your destination' });
    return steps;
  }
  const firstHeading = headingAt(geo, Math.min(10, geo.total / 2));
  const startWord = compassWord(firstHeading);
  steps.push({ kind: 'depart', alongM: 0, instruction: `Head ${startWord}`, spoken: `head ${startWord}` });

  for (const turn of findTurns(geo)) {
    const step = turnStep(turn.angle, turn.alongM * geo.scale);
    const arriveAt = geo.routeTotal;
    // A turn in the last few metres before the destination is noise: arriving is the news.
    if (arriveAt - step.alongM < 20) continue;
    const last = steps[steps.length - 1];
    if (step.alongM - last.alongM < 12 && last.kind !== 'depart') {
      // Two turns almost on top of each other: keep the bigger one.
      if (Math.abs(turn.angle) > degOf(last.kind)) steps[steps.length - 1] = step;
    } else {
      steps.push(step);
    }
  }

  const arriveAt = geo.routeTotal;
  const last = steps[steps.length - 1];
  if (arriveAt - last.alongM < 5) steps.pop();
  steps.push({ kind: 'arrive', alongM: arriveAt, instruction: 'Arrive at your destination', spoken: 'arrive at your destination' });
  return steps;
}

/** The typical turn angle of a step kind, so two turns close together keep the sharper one. */
function degOf(kind: ManeuverKind): number {
  switch (kind) {
    case 'slightLeft':
    case 'slightRight': return 35;
    case 'left':
    case 'right': return 90;
    case 'sharpLeft':
    case 'sharpRight': return 150;
    case 'uturn': return 180;
    default: return 0;
  }
}

function roundSpokenMetres(d: number): number {
  if (d >= 100) return Math.max(50, Math.round(d / 50) * 50);
  return Math.max(10, Math.round(d / 10) * 10);
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * The sentence to speak for a maneuver `d` metres ahead, crossing `band`. `nearBandM`
 * is the nearest band of the set in use: at or below it the prompt is the bare
 * instruction ("Turn left"), never "In 40 metres…". Default 40.
 */
export function promptText(step: NavStep, distanceM: number, band: number, nearBandM: number = NOW_BAND_M): string {
  const metres = roundSpokenMetres(distanceM);
  if (step.kind === 'arrive') return `Your destination is in ${metres} metres.`;
  if (band <= nearBandM) return `${capitalize(step.spoken)}.`;
  return `In ${metres} metres, ${step.spoken}.`;
}

export class NavigationSession {
  private route: RouteResult;
  private geo: Geometry;
  private steps: NavStep[];
  private opts: typeof DEFAULTS;
  /** Bands given by the caller, or null to scale the bands with the driver's speed. */
  private fixedBands: number[] | null;
  private announced = new Set<string>();
  private offCount = 0;
  private lastRerouteAt = -Infinity;
  private lastHeading: number | null = null;
  private lastFix: LngLat | null = null;
  private arrived = false;
  private alongM = 0;
  private offRouteM = 0;
  private lastSpeedKph: number | null = null;
  /** Posted-limit stretches of the current route, in route metres. */
  private limitSpans: SpeedLimitSpan[] = [];
  /** Turn-lane stretches of the current route, in route metres. */
  private laneSpans: LaneSpan[] = [];
  /** "Keep my route": while on, the session never asks for a new route, even off the route. */
  private keepRoute = false;

  constructor(route: RouteResult, options: NavOptions = {}) {
    this.route = route;
    this.opts = { ...DEFAULTS, ...options };
    this.fixedBands = options.bands && options.bands.length > 0 ? options.bands : null;
    this.geo = measure(route.coordinates, route.distanceM);
    this.steps = buildSteps(route);
    this.limitSpans = route.speedLimitSpans ?? [];
    this.laneSpans = route.laneSpans ?? [];
  }

  get stepsList(): NavStep[] {
    return this.steps;
  }

  /**
   * "Keep my route": the planned route is held and no new route is asked for while
   * the driver is off it. Call `adopt` with the planned route to guide back to it.
   */
  setKeepRoute(on: boolean): void {
    this.keepRoute = on;
  }

  /** Replaces the route after a recalculation, keeping heading and the reroute cooldown. */
  adopt(route: RouteResult, fix?: NavFix): NavSnapshot {
    this.route = route;
    this.geo = measure(route.coordinates, route.distanceM);
    this.steps = buildSteps(route);
    this.limitSpans = route.speedLimitSpans ?? [];
    this.laneSpans = route.laneSpans ?? [];
    this.announced.clear();
    this.offCount = 0;
    this.arrived = false;
    this.alongM = 0;
    this.offRouteM = 0;
    this.lastFix = null;
    if (fix) return this.process(fix, false).snapshot;
    return this.snapshot();
  }

  /** Route metres from the start to the point on the current route nearest `point`. */
  alongMOf(point: LngLat): number {
    const proj = projectOntoRoute(this.route.coordinates, point);
    return proj ? proj.alongM * this.geo.scale : 0;
  }

  snapshot(): NavSnapshot {
    const distTotal = this.geo.routeTotal;
    const alongM = Math.max(0, Math.min(distTotal, this.alongM));
    const remainingM = Math.max(0, distTotal - alongM);
    let currentIdx = 0;
    for (let i = 0; i < this.steps.length; i++) {
      // The arrival step only becomes current once the driver has actually arrived:
      // on a zero-length route it sits at the same metre as the departure.
      if (this.steps[i].kind === 'arrive' && !this.arrived) break;
      if (this.steps[i].alongM <= alongM + 0.5) currentIdx = i;
      else break;
    }
    const current = this.steps[currentIdx];
    const next = this.steps[currentIdx + 1] ?? null;
    const limit = this.limitSpans.find((s) => alongM >= s.fromM && alongM <= s.toM);
    const distanceToNextM = next ? Math.max(0, next.alongM - alongM) : null;
    return {
      status: this.arrived ? 'arrived' : 'navigating',
      alongM,
      remainingM,
      remainingS: distTotal > 0 ? this.route.durationS * (remainingM / distTotal) : 0,
      offRouteM: this.offRouteM,
      offRoute: this.offCount >= this.opts.offRouteFixes,
      progress: distTotal > 0 ? Math.max(0, Math.min(1, alongM / distTotal)) : 0,
      heading: this.lastHeading,
      current,
      next,
      distanceToNextM,
      arrived: this.arrived,
      speedKph: this.lastSpeedKph,
      speedLimitKph: limit ? limit.kph : null,
      nextLanes: this.lanesFor(alongM, next, distanceToNextM),
    };
  }

  /**
   * The lane strip for the next maneuver: the OpenStreetMap `turn:lanes` of the road the
   * driver is on, when that road is tagged, it ends at the next maneuver, the maneuver is
   * a turn, and it is within `LANE_GUIDE_M`. Null everywhere else, and while off the route.
   */
  private lanesFor(alongM: number, next: NavStep | null, distanceM: number | null): TurnLane[] | null {
    if (!next || distanceM == null || distanceM <= 0 || distanceM > LANE_GUIDE_M) return null;
    if (next.kind === 'arrive' || next.kind === 'depart') return null;
    if (this.offCount >= this.opts.offRouteFixes) return null;
    const span = this.laneSpans.find((s) =>
      alongM >= s.fromM - 1 && alongM <= s.toM + 1 && Math.abs(s.toM - next.alongM) <= LANE_JOIN_M);
    return span ? span.lanes : null;
  }

  update(fix: NavFix): NavUpdate {
    return this.process(fix, true);
  }

  private process(fix: NavFix, speak: boolean): NavUpdate {
    const now = fix.at ?? Date.now();
    const announce: string[] = [];
    let reroute = false;

    if (fix.accuracyM != null && Number.isFinite(fix.accuracyM) && fix.accuracyM > this.opts.accuracyMaxM) {
      // Too vague to steer by: the last good position stays on screen.
      return { announce, reroute: false, arrived: this.arrived, snapshot: this.snapshot(), heading: this.lastHeading };
    }

    // Device speed in m/s when the browser reports it, shown as km/h in the guidance bar.
    // A missing, negative or impossible value shows nothing rather than a guessed number.
    const rawSpeedMps = fix.speedMps;
    this.lastSpeedKph = rawSpeedMps != null && Number.isFinite(rawSpeedMps) && rawSpeedMps >= 0 && rawSpeedMps <= 85
      ? Math.round(rawSpeedMps * 3.6)
      : null;

    const point: LngLat = [fix.lng, fix.lat];

    // Heading: the device's compass when it has one, else the way the fixes move.
    let heading: number | null = null;
    if (fix.heading != null && Number.isFinite(fix.heading) && fix.heading >= 0) {
      heading = normalizeDeg(fix.heading);
    } else if (this.lastFix) {
      const moved = metresBetween(this.lastFix, point);
      if (moved >= 3) heading = bearingBetween(this.lastFix, point);
    }
    if (heading != null) {
      this.lastHeading = this.lastHeading == null ? heading : smoothHeading(this.lastHeading, heading, this.opts.smooth);
    }
    this.lastFix = point;

    if (this.arrived) {
      return { announce, reroute: false, arrived: true, snapshot: this.snapshot(), heading: this.lastHeading };
    }

    const proj = projectOntoRoute(this.route.coordinates, point);
    const geoAlong = proj ? proj.alongM : 0;
    this.alongM = geoAlong * this.geo.scale;
    this.offRouteM = proj ? proj.offRouteM : 0;
    const lastPoint = this.route.coordinates[this.route.coordinates.length - 1];
    const distEnd = lastPoint ? metresBetween(point, lastPoint) : Infinity;
    // A destination pin can sit off the road (a town label, a place): standing at the pin is arriving too.
    const distPin = this.opts.destination ? metresBetween(point, this.opts.destination) : Infinity;

    if (distEnd <= this.opts.arriveM || distPin <= this.opts.arriveM) {
      this.arrived = true;
      this.alongM = this.geo.routeTotal;
      this.offCount = 0;
      if (speak) announce.push('You have arrived at your destination.');
      return { announce, reroute: false, arrived: true, snapshot: this.snapshot(), heading: this.lastHeading };
    }

    const off = this.offRouteM > this.opts.offRouteM;
    if (off) {
      this.offCount += 1;
      if (!this.keepRoute && this.offCount >= this.opts.offRouteFixes && now - this.lastRerouteAt >= this.opts.rerouteCooldownMs) {
        reroute = true;
        this.lastRerouteAt = now;
      }
    } else {
      this.offCount = 0;
    }

    const snap = this.snapshot();
    if (speak && !off && snap.next && snap.distanceToNextM != null) {
      const text = this.promptForNext(snap, snap.distanceToNextM);
      if (text) announce.push(text);
    }
    return { announce, reroute, arrived: false, snapshot: snap, heading: this.lastHeading };
  }

  /**
   * The spoken bands for this fix: the caller's fixed bands, or bands scaled to the
   * speed the device reports for this fix, or to the posted limit of the road under
   * the driver when the device gives no speed, or the town bands when neither is known.
   */
  private bands(snap: NavSnapshot): number[] {
    if (this.fixedBands) return this.fixedBands;
    return bandsForSpeed(this.lastSpeedKph ?? snap.speedLimitKph);
  }

  /**
   * The prompt due for the next maneuver at this distance, once per band, or null.
   * Only the most urgent band crossed is spoken, so a late first fix next to a
   * turn says "Turn left", not every band line at once. Bands are counted by their
   * place in the set (far, middle, near), so a speed change that moves the bands
   * never repeats a prompt that was already spoken for this maneuver.
   */
  private promptForNext(snap: NavSnapshot, distanceM: number): string | null {
    const next = snap.next;
    if (!next) return null;
    const currentIdx = Math.max(0, this.steps.indexOf(snap.current));
    const nextIdx = currentIdx + 1;
    const all = this.bands(snap);
    const nearBandM = all[all.length - 1];
    // The arrival prompt is never the bare instruction: the near band is left out.
    const bands = next.kind === 'arrive' ? all.filter((b) => b > nearBandM) : all;
    // Bands are largest first: pick the smallest band the distance has reached.
    let chosen = -1;
    for (let i = 0; i < bands.length; i++) {
      if (distanceM <= bands[i]) chosen = i;
    }
    if (chosen < 0) return null;
    if (this.announced.has(`${nextIdx}:${chosen}`)) return null;
    for (let i = 0; i <= chosen; i++) this.announced.add(`${nextIdx}:${i}`);
    return promptText(next, distanceM, bands[chosen], nearBandM);
  }
}
