"""Guidance speed limit: show the posted limit of the road under the driver."""
import subprocess

PATCH = r'''diff --git a/client/src/data/fastgraph.ts b/client/src/data/fastgraph.ts
index 49b552f..f3430a7 100644
--- a/client/src/data/fastgraph.ts
+++ b/client/src/data/fastgraph.ts
@@ -312,7 +312,7 @@ const OFFROAD_WEIGHT: Record<FastRouteOptions['profile'], number> = {
 /** Shortest-distance route over the compact graph at the profile's stated pace. */
export function routeFast(graph: FastGraph, from: LngLat, to: LngLat, options: FastRouteOptions): RouteResult | null {
   if (metresBetween(from, to) <= 1) {
-    return { coordinates: [from], distanceM: 0, durationS: 0, freewayM: 0, offroadM: 0, speedLimits: [] };
+    return { coordinates: [from], distanceM: 0, durationS: 0, freewayM: 0, offroadM: 0, speedLimits: [], speedLimitSpans: [] };
   }
   const fixedMps = Math.max(1, options.fixedSpeedKph) / 3.6;
   const offroadWeight = OFFROAD_WEIGHT[options.profile];
@@ -419,6 +419,7 @@ export function routeFast(graph: FastGraph, from: LngLat, to: LngLat, options: F
     freewayM: 0,
     offroadM,
     speedLimits: [],
+    speedLimitSpans: [],
   };
 }
 
diff --git a/client/src/data/navigation.ts b/client/src/data/navigation.ts
index 1f7027c..94b0e8e 100644
--- a/client/src/data/navigation.ts
+++ b/client/src/data/navigation.ts
@@ -8,7 +8,7 @@
  * line is "keep going". Everything here is pure so it can be tested in Node.
  */
 import { metresBetween, type LngLat } from './geo.ts';
-import { projectOntoRoute, type RouteResult } from './network.ts';
+import { projectOntoRoute, type RouteResult, type SpeedLimitSpan } from './network.ts';
 
 export type ManeuverKind =
   | 'depart' | 'left' | 'right' | 'slightLeft' | 'slightRight'
@@ -57,6 +57,8 @@ export type NavSnapshot = {
   arrived: boolean;
   /** Current speed from the device in km/h, or null when the device does not report speed. Never guessed. */
   speedKph: number | null;
+  /** Posted speed limit from map data at the current position in km/h, or null when the road has no signed limit. Never guessed. */
+  speedLimitKph: number | null;
 };
 
 export type NavUpdate = {
@@ -307,12 +309,15 @@ export class NavigationSession {
   private alongM = 0;
   private offRouteM = 0;
   private lastSpeedKph: number | null = null;
+  /** Posted-limit stretches of the current route, in route metres. */
+  private limitSpans: SpeedLimitSpan[] = [];
 
   constructor(route: RouteResult, options: NavOptions = {}) {
     this.route = route;
     this.opts = { ...DEFAULTS, ...options };
     this.geo = measure(route.coordinates, route.distanceM);
     this.steps = buildSteps(route);
+    this.limitSpans = route.speedLimitSpans ?? [];
   }
 
   get stepsList(): NavStep[] {
@@ -324,6 +329,7 @@ export class NavigationSession {
     this.route = route;
     this.geo = measure(route.coordinates, route.distanceM);
     this.steps = buildSteps(route);
+    this.limitSpans = route.speedLimitSpans ?? [];
     this.announced.clear();
     this.offCount = 0;
     this.arrived = false;
@@ -348,6 +354,7 @@ export class NavigationSession {
     }
     const current = this.steps[currentIdx];
     const next = this.steps[currentIdx + 1] ?? null;
+    const limit = this.limitSpans.find((s) => alongM >= s.fromM && alongM <= s.toM);
     return {
       status: this.arrived ? 'arrived' : 'navigating',
       alongM,
@@ -362,6 +369,7 @@ export class NavigationSession {
       distanceToNextM: next ? Math.max(0, next.alongM - alongM) : null,
       arrived: this.arrived,
       speedKph: this.lastSpeedKph,
+      speedLimitKph: limit ? limit.kph : null,
     };
   }
 
diff --git a/client/src/data/network.ts b/client/src/data/network.ts
index 846bcde..19271c4 100644
--- a/client/src/data/network.ts
+++ b/client/src/data/network.ts
@@ -39,6 +39,8 @@ export type Edge = {
   freeway: boolean;
   /** Posted or class-default speed limit in km/h. */
   speedKph: number;
+  /** Posted limit in km/h from an OpenStreetMap maxspeed tag; undefined when the speed is only a class default. */
+  postedKph?: number;
   /** This edge goes against a one-way street (only built with { twoWay: true }). */
   against?: boolean;
   /** Rough surface: road bikes skip it. */
@@ -105,6 +107,20 @@ export type SpeedLimitUse = {
   metres: number;
 };
 
+/**
+ * A stretch of the route with a posted limit from OpenStreetMap `maxspeed`.
+ * Stretches with only a road-class default have no span: a default is not a
+ * posted sign, so guidance shows nothing there rather than a guessed number.
+ */
+export type SpeedLimitSpan = {
+  /** Start of the stretch, in route metres from the start. */
+  fromM: number;
+  /** End of the stretch, in route metres from the start. */
+  toM: number;
+  /** Posted limit in km/h. */
+  kph: number;
+};
+
 export type RouteResult = {
   coordinates: LngLat[];
   distanceM: number;
@@ -114,6 +130,8 @@ export type RouteResult = {
   offroadM: number;
   /** Speed limits used by the chosen roads, lowest first. */
   speedLimits: SpeedLimitUse[];
+  /** Posted limits in route order, in route metres from the start. Signed roads only. */
+  speedLimitSpans: SpeedLimitSpan[];
 };
 
 /** Most intermediate stops a route or an invite link can carry. */
@@ -147,7 +165,8 @@ const APPROACH_SPEED_MPS = 50 / 3.6;
 /** Limits used for less than this (junction links, a few metres) are left out of the drive summary. */
 const MIN_SPEED_LIMIT_M = 50;
 
-function speedMps(props: RoadProps): number {
+/** The posted limit in km/h from OpenStreetMap maxspeed, or null when the road has no usable tag. */
+function postedSpeedKph(props: RoadProps): number | null {
   const raw = props.maxspeed;
   if (raw != null && raw !== '') {
     const match = String(raw).trim().match(/^(\d+(?:\.\d+)?)(?:\s*(km\/h|kph|mph))?$/i);
@@ -155,9 +174,15 @@ function speedMps(props: RoadProps): number {
       const value = parseFloat(match[1]);
       const unit = (match[2] ?? '').toLowerCase();
       const kph = unit === 'mph' ? value * 1.60934 : value;
-      if (kph > 0 && kph < 160) return kph / 3.6;
+      if (kph > 0 && kph < 160) return kph;
     }
   }
+  return null;
+}
+
+function speedMps(props: RoadProps): number {
+  const posted = postedSpeedKph(props);
+  if (posted != null) return posted / 3.6;
   const highway = props.highway ?? '';
   if (highway && CLASS_SPEEDS[highway]) return CLASS_SPEEDS[highway] / 3.6;
   return (CLASS_SPEEDS[props.class ?? ''] ?? 40) / 3.6;
@@ -205,6 +230,8 @@ function graphBuilder(options: { twoWay?: boolean }): GraphBuilder {
     if (props.reversed) coords = [...coords].reverse();
     const speed = speedMps(props);
     const speedKph = Math.round(speed * 3.6);
+    const posted = postedSpeedKph(props);
+    const postedPart = posted == null ? {} : { postedKph: Math.round(posted) };
     const freeway = String(props.highway ?? props.class ?? '').startsWith('motorway');
     // Sinuosity of the whole road feature: winding roads score near 1, straight ones 0.
     // Measured on the whole feature, because each graph edge is only one short step.
@@ -232,9 +259,9 @@ function graphBuilder(options: { twoWay?: boolean }): GraphBuilder {
       const metres = metresBetween(a, b);
       const seconds = metres / speed;
       const windingPart = winding > 0 ? { winding } : {};
-      add(ka, { to: kb, metres, seconds, freeway, speedKph, ...windingPart, ...flags });
-      if (!oneway) add(kb, { to: ka, metres, seconds, freeway, speedKph, ...windingPart, ...flags });
-      else if (options.twoWay) add(kb, { to: ka, metres, seconds, freeway, speedKph, against: true, ...windingPart, ...flags });
+      add(ka, { to: kb, metres, seconds, freeway, speedKph, ...postedPart, ...windingPart, ...flags });
+      if (!oneway) add(kb, { to: ka, metres, seconds, freeway, speedKph, ...postedPart, ...windingPart, ...flags });
+      else if (options.twoWay) add(kb, { to: ka, metres, seconds, freeway, speedKph, ...postedPart, against: true, ...windingPart, ...flags });
     }
   };
 
@@ -466,7 +493,7 @@ function rideNodes(graph: Graph, point: LngLat, limit: number, maxMetres: number
  */
 export function route(graph: Graph, from: LngLat, to: LngLat, options: RouteOptions = {}): RouteResult | null {
   if (metresBetween(from, to) <= 1) {
-    return { coordinates: [from], distanceM: 0, durationS: 0, freewayM: 0, offroadM: 0, speedLimits: [] };
+    return { coordinates: [from], distanceM: 0, durationS: 0, freewayM: 0, offroadM: 0, speedLimits: [], speedLimitSpans: [] };
   }
   const profile: TravelProfile = options.profile ?? 'car';
   const fixedMps = options.fixedSpeedKph && options.fixedSpeedKph > 0 ? options.fixedSpeedKph / 3.6 : null;
@@ -573,6 +600,7 @@ export function route(graph: Graph, from: LngLat, to: LngLat, options: RouteOpti
   let freewayM = 0;
   let offroadM = 0;
   const speedMetres = new Map<number, number>();
+  const speedLimitSpans: SpeedLimitSpan[] = [];
 
   const first = graph.coordinates.get(keys[0]);
   if (first) {
@@ -590,11 +618,15 @@ export function route(graph: Graph, from: LngLat, to: LngLat, options: RouteOpti
     coordinates.push(point);
     const edge = viaEdge.get(keys[i]);
     if (edge) {
+      const spanStart = distanceM;
       distanceM += edge.metres;
       if (!fixedMps) durationS += edge.seconds;
       if (edge.freeway) freewayM += edge.metres;
       if (edge.offroad) offroadM += edge.metres;
       if (!fixedMps) speedMetres.set(edge.speedKph, (speedMetres.get(edge.speedKph) ?? 0) + edge.metres);
+      if (!fixedMps && edge.postedKph != null) {
+        speedLimitSpans.push({ fromM: spanStart, toM: distanceM, kph: edge.postedKph });
+      }
     }
   }
   const last = coordinates[coordinates.length - 1];
@@ -614,13 +646,14 @@ export function route(graph: Graph, from: LngLat, to: LngLat, options: RouteOpti
         .filter(([, metres]) => metres >= MIN_SPEED_LIMIT_M)
         .map(([kph, metres]) => ({ kph, metres }))
         .sort((a, b) => a.kph - b.kph);
-  return { coordinates, distanceM, durationS, freewayM, offroadM, speedLimits };
+  return { coordinates, distanceM, durationS, freewayM, offroadM, speedLimits, speedLimitSpans };
 }
 
 /** Joins routes end to end into one route, without duplicating the shared point. */
 export function combineRoutes(parts: RouteResult[]): RouteResult {
   const coordinates: LngLat[] = [];
   const limits = new Map<number, number>();
+  const speedLimitSpans: SpeedLimitSpan[] = [];
   let distanceM = 0;
   let durationS = 0;
   let freewayM = 0;
@@ -638,11 +671,16 @@ export function combineRoutes(parts: RouteResult[]): RouteResult {
     for (const limit of part.speedLimits) {
       limits.set(limit.kph, (limits.get(limit.kph) ?? 0) + limit.metres);
     }
+    // Each leg's signed stretches move along by the distance of the legs before it.
+    const offsetM = distanceM - part.distanceM;
+    for (const span of part.speedLimitSpans ?? []) {
+      speedLimitSpans.push({ fromM: span.fromM + offsetM, toM: span.toM + offsetM, kph: span.kph });
+    }
   }
   const speedLimits: SpeedLimitUse[] = [...limits.entries()]
     .map(([kph, metres]) => ({ kph, metres }))
     .sort((a, b) => a.kph - b.kph);
-  return { coordinates, distanceM, durationS, freewayM, offroadM, speedLimits };
+  return { coordinates, distanceM, durationS, freewayM, offroadM, speedLimits, speedLimitSpans };
 }
 
 /**
diff --git a/client/src/data/transit.ts b/client/src/data/transit.ts
index 9bc3d10..eb06732 100644
--- a/client/src/data/transit.ts
+++ b/client/src/data/transit.ts
@@ -975,6 +975,7 @@ export function planToRoute(plan: TransitPlan): RouteResult {
     durationS: plan.totalS,
     freewayM: 0,
     speedLimits: [],
+    speedLimitSpans: [],
     offroadM: 0,
   };
 }
diff --git a/client/src/screens/MapScreen.tsx b/client/src/screens/MapScreen.tsx
index 13141a8..ba8f605 100644
--- a/client/src/screens/MapScreen.tsx
+++ b/client/src/screens/MapScreen.tsx
@@ -2493,8 +2493,12 @@ export function MapScreen({ state }: { state: ScreenState }) {
                 ? 'Arrived'
                 : `${formatDistance(navSnap.remainingM)} · ${formatDuration(navSnap.remainingS)}`}
             </span>
-            <span className="nav-bar__sub">
+            <span
+              className="nav-bar__sub"
+              title={navSnap.speedLimitKph != null && !navSnap.arrived ? 'Speed limit from OpenStreetMap map data.' : undefined}
+            >
               {navSnap.speedKph != null && !navSnap.arrived ? `${navSnap.speedKph} km/h · ` : ''}
+              {navSnap.speedLimitKph != null && !navSnap.arrived ? `limit ${navSnap.speedLimitKph} km/h · ` : ''}
               {navSnap.arrived
                 ? 'Trip complete'
                 : driver
diff --git a/client/tests/fuel.test.ts b/client/tests/fuel.test.ts
index a52e354..2c80fe7 100644
--- a/client/tests/fuel.test.ts
+++ b/client/tests/fuel.test.ts
@@ -21,7 +21,7 @@ function straightRoute(km: number) {
   const perDegree = 111_320 * Math.cos((start[1] * Math.PI) / 180);
   const end: LngLat = [start[0] + metres / perDegree, start[1]];
   const coordinates: LngLat[] = [start, end];
-  return { coordinates, distanceM: metresBetween(start, end), durationS: 0, freewayM: 0, speedLimits: [] };
+  return { coordinates, distanceM: metresBetween(start, end), durationS: 0, freewayM: 0, speedLimits: [], speedLimitSpans: [] };
 }
 
 function stationOn(routeKm: number, alongKm: number, price: number, fuel: Record<string, number> = { P95: price }): Station {
diff --git a/client/tests/navigation.test.ts b/client/tests/navigation.test.ts
index 88e8791..4ef3d09 100644
--- a/client/tests/navigation.test.ts
+++ b/client/tests/navigation.test.ts
@@ -32,6 +32,7 @@ function routeOf(points: LngLat[], speedMps = 10): RouteResult {
     freewayM: 0,
     offroadM: 0,
     speedLimits: [],
+    speedLimitSpans: [],
   };
 }
 
@@ -288,3 +289,21 @@ test('the guidance snapshot shows the device speed in km/h when known and never
   assert.equal(session.update(fixAt(60, 0, { speedMps: 200 })).snapshot.speedKph, null, 'an impossible speed is not shown');
   assert.equal(session.update(fixAt(70, 0, { speedMps: 10 })).snapshot.speedKph, 36);
 });
+
+test('the guidance snapshot shows the posted speed limit of the road under the driver, and nothing when unknown', () => {
+  const base = routeOf([at(0, 0), at(100, 0), at(200, 0), at(300, 0)]);
+  // 100 m at a posted 50 km/h, then an unsigned stretch, then 100 m at a posted 80 km/h.
+  const withLimits: RouteResult = {
+    ...base,
+    speedLimitSpans: [{ fromM: 0, toM: 100, kph: 50 }, { fromM: 200, toM: 300, kph: 80 }],
+  };
+  const session = new NavigationSession(withLimits);
+  assert.equal(session.snapshot().speedLimitKph, 50, 'at the start: the first posted limit');
+  assert.equal(session.update(fixAt(50, 0)).snapshot.speedLimitKph, 50);
+  assert.equal(session.update(fixAt(150, 0)).snapshot.speedLimitKph, null, 'an unsigned stretch shows nothing, never a default');
+  assert.equal(session.update(fixAt(250, 0)).snapshot.speedLimitKph, 80);
+  assert.equal(new NavigationSession(routeOf([at(0, 0), at(100, 0)])).snapshot().speedLimitKph, null, 'a route with no posted limits shows nothing');
+  // After a reroute the limit comes from the new route.
+  const next: RouteResult = { ...base, speedLimitSpans: [{ fromM: 0, toM: 300, kph: 60 }] };
+  assert.equal(session.adopt(next, fixAt(10, 0)).speedLimitKph, 60);
+});
diff --git a/client/tests/network.test.ts b/client/tests/network.test.ts
index b230145..8aa1741 100644
--- a/client/tests/network.test.ts
+++ b/client/tests/network.test.ts
@@ -2,9 +2,9 @@ import { test } from 'node:test';
 import assert from 'node:assert/strict';
 import { readFileSync } from 'node:fs';
 import {
-  buildGraph, buildGraphChunked, carReachability, nearestNode, projectOntoRoute, route, type RoadFeature, type RoadProps,
+  buildGraph, buildGraphChunked, carReachability, nearestNode, projectOntoRoute, route, routeVia, type RoadFeature, type RoadProps,
 } from '../src/data/network.ts';
-import { formatSpeedLimits, type LngLat } from '../src/data/geo.ts';
+import { formatSpeedLimits, metresBetween, type LngLat } from '../src/data/geo.ts';
 
 const fixture = (name: string) =>
   JSON.parse(readFileSync(new URL(`../public/fixtures/${name}`, import.meta.url), 'utf8'));
@@ -279,6 +279,41 @@ test('a residential street with no highway tag still gets the 50 km/h default, a
   assert.deepEqual(signed.speedLimits.map((l) => l.kph), [40], 'a signed 40 km/h limit is kept over the default');
 });
 
+test('the route keeps posted speed-limit stretches for guidance and leaves unsigned roads out', () => {
+  const p: LngLat = [144.96, -37.8];
+  const q: LngLat = [144.965, -37.8];
+  const r: LngLat = [144.97, -37.8];
+  const pq = metresBetween(p, q);
+  const qr = metresBetween(q, r);
+  // Signed 40 km/h from p to q, signed 60 km/h from q to r.
+  const both = buildGraph([
+    way(72, [p, q], { highway: 'residential', class: 'residential', maxspeed: '40' }),
+    way(73, [q, r], { highway: 'residential', class: 'residential', maxspeed: '60' }),
+  ]);
+  const res = route(both, p, r);
+  assert.ok(res);
+  assert.deepEqual(res.speedLimitSpans.map((s) => s.kph), [40, 60], 'one stretch per signed road, in route order');
+  assert.ok(Math.abs(res.speedLimitSpans[0].fromM) < 3, `the first stretch starts at the start, got ${res.speedLimitSpans[0].fromM}`);
+  assert.ok(Math.abs(res.speedLimitSpans[0].toM - pq) < 3, `the 40 km/h stretch ends at q, got ${res.speedLimitSpans[0].toM} vs ${pq}`);
+  assert.ok(Math.abs(res.speedLimitSpans[1].fromM - pq) < 3, 'the 60 km/h stretch starts at q');
+  assert.ok(Math.abs(res.speedLimitSpans[1].toM - (pq + qr)) < 3, 'the 60 km/h stretch ends at the destination');
+  // A multi-stop route moves the second leg's stretches along by the first leg's distance.
+  const via = routeVia(both, p, [q], r);
+  assert.ok(via);
+  assert.deepEqual(via.speedLimitSpans.map((s) => s.kph), [40, 60]);
+  assert.ok(Math.abs(via.speedLimitSpans[1].fromM - pq) < 6, 'the second leg starts where the first ended');
+  // An unsigned road (class default only) adds no stretch: guidance shows nothing there.
+  const mixedGraph = buildGraph([
+    way(74, [p, q], { highway: 'residential', class: 'residential', maxspeed: '40' }),
+    way(75, [q, r], { highway: 'residential', class: 'residential' }),
+  ]);
+  const mixed = route(mixedGraph, p, r);
+  assert.ok(mixed);
+  assert.deepEqual(mixed.speedLimits.map((l) => l.kph), [40, 50], 'the drive summary still lists both limits');
+  assert.equal(mixed.speedLimitSpans.length, 1, 'only the tagged maxspeed road gets a stretch');
+  assert.equal(mixed.speedLimitSpans[0].kph, 40);
+});
+
 test('the scenic option picks a twisty road over a straight one', () => {
   const a: LngLat = [144.96, -37.8];
   const b: LngLat = [144.99, -37.8];
diff --git a/client/tests/stress.test.ts b/client/tests/stress.test.ts
index 4b87def..dbff891 100644
--- a/client/tests/stress.test.ts
+++ b/client/tests/stress.test.ts
@@ -194,7 +194,7 @@ function straightRoute(km: number): RouteResult {
   const metres = km * 1000;
   const perDegree = 111_320 * Math.cos((ORIGIN[1] * Math.PI) / 180);
   const end: LngLat = [ORIGIN[0] + metres / perDegree, ORIGIN[1]];
-  return { coordinates: [ORIGIN, end], distanceM: metresBetween(ORIGIN, end), durationS: 0, freewayM: 0, offroadM: 0, speedLimits: [] };
+  return { coordinates: [ORIGIN, end], distanceM: metresBetween(ORIGIN, end), durationS: 0, freewayM: 0, offroadM: 0, speedLimits: [], speedLimitSpans: [] };
 }
 
 function stationOn(routeKm: number, alongKm: number, price = 180): Station {
'''

r = subprocess.run(['git', 'apply', '--whitespace=nowarn', '-'], input=PATCH, text=True)
if r.returncode != 0:
    raise SystemExit('git apply failed')
print('limit ok')
