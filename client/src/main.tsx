import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { APP_BASE, appUrl } from './data/base';
import { REGION_WORKER_FIXTURES, regionPackFiles, warmOrder, watchInstallPrompt } from './data/offline';
import './styles/fonts.css';
import './styles/tokens.css';
import './styles/app.css';

// The service worker keeps the built app, fonts and map data on the device, so
// Koro Maps still opens and plans drives when the network drops. Dev keeps Vite's
// live modules instead; the worker only exists in a built copy.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // A new build's worker takes over at once (skipWaiting + clients.claim). A tab that was
  // open on the old build then reloads itself once, so it runs the new code instead of
  // keeping the old page in memory until someone reloads by hand.
  //
  // On a first visit no worker controls the page while the region's map files load, so
  // the worker could not save them. Once it takes control, the page asks for those same
  // files again in the background; the worker then puts them in the saved copy (the
  // browser's HTTP cache answers most of the requests).
  const hadController = Boolean(navigator.serviceWorker.controller);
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
      warmRegionPack();
      return;
    }
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(appUrl('/sw.js'), { updateViaCache: 'none' })
      .then((registration) => registration.update())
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
