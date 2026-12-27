/**
 * Web Push for drive-invite notifications. Built-ins only: VAPID signing
 * (RFC 8292) and aes128gcm payload encryption (RFC 8188 / RFC 8291).
 *
 * Each account may keep a few browser push subscriptions. The browser gets a
 * notification through its push service even when the Koro Maps tab is closed.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const MAX_SUBSCRIPTIONS_PER_ACCOUNT = 20;
const MAX_PAYLOAD_BYTES = 3000;
const TTL_SECONDS = 24 * 60 * 60;
const VAPID_EXP_SECONDS = 12 * 60 * 60;

export const base64url = (value) => Buffer.from(value).toString('base64url');

export function fromBase64url(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+={0,2}$/.test(value)) return null;
  return Buffer.from(value.replace(/=+$/, ''), 'base64url');
}

export function generateVapidKeys() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const pub = publicKey.export({ format: 'jwk' });
  const priv = privateKey.export({ format: 'jwk' });
  return {
    publicKey: { kty: 'EC', crv: 'P-256', x: pub.x, y: pub.y },
    privateKey: { kty: 'EC', crv: 'P-256', x: priv.x, y: priv.y, d: priv.d },
  };
}

function validVapidKeys(keys) {
  if (!keys || typeof keys !== 'object') return false;
  const pub = keys.publicKey;
  const priv = keys.privateKey;
  const x = fromBase64url(pub?.x);
  const y = fromBase64url(pub?.y);
  const d = fromBase64url(priv?.d);
  return Boolean(x && y && d && x.length === 32 && y.length === 32 && d.length === 32);
}

/** True for a 65-byte uncompressed point that lies on P-256. */
function validP256Point(bytes) {
  if (!bytes || bytes.length !== 65 || bytes[0] !== 4) return false;
  try {
    crypto.createPublicKey({
      key: {
        kty: 'EC', crv: 'P-256',
        x: base64url(bytes.subarray(1, 33)),
        y: base64url(bytes.subarray(33, 65)),
      },
      format: 'jwk',
    });
    return true;
  } catch {
    return false;
  }
}

/** Uncompressed P-256 public point (65 bytes), as PushManager expects. */
export function vapidPublicKeyBytes(keys) {
  if (!validVapidKeys(keys)) throw new Error('bad VAPID keys');
  return Buffer.concat([
    Buffer.from([4]),
    fromBase64url(keys.publicKey.x),
    fromBase64url(keys.publicKey.y),
  ]);
}

/**
 * VAPID Authorization header for one push service origin. `sub` should be a
 * mailto: or https: contact URL so a push service can reach the relay owner.
 */
