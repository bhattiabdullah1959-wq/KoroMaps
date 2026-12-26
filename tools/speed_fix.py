"""Guidance speed: show the device speed (km/h) in the live guidance bar."""
import subprocess

PATCH = r'''diff --git a/client/src/data/navigation.ts b/client/src/data/navigation.ts
index 51b4661..1f7027c 100644
--- a/client/src/data/navigation.ts
+++ b/client/src/data/navigation.ts
@@ -55,6 +55,8 @@ export type NavSnapshot = {
   next: NavStep | null;
   distanceToNextM: number | null;
   arrived: boolean;
+  /** Current speed from the device in km/h, or null when the device does not report speed. Never guessed. */
+  speedKph: number | null;
 };
 
 export type NavUpdate = {
@@ -304,6 +306,7 @@ export class NavigationSession {
   private arrived = false;
   private alongM = 0;
   private offRouteM = 0;
+  private lastSpeedKph: number | null = null;
 
   constructor(route: RouteResult, options: NavOptions = {}) {
     this.route = route;
@@ -358,6 +361,7 @@ export class NavigationSession {
       next,
       distanceToNextM: next ? Math.max(0, next.alongM - alongM) : null,
       arrived: this.arrived,
+      speedKph: this.lastSpeedKph,
     };
   }
 
@@ -375,6 +379,13 @@ export class NavigationSession {
       return { announce, reroute: false, arrived: this.arrived, snapshot: this.snapshot(), heading: this.lastHeading };
     }
 
+    // Device speed in m/s when the browser reports it, shown as km/h in the guidance bar.
+    // A missing, negative or impossible value shows nothing rather than a guessed number.
+    const rawSpeedMps = fix.speedMps;
+    this.lastSpeedKph = rawSpeedMps != null && Number.isFinite(rawSpeedMps) && rawSpeedMps >= 0 && rawSpeedMps <= 85
+      ? Math.round(rawSpeedMps * 3.6)
+      : null;
+
     const point: LngLat = [fix.lng, fix.lat];
 
     // Heading: the device's compass when it has one, else the way the fixes move.
diff --git a/client/src/screens/MapScreen.tsx b/client/src/screens/MapScreen.tsx
index caf8447..2ce3c86 100644
--- a/client/src/screens/MapScreen.tsx
+++ b/client/src/screens/MapScreen.tsx
@@ -2479,6 +2479,7 @@ export function MapScreen({ state }: { state: ScreenState }) {
                 : `${formatDistance(navSnap.remainingM)} · ${formatDuration(navSnap.remainingS)}`}
             </span>
             <span className="nav-bar__sub">
+              {navSnap.speedKph != null && !navSnap.arrived ? `${navSnap.speedKph} km/h · ` : ''}
               {navSnap.arrived
                 ? 'Trip complete'
                 : driver
diff --git a/client/tests/navigation.test.ts b/client/tests/navigation.test.ts
index c5a3a52..88e8791 100644
--- a/client/tests/navigation.test.ts
+++ b/client/tests/navigation.test.ts
@@ -276,3 +276,15 @@ test('prompt text rounds the distance the way a driver hears it', () => {
   const arrive = { kind: 'arrive' as const, alongM: 0, instruction: 'Arrive at your destination', spoken: 'arrive at your destination' };
   assert.equal(promptText(arrive, 130, 150), 'Your destination is in 150 metres.');
 });
+
+test('the guidance snapshot shows the device speed in km/h when known and never guesses', () => {
+  const session = new NavigationSession(leftRoute());
+  assert.equal(session.snapshot().speedKph, null, 'no fix yet: no speed');
+  assert.equal(session.update(fixAt(10, 0, { speedMps: 11.1 })).snapshot.speedKph, 40);
+  assert.equal(session.update(fixAt(20, 0, { speedMps: 0 })).snapshot.speedKph, 0, 'a stopped car shows 0 km/h');
+  assert.equal(session.update(fixAt(30, 0, { speedMps: null })).snapshot.speedKph, null, 'a device that does not report speed shows nothing');
+  assert.equal(session.update(fixAt(40, 0, { speedMps: Number.NaN })).snapshot.speedKph, null);
+  assert.equal(session.update(fixAt(50, 0, { speedMps: -3 })).snapshot.speedKph, null);
+  assert.equal(session.update(fixAt(60, 0, { speedMps: 200 })).snapshot.speedKph, null, 'an impossible speed is not shown');
+  assert.equal(session.update(fixAt(70, 0, { speedMps: 10 })).snapshot.speedKph, 36);
+});
'''

r = subprocess.run(['git', 'apply', '--whitespace=nowarn', '-'], input=PATCH, text=True)
if r.returncode != 0:
    raise SystemExit('git apply failed')
print('speed ok')
