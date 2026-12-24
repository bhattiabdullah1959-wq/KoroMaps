import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { appUrl } from './data/base';
import { watchInstallPrompt } from './data/offline';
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
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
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