export function vapidAuthorization(endpoint, keys, subject, nowMs = Date.now()) {
  const header = base64url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const payload = base64url(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(nowMs / 1000) + VAPID_EXP_SECONDS,
    sub: subject,
  }));
  const input = `${header}.${payload}`;
  const key = crypto.createPrivateKey({ key: keys.privateKey, format: 'jwk' });
  const signature = crypto.sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${input}.${base64url(signature)}, k=${base64url(vapidPublicKeyBytes(keys))}`;
}

function hmacSha256(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function hkdfExtract(salt, inputKeyMaterial) {
  return hmacSha256(salt, inputKeyMaterial);
}

function hkdfExpand(prk, info, length) {
  const chunks = [];
  let previous = Buffer.alloc(0);
  let total = 0;
  for (let counter = 1; total < length; counter += 1) {
    previous = hmacSha256(prk, Buffer.concat([previous, info, Buffer.from([counter])]));
    chunks.push(previous);
    total += previous.length;
  }
  return Buffer.concat(chunks).subarray(0, length);
}

/**
 * Encrypts a JSON payload for one push subscription in aes128gcm format.
 * Returns the full request body (header and one encrypted record).
 */
export function encryptPushPayload(payload, subscription) {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const plaintext = Buffer.from(text, 'utf8');
  if (plaintext.length > MAX_PAYLOAD_BYTES) throw new Error('push payload is too large');
  const uaPublic = fromBase64url(subscription?.keys?.p256dh);
  const authSecret = fromBase64url(subscription?.keys?.auth);
  if (!validP256Point(uaPublic)) throw new Error('bad p256dh key');
  if (!authSecret || authSecret.length !== 16) throw new Error('bad auth secret');

  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const sharedSecret = ecdh.computeSecret(uaPublic);
  const salt = crypto.randomBytes(16);

  const prkKey = hkdfExtract(authSecret, sharedSecret);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\x00', 'utf8'), uaPublic, asPublic]);
  const ikm = hkdfExpand(prkKey, keyInfo, 32);
  const prk = hkdfExtract(salt, ikm);
  const cek = hkdfExpand(prk, Buffer.from('Content-Encoding: aes128gcm\x00', 'utf8'), 16);
  const nonce = hkdfExpand(prk, Buffer.from('Content-Encoding: nonce\x00', 'utf8'), 12);

  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const record = Buffer.concat([plaintext, Buffer.from([0x02])]);
  const ciphertext = Buffer.concat([cipher.update(record), cipher.final(), cipher.getAuthTag()]);

  const recordSize = Buffer.alloc(4);
  recordSize.writeUInt32BE(4096, 0);
  return Buffer.concat([salt, recordSize, Buffer.from([asPublic.length]), asPublic, ciphertext]);
}

/** Validates and normalizes a browser PushSubscription from a request body. */
export function normalizeSubscription(input) {
  if (!input || typeof input !== 'object') return null;
  const endpoint = typeof input.endpoint === 'string' ? input.endpoint.trim() : '';
  if (!endpoint || endpoint.length > 2048) return null;
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const p256dh = input.keys?.p256dh;
  const auth = input.keys?.auth;
  const p256dhBytes = fromBase64url(p256dh);
  const authBytes = fromBase64url(auth);
  if (!validP256Point(p256dhBytes)) return null;
  if (!authBytes || authBytes.length !== 16) return null;
  return { endpoint, keys: { p256dh, auth } };
}

function writeJsonFile(file, value, mode = 0o600) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value), { mode });
  fs.renameSync(tmp, file);
}

function loadVapidKeys(vapidFile, provided, onVapidPersist = null) {
  if (provided && validVapidKeys(provided)) return provided;
  if (vapidFile) {
    try {
      const parsed = JSON.parse(fs.readFileSync(vapidFile, 'utf8'));
      if (validVapidKeys(parsed)) return parsed;
    } catch {
      // First run, or an unreadable key file: make a fresh key pair below.
    }
  }
  const keys = generateVapidKeys();
  if (vapidFile) writeJsonFile(vapidFile, keys);
  if (onVapidPersist) {
    try {
      onVapidPersist(JSON.stringify(keys));
    } catch {
      // Remote storage is best effort; the local key file is still written.
    }
  }
  return keys;
}

export function createPushService({
  file = null,
  vapidFile = null,
  vapid = null,
  subject = null,
  publicUrl = null,
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
  onPersist = null,
  onVapidPersist = null,
} = {}) {
  const keys = loadVapidKeys(vapidFile, vapid, onVapidPersist);
  const publicKey = base64url(vapidPublicKeyBytes(keys));
  const vapidSubject = subject || (typeof publicUrl === 'string' && /^https:\/\//.test(publicUrl) ? publicUrl : 'mailto:michi@localhost');

  /** userId -> [{ endpoint, keys: { p256dh, auth }, createdAt }] */
  let store = { subscriptions: {} };
  if (file) {
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (parsed && parsed.subscriptions && typeof parsed.subscriptions === 'object') store = parsed;
    } catch {
      // First run, or an unreadable file: start with no subscriptions.
    }
  }

  function persist() {
    const body = JSON.stringify(store);
    if (file) {
      try {
        writeJsonFile(file, store);
      } catch {
        // Read-only disk: notifications still work for this run.
      }
    }
    if (onPersist) {
      try {
        onPersist(body);
      } catch {
        // Remote storage is best effort; the local copy was written above.
      }
    }
  }

  function subscribe(userId, input) {
    const subscription = normalizeSubscription(input);
    if (!subscription) return null;
    // One browser follows the account that last turned notifications on.
    for (const [id, list] of Object.entries(store.subscriptions)) {
      if (id === userId) continue;
      const kept = list.filter((s) => s.endpoint !== subscription.endpoint);
      if (kept.length === 0) delete store.subscriptions[id];
      else store.subscriptions[id] = kept;
    }
    const list = store.subscriptions[userId] ?? (store.subscriptions[userId] = []);
    const existing = list.find((s) => s.endpoint === subscription.endpoint);
    if (existing) existing.keys = subscription.keys;
    else list.push({ ...subscription, createdAt: now() });
    if (list.length > MAX_SUBSCRIPTIONS_PER_ACCOUNT) list.splice(0, list.length - MAX_SUBSCRIPTIONS_PER_ACCOUNT);
    persist();
    return list.length;
  }

  function unsubscribe(userId, endpoint) {
    const list = store.subscriptions[userId];
    if (!list || typeof endpoint !== 'string') return list?.length ?? 0;
    const kept = list.filter((s) => s.endpoint !== endpoint);
    if (kept.length === 0) delete store.subscriptions[userId];
    else store.subscriptions[userId] = kept;
    if (kept.length !== list.length) persist();
    return kept.length;
  }

  function subscriberCount(userId) {
    return store.subscriptions[userId]?.length ?? 0;
  }

  /** Drops every push subscription kept for a deleted account. */
  function removeAccount(userId) {
    if (!userId || store.subscriptions[userId] === undefined) return;
    delete store.subscriptions[userId];
    persist();
  }

  async function deliver(subscription, payload, options = {}) {
    const body = encryptPushPayload(payload, subscription);
    const ttl = Number.isFinite(options.ttlSeconds) && options.ttlSeconds > 0 ? Math.round(options.ttlSeconds) : TTL_SECONDS;
    const urgency = ['very-low', 'low', 'normal', 'high'].includes(options.urgency) ? options.urgency : 'high';
    const headers = {
      TTL: String(ttl),
      Urgency: urgency,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/json; charset=utf-8',
      Authorization: vapidAuthorization(subscription.endpoint, keys, vapidSubject, now()),
    };
    return fetchImpl(subscription.endpoint, {
      method: 'POST', headers, body, signal: AbortSignal.timeout(10_000),
    });
  }

  /** Sends a JSON payload to every device subscribed to this account. */
  async function notify(userId, payload, options = {}) {
    const list = [...(store.subscriptions[userId] ?? [])];
    let sent = 0;
    let removed = 0;
    for (const subscription of list) {
      try {
        const res = await deliver(subscription, payload, options);
        if (res && res.ok) sent += 1;
        else if (res && (res.status === 404 || res.status === 410)) {
          unsubscribe(userId, subscription.endpoint);
          removed += 1;
        }
      } catch {
        // A failed delivery does not stop the other devices.
      }
    }
    return { sent, removed };
  }

  return { publicKey, subscribe, unsubscribe, subscriberCount, notify, removeAccount };
}
