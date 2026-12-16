/**
 * An invite to a drive is a link that carries the destination, the route
 * preference, the activity (car, mountain bike, road bike, walk or public
 * transport) and (for a
 * group drive) the room code in the URL hash. A friend who opens it gets the
 * same plan. The link itself carries no live position: while the drive is
 * open, positions and stop requests go only to the Michi relay the group is
 * connected to.
 */
import { isActivity, type Activity } from './activity.ts';

export type DriveInvite = {
  name: string;
  kind: 'street' | 'town' | 'trail' | 'address';
  lng: number;
  lat: number;
  avoidFreeways: boolean;
  /** Road class for a street, "city" / "town" for a town, the trail kind, or "suburb postcode" for an address; keeps the sheet's heading right. */
  klass?: string;
  /** Group-drive room code; joins the friend to the live group drive when present. */
  room?: string;
  /** How the trip is made: mountain bike, road bike or walk. Absent or 'car' means driving. */
  activity?: Activity;
};

export const INVITE_HASH_KEY = 'drive';
export const ROOM_RE = /^[a-z0-9]{6,24}$/;

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  const pad = '=='.slice(0, (4 - (text.length % 4)) % 4);
  try {
    const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/') + pad);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

/**
 * Compact JSON array, base64url.
 * Version 1: [1, name, kind, lng, lat, avoidFreeways, klass?]
 * Version 2: [2, name, kind, lng, lat, avoidFreeways, klass ('' if none), room]
 * Version 3: [3, name, kind, lng, lat, avoidFreeways, klass ('' if none), room ('' if none), activity ('' if car)]
 * kind is 's' street, 't' town, 'r' trail or 'a' address.
 */
export function encodeInvite(invite: DriveInvite): string {
  const base: (string | number)[] = [
    invite.name,
    invite.kind === 'town' ? 't' : invite.kind === 'trail' ? 'r' : invite.kind === 'address' ? 'a' : 's',
    Number(invite.lng.toFixed(5)),
    Number(invite.lat.toFixed(5)),
    invite.avoidFreeways ? 1 : 0,
  ];
  const room = invite.room && ROOM_RE.test(invite.room) ? invite.room : '';
  const activity = invite.activity && invite.activity !== 'car' ? invite.activity : '';
  // Version 3 is used whenever there is a room, an activity, or the caller asked
  // for the newer shape by passing activity 'car' explicitly.
  const v3 = room !== '' || invite.activity !== undefined;
  const payload: (string | number)[] = v3
    ? [3, ...base, (invite.klass ?? '').slice(0, 24), room, activity]
    : [1, ...base, ...(invite.klass ? [invite.klass.slice(0, 24)] : [])];
  return toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
}

export function decodeInvite(payload: string): DriveInvite | null {
  const bytes = fromBase64Url(payload);
  if (!bytes) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || (parsed[0] !== 1 && parsed[0] !== 2 && parsed[0] !== 3)) return null;
  const version = parsed[0];
  if (version === 1 && parsed.length !== 6 && parsed.length !== 7) return null;
  if (version === 2 && parsed.length !== 8) return null;
  if (version === 3 && parsed.length !== 9) return null;
  const [, name, kind, lng, lat, avoid, klass, room, activity] = parsed as [
    number, unknown, unknown, unknown, unknown, unknown, unknown?, unknown?, unknown?,
  ];
  if (typeof name !== 'string' || name.length === 0 || name.length > 80) return null;
  if (kind !== 't' && kind !== 's' && kind !== 'r' && kind !== 'a') return null;
  if (typeof lng !== 'number' || !Number.isFinite(lng) || Math.abs(lng) > 180) return null;
  if (typeof lat !== 'number' || !Number.isFinite(lat) || Math.abs(lat) > 90) return null;
  let cleanKlass: string | undefined;
  if (klass !== undefined) {
    if (typeof klass !== 'string' || klass.length > 24) return null;
    if (klass.length > 0) cleanKlass = klass;
  }
  let cleanRoom: string | undefined;
  if (version === 2) {
    if (typeof room !== 'string' || !ROOM_RE.test(room)) return null;
    cleanRoom = room;
  }
  let cleanActivity: Activity | undefined;
  if (version === 3) {
    if (typeof room !== 'string') return null;
    if (room.length > 0) {
      if (!ROOM_RE.test(room)) return null;
      cleanRoom = room;
    }
    if (typeof activity !== 'string') return null;
    if (activity.length > 0) {
      if (!isActivity(activity)) return null;
      if (activity !== 'car') cleanActivity = activity;
    }
  }
  return {
    name,
    kind: kind === 't' ? 'town' : kind === 'r' ? 'trail' : kind === 'a' ? 'address' : 'street',
    lng,
    lat,
    avoidFreeways: avoid === 1 || avoid === true,
    ...(cleanKlass ? { klass: cleanKlass } : {}),
    ...(cleanRoom ? { room: cleanRoom } : {}),
    ...(cleanActivity ? { activity: cleanActivity } : {}),
  };
}

/** Where the invite went to, for the plan. */
export function buildInviteLink(originAndPath: string, invite: DriveInvite): string {
  return `${originAndPath}#${INVITE_HASH_KEY}=${encodeInvite(invite)}`;
}

/** Reads `#drive=<payload>` from a location hash. Returns null when absent or invalid. */
export function readInviteFromHash(hash: string): DriveInvite | null {
  const clean = hash.replace(/^#/, '');
  if (!clean) return null;
  const params = new URLSearchParams(clean);
  const payload = params.get(INVITE_HASH_KEY);
  return payload ? decodeInvite(payload) : null;
}
