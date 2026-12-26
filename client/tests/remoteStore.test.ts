import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createUpstashStore, restoreRemote, upstashConfigFromEnv, REMOTE_STATE_FILES } from '../../relay/remote.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const RELAY = resolve(HERE, '../../relay/server.mjs');
const CLIENT_DIR = resolve(HERE, '..');
const sleep = (ms: number) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

type FakeUpstash = {
  url: string;
  token: string;
  data: Map<string, string>;
  failNextWrites: number;
  close: () => Promise<void>;
};

async function freePort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address() as net.AddressInfo;
  const port = address.port;
  await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
  return port;
}

/** A tiny stand-in for the Upstash Redis REST API: POST / (one command) and POST /pipeline. */
async function startFakeUpstash(token = 'test-token'): Promise<FakeUpstash> {
  const data = new Map<string, string>();
  const fake = { token, data, failNextWrites: 0 } as FakeUpstash;
  const run = (command: unknown[]) => {
    const [name, ...args] = command.map(String);
    const key = args[0];
    if (name.toUpperCase() === 'MGET') return args.map((k) => (data.has(k) ? data.get(k) : null));
    if (name.toUpperCase() === 'GET') return data.has(key) ? data.get(key) : null;
    if (name.toUpperCase() === 'PING') return 'PONG';
    if (name.toUpperCase() === 'SET') {
      if (fake.failNextWrites > 0) {
        fake.failNextWrites -= 1;
        return { error: 'temporary write failure' };
      }
      data.set(key, args[1]);
      return 'OK';
    }
    return { error: `unknown command ${name}` };
  };
  const server = http.createServer(async (req, res) => {
    if (req.headers.authorization !== `Bearer ${token}`) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'unauthorized' }));
      return;
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    let parsed: unknown;
    try {
      parsed = JSON.parse(body || 'null');
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'bad json' }));
      return;
    }
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/pipeline') {
      if (!Array.isArray(parsed)) {
        res.end(JSON.stringify({ error: 'bad pipeline' }));
        return;
      }
      const replies = parsed.map((command) => {
        const result = run(Array.isArray(command) ? command : []);
        return result && typeof result === 'object' && !Array.isArray(result) ? result : { result };
      });
      res.end(JSON.stringify(replies));
      return;
    }
    const result = run(Array.isArray(parsed) ? parsed : []);
    res.end(JSON.stringify(result && typeof result === 'object' && !Array.isArray(result) ? result : { result }));
  });
  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const port = (server.address() as net.AddressInfo).port;
  fake.url = `http://127.0.0.1:${port}`;
  fake.close = () => new Promise<void>((resolveClose) => server.close(() => resolveClose()));
  return fake;
}

function relayEnv(dataDir: string, remote: FakeUpstash | null, port: number): NodeJS.ProcessEnv {
  const file = (name: string) => join(dataDir, name);
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: String(port),
    HOST: '127.0.0.1',
    ACCOUNTS_FILE: file('accounts.json'),
    FRIENDS_FILE: file('friends.json'),
    GROUP_FILE: file('groups.json'),
    PUSH_FILE: file('push.json'),
    VAPID_FILE: file('vapid.json'),
  };
  delete env.STATIC_DIR;
  delete env.UPSTASH_REDIS_REST_URL;
  delete env.UPSTASH_REDIS_REST_TOKEN;
  if (remote) {
    env.UPSTASH_REDIS_REST_URL = remote.url;
    env.UPSTASH_REDIS_REST_TOKEN = remote.token;
  }
  return env;
}

async function startRelay(port: number, env: NodeJS.ProcessEnv) {
  const child = spawn(process.execPath, [RELAY], { cwd: CLIENT_DIR, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout?.on('data', (chunk) => { output += chunk; });
  child.stderr?.on('data', (chunk) => { output += chunk; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode != null) throw new Error(`relay exited early: ${output}`);
    try {
      const res = await fetch(base + '/api/health');
      if (res.ok) return { child, base, output: () => output };
    } catch {
      // Not listening yet.
    }
    await sleep(100);
  }
  child.kill('SIGKILL');
  throw new Error(`relay did not start: ${output}`);
}

async function stopRelay(child: ChildProcess): Promise<void> {
  if (child.exitCode != null) return;
  await new Promise<void>((resolveExit) => {
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolveExit();
    }, 8000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolveExit();
    });
    child.kill('SIGTERM');
  });
}

async function waitFor(check: () => boolean, ms = 5000): Promise<void> {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (check()) return;
    await sleep(50);
  }
  throw new Error('condition was not met in time');
}

test('Upstash settings are optional, but a half or bad setting is refused', () => {
  assert.equal(upstashConfigFromEnv({}), null);
  assert.throws(() => upstashConfigFromEnv({ UPSTASH_REDIS_REST_URL: 'https://example.upstash.io' }), /both/i);
  assert.throws(() => upstashConfigFromEnv({ UPSTASH_REDIS_REST_TOKEN: 'tok' }), /both/i);
  assert.throws(() => upstashConfigFromEnv({ UPSTASH_REDIS_REST_URL: 'not a url', UPSTASH_REDIS_REST_TOKEN: 'tok' }), /valid URL/i);
  assert.throws(() => upstashConfigFromEnv({ UPSTASH_REDIS_REST_URL: 'ftp://example.com', UPSTASH_REDIS_REST_TOKEN: 'tok' }), /https/i);
  const ok = upstashConfigFromEnv({ UPSTASH_REDIS_REST_URL: 'https://db.upstash.io/', UPSTASH_REDIS_REST_TOKEN: 'tok' });
  assert.deepEqual(ok, { url: 'https://db.upstash.io', token: 'tok', prefix: 'koro-maps:state:' });
});

