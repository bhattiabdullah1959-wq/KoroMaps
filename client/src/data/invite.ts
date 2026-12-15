/**
 * An invite to a drive is a link that carries the destination and the route
 * preference in the URL hash. A friend who opens it gets the same drive plan.
 * It shares no live position: nothing is sent anywhere after the link is made.
 */
export type DriveInvite = {
  name: string;
  kind: 'street' | 'town';
  lng: number;
  lat: number;
  avoidFreeways: boolean;
  /** Road class for a street, or "city" / "town" for a town; keeps the sheet's heading right. */
  klass?: string;
};

export const INVITE_HASH_KEY = 'drive';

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

/** Compact JSON array, base64url: [version, name, kind, lng, lat, avoidFreeways, klass?]. */
export function encodeInvite(invite: DriveInvite): string {
  const payload: (string | number)[] = [
    1,
    invite.name,
    invite.kind === 'town' ? 't' : 's',
    Number(invite.lng.toFixed(5)),
    Number(invite.lat.toFixed(5)),
    invite.avoidFreeways ? 1 : 0,
  ];
  if (invite.klass) payload.push(invite.klass.slice(0, 24));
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
  if (!Array.isArray(parsed) || (parsed.length !== 6 && parsed.length !== 7) || parsed[0] !== 1) return null;
  const [, name, kind, lng, lat, avoid, klass] = parsed as [number, unknown, unknown, unknown, unknown, unknown, unknown?];
  if (typeof name !== 'string' || name.length === 0 || name.length > 80) return null;
  if (kind !== 't' && kind !== 's') return null;
  if (typeof lng !== 'number' || !Number.isFinite(lng) || Math.abs(lng) > 180) return null;
  if (typeof lat !== 'number' || !Number.isFinite(lat) || Math.abs(lat) > 90) return null;
  if (klass !== undefined && (typeof klass !== 'string' || klass.length === 0 || klass.length > 24)) return null;
  return {
    name,
    kind: kind === 't' ? 'town' : 'street',
    lng,
    lat,
    avoidFreeways: avoid === 1 || avoid === true,
    ...(klass ? { klass } : {}),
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
