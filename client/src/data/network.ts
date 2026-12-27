import { metresBetween, type LngLat } from './geo.ts';

/**
 * Properties the road fixtures carry. `melbourne.geojson` and `victoria-highways.geojson`
 * share them. Outside the CBD, `victoria-highways.geojson` holds motorways and main
 * roads plus the suburban and town streets (class `residential`), so a car can drive the
 * last streets to a suburban address instead of making a straight hop from a main road.
 */
export type RoadProps = {
  osm_id?: number | string;
  highway?: string;
  class?: string;
  oneway?: boolean;
  reversed?: boolean;
  maxspeed?: string | number | null;
  name?: string;
  ref?: string;
  /** Rough surface, steps, mountain-bike or alpine scale: road bikes leave these out. */
  rough?: boolean;
  /** Bikes are not allowed (footway, steps, bicycle=no, private). */
  noBike?: boolean;
  /** Walkers are not allowed (foot=no, private). */
  noWalk?: boolean;
  /** Off-road trail, shared path or track: counted in the route's off-road metres. */
  offroad?: boolean;
  /** OpenStreetMap `turn:lanes` for travel along the way as drawn, left to right from the driver's view. */
  turnLanes?: string | null;
  /** OpenStreetMap `turn:lanes:backward` for travel against the way as drawn. */
  turnLanesBackward?: string | null;
};

export type RoadFeature = {
  type: 'Feature';
  geometry: { type: 'LineString'; coordinates: LngLat[] };
  properties: RoadProps;
};

/** One lane of a turn-lane strip: OpenStreetMap turn words ("left", "through", "through;right"), or empty for a lane with no arrow. */
export type TurnLane = string[];

export type Edge = {
  to: string;
  metres: number;
  seconds: number;
  /** motorway or motorway_link — what "Avoid freeways" leaves out. */
  freeway: boolean;
  /** Posted or class-default speed limit in km/h. */
  speedKph: number;
  /** Posted limit in km/h from an OpenStreetMap maxspeed tag; undefined when the speed is only a class default. */
  postedKph?: number;
  /** This edge goes against a one-way street (only built with { twoWay: true }). */
  against?: boolean;
  /** Rough surface: road bikes skip it. */
  rough?: boolean;
  /** No bikes allowed. */
  noBike?: boolean;
  /** No walkers allowed. */
  noWalk?: boolean;
  /** Off-road trail, shared path or track. */
  offroad?: boolean;
  /** How winding the road is, 0 (straight) to 1 (very twisty); used by scenic routes. */
  winding?: number;
  /** Road group used by the "Prefer main roads" choice: motorway and arterial, collector, or local street. */
  roadClass?: RoadClass;
  /** Turn lanes at the far end of this edge from OpenStreetMap `turn:lanes`, left to right from the driver's view; undefined when the road is not tagged. */
  lanes?: TurnLane[];
};

/** Road group for the "Prefer main roads" choice. */
export type RoadClass = 'main' | 'collector' | 'minor';

export type Graph = {
  adjacency: Map<string, Edge[]>;
  coordinates: Map<string, LngLat>;
  keys: string[];
};

export type TravelProfile = 'car' | 'mtb' | 'roadbike' | 'walk';

export type RouteOptions = {
  /**
   * Multiplies the time of motorway edges when choosing a route, so the route
   * prefers ordinary roads and falls back to a motorway only where the map has
   * no other way through. 1 is the fastest route. Not a hard ban: on a sparse
   * network a hard ban can disconnect the start from everywhere.
   */
  freewayPenalty?: number;
  /** Leaves motorway and motorway-link edges out entirely (bikes, walking). */
  noMotorways?: boolean;
  /**
   * Scenic weighting for car routes ("scenic / back roads"): winding roads and climbing
   * roads cost less time, straight roads cost a little more, and motorways cost more
   * again on top of `freewayPenalty`. It changes which roads win, never the drawn time.
   */
  scenic?: boolean;
  /**
   * "Prefer main roads" for car routes: local streets cost more time in the choice
   * (collectors a little more), so the route keeps to motorways and main roads and
   * uses local streets only to reach them. It changes which roads win, never the
   * drawn time. Ignored when `scenic` is on.
   */
  preferMain?: boolean;
  /**
   * Points to keep away from ("Find a new way" around a road report): an edge that
   * passes within `radiusM` of a point costs much more time in the choice, so the
   * car goes around when the map has another way through. Car routes only. Not a
   * hard ban: with no other way the route still uses that road.
   */
  avoid?: { points: LngLat[]; radiusM: number };
  /**
   * Height in metres at a point, for the climbing bonus of scenic routes. Return null
   * where no height is known. Without it, scenic routes still favour winding roads.
   */
  elevation?: (lng: number, lat: number) => number | null;
  /**
   * Fixed average speed in km/h for the whole trip, for modes whose time comes
   * from a stated pace instead of road speed limits. The route then takes the
   * shortest distance, sets the time from that pace and reports no speed limits.
   */
  fixedSpeedKph?: number;
  /**
   * Who is travelling. Cars keep motorways and one-way streets. Mountain bikes
   * skip motorways, footways and one-way streets against the flow. Road bikes
   * also skip rough tracks and rough trails. Walkers skip motorways and barred
   * paths, and may walk either way along a one-way street. Rides and walks also
   * consider every nearby start and end node instead of only the nearest.
   */
  profile?: TravelProfile;
};

