/**
 * A compact numeric graph for rides and walks.
 *
 * The statewide trail and connector-road fixture has around 290,000 ways and
 * 760,000 distinct coordinates. Turning every coordinate into a node with an
 * Edge object (what buildGraph does for the car graphs) takes seconds and
 * hundreds of megabytes, so this graph keeps only junctions and way ends as
 * nodes and stores each stretch between them as one edge with its shape. The
 * numbers live in typed arrays, which keeps a second route fast and the memory
 * small enough for a phone browser.
 *
 * It has the same rules as route() with a non-car profile: no motorways,
 * mountain bikes skip footways and one-way streets against the flow, road bikes
 * also skip rough tracks, steps and rough trails, walkers skip barred paths and
 * may go either way on a one-way street.
 */
import { metresBetween, type LngLat } from './geo.ts';
import { combineRoutes, type RoadFeature, type RouteResult } from './network.ts';

/** Edge flags stored per way. */
const W_ONEWAY = 1;
const W_REVERSED = 2;
/** Per-direction adjacency flags. */
const D_FREEWAY = 4;
const D_ROUGH = 8;
const D_NO_BIKE = 16;
const D_NO_WALK = 32;
const D_OFFROAD = 64;
const D_AGAINST = 128;

const START_CANDIDATES = 12;
const GOAL_CANDIDATES = 32;
const START_MAX_M = 1000;
const GOAL_MAX_M = 2500;
/** Rides and walks try other nodes only within this distance of the closest node. */
const CANDIDATE_MARGIN_M = 250;
const CELL = 0.01;
const APPROACH_SPEED_MPS = 50 / 3.6;

type ChainEdge = {
  a: number;
  b: number;
  metres: number;
  /** D_* flags shared by both directions (freeway, rough, no-bike, no-walk, offroad). */
  flags: number;
  coords: LngLat[];
  reverseAllowed: boolean;
  /** One-way way: its reverse slot (when built with twoWay) is against the flow. */
  oneway: boolean;
};

export type FastGraph = {
  nodes: LngLat[];
  /** CSR adjacency: slots [offsets[u], offsets[u+1]). */
  offsets: Int32Array;
  edgeOf: Int32Array;
  flagsOf: Uint8Array;
  edges: ChainEdge[];
  grid: Map<number, number[]>;
  edgeCount: number;
  /**
   * Per node, the profiles that can reach it along an allowed way: bit 1 mountain bike,
   * bit 2 road bike, bit 4 walk. A start needs a way out, a goal a way in.
   */
  inMask: Uint8Array;
};

/** Bit in `FastGraph.inMask` for each profile. */
const PROFILE_BIT: Record<FastRouteOptions['profile'], number> = { mtb: 1, roadbike: 2, walk: 4 };

function coordKey(c: LngLat): number {
  return Math.round(c[0] * 1e5 + 18_000_000) * 40_000_000 + Math.round(c[1] * 1e5 + 9_000_000);
}

function cellKey(lng: number, lat: number): number {
  return Math.floor(lng / CELL) * 20_000 + (Math.floor(lat / CELL) + 5_000);
}

function dirFlags(props: RoadFeature['properties']): number {
  const highway = props.highway ?? props.class ?? '';
  let flags = 0;
  if (highway.startsWith('motorway')) flags |= D_FREEWAY;
  if (props.rough === true) flags |= D_ROUGH;
  if (props.noBike === true) flags |= D_NO_BIKE;
  if (props.noWalk === true) flags |= D_NO_WALK;
  if (props.offroad === true) flags |= D_OFFROAD;
  return flags;
}

/**
 * Builds the compact graph from road/trail features. Coordinates shared by two
 * or more ways, and the two ends of every way, become nodes; the stretches in
 * between become chain edges that keep their full shape for drawing the route.
 */
