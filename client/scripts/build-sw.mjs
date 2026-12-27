// Builds dist/sw.js: the list of files a built Koro Maps copy needs is read from
// dist/ after `vite build`, hashed into a cache name, and written into the
// service worker template. Run by `npm run build`.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Design specimens and source maps are not part of the app offline. */
const SKIP_DIRS = new Set(['design']);
/**
 * Other regions' map packs (/fixtures/au-<id>/) are not part of Victoria's offline copy.
 * A browser loads a pack only when its region is active, and the worker then caches
 * those files as they are fetched.
 */
const SKIP_PREFIX_DIRS = ['au-'];
const SKIP_FILES = new Set(['sw.js']);
const SKIP_ENDINGS = ['.map'];
/** The 94 MB road file is too big for one browser cache entry; the app loads its gzip copy. */
const ROAD_FILE = 'victoria-highways.geojson';

/** Every file under distDir as a URL path ("/fixtures/x.json"), skipping what the app never loads. */
export function listPrecache(distDir) {
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const full = join(dir, name);
      const stats = statSync(full);
      if (stats.isDirectory()) {
        if (!SKIP_DIRS.has(name) && !SKIP_PREFIX_DIRS.some((prefix) => name.startsWith(prefix))) walk(full);
        continue;
      }
      if (SKIP_FILES.has(name) || SKIP_ENDINGS.some((end) => name.endsWith(end))) continue;
      // Save the gzip road file in the offline copy, not the raw one. Keep the raw file when
      // no gzip copy exists (for example an older build directory used by a tool).
      if (name === ROAD_FILE && existsSync(join(dir, `${name}.gz`))) continue;
      out.push('/' + relative(distDir, full).split(sep).join('/'));
    }
  };
  walk(distDir);
  return out;
}

export function buildServiceWorker(distDir) {
  const files = listPrecache(distDir);
  // File sizes are written into the worker so the Data panel can show the saved-copy size
  // without opening the saved cache (listing a cache's keys kept its old files charged to
  // the browser cache space and made "Clear and save a new copy" run out of room).
  const sizes = {};
  for (const url of files) sizes[url] = statSync(join(distDir, url)).size;
  const template = readFileSync(new URL('./sw-template.js', import.meta.url), 'utf8');
  // The worker's own code is part of the version, so a changed template also
  // retires the old cache.
  const hash = createHash('sha256');
  hash.update(template);
  hash.update('\0');
  for (const url of files) {
    hash.update(url);
    hash.update('\0');
    hash.update(readFileSync(join(distDir, url)));
    hash.update('\0');
  }
  const version = hash.digest('hex').slice(0, 12);
  const cacheName = `michi-shell-${version}`;
  const code = template
    .replace('__VERSION__', version)
    .replace('__PRECACHE__', JSON.stringify(files, null, 2))
    .replace('__PRECACHE_BYTES__', JSON.stringify(sizes, null, 2));
  writeFileSync(join(distDir, 'sw.js'), code);
  return { version, cacheName, files };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const distDir = fileURLToPath(new URL('../dist/', import.meta.url));
  const { cacheName, files } = buildServiceWorker(distDir);
  console.log(`sw.js written: ${files.length} files cached as ${cacheName}`);
}