export type SpeedLimitUse = {
  /** Speed limit in km/h. */
  kph: number;
  /** Metres of the drive under this limit. */
  metres: number;
};

/**
 * A stretch of the route with a posted limit from OpenStreetMap `maxspeed`.
 * Stretches with only a road-class default have no span: a default is not a
 * posted sign, so guidance shows nothing there rather than a guessed number.
 */
export type SpeedLimitSpan = {
  /** Start of the stretch, in route metres from the start. */
  fromM: number;
  /** End of the stretch, in route metres from the start. */
  toM: number;
  /** Posted limit in km/h. */
  kph: number;
};

/**
 * Turn lanes of a tagged road, in route metres from the start of the route. The lanes sit
 * at the end of the road, for the junction the road leads to.
 */
export type LaneSpan = {
  /** Start of the tagged road, in route metres from the start. */
  fromM: number;
  /** End of the tagged road, in route metres from the start. */
  toM: number;
  /** Lanes left to right from the driver's view. */
  lanes: TurnLane[];
};

export type RouteResult = {
  coordinates: LngLat[];
  distanceM: number;
  durationS: number;
  freewayM: number;
  /** Metres ridden or walked on off-road trails, shared paths and tracks. */
  offroadM: number;
  /** Speed limits used by the chosen roads, lowest first. */
  speedLimits: SpeedLimitUse[];
  /** Posted limits in route order, in route metres from the start. Signed roads only. */
  speedLimitSpans: SpeedLimitSpan[];
  /** Turn lanes in route order, in route metres from the start. Roads with OpenStreetMap `turn:lanes` only. */
  laneSpans: LaneSpan[];
  /** Road groups in route order, in route metres from the start. Main roads (motorways and arterials) never match a 4WD track way. */
  roadClassSpans: RoadClassSpan[];
};

/** Road group over a stretch of the route, in route metres from the start. */
export type RoadClassSpan = { fromM: number; toM: number; roadClass: RoadClass };

/** Most intermediate stops a route or an invite link can carry. */
export const MAX_ROUTE_STOPS = 20;

/**
 * Speeds in km/h when OSM has no usable maxspeed for a road class. A residential
 * street with no signed limit uses the Australian urban default, 50 km/h; a
 * signed 40 km/h school or estate limit is kept because maxspeed wins over this
 * table. `class: 'residential'` is the class the statewide fixture's suburban
 * streets carry, so a way with only a class still gets a sane speed.
 */
const CLASS_SPEEDS: Record<string, number> = {
  motorway: 100,
  motorway_link: 50,
  trunk: 90,
  trunk_link: 50,
  primary: 70,
  primary_link: 40,
  secondary: 60,
  secondary_link: 40,
  tertiary: 50,
  tertiary_link: 40,
  residential: 50,
  living_street: 15,
  unclassified: 50,
  local: 40,
};

const APPROACH_SPEED_MPS = 50 / 3.6;
/** Limits used for less than this (junction links, a few metres) are left out of the drive summary. */
const MIN_SPEED_LIMIT_M = 50;/** "Prefer main roads" time multipliers used to choose a route. The time shown stays real. */
const PREFER_MAIN_WEIGHT: Record<RoadClass, number> = { main: 1, collector: 1.2, minor: 2 };
/** Time multiplier for an edge that passes a road report the driver asked to avoid. */
const AVOID_PENALTY = 40;

