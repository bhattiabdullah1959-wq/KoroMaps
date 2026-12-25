/**
 * An invite to a drive is a link that carries the destination, the route
 * preference, the activity (car, mountain bike, road bike, walk or public
 * transport), any ordered intermediate stops and (for a group drive) the room
 * code in the URL hash. A friend who opens it gets the same plan. The link
 * itself carries no live position: while the drive is open, positions and stop
 * requests go only to the Koro Maps relay the group is connected to.
 */
import { isActivity, type Activity } from './activity.ts';
import { MAX_ROUTE_STOPS } from './network.ts';

export type InviteKind = 'street' | 'town' | 'trail' | 'address' | 'poi';

export type InviteStop = {
  name: string;
  kind: InviteKind;
  lng: number;
  lat: number;
  klass?: string;
};

export type DriveInvite = {
  name: string;
  kind: InviteKind;
  lng: number;
  lat: number;
  avoidFreeways: boolean;
  /** Road class for a street, "city" / "town" for a town, the trail kind, "suburb postcode" for an address, or "Category, Locality" for a shop or service; keeps the sheet's heading right. */
  klass?: string;
  /** Group-drive room code; joins the friend to the live group drive when present. */
  room?: string;
  /** How the trip is made: mountain bike, road bike or walk. Absent or 'car' means driving. */
  activity?: Activity;
  /** Ordered intermediate stops; stops are never reordered. */
  stops?: InviteStop[];
};

export const INVITE_HASH_KEY = 'drive';
export const ROOM_RE = /^[a-z0-9]{6,24}$/;
/** Longest heading text kept in a link. An address keeps its locality and postcode ("Bridgewater on Loddon 3516"). */
const MAX_KLASS = 40;

const KIND_CODE: Record<InviteKind, string> = { street: 's', town: 't', trail: 'r', address: 'a', poi: 'p' };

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

function encodeStops(stops: InviteStop[]): (string | number)[][] {
  return stops.slice(0, MAX_ROUTE_STOPS).map((stop) => [
    stop.name,
    KIND_CODE[stop.kind],
    Number(stop.lng.toFixed(5)),
    Number(stop.lat.toFixed(5)),
    (stop.klass ?? '').slice(0, MAX_KLASS),
  ]);
}

/**
 * Compact JSON array, base64url.
 * Version 1: [1, name, kind, lng, lat, avoidFreeways, klass?]
 * Version 2: [2, name, kind, lng, lat, avoidFreeways, klass ('' if none), room]
 * Version 3: [3, name, kind, lng, lat, avoidFreeways, klass ('' if none), room ('' if none), activity ('' if car)]
 * Version 4: [4, ...v3 slots, stops], where stops is [] or up to MAX_ROUTE_STOPS
 *   entries of [name, kind, lng, lat, klass ('' if none)].
 * kind is 's' street, 't' town, 'r' trail, 'a' address or 'p' shop or service.
 */
export function encodeInvite(invite: DriveInvite): string {
  const base: (string | number)[] = [
    invite.name,
    KIND_CODE[invite.kind] ?? 's',
    Number(invite.lng.toFixed(5)),
    Number(invite.lat.toFixed(5)),
    invite.avoidFreeways ? 1 : 0,
  ];
  const room = invite.room && ROOM_RE.test(invite.room) ? invite.room : '';
  const activity = invite.activity && invite.activity !== 'car' ? invite.activity : '';
  const stops = invite.stops ?? [];
  const v4 = stops.length > 0;
  // Version 3 is used whenever there is a room, an activity, or the caller asked
  // for the newer shape by passing activity 'car' explicitly.
  const v3 = room !== '' || invite.activity !== undefined;
  const payload: (string | number | (string | number)[][])[] = v4
    ? [4, ...base, (invite.klass ?? '').slice(0, MAX_KLASS), room, activity, encodeStops(stops)]
    : v3
      ? [3, ...base, (invite.klass ?? '').slice(0, MAX_KLASS), room, activity]
      : [1, ...base, ...(invite.klass ? [invite.klass.slice(0, MAX_KLASS)] : [])];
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
  if (!Array.isArray(parsed) || ![1, 2, 3, 4].includes(parsed[0])) return null;
  const version = parsed[0];
  if (version === 1 && parsed.length !== 6 && parsed.length !== 7) return null;
  if (version === 2 && parsed.length !== 8) return null;
  if (version === 3 && parsed.length !== 9) return null;
  if (version === 4 && parsed.length !== 10) return null;
  const [, name, kind, lng, lat, avoid, klass, room, activity, rawStops] = parsed as [
    number, unknown, unknown, unknown, unknown, unknown, unknown?, unknown?, unknown?, unknown?,
  ];
  if (typeof name !== 'string' || name.length === 0 || name.length > 80) return null;
  if (kind !== 't' && kind !== 's' && kind !== 'r' && kind !== 'a' && kind !== 'p') return null;
  if (typeof lng !== 'number' || !Number.isFinite(lng) || Math.abs(lng) > 180) return null;
  if (typeof lat !== 'number' || !Number.isFinite(lat) || Math.abs(lat) > 90) return null;
  let cleanKlass: string | undefined;
  if (klass !== undefined) {
    if (typeof klass !== 'string' || klass.length > MAX_KLASS) return null;
    if (klass.length > 0) cleanKlass = klass;
  }
  let cleanRoom: string | undefined;
  if (version === 2) {
    if (typeof room !== 'string' || !ROOM_RE.test(room)) return null;
    cleanRoom = room;
  }
  let cleanActivity: Activity | undefined;
  if (version === 3 || version === 4) {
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
  let cleanStops: InviteStop[] | undefined;
  if (version === 4) {
    if (!Array.isArray(rawStops) || rawStops.length > MAX_ROUTE_STOPS) return null;
    cleanStops = [];
    for (const stop of rawStops) {
      if (!Array.isArray(stop) || stop.length !== 5) return null;
      const [stopName, stopKind, stopLng, stopLat, stopKlass] = stop as unknown[];
      if (typeof stopName !== 'string' || stopName.length === 0 || stopName.length > 80) return null;
      if (stopKind !== 't' && stopKind !== 's' && stopKind !== 'r' && stopKind !== 'a' && stopKind !== 'p') return null;
      if (typeof stopLng !== 'number' || !Number.isFinite(stopLng) || Math.abs(stopLng) > 180) return null;
      if (typeof stopLat !== 'number' || !Number.isFinite(stopLat) || Math.abs(stopLat) > 90) return null;
      if (typeof stopKlass !== 'string' || stopKlass.length > MAX_KLASS) return null;
      cleanStops.push({
        name: stopName,
        kind: stopKind === 't' ? 'town' : stopKind === 'r' ? 'trail' : stopKind === 'a' ? 'address' : stopKind === 'p' ? 'poi' : 'street',
        lng: stopLng,
        lat: stopLat,
        ...(stopKlass ? { klass: stopKlass } : {}),
      });
    }
  }
  return {
    name,
    kind: kind === 't' ? 'town' : kind === 'r' ? 'trail' : kind === 'a' ? 'address' : kind === 'p' ? 'poi' : 'street',
    lng,
    lat,
    avoidFreeways: avoid === 1 || avoid === true,
    ...(cleanKlass ? { klass: cleanKlass } : {}),
    ...(cleanRoom ? { room: cleanRoom } : {}),
    ...(cleanActivity ? { activity: cleanActivity } : {}),
    ...(cleanStops && cleanStops.length > 0 ? { stops: cleanStops } : {}),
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
