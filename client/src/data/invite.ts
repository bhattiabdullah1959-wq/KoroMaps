/**
 * An invite to a drive is a link that carries the destination, the route
 * preference and (for a group drive) the room code in the URL hash. A friend
 * who opens it gets the same drive plan. The link itself carries no live
 * position: while the drive is open, positions and stop requests go only to
 * the Michi relay the group is connected to.
 */
export type DriveInvite = {
  name: string;
  kind: 'street' | 'town';
  lng: number;
  lat: number;
  avoidFreeways: boolean;
  /** Road class for a street, or "city" / "town" for a town; keeps the sheet's heading right. */
  klass?: string;
  /** Group-drive room code; joins the friend to the live group drive when present. */
  room?: string;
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
 */
export function encodeInvite(invite: DriveInvite): string {
  const base: (string | number)[] = [
    invite.name,
    invite.kind === 'town' ? 't' : 's',
    Number(invite.lng.toFixed(5)),
    Number(invite.lat.toFixed(5)),
    invite.avoidFreeways ? 1 : 0,
  ];
  const payload: (string | number)[] = invite.room && ROOM_RE.test(invite.room)
    ? [2, ...base, (invite.klass ?? '').slice(0, 24), invite.room]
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
  if (!Array.isArray(parsed) || (parsed[0] !== 1 && parsed[0] !== 2)) return null;
  const version = parsed[0];
  if (version === 1 && parsed.length !== 6 && parsed.length !== 7) return null;
  if (version === 2 && parsed.length !== 8) return null;
  const [, name, kind, lng, lat, avoid, klass, room] = parsed as [number, unknown, unknown, unknown, unknown, unknown, unknown?, unknown?];
  if (typeof name !== 'string' || name.length === 0 || name.length > 80) return null;
  if (kind !== 't' && kind !== 's') return null;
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
  return {
    name,
    kind: kind === 't' ? 'town' : 'street',
    lng,
    lat,
    avoidFreeways: avoid === 1 || avoid === true,
    ...(cleanKlass ? { klass: cleanKlass } : {}),
    ...(cleanRoom ? { room: cleanRoom } : {}),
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
