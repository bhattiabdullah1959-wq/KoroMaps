import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import {
  base64url, encryptPushPayload, generateVapidKeys, normalizeSubscription, vapidAuthorization,
} from '../../relay/push.mjs';
import { createRelayServer } from '../../relay/server.mjs';
import { buildInviteLink, encodeInvite } from '../src/data/invite.ts';
import { urlBase64ToUint8Array, validEmail } from '../src/data/notifications.ts';

function hmacSha256(key: Buffer, data: Buffer): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function hkdfExtract(salt: Buffer, inputKeyMaterial: Buffer): Buffer {
  return hmacSha256(salt, inputKeyMaterial);
}

function hkdfExpand(prk: Buffer, info: Buffer, length: number): Buffer {
  const chunks: Buffer[] = [];
  let previous = Buffer.alloc(0);
  let total = 0;
  for (let counter = 1; total < length; counter += 1) {
    previous = hmacSha256(prk, Buffer.concat([previous, info, Buffer.from([counter])]));
    chunks.push(previous);
    total += previous.length;
  }
  return Buffer.concat(chunks).subarray(0, length);
}

/** Subscriber-side decryption of an aes128gcm Web Push body (RFC 8291). */
function decryptPush(body: Buffer, receiver: crypto.ECDH, authSecret: Buffer): unknown {
  assert.equal(body.length > 86, true, 'body has a header and encrypted record');
  const salt = body.subarray(0, 16);
  assert.equal(body.readUInt32BE(16), 4096);
  const idLength = body[20];
  assert.equal(idLength, 65);
  const senderPublic = body.subarray(21, 86);
  const ciphertext = body.subarray(86);
  const sharedSecret = receiver.computeSecret(senderPublic);
  const prkKey = hkdfExtract(authSecret, sharedSecret);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\x00', 'utf8'), receiver.getPublicKey(), senderPublic]);
  const ikm = hkdfExpand(prkKey, keyInfo, 32);
  const prk = hkdfExtract(salt, ikm);
  const cek = hkdfExpand(prk, Buffer.from('Content-Encoding: aes128gcm\x00', 'utf8'), 16);
  const nonce = hkdfExpand(prk, Buffer.from('Content-Encoding: nonce\x00', 'utf8'), 12);
  const decipher = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
  const record = Buffer.concat([decipher.update(ciphertext.subarray(0, ciphertext.length - 16)), decipher.final()]);
  assert.equal(record[record.length - 1], 0x02, 'the last-record delimiter ends the plaintext');
  return JSON.parse(record.subarray(0, record.length - 1).toString('utf8'));
}

function subscriber(endpoint = 'https://push.example/send/abc') {
  const receiver = crypto.createECDH('prime256v1');
  receiver.generateKeys();
  const authSecret = crypto.randomBytes(16);
  const subscription = {
    endpoint,
    expirationTime: null,
    keys: { p256dh: base64url(receiver.getPublicKey()), auth: base64url(authSecret) },
  };
  return { receiver, authSecret, subscription };
}

test('a push payload encrypts and decrypts for the subscriber, and bad subscriptions are refused', () => {
  const { receiver, authSecret, subscription } = subscriber();
  assert.deepEqual(normalizeSubscription(subscription), {
    endpoint: subscription.endpoint, keys: subscription.keys,
  });
  assert.equal(normalizeSubscription({ ...subscription, endpoint: 'http://push.example/send/abc' }), null, 'push endpoints must use https');
  assert.equal(normalizeSubscription({ ...subscription, keys: { ...subscription.keys, p256dh: 'not-a-key' } }), null);
  assert.equal(normalizeSubscription({ ...subscription, keys: { ...subscription.keys, auth: base64url(Buffer.alloc(15)) } }), null);
  const offCurve = Buffer.from(subscription.keys.p256dh, 'base64url');
  offCurve[64] ^= 1;
  assert.equal(normalizeSubscription({ ...subscription, keys: { ...subscription.keys, p256dh: base64url(offCurve) } }), null, 'p256dh must be a point on P-256');

  const payload = { title: 'Sam invited you to a drive', body: 'Drive to Ballarat. Tap to open the invite.', url: 'https://michi.test/#drive=abc' };
  const body = encryptPushPayload(payload, subscription);
  assert.deepEqual(decryptPush(body, receiver, authSecret), payload);
  assert.throws(() => decryptPush(encryptPushPayload('plain text', subscription), receiver, authSecret), SyntaxError, 'the notification payload must be JSON');

  assert.deepEqual([...urlBase64ToUint8Array(base64url(Buffer.from([0, 1, 127, 255])))], [0, 1, 127, 255]);
  assert.equal(validEmail(' friend@example.com '), true);
  assert.equal(validEmail('not-an-email'), false);
});

