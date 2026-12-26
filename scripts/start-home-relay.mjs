#!/usr/bin/env node
/**
 * Starts Koro Maps at home on this computer: one Node process serves the built web
 * app and the relay, with all account, friend, group-drive, push and VAPID files
 * saved on this computer in relay/.data (or the file variables you set).
 *
 * Cloud storage is turned off (UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN
 * are removed), so there are no Render or Upstash quotas. The computer must stay
 * on while people use the relay. Usage and the Tailscale Funnel steps are in
 * README.md, "Run it at home for free (no cloud limits)".
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLIENT = path.join(ROOT, 'client');
const DIST = path.join(CLIENT, 'dist');
const RELAY = path.join(ROOT, 'relay', 'server.mjs');
const DEFAULT_DATA = path.join(ROOT, 'relay', '.data');

function fail(message) {
  console.error(`\n[home relay] ${message}`);
  process.exit(1);
}

const nodeMajor = Number(process.versions.node.split('.')[0]);
if (!Number.isInteger(nodeMajor) || nodeMajor < 22) {
  fail(`Node.js 22 or newer is needed. This computer has Node ${process.versions.node}.`);
}
if (!existsSync(RELAY)) {
  fail('relay/server.mjs was not found. Run this script from the Koro Maps folder.');
}

const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  fail('PORT must be a number from 1 to 65535.');
}

function runNpm(args) {
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(npm, args, {
    cwd: CLIENT,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.error) fail(`Could not run npm: ${result.error.message}`);
  if (result.status !== 0) fail(`npm ${args.join(' ')} failed. Fix the error above and try again.`);
}

// Build the web app so the relay serves the current code. On the very first run,
// install the web dependencies first. If dependencies are gone but a built app is
// already present, use that built copy.
const distIndex = path.join(DIST, 'index.html');
const modules = path.join(CLIENT, 'node_modules');
if (!existsSync(modules)) {
  if (existsSync(distIndex)) {
    console.log('[home relay] client/node_modules is missing; using the existing built app in client/dist.');
  } else {
    console.log('[home relay] First run: installing web dependencies. This can take a minute...');
    runNpm(['ci', '--include=dev']);
  }
}
if (existsSync(modules)) {
  console.log('[home relay] Building the web app...');
  runNpm(['run', 'build']);
}
if (!existsSync(distIndex)) {
  fail('The built web app is missing. Run "cd client && npm ci --include=dev && npm run build".');
}

const env = {
  ...process.env,
  PORT: String(port),
  HOST: process.env.HOST || '0.0.0.0',
  STATIC_DIR: DIST,
};
// Home mode is local-only: never send state to Upstash even if the shell has its keys.
delete env.UPSTASH_REDIS_REST_URL;
delete env.UPSTASH_REDIS_REST_TOKEN;

const accountsFile = env.ACCOUNTS_FILE ? path.resolve(env.ACCOUNTS_FILE) : path.join(DEFAULT_DATA, 'accounts.json');
const dataDir = path.dirname(accountsFile);

console.log(`[home relay] Starting Koro Maps on port ${port} (data stays on this computer)...`);
const child = spawn(process.execPath, [RELAY], { cwd: ROOT, env, stdio: 'inherit' });
let stopping = false;

function forwardSignal(signal) {
  if (stopping) return;
  stopping = true;
  if (child.exitCode === null) child.kill(signal);
}
process.on('SIGINT', () => forwardSignal('SIGINT'));
process.on('SIGTERM', () => forwardSignal('SIGTERM'));
child.on('error', (err) => fail(`Could not start relay/server.mjs: ${err.message}`));
child.on('exit', (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0));
});

const localUrl = `http://127.0.0.1:${port}`;

async function waitReady(timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`The relay stopped before it was ready (exit code ${child.exitCode ?? 'signal'}).`);
    }
    try {
      const res = await fetch(`${localUrl}/api/health`, { signal: AbortSignal.timeout(1_000) });
      if (res.ok) return;
    } catch {
      // The relay is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`The relay did not answer at ${localUrl}/api/health within 20 seconds.`);
}

try {
  await waitReady();
} catch (err) {
  console.error(`\n[home relay] ${err.message}`);
  if (child.exitCode === null) child.kill('SIGTERM');
  process.exit(1);
}

const lanAddresses = [];
for (const [name, list] of Object.entries(os.networkInterfaces())) {
  for (const info of list ?? []) {
    if (info.family !== 'IPv4' || info.internal) continue;
    if (info.address.startsWith('169.254.')) continue;
    lanAddresses.push({ name, address: info.address });
  }
}

const googleOn = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
const facebookOn = Boolean(env.FACEBOOK_CLIENT_ID && env.FACEBOOK_CLIENT_SECRET);
const lines = [
  '',
  'Koro Maps is running on this computer.',
  'KEEP THIS COMPUTER ON AND AWAKE. If it sleeps or shuts down, the site and accounts stop',
  'working until the script runs again. Set the computer not to sleep.',
  '',
  `  On this computer:  http://localhost:${port}`,
  ...(lanAddresses.length > 0
    ? lanAddresses.map(({ address }) => `  On home Wi-Fi:     http://${address}:${port}  (only devices on the same Wi-Fi)`)
    : ['  On home Wi-Fi:     no network address found. Connect this computer to Wi-Fi or a router.']),
  `  Saved data:        ${dataDir}  (copy this folder to make a backup)`,
  '  Cloud limits:      none. Render and Upstash are off; all data stays on this computer.',
  '  Account sign-in:   email + password' + (googleOn ? ', Google' : '') + (facebookOn ? ', Facebook' : '') + '.',
  '',
  'What it can do:',
  '  - Serve the Koro Maps web app and relay at one address.',
  '  - Accounts, garage and Home/Work sync, friends and live pins, SOS relay board,',
  '    group drives with stop requests and votes, and drive notifications.',
  '  - Optional Google/Facebook login with GOOGLE_CLIENT_ID/SECRET and',
  '    FACEBOOK_CLIENT_ID/SECRET; live public transport with PTV_DEV_ID and PTV_API_KEY.',
  '  - Phone features that need HTTPS (offline saved copy, exact location and push',
  '    notifications) may be blocked on a plain http://192.168... address. Use the',
  '    Tailscale Funnel HTTPS address below on phones for all features.',
  '',
  'Away from home (free Tailscale Funnel):',
  '  1. Install Tailscale on this computer and sign in.',
  `  2. Run in another terminal:  tailscale funnel --bg ${port}`,
  '  3. Open the https://...ts.net address it prints. Anyone with that link can open',
  '     the app; people who use the link do not need Tailscale.',
  '  4. For Google/Facebook login or push notifications, stop this script, set',
  '     PUBLIC_URL to that https address, and start it again.',
  ...(env.PUBLIC_URL ? ['', `  PUBLIC_URL is set to: ${env.PUBLIC_URL}`] : []),
  '',
  'Keyboard: press Ctrl+C to stop the relay.',
  '',
];
console.log(lines.join('\n'));
