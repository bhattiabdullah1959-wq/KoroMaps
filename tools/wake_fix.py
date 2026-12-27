"""Guidance wake lock: keep the screen on during live guidance, with a switch."""
import subprocess

PATCH = r'''diff --git a/client/src/data/wake.ts b/client/src/data/wake.ts
new file mode 100644
index 0000000..dfc50dd
--- /dev/null
+++ b/client/src/data/wake.ts
@@ -0,0 +1,42 @@
+/**
+ * "Keep screen on" during live guidance.
+ *
+ * A phone browser stops GPS updates and speech when the screen sleeps. Where the
+ * browser has the Screen Wake Lock API, live guidance asks for a screen lock and
+ * drops it when guidance ends, the driver arrives, or the tab goes to the back.
+ * The choice is saved in this browser only, and the default is on.
+ */
+
+/** Saved choice: "0" is off; anything else (or nothing saved) is on. */
+export const WAKE_KEY = 'michi.nav.wake.v1';
+
+export type WakeLockSentinelLike = { release: () => Promise<void> };
+
+type WakeNavigator = { wakeLock?: { request?: (type: 'screen') => Promise<WakeLockSentinelLike> } };
+
+export function loadWakePref(): boolean {
+  try {
+    return localStorage.getItem(WAKE_KEY) !== '0';
+  } catch {
+    // Blocked storage: keep the default, on.
+    return true;
+  }
+}
+
+export function saveWakePref(on: boolean): void {
+  try {
+    localStorage.setItem(WAKE_KEY, on ? '1' : '0');
+  } catch {
+    // Private mode: the choice lasts for this visit only.
+  }
+}
+
+/** True when this browser can ask to keep the screen awake. */
+export function wakeSupported(): boolean {
+  try {
+    if (typeof navigator === 'undefined') return false;
+    return typeof (navigator as WakeNavigator).wakeLock?.request === 'function';
+  } catch {
+    return false;
+  }
+}
diff --git a/client/src/screens/MapScreen.tsx b/client/src/screens/MapScreen.tsx
index 2ce3c86..13141a8 100644
--- a/client/src/screens/MapScreen.tsx
+++ b/client/src/screens/MapScreen.tsx
@@ -18,6 +18,7 @@ import { appUrl } from '../data/base';
 import { buildGraph, buildGraphChunked, MAX_ROUTE_STOPS, routeVia, type Graph, type RouteOptions, type RouteResult } from '../data/network';
 import { NavigationSession, type ManeuverKind, type NavSnapshot } from '../data/navigation';
 import { cancelSpeech, loadVoiceMuted, primeVoices, saveVoiceMuted, speak, voiceAvailable } from '../data/voice';
+import { loadWakePref, saveWakePref, wakeSupported } from '../data/wake';
 import { loadTrails, type Trails, type TrailLine } from '../data/trails';
 import { buildFastGraph, releaseFeatures, routeFastVia, type FastGraph } from '../data/fastgraph';
 import { GraphWorkerClient } from '../data/graphPrewarm';
@@ -79,6 +80,7 @@ import {
 } from '../data/elevation';
 import { loadLayerPrefs, saveLayerPrefs, type LayerPrefs } from '../data/layers';
 import { useTrackRecording } from '../useTrackRecording';
+import { useWakeLock } from '../useWakeLock';
 import { LayersSheet, type LoadStatus } from '../components/LayersSheet';
 import { TrackSheet } from '../components/TrackSheet';
 import { SafetySheet } from './SafetySheet';
@@ -181,6 +183,11 @@ export function MapScreen({ state }: { state: ScreenState }) {
   const [navMuted, setNavMuted] = useState(() => loadVoiceMuted());
   const navMutedRef = useRef(navMuted);
   navMutedRef.current = navMuted;
+  /** "Keep screen on": the screen stays awake during guidance so GPS and speech keep running. */
+  const [keepAwake, setKeepAwake] = useState(() => loadWakePref());
+  const wakeOk = wakeSupported();
+  /** True while the browser holds a screen wake lock: dropped on End, arrival or a hidden tab. */
+  const wakeHeld = useWakeLock(navActive && keepAwake && !(navSnap?.arrived ?? false));
   /** Where the driver is, while guidance is running; null before the first fix. */
   const [driver, setDriver] = useState<{ lng: number; lat: number; heading: number | null } | null>(null);
   const navRef = useRef<NavigationSession | null>(null);
@@ -921,6 +928,14 @@ export function MapScreen({ state }: { state: ScreenState }) {
     });
   }, []);
 
+  const toggleKeepAwake = useCallback(() => {
+    setKeepAwake((prev) => {
+      const next = !prev;
+      saveWakePref(next);
+      return next;
+    });
+  }, []);
+
   // Escape ends guidance, like closing the plan.
   useEffect(() => {
     if (!navActive) return;
@@ -2488,6 +2503,22 @@ export function MapScreen({ state }: { state: ScreenState }) {
             </span>
           </div>
           <div className="nav-bar__actions">
+            <button
+              className="btn btn--secondary btn--sm"
+              type="button"
+              aria-pressed={keepAwake}
+              disabled={!wakeOk}
+              title={
+                !wakeOk
+                  ? 'This browser cannot keep the screen on. Keep the screen on yourself while you drive.'
+                  : keepAwake
+                    ? (wakeHeld ? 'The screen stays on while guidance runs.' : 'The browser has not kept the screen on yet.')
+                    : 'The screen may dim, and guidance stops when it does.'
+              }
+              onClick={toggleKeepAwake}
+            >
+              {!wakeOk ? 'No screen lock' : keepAwake ? 'Keep screen on' : 'Keep screen on: off'}
+            </button>
             <button
               className="btn btn--secondary btn--sm"
               type="button"
diff --git a/client/src/useWakeLock.ts b/client/src/useWakeLock.ts
new file mode 100644
index 0000000..11441ec
--- /dev/null
+++ b/client/src/useWakeLock.ts
@@ -0,0 +1,80 @@
+import { useEffect, useRef, useState } from 'react';
+import type { WakeLockSentinelLike } from './data/wake';
+
+type WakeNavigator = Navigator & {
+  wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
+};
+
+/**
+ * Holds a screen wake lock while `enabled` is true and the tab is visible, so live
+ * guidance keeps GPS updates and speech when the phone would dim the screen.
+ *
+ * The lock is released when `enabled` turns false (End, arrival, or the switch is
+ * turned off), when the tab is hidden, and when the screen unmounts. A browser also
+ * drops a wake lock when the tab is hidden, so the lock is asked for again when the
+ * tab comes back. A missing API or a refused request is ignored: guidance still
+ * works, the screen just dims as usual.
+ *
+ * Returns true while the browser holds the lock.
+ */
+export function useWakeLock(enabled: boolean): boolean {
+  const [held, setHeld] = useState(false);
+  const lockRef = useRef<WakeLockSentinelLike | null>(null);
+  const wantRef = useRef(enabled);
+  const mountedRef = useRef(true);
+  /** Bumped on every release, so a slow request that finishes late is dropped. */
+  const genRef = useRef(0);
+  wantRef.current = enabled;
+
+  useEffect(() => {
+    mountedRef.current = true;
+    return () => {
+      mountedRef.current = false;
+    };
+  }, []);
+
+  useEffect(() => {
+    const release = () => {
+      genRef.current += 1;
+      const lock = lockRef.current;
+      lockRef.current = null;
+      if (lock) void lock.release().catch(() => {});
+      if (mountedRef.current) setHeld(false);
+    };
+
+    const acquire = () => {
+      if (lockRef.current) return;
+      if (typeof navigator === 'undefined' || typeof document === 'undefined') return;
+      if (document.visibilityState === 'hidden') return;
+      const wakeLock = (navigator as WakeNavigator).wakeLock;
+      if (!wakeLock || typeof wakeLock.request !== 'function') return;
+      const gen = genRef.current;
+      wakeLock.request('screen').then((lock) => {
+        // The request can finish after a release, a hidden tab or the switch going off.
+        if (gen !== genRef.current || !wantRef.current || !mountedRef.current || document.visibilityState === 'hidden') {
+          void lock.release().catch(() => {});
+          return;
+        }
+        lockRef.current = lock;
+        setHeld(true);
+      }).catch(() => {
+        // The browser refused the lock (for example on a low battery): guidance keeps working.
+      });
+    };
+
+    const onVisible = () => {
+      if (document.visibilityState === 'hidden') release();
+      else if (wantRef.current) acquire();
+    };
+
+    if (enabled) acquire();
+    else release();
+    document.addEventListener('visibilitychange', onVisible);
+    return () => {
+      document.removeEventListener('visibilitychange', onVisible);
+      release();
+    };
+  }, [enabled]);
+
+  return held;
+}
diff --git a/client/tests/wake.test.ts b/client/tests/wake.test.ts
new file mode 100644
index 0000000..1a0a03f
--- /dev/null
+++ b/client/tests/wake.test.ts
@@ -0,0 +1,60 @@
+import { test } from 'node:test';
+import assert from 'node:assert/strict';
+import { WAKE_KEY, loadWakePref, saveWakePref, wakeSupported } from '../src/data/wake.ts';
+
+function memoryStorage() {
+  const map = new Map<string, string>();
+  return {
+    getItem: (key: string) => (map.has(key) ? (map.get(key) as string) : null),
+    setItem: (key: string, value: string) => { map.set(key, String(value)); },
+    removeItem: (key: string) => { map.delete(key); },
+  };
+}
+
+test('keep screen on: on by default, saved per browser, and safe with blocked storage', () => {
+  const storage = memoryStorage();
+  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
+  try {
+    assert.equal(loadWakePref(), true, 'on by default');
+    saveWakePref(false);
+    assert.equal(storage.getItem(WAKE_KEY), '0');
+    assert.equal(loadWakePref(), false, 'off stays off after a reload');
+    saveWakePref(true);
+    assert.equal(loadWakePref(), true, 'on stays on after a reload');
+    storage.setItem(WAKE_KEY, 'yes');
+    assert.equal(loadWakePref(), true, 'an unknown saved value keeps the default, on');
+
+    Object.defineProperty(globalThis, 'localStorage', {
+      value: {
+        getItem() { throw new Error('blocked'); },
+        setItem() { throw new Error('blocked'); },
+      },
+      configurable: true,
+    });
+    assert.equal(loadWakePref(), true, 'blocked storage falls back to on');
+    assert.doesNotThrow(() => saveWakePref(false), 'a blocked store does not throw');
+  } finally {
+    delete (globalThis as { localStorage?: unknown }).localStorage;
+  }
+});
+
+test('wake lock support is read from navigator.wakeLock.request', () => {
+  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
+  try {
+    Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true, writable: true });
+    assert.equal(wakeSupported(), false, 'no wakeLock API');
+    Object.defineProperty(globalThis, 'navigator', {
+      value: { wakeLock: { request: async () => ({ release: async () => {} }) } },
+      configurable: true,
+      writable: true,
+    });
+    assert.equal(wakeSupported(), true, 'a browser with the Screen Wake Lock API');
+    Object.defineProperty(globalThis, 'navigator', { value: { wakeLock: {} }, configurable: true, writable: true });
+    assert.equal(wakeSupported(), false, 'wakeLock without a request function');
+    Object.defineProperty(globalThis, 'navigator', { value: undefined, configurable: true, writable: true });
+    assert.equal(wakeSupported(), false, 'no navigator');
+  } finally {
+    if (original) Object.defineProperty(globalThis, 'navigator', original);
+    else delete (globalThis as { navigator?: unknown }).navigator;
+  }
+});
'''

r = subprocess.run(['git', 'apply', '--whitespace=nowarn', '-'], input=PATCH, text=True)
if r.returncode != 0:
    raise SystemExit('git apply failed')
print('wake ok')
