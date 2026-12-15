import { metresBetween, type LngLat } from './geo.ts';

/** Properties the road fixtures carry. `melbourne.geojson` and `victoria-highways.geojson` share them. */
export type RoadProps = {
  osm_id?: number | string;
  highway?: string;
  class?: string;
  oneway?: boolean;
  reversed?: boolean;
  maxspeed?: string | number | null;
  name?: string;
  ref?: string;
};

export type RoadFeature = {
  type: 'Feature';
  geometry: { type: 'LineString'; coordinates: LngLat[] };
  properties: RoadProps;
};

export type Edge = {
  to: string;
  metres: number;
  seconds: number;
  /** motorway or motorway_link — what "Avoid freeways" leaves out. */
  freeway: boolean;
  /** Posted or class-default speed limit in km/h. */
  speedKph: number;
};

export type Graph = {
  adjacency: Map<string, Edge[]>;
  coordinates: Map<string, LngLat>;
  keys: string[];
};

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
   * Fixed average speed in km/h for the whole trip, for modes whose time comes
   * from a stated pace instead of road speed limits. The route then takes the
   * shortest distance, sets the time from that pace and reports no speed limits.
   */
  fixedSpeedKph?: number;
};

export type SpeedLimitUse = {
  /** Speed limit in km/h. */
  kph: number;
  /** Metres of the drive under this limit. */
  metres: number;
};

export type RouteResult = {
  coordinates: LngLat[];
  distanceM: number;
  durationS: number;
  freewayM: number;
  /** Speed limits used by the chosen roads, lowest first. */
  speedLimits: SpeedLimitUse[];
};

/** Speeds in km/h when OSM has no usable maxspeed for a road class. */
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
  residential: 30,
  living_street: 15,
  unclassified: 50,
  local: 40,
};

const APPROACH_SPEED_MPS = 50 / 3.6;
/** Limits used for less than this (junction links, a few metres) are left out of the drive summary. */
const MIN_SPEED_LIMIT_M = 50;

function speedMps(props: RoadProps): number {
  const raw = props.maxspeed;
  if (raw != null && raw !== '') {
    const match = String(raw).trim().match(/^(\d+(?:\.\d+)?)(?:\s*(km\/h|kph|mph))?$/i);
    if (match) {
      const value = parseFloat(match[1]);
      const unit = (match[2] ?? '').toLowerCase();
      const kph = unit === 'mph' ? value * 1.60934 : value;
      if (kph > 0 && kph < 160) return kph / 3.6;
    }
  }
  const highway = props.highway ?? '';
  if (highway && CLASS_SPEEDS[highway]) return CLASS_SPEEDS[highway] / 3.6;
  return (CLASS_SPEEDS[props.class ?? ''] ?? 40) / 3.6;
}

export function nodeKey(lng: number, lat: number): string {
  return `${lng.toFixed(5)},${lat.toFixed(5)}`;
}

/**
 * Builds one driving graph from road ways. Ways with the same `osm_id` are added
 * once, so a merged list of the CBD fixture and the state highways fixture does
 * not double the shared motorways.
 */
export function buildGraph(features: RoadFeature[]): Graph {
  const adjacency = new Map<string, Edge[]>();
  const coordinates = new Map<string, LngLat>();
  const seen = new Set<string>();

  const add = (from: string, edge: Edge) => {
    const list = adjacency.get(from);
    if (list) list.push(edge);
    else adjacency.set(from, [edge]);
  };

  for (const feature of features) {
    const props = feature.properties ?? {};
    if (!feature.geometry || feature.geometry.type !== 'LineString') continue;
    if (!props.highway && !props.class) continue;
    if (props.osm_id != null) {
      const id = String(props.osm_id);
      if (seen.has(id)) continue;
      seen.add(id);
    }
    let coords = feature.geometry.coordinates;
    if (!coords || coords.length < 2) continue;
    if (props.reversed) coords = [...coords].reverse();
    const speed = speedMps(props);
    const speedKph = Math.round(speed * 3.6);
    const freeway = String(props.highway ?? props.class ?? '').startsWith('motorway');
    const oneway = props.oneway === true;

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
      add(ka, { to: kb, metres, seconds, freeway, speedKph });
      if (!oneway) add(kb, { to: ka, metres, seconds, freeway, speedKph });
    }
  }

  return { adjacency, coordinates, keys: [...coordinates.keys()] };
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

/**
 * Driving route over the graph. The dev network is the CBD streets plus
 * Victoria's motorways and trunk roads, so the last few metres to a town centre
 * are a straight approach leg, counted in the distance and the time.
 */
export function route(graph: Graph, from: LngLat, to: LngLat, options: RouteOptions = {}): RouteResult | null {
  const start = nearestNode(graph, from);
  const goal = nearestNode(graph, to);
  if (!start || !goal) return null;
  const fixedMps = options.fixedSpeedKph && options.fixedSpeedKph > 0 ? options.fixedSpeedKph / 3.6 : null;
  const noMotorways = options.noMotorways === true;

  const best = new Map<string, number>([[start, 0]]);
  const previous = new Map<string, string>();
  const viaEdge = new Map<string, Edge>();
  const heap = new MinHeap();
  heap.push(0, start);

  while (heap.size > 0) {
    const popped = heap.pop();
    if (!popped) break;
    const [cost, key] = popped;
    if (cost > (best.get(key) ?? Infinity)) continue;
    if (key === goal) break;
    const penalty = options.freewayPenalty ?? 1;
    for (const edge of graph.adjacency.get(key) ?? []) {
      if (noMotorways && edge.freeway) continue;
      // A fixed-pace trip minimises distance, because time is distance over that pace.
      const weight = fixedMps ? edge.metres : edge.freeway ? edge.seconds * penalty : edge.seconds;
      const next = cost + weight;
      if (next < (best.get(edge.to) ?? Infinity)) {
        best.set(edge.to, next);
        previous.set(edge.to, key);
        viaEdge.set(edge.to, edge);
        heap.push(next, edge.to);
      }
    }
  }

  if (goal !== start && !previous.has(goal)) return null;

  const keys: string[] = [goal];
  while (keys[keys.length - 1] !== start) {
    const prev = previous.get(keys[keys.length - 1]);
    if (!prev) return null;
    keys.push(prev);
  }
  keys.reverse();

  const coordinates: LngLat[] = [];
  let distanceM = 0;
  let durationS = 0;
  let freewayM = 0;
  const speedMetres = new Map<number, number>();
  const approachSpeed = fixedMps ?? APPROACH_SPEED_MPS;

  const first = graph.coordinates.get(start);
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
      distanceM += edge.metres;
      if (!fixedMps) durationS += edge.seconds;
      if (edge.freeway) freewayM += edge.metres;
      if (!fixedMps) speedMetres.set(edge.speedKph, (speedMetres.get(edge.speedKph) ?? 0) + edge.metres);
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
  return { coordinates, distanceM, durationS, freewayM, speedLimits };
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