test('a VAPID header carries a signed ES256 token for the push service origin', () => {
  const keys = generateVapidKeys();
  const now = Date.UTC(2026, 11, 16, 9, 0, 0);
  const header = vapidAuthorization('https://push.example/send/abc', keys, 'mailto:ops@michi.test', now);
  const match = /^vapid t=([^,]+), k=([A-Za-z0-9_-]+)$/.exec(header);
  assert.ok(match, `unexpected VAPID header: ${header}`);
  const [, jwt, publicKey] = match;
  const parts = jwt.split('.');
  assert.equal(parts.length, 3);
  const tokenHeader = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  assert.deepEqual(tokenHeader, { typ: 'JWT', alg: 'ES256' });
  assert.equal(claims.aud, 'https://push.example');
  assert.equal(claims.sub, 'mailto:ops@michi.test');
  assert.ok(claims.exp > Math.floor(now / 1000) && claims.exp <= Math.floor(now / 1000) + 12 * 3600);

  const publicKeyObject = crypto.createPublicKey({
    key: { kty: 'EC', crv: 'P-256', x: keys.publicKey.x, y: keys.publicKey.y },
    format: 'jwk',
  });
  const verified = crypto.verify(
    'sha256',
    Buffer.from(`${parts[0]}.${parts[1]}`),
    { key: publicKeyObject, dsaEncoding: 'ieee-p1363' },
    Buffer.from(parts[2], 'base64url'),
  );
  assert.equal(verified, true);
  const expectedKey = base64url(Buffer.concat([
    Buffer.from([4]),
    Buffer.from(keys.publicKey.x, 'base64url'),
    Buffer.from(keys.publicKey.y, 'base64url'),
  ]));
  assert.equal(publicKey, expectedKey);
});

