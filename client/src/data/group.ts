import { metresBetween, type LngLat } from './geo.ts';

/** The kinds of stop a person can ask the group to make. */
export type StopType = 'lookout' | 'fuel' | 'food' | 'other';

export const STOP_TYPES: { type: StopType; label: string }[] = [
  { type: 'lookout', label: 'Lookout' },
  { type: 'fuel', label: 'Fuel station' },
  { type: 'food', label: 'Food' },
  { type: 'other', label: 'Stop' },
];

export function stopLabel(type: StopType): string {
  return STOP_TYPES.find((t) => t.type === type)?.label ?? 'Stop';
}

/** "Lookout stop", "Food stop", or just "stop" for the generic kind (never "Stop stop"). */
export function stopPhrase(type: StopType): string {
  return type === 'other' ? 'stop' : `${stopLabel(type)} stop`;
}

/** The requester's current name: a rename shows on cards, history and stops; byName is the fallback once they leave. */
export function requesterName(request: StopRequest, members: GroupMember[]): string {
  return members.find((m) => m.id === request.by)?.name ?? request.byName;
}

/** What the stop picker says when the relay refuses a stop request. */
export function requestRefusedText(error: string | null): string {
  return error === 'too many open requests'
    ? 'This drive has too many open stop requests. Wait for a vote to finish, then try again.'
    : 'The group relay could not take the request. Check the connection and try again.';
}

export type Role = 'host' | 'member';
export type Vote = 'accept' | 'decline';

/** A person in the group drive. lng/lat are null until their first position arrives. */
export type GroupMember = {
  id: string;
  name: string;
  role: Role;
  lng: number | null;
  lat: number | null;
  at: number;
};

export type StopRequest = {
  id: string;
  by: string;
  byName: string;
  type: StopType;
  lng: number;
  lat: number;
  status: 'open' | 'accepted' | 'declined';
  votes: { accept: string[]; decline: string[] };
  createdAt: number;
  decidedAt?: number;
};

export type GroupState = {
  room: string;
  members: GroupMember[];
  requests: StopRequest[];
  serverTime: number;
};

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Random lowercase letter-or-digit id, safe for room codes, client ids and request ids. */
export function randomId(length = 10): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) out += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
  return out;
}

export const makeRoomId = () => randomId(12);
export const makeRequestId = () => `r${randomId(11)}`;

/** Wait before opening a new event stream the browser gave up on: 2.5 s, 5 s, then 10 s. */
export const RETRY_FIRST_MS = 2500;
export function nextRetryMs(ms: number): number {
  return Math.min(ms * 2, 10_000);
}
/** While a drive is full, ask again at this gap so a free place is taken soon. */
export const FULL_RETRY_MS = 5000;

const CLIENT_KEY = 'michi-client-id';
/** Shared by every tab in this browser so a rename shows everywhere. */
export const NAME_KEY = 'michi-group-name';

/** One id per browser tab: a person who opens the invite in a second tab counts as a second member. */
export function getClientId(): string {
  try {
    const saved = sessionStorage.getItem(CLIENT_KEY);
    if (saved && /^[a-z0-9]{6,24}$/i.test(saved)) return saved;
    const id = randomId(12);
    sessionStorage.setItem(CLIENT_KEY, id);
    return id;
  } catch {
    return randomId(12);
  }
}

export function cleanName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 20);
}

export function loadName(): string | null {
  try {
    const saved = localStorage.getItem(NAME_KEY);
    return saved ? cleanName(saved) || null : null;
  } catch {
    return null;
  }
}

export function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, cleanName(name));
  } catch {
    // Private mode: the name lasts for this session only.
  }
}

const HOSTED_KEY = 'michi-hosted-rooms.v1';
const HOSTED_MAX = 20;

/** Room codes this browser started as host, oldest first. Shared by every tab in this browser. */
export function loadHostedRooms(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(HOSTED_KEY) ?? '[]') as unknown;
    return Array.isArray(list) ? list.filter((r): r is string => typeof r === 'string' && /^[a-z0-9]{6,24}$/.test(r)) : [];
  } catch {
    return [];
  }
}

