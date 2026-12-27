import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { appUrl } from './data/base';
import type { AccountUser } from './data/account';
import { readManualBatteryPct, resolveBatteryPct } from './data/battery';
import type { LngLat } from './data/geo';
import {
  buildFriendPins, readCachedSpots, writeCachedSpots,
  type CachedSpots, type FriendPinView, type FriendsView, type ShareMode,
} from './data/friends';
import {
  dropOutbox, enqueueOutbox, flushOutbox, linkQuality, outboxCount, postOrQueue, probeRelay, type LinkState,
} from './data/connectivity';

const POLL_MS = 15_000;
const PING_MS = 20_000;
const CLOCK_MS = 30_000;

type BatteryLike = { level: number };
type NavigatorWithBattery = Navigator & { getBattery?: () => Promise<BatteryLike> };

async function readBatteryPct(): Promise<number | null> {
  const manual = readManualBatteryPct();
  let browserPct: number | null = null;
  try {
    const nav = navigator as NavigatorWithBattery;
    if (typeof nav.getBattery === 'function') {
      const b = await nav.getBattery();
      browserPct = Number.isFinite(b.level) ? b.level * 100 : null;
    }
  } catch {
    browserPct = null;
  }
  return resolveBatteryPct(browserPct, manual);
}

type Args = {
  user: AccountUser | null;
  offline: boolean;
  myLoc: LngLat | null;
  /** Accuracy radius in metres of the fix behind myLoc, sent with each ping. */
  myAccuracy: number | null;
  sosActive: boolean;
};

export type FriendsApi = {
  view: FriendsView | null;
  cache: CachedSpots;
  pins: FriendPinView[];
  error: string | null;
  notice: string | null;
  busy: boolean;
  link: LinkState;
  emergencyCount: number;
  refresh: () => void;
  request: (code: string) => Promise<boolean>;
  accept: (id: string) => Promise<boolean>;
  decline: (id: string) => Promise<boolean>;
  remove: (id: string) => Promise<boolean>;
  setShare: (id: string, mode: ShareMode) => Promise<boolean>;
  setPaused: (paused: boolean) => Promise<boolean>;
  setFrozen: (id: string, frozen: boolean) => Promise<boolean>;
  setEmergency: (id: string, emergency: boolean) => Promise<boolean>;
  stopArriveShares: () => Promise<void>;
};

/**
 * Friends and live pins. Polls the signed-in account's friend list while online,
 * sends RAM-only position pings while at least one friend is allowed to see this
 * position (or an SOS is active), and keeps a cached last known spot on this device.
 * Failed messages go into the outgoing queue and are tried again.
 */