export function buildFastGraph(features: RoadFeature[], options: { twoWay?: boolean } = {}): FastGraph {
  const twoWay = options.twoWay === true;

  // Pass 1: which coordinates are shared between ways (junctions)?
  const uses = new Map<number, number>();
  for (const f of features) {
    const coords = f.geometry?.coordinates;
    if (!coords || coords.length < 2) continue;
    for (let i = 0; i < coords.length; i++) {
      const k = coordKey(coords[i]);
      const seen = uses.get(k);
      if (seen === undefined) uses.set(k, 1);
      else if (seen === 1) uses.set(k, 2);
    }
  }

  // Pass 2: split each way at junctions into chain edges.
  const nodeIds = new Map<number, number>();
  const nodes: LngLat[] = [];
  const nodeOf = (c: LngLat): number => {
    const k = coordKey(c);
    let id = nodeIds.get(k);
    if (id === undefined) {
      id = nodes.length;
      nodeIds.set(k, id);
      nodes.push(c);
    }
    return id;
  };
  const edges: ChainEdge[] = [];
  for (const f of features) {
    const props = f.properties ?? {};
    let coords = f.geometry?.coordinates;
    if (!coords || coords.length < 2) continue;
    if (props.reversed) coords = [...coords].reverse();
    const flags = dirFlags(props);
    const oneway = props.oneway === true;
    let start = 0;
    for (let i = 1; i < coords.length; i++) {
      const a = coords[i - 1];
      const b = coords[i];
      const isEnd = i === coords.length - 1;
      const shared = uses.get(coordKey(b)) === 2;
      if (!isEnd && !shared) continue;
      if (coordKey(a) === coordKey(b)) {
        start = i;
        continue;
      }
      const slice = coords.slice(start, i + 1);
      let metres = 0;
      for (let j = 1; j < slice.length; j++) metres += metresBetween(slice[j - 1], slice[j]);
      const na = nodeOf(slice[0]);
      const nb = nodeOf(slice[slice.length - 1]);
      if (na !== nb) {
        edges.push({
          a: na,
          b: nb,
          metres,
          flags,
          coords: slice,
          reverseAllowed: !oneway || twoWay,
          oneway,
        });
      }
      start = i;
    }
  }

  // CSR adjacency, with per-direction flags.
  const n = nodes.length;
  const degree = new Int32Array(n);
  for (const e of edges) {
    degree[e.a]++;
    if (e.reverseAllowed) degree[e.b]++;
  }
  const offsets = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) offsets[i + 1] = offsets[i] + degree[i];
  const edgeOf = new Int32Array(offsets[n]);
  const flagsOf = new Uint8Array(offsets[n]);
  const cursor = offsets.slice(0, n);
  for (let id = 0; id < edges.length; id++) {
    const e = edges[id];
    const slotA = cursor[e.a]++;
    edgeOf[slotA] = id;
    flagsOf[slotA] = e.flags;
    if (e.reverseAllowed) {
      const slotB = cursor[e.b]++;
      edgeOf[slotB] = id;
      // The reverse slot of a one-way way is marked against the flow: cars and
      // bikes skip it, walkers may use it.
      flagsOf[slotB] = e.flags | (e.oneway ? D_AGAINST : 0);
    }
  }

  // Which profiles can arrive at each node: the slot at the way's start goes into b,
  // and the reverse slot (when there is one) goes into a.
  const inMask = new Uint8Array(n);
  for (const e of edges) {
    const intoB = e.flags;
    const intoA = e.reverseAllowed ? e.flags | (e.oneway ? D_AGAINST : 0) : -1;
    for (const profile of ['mtb', 'roadbike', 'walk'] as const) {
      const bit = PROFILE_BIT[profile];
      if (allowed(intoB, profile)) inMask[e.b] |= bit;
      if (intoA >= 0 && allowed(intoA, profile)) inMask[e.a] |= bit;
    }
  }

  // Spatial grid over nodes for nearest-node searches.
  const grid = new Map<number, number[]>();
  for (let id = 0; id < n; id++) {
    const key = cellKey(nodes[id][0], nodes[id][1]);
    const list = grid.get(key);
    if (list) list.push(id);
    else grid.set(key, [id]);
  }

  return { nodes, offsets, edgeOf, flagsOf, edges, grid, edgeCount: edges.length, inMask };
}

/**
 * Nearest node ids to a point, up to `limit`, all within `maxMetres` straight line.
 * With `accept`, nodes the test rejects are skipped, so the result can reach past a
 * cluster of ways the profile may not use.
 */
export function nearestNodesFast(graph: FastGraph, point: LngLat, limit: number, maxMetres: number, accept?: (id: number) => boolean): { id: number; metres: number }[] {
  const spanLat = Math.ceil(maxMetres / (CELL * 110_540)) + 1;
  const spanLng = Math.ceil(maxMetres / (CELL * 111_320 * 0.75)) + 1;
  const cx = Math.floor(point[0] / CELL);
  const cy = Math.floor(point[1] / CELL);
  const cos = Math.cos((point[1] * Math.PI) / 180);
  const maxDeg = maxMetres / 110_000;
  const found: { id: number; d: number; metres: number }[] = [];
  for (let ix = cx - spanLng; ix <= cx + spanLng; ix++) {
    for (let iy = cy - spanLat; iy <= cy + spanLat; iy++) {
      const list = graph.grid.get(ix * 20_000 + (iy + 5_000));
      if (!list) continue;
      for (const id of list) {
        if (accept && !accept(id)) continue;
        const c = graph.nodes[id];
        const dx = (c[0] - point[0]) * cos;
        const dy = c[1] - point[1];
        if (dx > maxDeg || -dx > maxDeg || dy > maxDeg || -dy > maxDeg) continue;
        const metres = metresBetween(point, c);
        if (metres > maxMetres) continue;
        if (found.length === limit && metres >= found[found.length - 1].metres) continue;
        found.push({ id, d: dx * dx + dy * dy, metres });
        let i = found.length - 1;
        while (i > 0 && found[i].metres < found[i - 1].metres) {
          const t = found[i];
          found[i] = found[i - 1];
          found[i - 1] = t;
          i--;
        }
        if (found.length > limit) found.pop();
      }
    }
  }
  return found.map((f) => ({ id: f.id, metres: f.metres }));
}

