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

test('a group drive link carries the room code and still opens the same drive', () => {
  const group: DriveInvite = { ...invite, room: 'k3j9x2m8q1ab' };
  const link = buildInviteLink('https://michi.example/', group);
  const back = readInviteFromHash(link.slice(link.indexOf('#')));
  assert.deepEqual(back, group);
  assert.equal(back?.room, 'k3j9x2m8q1ab');
});

test('a link made before road classes or rooms were carried still opens the drive', () => {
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
  // A crafted payload with the wrong version, out-of-range coordinates or a bad room is rejected.
  const bad = (payload: unknown[]) => btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  assert.equal(decodeInvite(bad([3, 'X', 't', 144, -37, 0])), null);
  assert.equal(decodeInvite(bad([1, 'X', 'x', 144, -37, 0])), null);
  assert.equal(decodeInvite(bad([1, 'X', 't', 999, -37, 0])), null);
  assert.equal(decodeInvite(bad([1, '', 't', 144, -37, 0])), null);
  assert.equal(decodeInvite(bad([1, 'X'.repeat(81), 't', 144, -37, 0])), null);
  // Version 2 needs a well-formed room code, and klass is still length-checked.
  assert.equal(decodeInvite(bad([2, 'X', 't', 144, -37, 0, '', 'short'])), null);
  assert.equal(decodeInvite(bad([2, 'X', 't', 144, -37, 0, '', 'HAS-CAPS'])), null);
  assert.equal(decodeInvite(bad([2, 'X', 't', 144, -37, 0, 'x'.repeat(41), 'room12345'])), null);
  assert.equal(decodeInvite(bad([2, 'X', 't', 144, -37, 0, '', 'room12345', 'extra'])), null);
  assert.deepEqual(decodeInvite(bad([2, 'X', 's', 144, -37, 0, '', 'room12345'])), {
    name: 'X', kind: 'street', lng: 144, lat: -37, avoidFreeways: false, room: 'room12345',
  });
});

test('an invite link stays short enough to paste into a message', () => {
  const link = buildInviteLink('https://michi.example/', {
    ...invite, name: 'A very long town name that goes on and on for a while', room: 'k3j9x2m8q1ab',
  });
  assert.ok(link.length < 300);
});

test('a link carries the travel activity, and older links still open', () => {
  const mtb: DriveInvite = { ...invite, activity: 'mtb' };
  assert.deepEqual(decodeInvite(encodeInvite(mtb)), mtb);
  const roomRide: DriveInvite = { ...invite, room: 'k3j9x2m8q1ab', activity: 'roadbike' };
  assert.deepEqual(decodeInvite(encodeInvite(roomRide)), roomRide);
  const roomWalk: DriveInvite = { ...invite, room: 'k3j9x2m8q1ab', activity: 'walk' };
  assert.deepEqual(decodeInvite(encodeInvite(roomWalk)), roomWalk);
  // A car group drive is version 3 with an empty activity slot and decodes without an activity.
  const carGroup: DriveInvite = { ...invite, room: 'k3j9x2m8q1ab' };
  assert.deepEqual(decodeInvite(encodeInvite(carGroup)), carGroup);
  // Version 2 links (room, no activity) open as a car drive.
  const v2 = btoa(JSON.stringify([2, 'Geelong', 't', 144.35982, -38.14932, 0, 'city', 'k3j9x2m8q1ab']))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  assert.deepEqual(decodeInvite(v2), {
    name: 'Geelong', kind: 'town', lng: 144.35982, lat: -38.14932, avoidFreeways: false, klass: 'city', room: 'k3j9x2m8q1ab',
  });
  // A version 3 payload with an unknown activity or a bad room is rejected whole.
  const b64 = (payload: unknown[]) => btoa(JSON.stringify(payload)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  assert.equal(decodeInvite(b64([3, 'X', 't', 144, -37, 0, '', '', 'helicopter'])), null);
  assert.equal(decodeInvite(b64([3, 'X', 't', 144, -37, 0, '', 'bad room!', 'mtb'])), null);
  assert.equal(decodeInvite(b64([3, 'X', 't', 144, -37, 0, '', ''])), null, 'wrong length');
  assert.equal(decodeInvite(b64([4, 'X', 't', 144, -37, 0, '', '', ''])), null, 'unknown version');
});

test('an address destination survives the round trip and keeps its locality', () => {
  const address: DriveInvite = {
    name: '265 Union Street', kind: 'address', lng: 144.9391, lat: -37.7717, avoidFreeways: false,
    klass: 'Brunswick West 3055',
  };
  const back = decodeInvite(encodeInvite(address));
  assert.deepEqual(back, address);
  assert.equal(back?.kind, 'address');
});

test('an address in a long-named locality keeps its full postcode in the link', () => {
  const address: DriveInvite = {
    name: '1337 Burwood Highway', kind: 'address', lng: 145.3176, lat: -37.8955, avoidFreeways: false,
    klass: 'Upper Ferntree Gully 3156',
  };
  assert.deepEqual(decodeInvite(encodeInvite(address)), address);
  const withStop: DriveInvite = {
    ...address,
    stops: [{ name: '6 Main Street', kind: 'address', lng: 143.9411, lat: -36.6011, klass: 'Bridgewater on Loddon 3516' }],
  };
  const back = decodeInvite(encodeInvite(withStop));
  assert.deepEqual(back, withStop);
  assert.equal(back?.klass, 'Upper Ferntree Gully 3156');
  assert.equal(back?.stops?.[0].klass, 'Bridgewater on Loddon 3516');
});

test('a trail destination and public transport survive the round trip', () => {
  const trail: DriveInvite = {
    name: 'Main Yarra Trail', kind: 'trail', lng: 145.02, lat: -37.82, avoidFreeways: false, klass: 'cycleway', activity: 'pt',
  };
  const back = decodeInvite(encodeInvite(trail));
  assert.deepEqual(back, trail);
  // 'r' is the trail kind letter; an unknown letter is still refused.
  assert.equal(decodeInvite(encodeInvite({ ...trail, kind: 'street' }))?.kind, 'street');
});
