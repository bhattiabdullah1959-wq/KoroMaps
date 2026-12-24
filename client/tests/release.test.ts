import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const root = (path: string) => new URL(`../../${path}`, import.meta.url);
const publicFile = (path: string) => new URL(`../public/${path}`, import.meta.url);

function pngSize(file: URL): { width: number; height: number } {
  const bytes = readFileSync(file);
  assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${file.pathname} is a PNG`);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

test('the web app has an installable manifest, icons and touch icon wired in the page', () => {
  const manifest = JSON.parse(readFileSync(publicFile('manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.name, 'Koro Maps — open map and route planner');
  assert.equal(manifest.short_name, 'Koro Maps');
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.description.length > 20);
  assert.match(manifest.background_color, /^#[0-9A-F]{6}$/i);
  assert.match(manifest.theme_color, /^#[0-9A-F]{6}$/i);

  const icons = manifest.icons as { src: string; sizes: string; type: string; purpose?: string }[];
  assert.ok(icons.some((i) => i.sizes === '192x192' && i.type === 'image/png'));
  assert.ok(icons.some((i) => i.sizes === '512x512' && i.purpose === 'any'));
  assert.ok(icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'));
  for (const icon of icons) {
    const file = publicFile(icon.src.replace(/^\.?\//, ''));
    assert.ok(existsSync(file), `${icon.src} exists`);
    const { width, height } = pngSize(file);
    assert.equal(`${width}x${height}`, icon.sizes, `${icon.src} is ${icon.sizes}`);
  }
  const touch = pngSize(publicFile('icons/apple-touch-icon.png'));
  assert.deepEqual(touch, { width: 180, height: 180 });
  const favicon = readFileSync(publicFile('favicon.svg'), 'utf8');
  assert.ok(favicon.includes('<svg') && favicon.includes('#1565D8'));

  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes('rel="manifest" href="/manifest.webmanifest"'));
  assert.ok(html.includes('rel="apple-touch-icon"'));
  assert.ok(html.includes('name="description"'));
  assert.ok(html.includes('name="apple-mobile-web-app-capable"'));
  assert.ok(html.includes('lang="en-AU"'));
});

test('the repository carries the MIT licence and a README', () => {
  const licence = readFileSync(root('LICENSE'), 'utf8');
  assert.ok(licence.startsWith('MIT License'));
  assert.ok(licence.includes('Copyright (c) 2026 Koro Maps contributors'));
  const readme = readFileSync(root('README.md'), 'utf8');
  assert.ok(readme.includes('# Koro Maps'));
  assert.ok(readme.includes('npm run build'));
  assert.ok(readme.includes('ODbL'));
  assert.ok(readme.includes('CC BY 4.0'));
});