test('relay invite notifications: signed-in host sends a Web Push to a subscribed friend account', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'michi-push-'));
  const files = {
    accounts: join(dir, 'accounts.json'),
    push: join(dir, 'push.json'),
    vapid: join(dir, 'vapid.json'),
  };
  const deliveries: { url: string; headers: Record<string, string>; body: Buffer }[] = [];
  let pushStatus = 201;
  const pushFetch = async (url: string | URL, init?: RequestInit) => {
    deliveries.push({
      url: String(url),
      headers: { ...(init?.headers as Record<string, string>) },
      body: Buffer.from(init?.body as Uint8Array),
    });
    return new Response(null, { status: pushStatus });
  };
  const start = async () => {
    const server = createRelayServer({
      auth: { file: files.accounts, publicUrl: 'https://michi.test' },
      push: { file: files.push, vapidFile: files.vapid, subject: 'mailto:ops@michi.test', fetchImpl: pushFetch },
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    return { server, base: `http://127.0.0.1:${port}` };
  };
  const post = (base: string, path: string, body: unknown, cookie?: string, extraHeaders: Record<string, string> = {}) =>
    fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}), ...extraHeaders },
      body: JSON.stringify(body),
    });
  const register = async (base: string, name: string, email: string) => {
    const res = await post(base, '/api/auth/register', { name, email, password: 'longenough' });
    assert.equal(res.status, 201);
    return (res.headers.get('set-cookie') || '').split(';')[0];
  };

  let running = await start();
  try {
    const hostCookie = await register(running.base, 'Sam', 'sam@example.com');
    const friendCookie = await register(running.base, 'Jo', 'jo@example.com');
    await register(running.base, 'No Notifications', 'quiet@example.com');

    const keyRes = await fetch(running.base + '/api/push/key');
    assert.equal(keyRes.status, 200);
    const keyData = (await keyRes.json()) as { key: string };
    assert.equal(urlBase64ToUint8Array(keyData.key).length, 65);

    const { receiver, authSecret, subscription } = subscriber();
    assert.equal((await post(running.base, '/api/push/subscribe', subscription)).status, 401, 'sign-in is needed to subscribe');
    const subscribed = await post(running.base, '/api/push/subscribe', subscription, friendCookie);
    assert.equal(subscribed.status, 200);
    assert.deepEqual(await subscribed.json(), { ok: true, count: 1 });
    const again = await post(running.base, '/api/push/subscribe', subscription, friendCookie);
    assert.equal(again.status, 200);
    assert.deepEqual(await again.json(), { ok: true, count: 1 }, 'the same endpoint is not stored twice');

    const invite = { name: 'Ballarat', kind: 'town' as const, lng: 143.85, lat: -37.56, avoidFreeways: false };
    const invitePayload = encodeInvite(invite);
    const inviteLink = buildInviteLink('https://michi.test/', invite);
    const pathLink = `https://michi.test/index.html#drive=${invitePayload}`;
    const notify = (to: string, cookie?: string, url = inviteLink, destination = 'Ballarat') =>
      post(running.base, '/api/invites/notify', { to, url, destination }, cookie);

    assert.equal((await notify('jo@example.com')).status, 401, 'the host must sign in');
    assert.equal((await notify('nobody@example.com', hostCookie)).status, 404);
    assert.equal((await notify('sam@example.com', hostCookie)).status, 400, 'cannot notify your own account');
    assert.equal((await notify('quiet@example.com', hostCookie)).status, 409, 'target has notifications off');

    const evilLink = buildInviteLink('https://evil.example/', invite);
    const badLinks = [
      evilLink,
      buildInviteLink('https://michi.test/about', invite),
      `https://michi.test/?x=1#drive=${invitePayload}`,
      'https://michi.test/#drive=abcd',
      'https://michi.test/#drive=abc',
      `https://michi.test/#other=${invitePayload}`,
      inviteLink.replace('https://', 'http://'),
      `/index.html#drive=${invitePayload}`,
      `https://user@michi.test/#drive=${invitePayload}`,
    ];
    for (const bad of badLinks) {
      assert.equal((await notify('jo@example.com', hostCookie, bad)).status, 400, `rejects ${bad}`);
    }
    const badV4 = Buffer.from(JSON.stringify([
      4, 'Ballarat', 't', 143.85, -37.56, 0, '', '', '', [['Geelong', 'x', 144.36, -38.15, '']],
    ])).toString('base64url');
    assert.equal((await notify('jo@example.com', hostCookie, `https://michi.test/#drive=${badV4}`)).status, 400, 'rejects a v4 link with a bad stop');
    const spoofed = await post(running.base, '/api/invites/notify', {
      to: 'jo@example.com', url: evilLink, destination: 'Ballarat',
    }, hostCookie, { Origin: 'https://evil.example' });
    assert.equal(spoofed.status, 400, 'the Origin header cannot change the allowed site origin');
    assert.equal(deliveries.length, 0, 'refused notifications send nothing');

    const sent = await notify('JO@Example.com ', hostCookie, pathLink);
    assert.equal(sent.status, 200);
    assert.deepEqual(await sent.json(), { ok: true, sent: 1 });
    assert.equal(deliveries.length, 1);
    const delivery = deliveries[0];
    assert.equal(delivery.url, subscription.endpoint);
    assert.equal(delivery.headers['Content-Encoding'], 'aes128gcm');
    assert.equal(delivery.headers['TTL'], '86400');
    assert.equal(delivery.headers['Urgency'], 'high');
    assert.match(delivery.headers.Authorization, /^vapid t=[^,]+, k=[A-Za-z0-9_-]+$/);
    assert.deepEqual(decryptPush(delivery.body, receiver, authSecret), {
      title: 'Sam invited you to a drive',
      body: 'Drive to Ballarat. Tap to open the invite.',
      url: inviteLink,
    }, 'the /index.html path is saved as the canonical invite link');

    // A restart keeps the VAPID key and the friend's subscription, and the old session still works.
    await new Promise<void>((resolve) => running.server.close(() => resolve()));
    running = await start();
    assert.equal((await fetch(running.base + '/api/push/key').then((r) => r.json()) as { key: string }).key, keyData.key);
    const second = await notify('jo@example.com', hostCookie, inviteLink, 'Ballarat East');
    assert.equal(second.status, 200);
    assert.equal(deliveries.length, 2);
    assert.deepEqual(decryptPush(deliveries[1].body, receiver, authSecret), {
      title: 'Sam invited you to a drive',
      body: 'Drive to Ballarat East. Tap to open the invite.',
      url: inviteLink,
    });

    const stopsInvite = {
      ...invite,
      stops: [{ name: 'Geelong', kind: 'town' as const, lng: 144.36, lat: -38.15, klass: 'city' }],
    };
    const stopsLink = buildInviteLink('https://michi.test/', stopsInvite);
    const withStops = await notify('jo@example.com', hostCookie, stopsLink, 'Ballarat via Geelong');
    assert.equal(withStops.status, 200, 'a v4 invite with ordered stops is accepted');
    assert.equal(deliveries.length, 3);
    assert.equal(decryptPush(deliveries[2].body, receiver, authSecret).url, stopsLink);

    const addressInvite = {
      name: '1337 Burwood Highway', kind: 'address' as const, lng: 145.3176, lat: -37.8955, avoidFreeways: false,
      klass: 'Upper Ferntree Gully 3156',
      stops: [{ name: '6 Main Street', kind: 'address' as const, lng: 143.9411, lat: -36.6011, klass: 'Bridgewater on Loddon 3516' }],
    };
    const addressLink = buildInviteLink('https://michi.test/', addressInvite);
    const withAddress = await notify('jo@example.com', hostCookie, addressLink, '1337 Burwood Highway');
    assert.equal(withAddress.status, 200, 'an address invite keeps a locality and postcode over 24 characters');
    assert.equal(deliveries.length, 4);
    assert.equal(decryptPush(deliveries[3].body, receiver, authSecret).url, addressLink);

    // A dead subscription (410 Gone) is removed, and the next attempt says so plainly.
    pushStatus = 410;
    const gone = await notify('jo@example.com', hostCookie);
    assert.equal(gone.status, 409);
    assert.match(((await gone.json()) as { error: string }).error, /expired/i);
    pushStatus = 201;
    const noneLeft = await notify('jo@example.com', hostCookie);
    assert.equal(noneLeft.status, 409);
    assert.match(((await noneLeft.json()) as { error: string }).error, /no drive notifications/i);
    assert.equal(deliveries.length, 5, 'a removed subscription is not called again');
  } finally {
    await new Promise<void>((resolve) => running.server.close(() => resolve()));
    rmSync(dir, { recursive: true, force: true });
  }
});

