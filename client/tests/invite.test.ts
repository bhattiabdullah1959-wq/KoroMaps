import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildInviteLink, decodeInvite, encodeInvite, readInviteFromHash, type DriveInvite } from '../src/data/invite.ts';

const invite: DriveInvite = { name: 'Mildura', kind: 'town', lng: 142.15891, lat: -34.19527, avoidFreeways: true, klass: 'city' };

test('an invite survives the link it is encoded in', () => {
  const link = buildInviteLink('https://michi.example/', invite);
  assert.ok(link.startsWith('https://michi.example/#drive='));
  const hash = link.slice(link.indexOf('#'));
  const back = readInviteFromHash(hash);
  assert.deepEqual(back, invite);
});

test('streets and the default route preference round-trip too', () => {
  const street: DriveInvite = { name: 'Swanston Street', kind: 'street', lng: 144.965, lat: -37.815, avoidFreeways: false };
  assert.deepEqual(decodeInvite(encodeInvite(street)), street);
  const arterial: DriveInvite = { ...street, klass: 'primary' };
  assert.deepEqual(decodeInvite(encodeInvite(arterial)), arterial);
});

test('a link made before road classes were carried still opens the drive', () => {
  const legacy = btoa(JSON.stringify([1, 'Bendigo', 't', 144.28, -36.76, 1]))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  assert.deepEqual(decodeInvite(legacy), {
    name: 'Bendigo', kind: 'town', lng: 144.28, lat: -36.76, avoidFreeways: true,
  });
});

test('a broken or foreign link is ignored, not half-applied', () => {
  assert.equal(readInviteFromHash(''), null);
  assert.equal(readInviteFromHash('#drive='), null);
  assert.equal(readInviteFromHash('#drive=not base64!'), null);
  assert.equal(readInviteFromHash('#something=else'), null);
  assert.equal(decodeInvite('e30'), null, 'empty JSON');
  // A crafted payload with the wrong version or out-of-range coordinates is rejected.
  const bad = (payload: unknown[]) => btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  assert.equal(decodeInvite(bad([2, 'X', 't', 144, -37, 0])), null);
  assert.equal(decodeInvite(bad([1, 'X', 'x', 144, -37, 0])), null);
  assert.equal(decodeInvite(bad([1, 'X', 't', 999, -37, 0])), null);
  assert.equal(decodeInvite(bad([1, '', 't', 144, -37, 0])), null);
  assert.equal(decodeInvite(bad([1, 'X'.repeat(81), 't', 144, -37, 0])), null);
});

test('an invite link stays short enough to paste into a message', () => {
  const link = buildInviteLink('https://michi.example/', { ...invite, name: 'A very long town name that goes on and on for a while' });
  assert.ok(link.length < 260);
});