/** Metres from point p to the straight segment a–b, on the local flat plane. */
export function pointToSegmentM(p: LngLat, a: LngLat, b: LngLat): number {
  const perDegLng = 111_320 * Math.cos((p[1] * Math.PI) / 180);
  const perDegLat = 110_540;
  const ax = (a[0] - p[0]) * perDegLng;
  const ay = (a[1] - p[1]) * perDegLat;
  const bx = (b[0] - p[0]) * perDegLng;
  const by = (b[1] - p[1]) * perDegLat;
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/** The road group of a way, from its highway tag or, when that is missing, its class. */
function roadClassOf(props: RoadProps): RoadClass {
  const kind = String(props.highway ?? props.class ?? '');
  if (/^(motorway|trunk|primary|secondary)(_link)?$/.test(kind)) return 'main';
  if (/^tertiary(_link)?$/.test(kind)) return 'collector';
  return 'minor';
}

/** The posted limit in km/h from OpenStreetMap maxspeed, or null when the road has no usable tag. */
function postedSpeedKph(props: RoadProps): number | null {
  const raw = props.maxspeed;
  if (raw != null && raw !== '') {
    const match = String(raw).trim().match(/^(\d+(?:\.\d+)?)(?:\s*(km\/h|kph|mph))?$/i);
    if (match) {
      const value = parseFloat(match[1]);
      const unit = (match[2] ?? '').toLowerCase();
      const kph = unit === 'mph' ? value * 1.60934 : value;
      if (kph > 0 && kph < 160) return kph;
    }
  }
  return null;
}

/** Turn-lane words kept from OpenStreetMap `turn:lanes`; words outside this list are dropped, never guessed. */
const TURN_LANE_WORDS = new Set([
  'left', 'slight_left', 'sharp_left', 'through', 'right', 'slight_right',
  'sharp_right', 'reverse', 'merge_to_left', 'merge_to_right',
]);
/** Most lanes a strip shows; more than this is not a lane strip. */
const MAX_LANE_COUNT = 8;

/**
 * Reads an OpenStreetMap `turn:lanes` value: lanes from left to right in the driver's
 * view, separated by `|`, each lane listing its turn words with `;`. Unknown words are
 * dropped, and an empty lane (or `none`) is a lane with no arrow. Returns null when the
 * value is not a lane strip: fewer than two lanes, more than eight, or no known word.
 */
export function parseTurnLanes(value: string | null | undefined): TurnLane[] | null {
  if (!value) return null;
  const parts = String(value).split('|');
  if (parts.length < 2 || parts.length > MAX_LANE_COUNT) return null;
  const lanes = parts.map((part) => {
    const words: string[] = [];
    for (const raw of part.split(';')) {
      const word = raw.trim().toLowerCase();
      if (TURN_LANE_WORDS.has(word) && !words.includes(word)) words.push(word);
    }
    return words;
  });
  return lanes.some((lane) => lane.length > 0) ? lanes : null;
}

/** Whether two lane strips hold the same words, so neighbouring edges of one road merge. */
function sameTurnLanes(a: TurnLane[], b: TurnLane[]): boolean {
  return a.length === b.length && a.every((lane, i) => lane.length === b[i].length && lane.every((word, j) => word === b[i][j]));
}

function speedMps(props: RoadProps): number {
  const posted = postedSpeedKph(props);
  if (posted != null) return posted / 3.6;
  const highway = props.highway ?? '';
  if (highway && CLASS_SPEEDS[highway]) return CLASS_SPEEDS[highway] / 3.6;
  return (CLASS_SPEEDS[props.class ?? ''] ?? 40) / 3.6;
}

export function nodeKey(lng: number, lat: number): string {
  return `${lng.toFixed(5)},${lat.toFixed(5)}`;
}

/**
 * Builds one routing graph from road ways. Ways with the same `osm_id` are added
 * once, so a merged list of the CBD fixture and the state highways fixture does
 * not double the shared motorways.
 *
 * With `twoWay: true`, a one-way way also gets an edge in the other direction
 * marked `against: true`. The route function then decides who may use it: walkers
 * may, cars and bikes may not. Without the option (the default) a one-way way is
 * one edge, as before.
 */
type GraphBuilder = { add: (feature: RoadFeature) => void; finish: () => Graph };

/** The state of one graph build, with each feature added by `add`. */
function graphBuilder(options: { twoWay?: boolean }): GraphBuilder {
  const adjacency = new Map<string, Edge[]>();
  const coordinates = new Map<string, LngLat>();
  const seen = new Set<string>();

  const add = (from: string, edge: Edge) => {
    const list = adjacency.get(from);
    if (list) list.push(edge);
    else adjacency.set(from, [edge]);
  };

  const addFeature = (feature: RoadFeature) => {
    const props = feature.properties ?? {};
    if (!feature.geometry || feature.geometry.type !== 'LineString') return;
    if (!props.highway && !props.class) return;
    if (props.osm_id != null) {
      const id = String(props.osm_id);
      if (seen.has(id)) return;
      seen.add(id);
    }
    let coords = feature.geometry.coordinates;
    if (!coords || coords.length < 2) return;
    if (props.reversed) coords = [...coords].reverse();
    const speed = speedMps(props);
    const speedKph = Math.round(speed * 3.6);
    const roadClass = roadClassOf(props);
    const posted = postedSpeedKph(props);
    const postedPart = posted == null ? {} : { postedKph: Math.round(posted) };
    const freeway = String(props.highway ?? props.class ?? '').startsWith('motorway');
    // Sinuosity of the whole road feature: winding roads score near 1, straight ones 0.
    // Measured on the whole feature, because each graph edge is only one short step.
    let featureLen = 0;
    for (let i = 0; i < coords.length - 1; i++) featureLen += metresBetween(coords[i], coords[i + 1]);
    const endToEnd = metresBetween(coords[0], coords[coords.length - 1]);
    const sinuosity = endToEnd > 30 ? featureLen / endToEnd : 1;
    const winding = Math.min(1, Math.max(0, (sinuosity - 1.03) / 0.45));
    const oneway = props.oneway === true;
    // Turn lanes for travel along the way and against it. A one-way road tagged
    // oneway=-1 has its travel lanes stored on the backward side; the reversal above
    // puts them on the edge the car drives.
    let lanesFwd = parseTurnLanes(props.turnLanes);
    let lanesBack = parseTurnLanes(props.turnLanesBackward);
    if (props.reversed) {
      const swap = lanesFwd;
      lanesFwd = lanesBack;
      lanesBack = swap;
    }
    const lanesFwdPart = lanesFwd ? { lanes: lanesFwd } : {};
    const lanesBackPart = lanesBack ? { lanes: lanesBack } : {};
    const flags = {
      ...(props.rough === true ? { rough: true } : {}),
      ...(props.noBike === true ? { noBike: true } : {}),
      ...(props.noWalk === true ? { noWalk: true } : {}),
      ...(props.offroad === true ? { offroad: true } : {}),
    };

    for (let i = 0; i < coords.length - 1; i++) {
      const a = coords[i];
      const b = coords[i + 1];
      const ka = nodeKey(a[0], a[1]);
      const kb = nodeKey(b[0], b[1]);
      if (ka === kb) continue;
      if (!coordinates.has(ka)) coordinates.set(ka, a);
      if (!coordinates.has(kb)) coordinates.set(kb, b);
      const metres = metresBetween(a, b);
      const seconds = metres / speed;
      const windingPart = winding > 0 ? { winding } : {};
      add(ka, { to: kb, metres, seconds, freeway, speedKph, roadClass, ...postedPart, ...windingPart, ...flags, ...lanesFwdPart });
      if (!oneway) add(kb, { to: ka, metres, seconds, freeway, speedKph, roadClass, ...postedPart, ...windingPart, ...flags, ...lanesBackPart });
      else if (options.twoWay) add(kb, { to: ka, metres, seconds, freeway, speedKph, roadClass, ...postedPart, against: true, ...windingPart, ...flags, ...lanesBackPart });
    }
  };

  return { add: addFeature, finish: () => ({ adjacency, coordinates, keys: [...coordinates.keys()] }) };
}

export function buildGraph(features: RoadFeature[], options: { twoWay?: boolean } = {}): Graph {
  const builder = graphBuilder(options);
  for (const feature of features) builder.add(feature);
  return builder.finish();
}

let yieldChannel: MessageChannel | null = null;
let yieldResolve: (() => void) | null = null;

/** Lets the browser paint and take taps between chunks of work. */
function yieldToMain(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (scheduler?.yield) return scheduler.yield();
  if (typeof window === 'undefined') return new Promise((resolve) => setTimeout(resolve, 0));
  return new Promise((resolve) => {
    if (!yieldChannel) {
      yieldChannel = new MessageChannel();
      yieldChannel.port1.onmessage = () => {
        const next = yieldResolve;
        yieldResolve = null;
        next?.();
      };
    }
    yieldResolve = resolve;
    yieldChannel.port2.postMessage(null);
  });
}

/**
 * The same graph as `buildGraph`, built in chunks: after every `chunk` features the
 * build pauses for a moment so the page can paint and take taps while the road graph
 * of a long trip is built from the state road file. Same features in the same order,
 * so the graph is identical.
 */
export async function buildGraphChunked(
  features: RoadFeature[],
  options: { twoWay?: boolean } = {},
  chunk = 500,
): Promise<Graph> {
  const builder = graphBuilder(options);
  const size = Math.max(1, Math.floor(chunk));
  for (let i = 0; i < features.length; i++) {
    builder.add(features[i]);
    if ((i + 1) % size === 0) await yieldToMain();
  }
  return builder.finish();
}

/** Closest graph node to a point. Linear over the nodes; a few milliseconds at state size. */
export function nearestNode(graph: Graph, point: LngLat): string | null {
  const cos = Math.cos((point[1] * Math.PI) / 180);
  let best: string | null = null;
  let bestD = Infinity;
  for (const key of graph.keys) {
    const c = graph.coordinates.get(key);
    if (!c) continue;
    const dx = (c[0] - point[0]) * cos;
    const dy = c[1] - point[1];
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = key;
    }
  }
  return best;
}