class FastHeap {
  private costs: number[] = [];
  private items: number[] = [];
  get size(): number {
    return this.items.length;
  }
  push(cost: number, item: number) {
    const costs = this.costs;
    const items = this.items;
    costs.push(cost);
    items.push(item);
    let i = items.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (costs[p] <= costs[i]) break;
      [costs[p], costs[i]] = [costs[i], costs[p]];
      [items[p], items[i]] = [items[i], items[p]];
      i = p;
    }
  }
  pop(): [number, number] | null {
    const costs = this.costs;
    const items = this.items;
    if (items.length === 0) return null;
    const cost = costs[0];
    const item = items[0];
    const lc = costs.pop() as number;
    const li = items.pop() as number;
    if (items.length > 0) {
      costs[0] = lc;
      items[0] = li;
      let i = 0;
      const len = items.length;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let s = i;
        if (l < len && costs[l] < costs[s]) s = l;
        if (r < len && costs[r] < costs[s]) s = r;
        if (s === i) break;
        [costs[s], costs[i]] = [costs[i], costs[s]];
        [items[s], items[i]] = [items[i], items[s]];
        i = s;
      }
    }
    return [cost, item];
  }
}

export type FastRouteOptions = {
  profile: 'mtb' | 'roadbike' | 'walk';
  fixedSpeedKph: number;
  /** How far the start or destination may be from a trail node and still connect straight to it. */
  startMaxM?: number;
  goalMaxM?: number;
};

function allowed(flags: number, profile: FastRouteOptions['profile']): boolean {
  if (flags & D_FREEWAY) return false;
  if (profile === 'mtb') return (flags & (D_NO_BIKE | D_AGAINST)) === 0;
  if (profile === 'roadbike') return (flags & (D_NO_BIKE | D_AGAINST | D_ROUGH)) === 0;
  return (flags & D_NO_WALK) === 0;
}

/** True when the profile may leave this node along at least one way. */
function hasAllowedOut(graph: FastGraph, id: number, profile: FastRouteOptions['profile']): boolean {
  for (let slot = graph.offsets[id]; slot < graph.offsets[id + 1]; slot++) {
    if (allowed(graph.flagsOf[slot], profile)) return true;
  }
  return false;
}

/**
 * Closest nodes to a ride or walk end, limited to those near the closest one. Only
 * nodes the profile can use count: a start needs a way out and a goal a way in. Without
 * this, a start or goal inside a footway-only cluster (a park, a mall, a station) would
 * offer only footway nodes to a bike, and the ride would fail as "no route".
 */
function routeNodesFast(
  graph: FastGraph,
  point: LngLat,
  limit: number,
  maxMetres: number,
  profile: FastRouteOptions['profile'],
  asGoal: boolean,
): { id: number; metres: number }[] {
  const bit = PROFILE_BIT[profile];
  const accept = asGoal
    ? (id: number) => (graph.inMask[id] & bit) !== 0
    : (id: number) => hasAllowedOut(graph, id, profile);
  const found = nearestNodesFast(graph, point, limit, maxMetres, accept);
  if (found.length === 0) return found;
  const margin = found[0].metres + CANDIDATE_MARGIN_M;
  return found.filter((f) => f.metres <= margin);
}

/**
 * Off-road trails count for less than their length when choosing a way, so a
 * ride or walk follows a path up to about 40% longer instead of a busy main
 * road beside it. The metres and time reported are still the true length.
 */
const OFFROAD_WEIGHT: Record<FastRouteOptions['profile'], number> = {
  mtb: 0.7,
  roadbike: 0.85,
  walk: 0.8,
};