export function useFriends({ user, offline, myLoc, myAccuracy, sosActive }: Args): FriendsApi {
  const userId = user?.id ?? null;
  const [view, setView] = useState<FriendsView | null>(null);
  const [cache, setCache] = useState<CachedSpots>(() => readCachedSpots(userId));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<LinkState>({ quality: 'unknown', ms: null, at: null, queued: 0 });
  const [tick, setTick] = useState(0);
  const viewRef = useRef<FriendsView | null>(view);
  viewRef.current = view;
  const refreshRef = useRef<() => void>(() => {});

  useEffect(() => {
    setView(null);
    setError(null);
    setNotice(null);
    setCache(readCachedSpots(userId));
  }, [userId]);

  // Queued friend messages belong to the account that queued them: after a sign-out or
  // an account switch they are dropped, so they are never sent under another account.
  const prevUserIdRef = useRef<string | null>(userId);
  useEffect(() => {
    const prev = prevUserIdRef.current;
    prevUserIdRef.current = userId;
    if (prev != null && prev !== userId) dropOutbox((it) => it.kind.startsWith('friend-'));
  }, [userId]);

  const refresh = useCallback(async () => {
    if (!userId) return;
    if (offline) {
      setLink({ quality: 'offline', ms: null, at: Date.now(), queued: outboxCount() });
      return;
    }
    await flushOutbox();
    try {
      const res = await fetch(appUrl('/api/friends'), { credentials: 'same-origin', cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as (FriendsView & { ok?: boolean; error?: string }) | null;
      if (res.status === 401) {
        setView(null);
        setError('Sign in again to see Friends.');
      } else if (res.ok && data && Array.isArray(data.friends) && typeof data.code === 'string') {
        setView({ ...data });
        setCache(writeCachedSpots(userId, data.friends, Date.now()));
        setError(null);
        // A queued warning is stale once the queue has been sent and the relay answers.
        if (outboxCount() === 0) setNotice(null);
      } else {
        setError(data?.error || 'Cannot reach the relay. Check the connection and try again.');
      }
    } catch {
      setError('Cannot reach the relay. Check the connection and try again.');
    }
    const probe = await probeRelay();
    setLink({ quality: linkQuality(probe.ok, probe.ms), ms: probe.ms, at: Date.now(), queued: outboxCount() });
  }, [userId, offline]);

  const refreshVoid = useCallback(() => { void refresh(); }, [refresh]);
  refreshRef.current = refreshVoid;

  useEffect(() => {
    if (!userId) return;
    if (offline) {
      setLink({ quality: 'offline', ms: null, at: Date.now(), queued: outboxCount() });
      return;
    }
    void refresh();
    const poll = setInterval(() => { void refresh(); }, POLL_MS);
    const onOnline = () => { void refresh(); };
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(poll);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userId, offline, refresh]);

  useEffect(() => {
    if (!userId) return;
    const id = setInterval(() => setTick((n) => n + 1), CLOCK_MS);
    return () => clearInterval(id);
  }, [userId]);

  // RAM-only position pings. Nothing is sent when this account is paused, no friend
  // is allowed to see the position, and no SOS is active.
  const shareSig = view
    ? `${view.me.paused ? 'P' : 'S'}:${view.friends.map((f) => f.share.mode).join(',')}`
    : '';
  useEffect(() => {
    if (!userId || offline || !myLoc) return;
    let alive = true;
    const ping = async () => {
      const v = viewRef.current;
      const sharing = !!v && !v.me.paused && v.friends.some((f) => f.share.mode !== 'off');
      if (!sharing && !sosActive) return;
      const battery = await readBatteryPct();
      const res = await postOrQueue('friend-ping', '/api/friends/location', {
        lng: myLoc[0], lat: myLoc[1], battery, acc: myAccuracy, sos: sosActive,
      });
      if (!alive) return;
      if (!res.ok) setLink((l) => ({ ...l, queued: outboxCount() }));
    };
    void ping();
    const id = setInterval(() => { void ping(); }, PING_MS);
    return () => { alive = false; clearInterval(id); };
  }, [userId, offline, myLoc, myAccuracy, sosActive, shareSig]);

  // Tell the relay whether an SOS is active so emergency contacts see the position
  // even when sharing is off, paused or frozen for them. The active SOS position
  // itself is sent by the ping effect above (it runs when an SOS starts and on every
  // new position while the SOS is active).
  useEffect(() => {
    if (!userId || offline) return;
    void postOrQueue('friend-sos', '/api/friends/sos', { active: sosActive });
  }, [userId, offline, sosActive]);

  const call = useCallback(async (kind: string, path: string, body: Record<string, unknown>): Promise<boolean> => {
    setBusy(true);
    setNotice(null);
    const res = await postOrQueue(kind, `/api/friends/${path}`, body);
    setBusy(false);
    setLink((l) => ({ ...l, queued: outboxCount() }));
    if (res.ok) {
      setError(null);
      await refresh();
      return true;
    }
    if (res.queued) {
      setNotice(res.error);
      setError(null);
    } else {
      setError(res.error);
    }
    return false;
  }, [refresh]);

  const request = useCallback((code: string) => call('friend-action', 'request', { code }), [call]);
  const accept = useCallback((id: string) => call('friend-action', 'accept', { id }), [call]);
  const decline = useCallback((id: string) => call('friend-action', 'decline', { id }), [call]);
  const remove = useCallback((id: string) => call('friend-action', 'remove', { id }), [call]);
  const setShare = useCallback((id: string, mode: ShareMode) => call('friend-action', 'share', { id, mode }), [call]);
  const setPaused = useCallback((paused: boolean) => call('friend-action', 'pause', { paused }), [call]);
  const setFrozen = useCallback((id: string, frozen: boolean) => call('friend-action', 'freeze', { id, frozen }), [call]);
  const setEmergency = useCallback((id: string, emergency: boolean) => call('friend-action', 'emergency', { id, emergency }), [call]);

  const stopArriveShares = useCallback(async () => {
    const v = viewRef.current;
    if (!v) return;
    const arrive = v.friends.filter((f) => f.share.mode === 'arrive');
    for (const f of arrive) {
      if (offline) enqueueOutbox({ kind: 'friend-action', path: '/api/friends/share', body: { id: f.id, mode: 'off' } });
      else await postOrQueue('friend-action', '/api/friends/share', { id: f.id, mode: 'off' });
    }
    if (arrive.length > 0) void refresh();
  }, [offline, refresh]);

  const pins = useMemo(
    () => buildFriendPins(view?.friends ?? [], cache, Date.now()),
    // tick changes every 30 s so "2 min ago" details stay fresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view?.friends, cache, tick],
  );

  const emergencyCount = useMemo(() => (view?.friends ?? []).filter((f) => f.emergency).length, [view?.friends]);

  return {
    view, cache, pins, error, notice, busy, link, emergencyCount,
    refresh: refreshVoid, request, accept, decline, remove, setShare, setPaused, setFrozen, setEmergency, stopArriveShares,
  };
}