class MinHeap {
  private costs: number[] = [];
  private items: string[] = [];

  get size(): number {
    return this.items.length;
  }

  push(cost: number, item: string) {
    this.costs.push(cost);
    this.items.push(item);
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.costs[parent] <= this.costs[i]) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  pop(): [number, string] | null {
    if (this.items.length === 0) return null;
    const cost = this.costs[0];
    const item = this.items[0];
    const lastCost = this.costs.pop() as number;
    const lastItem = this.items.pop() as string;
    if (this.items.length > 0) {
      this.costs[0] = lastCost;
      this.items[0] = lastItem;
      let i = 0;
      for (;;) {
        const left = i * 2 + 1;
        const right = left + 1;
        let smallest = i;
        if (left < this.items.length && this.costs[left] < this.costs[smallest]) smallest = left;
        if (right < this.items.length && this.costs[right] < this.costs[smallest]) smallest = right;
        if (smallest === i) break;
        this.swap(i, smallest);
        i = smallest;
      }
    }
    return [cost, item];
  }

  private swap(a: number, b: number) {
    const c = this.costs[a];
    this.costs[a] = this.costs[b];
    this.costs[b] = c;
    const t = this.items[a];
    this.items[a] = this.items[b];
    this.items[b] = t;
  }
}

/** Up to this many nearby start and end nodes are tried for a ride or walk. */
const NEAREST_START_CANDIDATES = 12;
const NEAREST_GOAL_CANDIDATES = 32;
/** A ride or walk starts at a node within this distance of the start point, and ends within this distance of the destination. */
const START_CANDIDATE_MAX_M = 1000;
const GOAL_CANDIDATE_MAX_M = 2500;
/** Rides and walks may try other nodes within this distance of the closest node (isolated stubs, both sides of a road). */
const NONCAR_CANDIDATE_MARGIN_M = 250;
/**
 * How much farther than the closest node a car start or end may be. That covers the
 * opposite carriageway of a divided road or the next corner (about 1 km away at Melton)
 * without letting a car finish with a straight off-road hop to a far-away road.
 */