test('SOS upload pushes a high-priority alert to emergency contacts once per SOS code', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'michi-sos-push-'));
  const files = {
    accounts: join(dir, 'accounts.json'),
    push: join(dir, 'push.json'),
    vapid: join(dir, 'vapid.json'),
    friends: join(dir, 'friends.json'),
  };
  const deliveries: { url: string; headers: Record<string, string>; body: Buffer }[] = [];
  const pushFetch = async (url: string | URL, init?: RequestInit) => {
    deliveries.push({
      url: String(url),
      headers: { ...(init?.headers as Record<string, string>) },
      body: Buffer.from(init?.body as Uint8Array),
    });
    return new Response(null, { status: 201 });
  };
  const server = createRelayServer({
    auth: { file: files.accounts, publicUrl: 'https://michi.test' },
    friends: { file: files.friends },
    push: { file: files.push, vapidFile: files.vapid, subject: 'mailto:ops@michi.test', fetchImpl: pushFetch },
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;
  const post = (path: string, body: unknown, cookie?: string) =>
    fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
      body: JSON.stringify(body),
    });
  const get = (path: string, cookie: string) => fetch(base + path, { headers: { Cookie: cookie } });
  const register = async (name: string, email: string) => {
    const res = await post('/api/auth/register', { name, email, password: 'longenough' });
    assert.equal(res.status, 201);
    return (res.headers.get('set-cookie') || '').split(';')[0];
  };
  const befriend = async (fromCookie: string, fromName: string, toCookie: string) => {
    const toView = (await (await get('/api/friends', toCookie)).json()) as { code: string; incoming: { id: string; name: string }[] };
    assert.equal((await post('/api/friends/request', { code: toView.code }, fromCookie)).status, 200);
    const next = (await (await get('/api/friends', toCookie)).json()) as { incoming: { id: string; name: string }[] };
    const incoming = next.incoming.find((r) => r.name === fromName);
    assert.ok(incoming, 'friend request arrived');
    assert.equal((await post('/api/friends/accept', { id: incoming.id }, toCookie)).status, 200);
  };
  const waitFor = async (check: () => boolean) => {
    for (let i = 0; i < 100 && !check(); i += 1) await new Promise((resolve) => setTimeout(resolve, 10));
  };
  try {
    const alice = await register('Alice', 'alice@example.com');
    const bob = await register('Bob', 'bob@example.com');
    const carol = await register('Carol', 'carol@example.com');
    await befriend(alice, 'Alice', bob);
    await befriend(alice, 'Alice', carol);

    const aliceView = (await (await get('/api/friends', alice)).json()) as { friends: { id: string; name: string }[] };
    const bobId = aliceView.friends.find((f) => f.name === 'Bob')?.id;
    assert.ok(bobId);
    assert.equal((await post('/api/friends/emergency', { id: bobId, emergency: true }, alice)).status, 200);

    const bobSub = subscriber('https://push.example/send/bob');
    const carolSub = subscriber('https://push.example/send/carol');
    assert.equal((await post('/api/push/subscribe', bobSub.subscription, bob)).status, 200);
    assert.equal((await post('/api/push/subscribe', carolSub.subscription, carol)).status, 200);

    const code1 = `K1.${'A'.repeat(20)}`;
    assert.equal((await post('/api/sos/upload', { code: code1, via: 'self' }, alice)).status, 200);
    await waitFor(() => deliveries.length > 0);
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.equal(deliveries.length, 1, 'only the marked emergency contact is alerted');
    assert.equal(deliveries[0].url, bobSub.subscription.endpoint);
    assert.equal(deliveries[0].headers.Urgency, 'high');
    assert.equal(deliveries[0].headers.TTL, String(48 * 60 * 60));
    assert.match(deliveries[0].headers.Authorization, /^vapid t=[^,]+, k=[A-Za-z0-9_-]+$/);
    assert.deepEqual(decryptPush(deliveries[0].body, bobSub.receiver, bobSub.authSecret), {
      kind: 'sos',
      title: 'SOS from Alice',
      body: 'An emergency contact started an SOS. Tap to see their position and details.',
      url: `/#sos=${code1}`,
      code: code1,
    });

    // A retry of the same SOS code does not buzz the contact again.
    assert.equal((await post('/api/sos/upload', { code: code1, via: 'self' }, alice)).status, 200);
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.equal(deliveries.length, 1);

    // A signed-out upload is kept on the board but cannot name an account to alert.
    const code2 = `K1.${'B'.repeat(20)}`;
    assert.equal((await post('/api/sos/upload', { code: code2, via: 'self' })).status, 200);
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.equal(deliveries.length, 1);

    // A new SOS code from the same signed-in account sends a new alert.
    assert.equal((await post('/api/sos/upload', { code: code2, via: 'self' }, alice)).status, 200);
    await waitFor(() => deliveries.length > 1);
    assert.equal(deliveries.length, 2);
    assert.equal(deliveries[1].url, bobSub.subscription.endpoint);
    assert.equal(decryptPush(deliveries[1].body, bobSub.receiver, bobSub.authSecret).code, code2);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(dir, { recursive: true, force: true });
  }
});