/** Shortest-distance route over the compact graph at the profile's stated pace. */
export function routeFast(graph: FastGraph, from: LngLat, to: LngLat, options: FastRouteOptions): RouteResult | null {
  if (metresBetween(from, to) <= 1) {
    return { coordinates: [from], distanceM: 0, durationS: 0, freewayM: 0, offroadM: 0, speedLimits: [], speedLimitSpans: [], laneSpans: [], roadClassSpans: [] };
  }
  const fixedMps = Math.max(1, options.fixedSpeedKph) / 3.6;
  const offroadWeight = OFFROAD_WEIGHT[options.profile];
  const starts = routeNodesFast(graph, from, START_CANDIDATES, options.startMaxM ?? START_MAX_M, options.profile, false);
  if (starts.length === 0) return null;
  const goals = routeNodesFast(graph, to, GOAL_CANDIDATES, options.goalMaxM ?? GOAL_MAX_M, options.profile, true);
  if (goals.length === 0) return null;
  const goalMetres = new Map<number, number>();
  for (const g of goals) goalMetres.set(g.id, g.metres);

  const n = graph.nodes.length;
  const dist = new Float64Array(n).fill(Infinity);
  const prevNode = new Int32Array(n).fill(-1);
  const prevSlot = new Int32Array(n).fill(-1);
  const heap = new FastHeap();
  for (const s of starts) {
    if (s.metres < dist[s.id]) {
      dist[s.id] = s.metres;
      heap.push(s.metres, s.id);
    }
  }

  const { offsets, edgeOf, flagsOf, edges } = graph;
  let bestTotal = Infinity;
  let bestGoal = -1;
  while (heap.size > 0) {
    const popped = heap.pop();
    if (!popped) break;
    const [cost, u] = popped;
    if (cost > dist[u]) continue;
    if (cost >= bestTotal) break;
    const gm = goalMetres.get(u);
    if (gm !== undefined) {
      const total = cost + gm;
      if (total < bestTotal) {
        bestTotal = total;
        bestGoal = u;
      }
    }
    for (let slot = offsets[u]; slot < offsets[u + 1]; slot++) {
      const flags = flagsOf[slot];
      if (!allowed(flags, options.profile)) continue;
      const edge = edges[edgeOf[slot]];
      const v = edge.a === u ? edge.b : edge.a;
      const next = cost + edge.metres * (flags & D_OFFROAD ? offroadWeight : 1);
      if (next < dist[v]) {
        dist[v] = next;
        prevNode[v] = u;
        prevSlot[v] = slot;
        heap.push(next, v);
      }
    }
  }
  if (bestGoal < 0) return null;

  // Walk back from the goal to the chosen start.
  const slots: number[] = [];
  const nodeIds: number[] = [bestGoal];
  let cur = bestGoal;
  while (prevSlot[cur] >= 0) {
    slots.push(prevSlot[cur]);
    cur = prevNode[cur];
    nodeIds.push(cur);
  }
  slots.reverse();
  nodeIds.reverse();

  const coordinates: LngLat[] = [];
  let distanceM = 0;
  let offroadM = 0;
  const firstCoord = graph.nodes[nodeIds[0]];
  const approachStart = metresBetween(from, firstCoord);
  if (approachStart > 15) {
    coordinates.push(from);
    distanceM += approachStart;
  }
  coordinates.push(firstCoord);
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const flags = flagsOf[slot];
    const edge = edges[edgeOf[slot]];
    distanceM += edge.metres;
    if (flags & D_OFFROAD) offroadM += edge.metres;
    const forward = nodeIds[i] === edge.a;
    const c = edge.coords;
    if (forward) {
      for (let j = 1; j < c.length; j++) coordinates.push(c[j]);
    } else {
      for (let j = c.length - 2; j >= 0; j--) coordinates.push(c[j]);
    }
  }
  const lastCoord = coordinates[coordinates.length - 1];
  if (lastCoord) {
    const approachEnd = metresBetween(lastCoord, to);
    if (approachEnd > 15) {
      coordinates.push(to);
      distanceM += approachEnd;
    }
  }
  return {
    coordinates,
    distanceM,
    durationS: distanceM / fixedMps,
    freewayM: 0,
    offroadM,
    speedLimits: [],
    speedLimitSpans: [],
    laneSpans: [],
    roadClassSpans: [],
  };
}

/** Routes through every stop in the order given; stops are never reordered. */
export function routeFastVia(
  graph: FastGraph,
  from: LngLat,
  via: LngLat[],
  to: LngLat,
  options: FastRouteOptions,
): RouteResult | null {
  if (via.length === 0) return routeFast(graph, from, to, options);
  const parts: RouteResult[] = [];
  let previous = from;
  for (const next of [...via, to]) {
    const part = routeFast(graph, previous, next, options);
    if (!part) return null;
    parts.push(part);
    previous = next;
  }
  return combineRoutes(parts);
}

/** Frees the decoded ways once the compact graph has copied what it needs. */
export function releaseFeatures(features: RoadFeature[]): void {
  features.length = 0;
}