const CAR_CANDIDATE_MARGIN_M = 250;

/**
 * The closest graph nodes to a point, nearest first, with their true distance
 * in metres. Linear over all nodes once; used by rides and walks, which try
 * several start and end nodes so a short isolated path stub near the start or
 * destination cannot block the route.
 */
export function nearestNodes(
  graph: Graph,
  point: LngLat,
  limit: number,
  maxMetres = Infinity,
): { key: string; metres: number }[] {
  const cos = Math.cos((point[1] * Math.PI) / 180);
  // Cheap degree window first, so far-away nodes never enter the list.
  const maxDeg = Number.isFinite(maxMetres) ? maxMetres / 110_000 : Infinity;
  const best: { key: string; d: number }[] = [];
  for (const key of graph.keys) {
    const c = graph.coordinates.get(key);
    if (!c) continue;
    const dx = (c[0] - point[0]) * cos;
    const dy = c[1] - point[1];
    if (dx > maxDeg || -dx > maxDeg || dy > maxDeg || -dy > maxDeg) continue;
    const d = dx * dx + dy * dy;
    if (best.length === limit && d >= best[best.length - 1].d) continue;
    best.push({ key, d });
    let i = best.length - 1;
    while (i > 0 && best[i].d < best[i - 1].d) {
      const t = best[i];
      best[i] = best[i - 1];
      best[i - 1] = t;
      i--;
    }
    if (best.length > limit) best.pop();
  }
  const out: { key: string; metres: number }[] = [];
  for (const b of best) {
    const metres = metresBetween(point, graph.coordinates.get(b.key) as LngLat);
    if (metres <= maxMetres) out.push({ key: b.key, metres });
  }
  return out;
}

/** Whether a travel profile may use an edge. Cars keep motorways and one-way streets, never against the flow. */
function edgeAllowed(edge: Edge, profile: TravelProfile, noMotorways: boolean): boolean {
  if (noMotorways && edge.freeway) return false;
  if (profile === 'mtb' || profile === 'roadbike') {
    if (edge.noBike || edge.against) return false;
    if (profile === 'roadbike' && edge.rough) return false;
  } else if (profile === 'walk') {
    if (edge.noWalk) return false;
  } else if (edge.against) {
    return false;
  }
  return true;
}

/**
 * The closest nodes to a point for a car start or end: those within CAR_CANDIDATE_MARGIN_M
 * of the nearest one, so a divided road or town junction offers both directions.
 */
function carNodes(graph: Graph, point: LngLat, limit: number): { key: string; metres: number }[] {
  const near = nearestNodes(graph, point, limit, Infinity);
  if (near.length === 0) return near;
  const maxMetres = near[0].metres + CAR_CANDIDATE_MARGIN_M;
  return near.filter((n) => n.metres <= maxMetres);
}

/** Closest nodes to a ride or walk end, limited to those near the closest one. */
function rideNodes(graph: Graph, point: LngLat, limit: number, maxMetres: number): { key: string; metres: number }[] {
  const near = nearestNodes(graph, point, limit, maxMetres);
  if (near.length === 0) return near;
  const margin = near[0].metres + NONCAR_CANDIDATE_MARGIN_M;
  return near.filter((n) => n.metres <= margin);
}

/**
 * Route over the graph. With no profile (or profile "car") this is the driving
 * route: fastest by road speed limits, motorways allowed unless `noMotorways`
 * or `freewayPenalty` says otherwise. `preferMain` keeps the car on main roads
 * by charging local streets more time in the choice. The ride and walk profiles leave
 * motorways out and honour the trail flags on each edge. Every profile weighs
 * all nearby start and end nodes together with the straight approach leg, so a
 * route can begin on the connected road or trail even when an isolated stub is
 * closer, and a car heading to a town beside a one-way freeway can take the
 * carriageway that leads there instead of passing the exits and coming back.
 * The last few metres from the graph to the exact point are a straight
 * approach leg, counted in distance and time.
 */
