import { chromium } from 'playwright';
import path from 'node:path';

const [, , urlPath, outPath, widthArg] = process.argv;
if (!urlPath || !outPath) {
  console.error('usage: node shot.mjs <file-or-url> <out.png> [width]');
  process.exit(2);
}

const width = Number(widthArg ?? 390);
const fileUrl = urlPath.startsWith('http') ? urlPath : 'file://' + path.resolve(urlPath);

const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width, height: 844 },
  deviceScaleFactor: 2,
  colorScheme: 'dark',
  reducedMotion: 'reduce',
});
const page = await context.newPage();
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push('console: ' + m.text()); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('requestfailed', (r) => problems.push('failed: ' + r.url().split('/').pop() + ' ' + (r.failure()?.errorText ?? '')));

await page.goto(fileUrl, { waitUntil: 'load' });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(200);

const fonts = await page.evaluate(() =>
  [...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family} ${f.weight}`));

await page.screenshot({ path: outPath, fullPage: true });
await browser.close();

console.log('shot:', outPath, width + 'px');
console.log('fonts loaded:', fonts.join(' | ') || 'NONE');
if (problems.length) console.log('problems:\n  ' + problems.join('\n  '));
