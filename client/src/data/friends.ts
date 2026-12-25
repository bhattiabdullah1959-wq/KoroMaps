/**
 * Friends and live pins: types, labels and the cached last known spots kept on
 * this device. The relay keeps live positions in RAM only; this device keeps the
 * last spot it was allowed to see so the pin can still show a cached time when
 * the friend pauses, sharing ends, or the phone goes offline.
 */
import type { AccountUser } from './account.ts';

export type ShareMode = 'off' | 'hour' | 'arrive';

export type FriendSpot = { lng: number; lat: number; battery: number | null; acc: number | null; at: number };

export type FriendView = {
  id: string;
  name: string;
  since: number | null;
  share: { mode: ShareMode; until: number | null };
  emergency: boolean;
  frozen: boolean;
  paused: boolean;
  sos: boolean;
  last: FriendSpot | null;
};

export type FriendsView = {
  code: string;
  me: { paused: boolean; sos: boolean };
  friends: FriendView[];
  incoming: { id: string; name: string; at: number }[];
  outgoing: { id: string; name: string; at: number }[];
  serverTime: number;
};

export type CachedSpots = Record<string, FriendSpot & { savedAt: number }>;

export type FriendPinView = {
  id: string;
  name: string;
  lng: number;
  lat: number;
  detail: string;
  sos: boolean;
  cached: boolean;
};

export const FRIENDS_CACHE_KEY = 'michi.friends.cache.v1';

export function cacheKeyFor(userId: string): string {
  return `${FRIENDS_CACHE_KEY}:${userId}`;
}

export function readCachedSpots(userId: string | null | undefined): CachedSpots {
  if (!userId) return {};
  try {
    const raw = JSON.parse(localStorage.getItem(cacheKeyFor(userId)) || '{}');
    if (!raw || typeof raw !== 'object') return {};
    const out: CachedSpots = {};
    for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
      const s = v as Partial<FriendSpot & { savedAt: number }> | null;
      if (s && Number.isFinite(s.lng) && Number.isFinite(s.lat) && Number.isFinite(s.at)) {
        out[id] = {
          lng: s.lng as number, lat: s.lat as number, at: s.at as number,
          battery: Number.isFinite(s.battery) ? (s.battery as number) : null,
          acc: Number.isFinite(s.acc) ? (s.acc as number) : null,
          savedAt: Number.isFinite(s.savedAt) ? (s.savedAt as number) : (s.at as number),
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function writeCachedSpots(userId: string | null | undefined, friends: FriendView[], now = Date.now()): CachedSpots {
  if (!userId) return {};
  const prev = readCachedSpots(userId);
  const next: CachedSpots = {};
  for (const f of friends) {
    if (f.last && Number.isFinite(f.last.lng) && Number.isFinite(f.last.lat)) {
      next[f.id] = { ...f.last, savedAt: now };
    } else if (prev[f.id]) {
      next[f.id] = prev[f.id];
    }
  }
  try {
    localStorage.setItem(cacheKeyFor(userId), JSON.stringify(next));
  } catch {
    // Storage full or private mode: live pins still work, only the cached spots are lost.
  }
  return next;
}

export function formatAgo(ms: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h < 24) return rem ? `${h} h ${rem} min ago` : `${h} h ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

export function formatMinutesLeft(until: number, now = Date.now()): string {
  const left = Math.max(0, until - now);
  if (left <= 0) return '0 min';
  const m = Math.round(left / 60_000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h} h ${rem} min` : `${h} h`;
}

/** One line for the share setting on a friend row. */
export function shareText(share: { mode: ShareMode; until: number | null }, now = Date.now()): string {
  if (share.mode === 'hour' && share.until && share.until > now) return `Sharing for ${formatMinutesLeft(share.until, now)}`;
  if (share.mode === 'arrive' && share.until && share.until > now) return 'Sharing until you arrive';
  return 'Not sharing';
}

export function batteryText(pct: number | null | undefined): string {
  if (pct == null || !Number.isFinite(pct)) return 'battery not known';
  return `battery ${Math.round(pct)}%`;
}

/** Text under a friend pin: SOS first, then battery and how fresh the position is. */
export function pinDetail(spot: { at: number; battery?: number | null }, sos: boolean, cached: boolean, now = Date.now()): string {
  const bits = [batteryText(spot.battery)];
  bits.push(cached ? `last known ${formatAgo(spot.at, now)}` : `updated ${formatAgo(spot.at, now)}`);
  return (sos ? 'SOS · ' : '') + bits.join(' · ');
}

/**
 * Pins for the map: a live or cached spot for each friend who is not frozen (an
 * active SOS overrides a freeze). A cached spot shows only when the relay has no
 * allowed live spot right now.
 */
export function buildFriendPins(friends: FriendView[], cache: CachedSpots, now = Date.now()): FriendPinView[] {
  const out: FriendPinView[] = [];
  for (const f of friends) {
    if (f.frozen && !f.sos) continue;
    const live = f.last;
    const cached = !live ? cache[f.id] : null;
    const spot = live ?? cached;
    if (!spot) continue;
    const isCached = !live;
    out.push({
      id: `fr-${f.id}`,
      name: f.name,
      lng: spot.lng,
      lat: spot.lat,
      detail: pinDetail(spot, f.sos, isCached, now),
      sos: f.sos,
      cached: isCached,
    });
  }
  return out;
}

/** A friend code typed by a person: compact it to K-XXXX-XXXX when possible. */
export function cleanFriendCode(raw: string): string {
  const compact = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (compact.length === 9 && compact.startsWith('K')) return `K-${compact.slice(1, 5)}-${compact.slice(5, 9)}`;
  return '';
}

export function isSignedIn(user: AccountUser | null | undefined): user is AccountUser {
  return !!user && typeof user.id === 'string';
}

/** Copies a friend code and keeps focus behaviour simple for tests. */
export function friendInviteText(code: string, appUrl: string): string {
  return `Add me on Koro Maps. My friend code is ${code}. Open ${appUrl}`;
}