export function route(graph: Graph, from: LngLat, to: LngLat, options: RouteOptions = {}): RouteResult | null {
  if (metresBetween(from, to) <= 1) {
    return { coordinates: [from], distanceM: 0, durationS: 0, freewayM: 0, offroadM: 0, speedLimits: [], speedLimitSpans: [], laneSpans: [], roadClassSpans: [] };
  }
  const profile: TravelProfile = options.profile ?? 'car';
  const fixedMps = options.fixedSpeedKph && options.fixedSpeedKph > 0 ? options.fixedSpeedKph / 3.6 : null;
  const noMotorways = options.noMotorways === true || profile !== 'car';
  const penalty = options.freewayPenalty ?? 1;
  // Scenic weighting is for car routes only; fixed-pace rides and walks keep minimising distance.
  const scenic = options.scenic === true && !fixedMps;
  // "Prefer main roads" is for car routes only too, and Scenic / back roads wins when both are set.
  const preferMain = options.preferMain === true && profile === 'car' && !fixedMps && !scenic;
  // "Find a new way" around a road report: car routes only.
  const avoid = options.avoid && options.avoid.points.length > 0 && options.avoid.radiusM > 0 && profile === 'car' && !fixedMps ? options.avoid : null;
  const approachSpeed = fixedMps ?? APPROACH_SPEED_MPS;
  const approachCost = (metres: number) => (fixedMps ? metres : metres / APPROACH_SPEED_MPS);

  const best = new Map<string, number>();
  const previous = new Map<string, string>();
  const viaEdge = new Map<string, Edge>();
  const heap = new MinHeap();
  const goalMetres = new Map<string, number>();

  // Bikes and walks only look within the fixed distance caps. Cars also weigh the nearest
  // nodes within CAR_CANDIDATE_MARGIN_M of the closest one, even far from the start point:
  // a town beside a one-way freeway then gets the carriageway that actually leads there
  // instead of passing every exit and coming back. The straight approach leg is counted.
  const nearOnly = profile !== 'car';
  const starts = nearOnly
    ? rideNodes(graph, from, NEAREST_START_CANDIDATES, START_CANDIDATE_MAX_M)
    : carNodes(graph, from, NEAREST_START_CANDIDATES);
  if (starts.length === 0) return null;
  for (const s of starts) {
    const cost = approachCost(s.metres);
    if (cost < (best.get(s.key) ?? Infinity)) {
      best.set(s.key, cost);
      heap.push(cost, s.key);
    }
  }
  const goals = nearOnly
    ? rideNodes(graph, to, NEAREST_GOAL_CANDIDATES, GOAL_CANDIDATE_MAX_M)
    : carNodes(graph, to, NEAREST_GOAL_CANDIDATES);
  for (const g of goals) goalMetres.set(g.key, g.metres);
  if (goalMetres.size === 0) return null;

  let bestTotal = Infinity;
  let bestGoal: string | null = null;
  while (heap.size > 0) {
    const popped = heap.pop();
    if (!popped) break;
    const [cost, key] = popped;
    if (cost > (best.get(key) ?? Infinity)) continue;
    if (cost >= bestTotal) break;
    const gm = goalMetres.get(key);
    if (gm !== undefined) {
      const total = cost + approachCost(gm);
      if (total < bestTotal) {
        bestTotal = total;
        bestGoal = key;
      }
    }
    for (const edge of graph.adjacency.get(key) ?? []) {
      if (!edgeAllowed(edge, profile, noMotorways)) continue;
      // A fixed-pace trip minimises distance, because time is distance over that pace.
      let weight = fixedMps ? edge.metres : edge.freeway ? edge.seconds * penalty : edge.seconds;
      if (scenic) {
        if (edge.freeway) {
          // A second penalty on top of freewayPenalty: scenic routes only use a motorway when there is no other way.
          weight *= 1.5;
        } else {
          const windy = edge.winding ?? 0;
          weight *= 1 - 0.7 * windy;
          if (options.elevation) {
            const a = graph.coordinates.get(key);
            const b = graph.coordinates.get(edge.to);
            if (a && b) {
              const e0 = options.elevation(a[0], a[1]);
              const em = options.elevation((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
              const e1 = options.elevation(b[0], b[1]);
              if (e0 !== null && em !== null && e1 !== null) {
                const climb = Math.max(0, em - e0) + Math.max(0, e1 - em);
                const climbPerKm = climb / Math.max(edge.metres / 1000, 0.05);
                weight *= 1 - 0.3 * Math.min(1, climbPerKm / 35);
              }
            }
          }
          // Straight roads cost more, so a twisting road wins over a straight run at a similar pace.
          if (windy < 0.08) weight *= 1.5;
        }
      } else if (preferMain) {
        // Local streets cost extra time in the choice, so the car keeps to main roads where it can.
        weight *= PREFER_MAIN_WEIGHT[edge.roadClass ?? 'main'];
      }
      if (avoid) {
        const a = graph.coordinates.get(key);
        const b = graph.coordinates.get(edge.to);
        if (a && b && avoid.points.some((p) => pointToSegmentM(p, a, b) <= avoid.radiusM)) weight *= AVOID_PENALTY;
      }
      const next = cost + weight;
      if (next < (best.get(edge.to) ?? Infinity)) {
        best.set(edge.to, next);
        previous.set(edge.to, key);
        viaEdge.set(edge.to, edge);
        heap.push(next, edge.to);
      }
    }
  }

  if (!bestGoal) return null;
  const keys: string[] = [bestGoal];
  while (previous.has(keys[keys.length - 1])) {
    keys.push(previous.get(keys[keys.length - 1]) as string);
  }
  keys.reverse();

  const coordinates: LngLat[] = [];
  let distanceM = 0;
  let durationS = 0;
  let freewayM = 0;
  let offroadM = 0;
  const speedMetres = new Map<number, number>();
  const speedLimitSpans: SpeedLimitSpan[] = [];
  const laneSpans: LaneSpan[] = [];
  const roadClassSpans: RoadClassSpan[] = [];

  const first = graph.coordinates.get(keys[0]);
  if (first) {
    coordinates.push(first);
    const approach = metresBetween(from, first);
    if (approach > 15) {
      coordinates.unshift(from);
      distanceM += approach;
      durationS += approach / approachSpeed;
    }
  }
  for (let i = 1; i < keys.length; i++) {
    const point = graph.coordinates.get(keys[i]);
    if (!point) continue;
    coordinates.push(point);
    const edge = viaEdge.get(keys[i]);
    if (edge) {
      const spanStart = distanceM;
      distanceM += edge.metres;
      if (!fixedMps) durationS += edge.seconds;
      if (edge.freeway) freewayM += edge.metres;
      if (edge.offroad) offroadM += edge.metres;
      if (!fixedMps) speedMetres.set(edge.speedKph, (speedMetres.get(edge.speedKph) ?? 0) + edge.metres);
      if (!fixedMps && edge.postedKph != null) {
        speedLimitSpans.push({ fromM: spanStart, toM: distanceM, kph: edge.postedKph });
      }
      if (!fixedMps && edge.lanes) {
        // One road can be many edges: neighbouring edges with the same lanes make one span.
        const lastLane = laneSpans[laneSpans.length - 1];
        if (lastLane && lastLane.toM === spanStart && sameTurnLanes(lastLane.lanes, edge.lanes)) lastLane.toM = distanceM;
        else laneSpans.push({ fromM: spanStart, toM: distanceM, lanes: edge.lanes });
      }
      const roadClass = edge.roadClass ?? 'minor';
      const lastClass = roadClassSpans[roadClassSpans.length - 1];
      if (lastClass && lastClass.toM === spanStart && lastClass.roadClass === roadClass) lastClass.toM = distanceM;
      else roadClassSpans.push({ fromM: spanStart, toM: distanceM, roadClass });
    }
  }
  const last = coordinates[coordinates.length - 1];
  if (last) {
    const approach = metresBetween(last, to);
    if (approach > 15) {
      coordinates.push(to);
      distanceM += approach;
      durationS += approach / approachSpeed;
    }
  }
  // A fixed-pace trip is the whole distance at that pace; road limits do not apply.
  if (fixedMps) durationS = distanceM / fixedMps;
  const speedLimits: SpeedLimitUse[] = fixedMps
    ? []
    : [...speedMetres.entries()]
        .filter(([, metres]) => metres >= MIN_SPEED_LIMIT_M)
        .map(([kph, metres]) => ({ kph, metres }))
        .sort((a, b) => a.kph - b.kph);
  return { coordinates, distanceM, durationS, freewayM, offroadM, speedLimits, speedLimitSpans, laneSpans, roadClassSpans };
}

/** Joins routes end to end into one route, without duplicating the shared point. */
export function combineRoutes(parts: RouteResult[]): RouteResult {
  const coordinates: LngLat[] = [];
  const limits = new Map<number, number>();
  const speedLimitSpans: SpeedLimitSpan[] = [];
  const laneSpans: LaneSpan[] = [];
  const roadClassSpans: RoadClassSpan[] = [];
  let distanceM = 0;
  let durationS = 0;
  let freewayM = 0;
  let offroadM = 0;
  for (const part of parts) {
    for (const point of part.coordinates) {
      const last = coordinates[coordinates.length - 1];
      if (last && last[0] === point[0] && last[1] === point[1]) continue;
      coordinates.push(point);
    }
    distanceM += part.distanceM;
    durationS += part.durationS;
    freewayM += part.freewayM;
    offroadM += part.offroadM;
    for (const limit of part.speedLimits) {
      limits.set(limit.kph, (limits.get(limit.kph) ?? 0) + limit.metres);
    }
    // Each leg's signed stretches move along by the distance of the legs before it.
    const offsetM = distanceM - part.distanceM;
    for (const span of part.speedLimitSpans ?? []) {
      speedLimitSpans.push({ fromM: span.fromM + offsetM, toM: span.toM + offsetM, kph: span.kph });
    }
    for (const span of part.laneSpans ?? []) {
      const fromM = span.fromM + offsetM;
      const toM = span.toM + offsetM;
      const lastLane = laneSpans[laneSpans.length - 1];
      if (lastLane && Math.abs(lastLane.toM - fromM) < 0.01 && sameTurnLanes(lastLane.lanes, span.lanes)) lastLane.toM = toM;
      else laneSpans.push({ fromM, toM, lanes: span.lanes });
    }
    for (const span of part.roadClassSpans ?? []) {
      const fromM = span.fromM + offsetM;
      const toM = span.toM + offsetM;
      const lastClass = roadClassSpans[roadClassSpans.length - 1];
      if (lastClass && Math.abs(lastClass.toM - fromM) < 0.01 && lastClass.roadClass === span.roadClass) lastClass.toM = toM;
      else roadClassSpans.push({ fromM, toM, roadClass: span.roadClass });
    }
  }
  const speedLimits: SpeedLimitUse[] = [...limits.entries()]
    .map(([kph, metres]) => ({ kph, metres }))
    .sort((a, b) => a.kph - b.kph);
  return { coordinates, distanceM, durationS, freewayM, offroadM, speedLimits, speedLimitSpans, laneSpans, roadClassSpans };
}

/**
 * Routes from `from` to `to` through every stop in the order given. Each leg is
 * found with the same options; if any leg cannot be routed, the whole route is
 * null. Stops are never reordered.
 */
export function routeVia(
  graph: Graph,
  from: LngLat,
  via: LngLat[],
  to: LngLat,
  options: RouteOptions = {},
): RouteResult | null {
  if (via.length === 0) return route(graph, from, to, options);
  const parts: RouteResult[] = [];
  let previous = from;
  for (const next of [...via, to]) {
    const part = route(graph, previous, next, options);
    if (!part) return null;
    parts.push(part);
    previous = next;
  }
  return combineRoutes(parts);
}

export type CarReachability = {
  /** Whether a car can finish at this point: one of its car end nodes is reachable. */
  canReach(to: LngLat): boolean;
};

/**
 * One-pass car reachability from a start point, using the same start nodes and
 * allowed edges as `route()` with the car profile. It answers "can a car get
 * there at all?" for many destinations without running a search for each one;
 * `route()` returns null for a destination exactly when `canReach` is false.
 */
export function carReachability(graph: Graph, from: LngLat): CarReachability {
  const best = new Map<string, number>();
  const heap = new MinHeap();
  for (const s of carNodes(graph, from, NEAREST_START_CANDIDATES)) {
    const cost = s.metres / APPROACH_SPEED_MPS;
    if (cost < (best.get(s.key) ?? Infinity)) {
      best.set(s.key, cost);
      heap.push(cost, s.key);
    }
  }
  const reachable = new Set<string>();
  while (heap.size > 0) {
    const popped = heap.pop();
    if (!popped) break;
    const [cost, key] = popped;
    if (cost > (best.get(key) ?? Infinity)) continue;
    reachable.add(key);
    for (const edge of graph.adjacency.get(key) ?? []) {
      if (!edgeAllowed(edge, 'car', false)) continue;
      const next = cost + edge.seconds;
      if (next < (best.get(edge.to) ?? Infinity)) {
        best.set(edge.to, next);
        heap.push(next, edge.to);
      }
    }
  }
  return {
    canReach(to: LngLat) {
      for (const g of carNodes(graph, to, NEAREST_GOAL_CANDIDATES)) {
        if (reachable.has(g.key)) return true;
      }
      return false;
    },
  };
}

export type RouteProjection = {
  /** Metres from the point to its closest place on the line. */
  offRouteM: number;
  /** Metres along the line from the start to that closest place. */
  alongM: number;
};

/**
 * Where a point sits relative to a route: how far off it is, and how far along
 * it. Local flat projection is accurate to well under a metre over the segment
 * lengths here, and segment lengths use the same great-circle formula as the
 * route total so the two distances add up.
 */
export function projectOntoRoute(coordinates: LngLat[], point: LngLat): RouteProjection | null {
  if (coordinates.length === 0) return null;
  if (coordinates.length === 1) return { offRouteM: metresBetween(coordinates[0], point), alongM: 0 };
  const cos = Math.cos((point[1] * Math.PI) / 180);
  const perDegLng = 111_320 * cos;
  const perDegLat = 110_540;
  let along = 0;
  let best: RouteProjection | null = null;
  for (let i = 0; i < coordinates.length - 1; i++) {
    const a = coordinates[i];
    const b = coordinates[i + 1];
    const ax = (a[0] - point[0]) * perDegLng;
    const ay = (a[1] - point[1]) * perDegLat;
    const bx = (b[0] - point[0]) * perDegLng;
    const by = (b[1] - point[1]) * perDegLat;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
    const px = ax + t * dx;
    const py = ay + t * dy;
    const off = Math.hypot(px, py);
    const segment = metresBetween(a, b);
    if (!best || off < best.offRouteM) {
      best = { offRouteM: off, alongM: along + t * segment };
    }
    along += segment;
  }
  return best;
}
