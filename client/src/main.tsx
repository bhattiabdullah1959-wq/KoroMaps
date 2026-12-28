import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { APP_BASE, appUrl } from './data/base';
import { REGION_WORKER_FIXTURES, regionPackFiles, warmOrder, watchInstallPrompt } from './data/offline';
import { setUpdateReady } from './data/update';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/app.css';

// The service worker keeps the built app, fonts and map data on the device, so
// Koro Maps still opens and plans drives when the network drops. Dev keeps Vite's
// live modules instead; the worker only exists in a built copy.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // A new build's worker saves its files and then waits; it does not take over a page that
  // is open. The map screen shows a small Reload button instead, so the app never reloads
  // by itself while someone uses it. When the button is pressed, the waiting worker takes
  // over (skipWaiting + clients.claim) and each open tab reloads once onto the new build.
  // A first visit has no worker in charge yet, so its worker takes over at once.
  //
  // On a first visit no worker controls the page while the region's map files load, so
  // the worker could not save them. Once it takes control, the page asks for those same
  // files again in the background; the worker then puts them in the saved copy (the
  // browser's HTTP cache answers most of the requests).
  // Becomes true after the first worker takes control, so a later update (the Reload
  // button pressed) reloads the page even when the visit started without a worker.
  let hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  const warmRegionPack = () => {
    if (typeof performance === 'undefined' || !navigator.serviceWorker.controller) return;
    const names = performance.getEntriesByType('resource').map((entry) => entry.name);
    const files = regionPackFiles(names, window.location.origin, APP_BASE);
    // Only other regions need this (Victoria's files are in the saved copy already).
    if (files.length === 0) return;
    // Roads, trails and the timetable are loaded by the routing worker, whose requests
    // made before the worker took control are not in the page's list. Ask for them by
    // name first, then the files the page loaded, so routing and the planner are saved
    // before the slow, large map files.
    const workerUrls = REGION_WORKER_FIXTURES.map((path) => new URL(appUrl(path), window.location.origin).href);
    const list = warmOrder(workerUrls, files);
    void (async () => {
      for (const url of list) {
        try {
          const response = await fetch(url);
          await response.arrayBuffer();
        } catch {
          // Offline or the file is gone: the map already has what it needs for this visit.
        }
      }
    })();
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true;
      warmRegionPack();
      return;
    }
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });
  const offerUpdate = (registration: ServiceWorkerRegistration) => {
    if (!registration.waiting) return;
    setUpdateReady(() => {
      const waiting = registration.waiting;
      if (waiting) waiting.postMessage({ type: 'skip-waiting' });
      else window.location.reload();
    });
  };
  // Ask for a newer build when the app comes back to the screen and every 15 minutes
  // while it stays open. A page left open all day then still learns about a new build,
  // and offers Reload instead of reloading by itself.
  let swRegistration: ServiceWorkerRegistration | null = null;
  const checkForUpdate = () => {
    if (document.visibilityState === 'visible' && swRegistration) void swRegistration.update().catch(() => {});
  };
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(appUrl('/sw.js'), { updateViaCache: 'none' })
      .then((registration) => {
        swRegistration = registration;
        // A newer build may already be waiting from an earlier visit.
        offerUpdate(registration);
        registration.addEventListener('updatefound', () => {
          const incoming = registration.installing;
          if (!incoming) return;
          incoming.addEventListener('statechange', () => {
            // "installed" with a worker already in charge means this build waits for Reload.
            // On a first visit there is no controller yet; that worker takes over at once.
            if (incoming.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(registration);
          });
        });
        window.setInterval(checkForUpdate, 15 * 60 * 1000);
        document.addEventListener('visibilitychange', checkForUpdate);
        return registration.update();
      })
      .catch((err) => {
        console.error('Koro Maps service worker did not register:', err);
      });
  });
}

// Remember the browser's "you can install this app" offer so the Data panel can show an
// Install Koro Maps button (Chrome and Edge fire beforeinstallprompt; Safari does not).
watchInstallPrompt();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