/** Remember a room this browser hosts, so reopening its invite link later keeps the host badge. */
export function rememberHostedRoom(room: string): void {
  if (!/^[a-z0-9]{6,24}$/.test(room)) return;
  const next = [...loadHostedRooms().filter((r) => r !== room), room].slice(-HOSTED_MAX);
  try {
    localStorage.setItem(HOSTED_KEY, JSON.stringify(next));
  } catch {
    // Private mode: the host role lasts for this tab only.
  }
}

/** True when this browser created the room; friends who open the link do not have it. */
export function isHostedRoom(room: string): boolean {
  return loadHostedRooms().includes(room);
}

/**
 * The name to use in a group drive: the one this browser saved before, or the
 * fallback ("Driver" when hosting, "Guest" when joining by link). The fallback
 * is saved too, so reopening your own invite link after a reload keeps the name
 * you had instead of turning you into a new Guest.
 */
export function rememberedName(fallback: 'Driver' | 'Guest'): string {
  const saved = loadName();
  if (saved) return saved;
  saveName(fallback);
  return fallback;
}

/** "Sam" -> "S", "Uncle Joe" -> "UJ". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  return (words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[1][0]).toUpperCase();
}

/** Picks one of the four avatar colours; stable for a client id. */
export function avatarIndex(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return hash % 4;
}

export function voteCounts(request: StopRequest): { accept: number; decline: number } {
  return { accept: request.votes.accept.length, decline: request.votes.decline.length };
}

/** Members other than the requester who have not voted yet. */
export function waitingVotes(request: StopRequest, members: GroupMember[]): number {
  const voted = new Set([...request.votes.accept, ...request.votes.decline]);
  return members.filter((m) => m.id !== request.by && !voted.has(m.id)).length;
}

/** "1 accepted · 0 declined · 2 waiting" */
export function voteSummary(request: StopRequest, members: GroupMember[]): string {
  const { accept, decline } = voteCounts(request);
  const parts = [`${accept} accepted`, `${decline} declined`];
  if (request.status === 'open') {
    const waiting = waitingVotes(request, members);
    if (waiting > 0) parts.push(`${waiting} waiting`);
  }
  return parts.join(' · ');
}

export type SettledRequest = StopRequest & { status: 'accepted' | 'declined' };

/**
 * Settled requests made by this client that have not been shown yet, oldest result first.
 * Every result is returned, so two requests that settle together show two popups. Each id is
 * added to `seen` so the same result never shows twice. An open request stays unseen until
 * it settles; other people's requests are never yours to show.
 */
export function takeNewResults(requests: StopRequest[], clientId: string, seen: Set<string>): SettledRequest[] {
  const fresh: SettledRequest[] = [];
  for (const r of requests) {
    if (r.by !== clientId || r.status === 'open' || seen.has(r.id)) continue;
    seen.add(r.id);
    fresh.push(r as SettledRequest);
  }
  return fresh.sort((a, b) => (a.decidedAt ?? 0) - (b.decidedAt ?? 0));
}

/** A point on the route nearest to where a stop was asked for. */
export type RoutePoint = { point: LngLat; alongM: number; offRouteM: number };

/**
 * Snaps a coordinate onto the chosen route. Distances are measured in a local
 * flat metre grid around the target, which is accurate to a fraction of a
 * percent over a drive and keeps the maths small.
 */
export function alongRoute(coords: LngLat[], target: LngLat): RoutePoint | null {
  if (coords.length === 0) return null;
  if (coords.length === 1) return { point: coords[0], alongM: 0, offRouteM: metresBetween(coords[0], target) };
  const cosLat = Math.cos((target[1] * Math.PI) / 180);
  const east = (p: LngLat) => (p[0] - target[0]) * 111_320 * cosLat;
  const north = (p: LngLat) => (p[1] - target[1]) * 110_574;
  let best: RoutePoint | null = null;
  let cum = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    const a = coords[i];
    const b = coords[i + 1];
    const ax = east(a);
    const ay = north(a);
    const dx = east(b) - ax;
    const dy = north(b) - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    const off = Math.hypot(ax + dx * t, ay + dy * t);
    if (!best || off < best.offRouteM) {
      best = {
        point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
        alongM: cum + metresBetween(a, b) * t,
        offRouteM: off,
      };
    }
    cum += metresBetween(a, b);
  }
  return best;
}
