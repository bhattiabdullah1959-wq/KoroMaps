import { defineConfig } from 'vite';

// The preview hostname changes per cloud session, so it is passed in through
// __VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS (comma separated) rather than being
// written into this file or replaced by a wildcard.
export default defineConfig({
  server: {
    host: true,
    port: 5173,
    strictPort: true,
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
