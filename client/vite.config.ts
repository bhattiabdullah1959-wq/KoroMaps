import { defineConfig } from 'vite';

// Group drives talk to the self-hosted relay (relay/server.mjs). In dev and in
// `vite preview`, /api is passed through to it; in production one relay process
// can serve the built client and the API together (STATIC_DIR).
const relay = process.env.MICHI_RELAY ?? 'http://127.0.0.1:8787';

// The preview hostname changes per cloud session, so it is passed in through
// __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS (comma separated) rather than being
// written into this file or replaced by a wildcard.
export default defineConfig({
  // Relative asset URLs: the same build works at the host root (the relay's STATIC_DIR
  // or a user site) and in a folder under it (https://<owner>.github.io/<repo>/app/).
  base: './',
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    proxy: { '/api': { target: relay } },
  },
  preview: {
    proxy: { '/api': { target: relay } },
  },
  esbuild: {
    jsx: 'automatic',
  },
  // MapLibre spawns its parser worker from a URL relative to its own module.
  // Vite's dependency pre-bundling rewrites that module into .vite/deps, which
  // breaks the worker lookup: the map then renders nothing and never loads its
  // sources. Excluding it keeps the real ESM entry and the worker path intact.
  optimizeDeps: {
    exclude: ['maplibre-gl'],
  },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
});