test('the remote store reads, writes in one pipeline, and retries a failed write', async () => {
  const fake = await startFakeUpstash();
  const store = createUpstashStore({ url: fake.url, token: fake.token, prefix: 'test:' });
  try {
    fake.failNextWrites = 1;
    store.put('accounts.json', '{"accounts":[]}');
    store.put('friends.json', { v: 1 });
    assert.equal(await store.flush(5000), true, 'the retry sends both queued files');
    assert.deepEqual(await store.get(['accounts.json', 'friends.json', 'missing.json']), {
      'accounts.json': '{"accounts":[]}',
      'friends.json': '{"v":1}',
    });
    assert.equal(fake.data.get('test:accounts.json'), '{"accounts":[]}');
    assert.equal(fake.data.get('test:friends.json'), '{"v":1}');
    assert.equal(fake.data.has('test:missing.json'), false);
  } finally {
    store.close();
    await fake.close();
  }
});

test('restoreRemote writes remote files locally and seeds missing remote files from local ones', async () => {
  const fake = await startFakeUpstash();
  const dir = mkdtempSync(join(tmpdir(), 'michi-remote-pull-'));
  const store = createUpstashStore({ url: fake.url, token: fake.token });
  try {
    fake.data.set('koro-maps:state:accounts.json', '{"accounts":[1],"sessions":{}}');
    fake.data.set('koro-maps:state:friends.json', '{"v":1,"codes":{},"users":{},"requests":[]}');
    // A local file exists for a key missing from the remote store: it is uploaded once.
    const files: Record<string, string> = {};
    for (const name of REMOTE_STATE_FILES) files[name] = join(dir, name);
    const localVapid = JSON.stringify({ publicKey: 'local', privateKey: 'local' });
    await import('node:fs').then(({ writeFileSync }) => writeFileSync(files['vapid.json'], localVapid));
    const result = await restoreRemote(store, files);
    assert.equal(result.restored, 2);
    assert.deepEqual(result.seeded, ['vapid.json']);
    assert.equal(await store.flush(4000), true);
    assert.equal(fake.data.get('koro-maps:state:vapid.json'), localVapid);
    assert.equal(existsSync(files['accounts.json']), true);
  } finally {
    store.close();
    await fake.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('accounts and saved places survive a relay restart with an empty local disk through the remote store', async () => {
  const fake = await startFakeUpstash();
  const dir1 = mkdtempSync(join(tmpdir(), 'michi-remote-first-'));
  const dir2 = mkdtempSync(join(tmpdir(), 'michi-remote-second-'));
  let relay1: Awaited<ReturnType<typeof startRelay>> | null = null;
  let relay2: Awaited<ReturnType<typeof startRelay>> | null = null;
  try {
    const port1 = await freePort();
    relay1 = await startRelay(port1, relayEnv(dir1, fake, port1));
    const created = await fetch(relay1.base + '/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Remote Rider', email: 'remote-test@example.com', password: 'longenough123' }),
    });
    assert.equal(created.status, 201, relay1.output());
    const cookie = (created.headers.get('set-cookie') || '').split(';')[0];
    assert.match(relay1.output(), /remote store: on/);
    const home = { id: 'town-1', name: 'Ballarat', kind: 'town', lng: 143.86, lat: -37.56, klass: 'city' };
    const saved = await fetch(relay1.base + '/api/auth/sync', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ places: { home, work: null } }),
    });
    assert.equal(saved.status, 200);
    const firstKey = await (await fetch(relay1.base + '/api/push/key')).json() as { key?: string };
    assert.ok(firstKey.key, 'the relay has a Web Push public key');
    await waitFor(() => (fake.data.get('koro-maps:state:accounts.json') || '').includes('remote-test@example.com'));
    assert.ok(fake.data.get('koro-maps:state:vapid.json'), 'the generated VAPID key is sent to the remote store');
    await stopRelay(relay1.child);
    relay1 = null;

    // A fresh folder has no local files: everything must come back from Upstash.
    const port2 = await freePort();
    relay2 = await startRelay(port2, relayEnv(dir2, fake, port2));
    assert.match(relay2.output(), /remote store: on · 2 file\(s\) restored/);
    assert.equal(existsSync(join(dir2, 'accounts.json')), true);
    const login = await fetch(relay2.base + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'remote-test@example.com', password: 'longenough123' }),
    });
    assert.equal(login.status, 200, relay2.output());
    const cookie2 = (login.headers.get('set-cookie') || '').split(';')[0];
    const sync = await (await fetch(relay2.base + '/api/auth/sync', { headers: { Cookie: cookie2 } })).json() as {
      ok?: boolean;
      sync?: { places?: { home?: { name?: string } } };
    };
    assert.equal(sync.ok, true);
    assert.equal(sync.sync?.places?.home?.name, 'Ballarat');
    const secondKey = await (await fetch(relay2.base + '/api/push/key')).json() as { key?: string };
    assert.equal(secondKey.key, firstKey.key, 'the same VAPID key comes back after the restart');
  } finally {
    if (relay1) await stopRelay(relay1.child);
    if (relay2) await stopRelay(relay2.child);
    await fake.close();
    rmSync(dir1, { recursive: true, force: true });
    rmSync(dir2, { recursive: true, force: true });
  }
});
