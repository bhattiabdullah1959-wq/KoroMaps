/**
 * Optional remote storage for the relay's JSON state files, so a host without a
 * persistent disk (such as Render's free web service) keeps accounts, friends,
 * saved group drives and push keys across restarts and deploys.
 *
 * Uses the Upstash Redis REST API with built-in fetch: no database driver and no
 * npm dependency. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN to turn
 * it on. Values are written to local cache files first (read by the relay) and
 * copied to Upstash; on start the remote values are restored into local files
 * before the relay loads them.
 */
import fs from 'node:fs';
import path from 'node:path';

export const REMOTE_STATE_FILES = ['accounts.json', 'friends.json', 'groups.json', 'push.json', 'vapid.json'];
const DEFAULT_PREFIX = 'koro-maps:state:';
const DEFAULT_TIMEOUT_MS = 8_000;

/** Reads the Upstash settings from the environment; null when neither is set. */
export function upstashConfigFromEnv(env = process.env) {
  const url = String(env.UPSTASH_REDIS_REST_URL || '').trim().replace(/\/+$/, '');
  const token = String(env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (!url && !token) return null;
  if (!url || !token) throw new Error('Set both UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN, or neither');
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('UPSTASH_REDIS_REST_URL is not a valid URL');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('UPSTASH_REDIS_REST_URL must start with https://');
  }
  return { url, token, prefix: String(env.STATE_KEY_PREFIX || DEFAULT_PREFIX) };
}

/**
 * A small Upstash REST client. `put(name, value)` queues a write and returns at
 * once; writes are coalesced by file name, sent in one pipeline and retried on
 * failure. `flush(ms)` waits for pending writes (used on shutdown and in tests).
 */
export function createUpstashStore({
  url,
  token,
  prefix = DEFAULT_PREFIX,
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  log = console,
} = {}) {
  if (!url || !token) throw new Error('Upstash URL and token are required');
  const base = String(url).replace(/\/+$/, '');
  const keyOf = (name) => `${prefix}${name}`;
  const queue = new Map();
  let draining = false;
  let failures = 0;
  let retryTimer = null;
  let stopped = false;

  async function call(pathname, body) {
    const res = await fetchImpl(base + pathname, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`remote store replied ${res.status}`);
    const data = await res.json();
    // A single command replies { result } or { error }; /pipeline replies an array of those.
    if (Array.isArray(data)) return data;
    if (data && data.error) throw new Error(`remote store: ${data.error}`);
    return data ? data.result : undefined;
  }

  function scheduleRetry() {
    if (stopped || retryTimer) return;
    const waitMs = Math.min(30_000, 1000 * 2 ** Math.min(Math.max(failures - 1, 0), 5));
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void drain();
    }, waitMs);
    retryTimer.unref?.();
  }

  async function drain() {
    if (draining || stopped) return;
    draining = true;
    try {
      while (queue.size > 0 && !stopped) {
        const batch = [...queue.entries()];
        queue.clear();
        try {
          const replies = await call('/pipeline', batch.map(([name, value]) => ['SET', keyOf(name), value]));
          if (!Array.isArray(replies)) throw new Error('remote store sent an unexpected pipeline reply');
          const bad = replies.find((r) => r && r.error);
          if (bad) throw new Error(`remote store: ${bad.error}`);
          failures = 0;
        } catch (err) {
          failures += 1;
          log?.error?.(`[michi remote] save failed: ${err?.message ?? err}; retrying`);
          for (const [name, value] of batch) if (!queue.has(name)) queue.set(name, value);
          scheduleRetry();
          break;
        }
      }
    } finally {
      draining = false;
    }
  }

  /** Reads several files in one MGET; missing keys are left out. */
  async function get(names) {
    if (names.length === 0) return {};
    const result = await call('', ['MGET', ...names.map(keyOf)]);
    if (!Array.isArray(result) || result.length !== names.length) {
      throw new Error('remote store sent an unexpected read reply');
    }
    const out = {};
    names.forEach((name, i) => {
      if (typeof result[i] === 'string') out[name] = result[i];
    });
    return out;
  }

  function put(name, value) {
    queue.set(name, typeof value === 'string' ? value : JSON.stringify(value));
    void drain();
  }

  /** Waits for queued writes; false when they could not all be sent in time. */
  async function flush(maxWaitMs = DEFAULT_TIMEOUT_MS) {
    const deadline = Date.now() + maxWaitMs;
    while (Date.now() < deadline) {
      if (queue.size === 0 && !draining) return true;
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (!draining) await drain();
      else await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return queue.size === 0 && !draining;
  }

  function close() {
    stopped = true;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  }

  return { get, put, flush, close, keyOf, get pending() { return queue.size; } };
}

/**
 * Restores remote values into local files before the relay starts. Missing remote
 * files that exist locally are uploaded once, so moving an existing local relay to
 * Upstash keeps its data. If a read fails this throws: the relay must not start
 * empty and overwrite the remote copy.
 */
export async function restoreRemote(store, files) {
  const names = Object.keys(files);
  const values = await store.get(names);
  let restored = 0;
  const seeded = [];
  for (const name of names) {
    const file = files[name];
    if (!file) continue;
    const value = values[name];
    if (typeof value === 'string') {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.restore.tmp`;
      fs.writeFileSync(tmp, value, { mode: 0o600 });
      fs.renameSync(tmp, file);
      restored += 1;
      continue;
    }
    try {
      const local = fs.readFileSync(file, 'utf8');
      if (local) {
        store.put(name, local);
        seeded.push(name);
      }
    } catch {
      // No local copy either: the relay starts with its normal first-run defaults.
    }
  }
  return { restored, seeded };
}

/** Gets the remote store from the environment, or null when it is not configured. */
export function remoteFromEnv(env = process.env) {
  const config = upstashConfigFromEnv(env);
  return config ? createUpstashStore(config) : null;
}
