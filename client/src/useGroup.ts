import { useCallback, useEffect, useRef, useState } from 'react';
import { FULL_RETRY_MS, makeRequestId, nextRetryMs, RETRY_FIRST_MS, type GroupMember, type GroupState, type Role, type StopRequest, type StopType, type Vote } from './data/group.ts';
import { appUrl } from './data/base.ts';
import type { LngLat } from './data/geo.ts';

export type GroupStatus = 'off' | 'connecting' | 'live' | 'reconnecting' | 'full';

/**
 * The same empty lists on every render outside a group drive. New arrays on every
 * render changed the map overlay, so the map refreshed, the screen re-rendered and
 * the loop never stopped while a drive plan was open.
 */
const NO_MEMBERS: GroupMember[] = [];
const NO_REQUESTS: StopRequest[] = [];

/**
 * Tells the relay this tab has left the room. A proxy can keep an event stream
 * open after a tab closes; without this call the person stays in the room as
 * "Live" and counts as a vote that has not come in yet.
 */
function sendLeave(room: string, clientId: string): void {
  const url = appUrl(`/api/group/${encodeURIComponent(room)}/leave`);
  const body = JSON.stringify({ client: clientId });
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      if (navigator.sendBeacon(url, new Blob([body], { type: 'application/json' }))) return;
    }
  } catch {
    // Fall through to fetch.
  }
  try {
    void fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {
      // The relay is already gone; nothing else to do.
    });
  } catch {
    // Nothing else to do.
  }
}

type Args = {
  room: string | null;
  clientId: string;
  name: string;
  role: Role;
  /** Only true while a drive is open and Koro Maps is online; group drives never work offline. */
  enabled: boolean;
  /** Sent as your position until the browser gives a real location. */
  fallback: LngLat;
};

/**
 * Joins a group drive over the self-hosted relay (Server-Sent Events for state,
 * small POSTs for position, stop requests and votes). The relay is the referee:
 * this hook only shows the room state it sends.
 */
export function useGroup({ room, clientId, name, role, enabled, fallback }: Args) {
  const [state, setState] = useState<GroupState | null>(null);
  const [status, setStatus] = useState<GroupStatus>('off');
  /** The room stream that is open now, with the room it serves. */
  const streamRef = useRef<{ es: EventSource; room: string } | null>(null);

  // ---- room stream (also re-runs on rename, which reconnects with the new name) ----
  useEffect(() => {
    if (!room || !enabled) {
      streamRef.current?.es.close();
      streamRef.current = null;
      setState(null);
      setStatus('off');
      return;
    }
    // A rename reconnects the same room with the new name. The old stream stays open
    // until the new one is open, so the relay sees the same member connecting again:
    // their place in the list, their position and their votes stay. Closing the old
    // stream first made the relay drop the member for a moment, which took their votes
    // and any open stop request of theirs with them. The room state already on screen
    // stays until the new stream sends its own, so the sheet does not blink.
    const kept = streamRef.current;
    const sameRoom = kept != null && kept.room === room;
    if (kept && !sameRoom) {
      kept.es.close();
      streamRef.current = null;
    }
    const old = sameRoom && kept ? kept.es : null;
    if (!sameRoom) {
      setState(null);
      setStatus('connecting');
    }
    const query = new URLSearchParams({ client: clientId, name, role });
    const url = appUrl(`/api/group/${encodeURIComponent(room)}/events?${query.toString()}`);
    let source: EventSource | null = null;
    let retryTimer: number | null = null;
    let stopped = false;
    let retryMs = RETRY_FIRST_MS;
    let oldClosed = old == null;
    const closeOld = () => {
      if (oldClosed || !old) return;
      oldClosed = true;
      old.close();
    };
    // If the new stream is slow to open, the old one is closed anyway shortly after.
    const oldTimer = old ? window.setTimeout(closeOld, 4000) : null;

    const open = () => {
      if (stopped) return;
      const es = new EventSource(url);
      source = es;
      streamRef.current = { es, room };
      const onState = (event: MessageEvent) => {
        if (stopped) return;
        try {
          const next = JSON.parse(String(event.data)) as GroupState;
          if (next && next.room === room && Array.isArray(next.members) && Array.isArray(next.requests)) setState(next);
        } catch {
          // A malformed frame is ignored; the next state frame replaces it.
        }
      };
      es.addEventListener('state', onState as EventListener);
      es.onopen = () => {
        retryMs = RETRY_FIRST_MS;
        setStatus('live');
        if (oldTimer !== null) window.clearTimeout(oldTimer);
        closeOld();
      };
      es.onerror = () => {
        if (stopped) return;
        // The browser retries a dropped stream by itself, but not when it gets an
        // error page instead of an event stream (for example a proxy while the relay
        // restarts): then readyState is CLOSED and a new stream is needed here.
        if (es.readyState !== EventSource.CLOSED) {
          setStatus('reconnecting');
          return;
        }
        es.close();
        const retryLater = (waitMs: number) => {
          if (stopped) return;
          retryTimer = window.setTimeout(() => {
            retryTimer = null;
            open();
          }, waitMs);
          retryMs = nextRetryMs(retryMs);
        };
        // A full room refuses the stream with a 409. That is not a relay error:
        // ask the relay so the person sees that the drive is full.
        void fetch(appUrl(`/api/group/${encodeURIComponent(room)}/status?client=${encodeURIComponent(clientId)}`))
          .then((response) => (response.ok ? (response.json() as Promise<{ full?: boolean }>) : null))
          .then((info) => {
            if (stopped) return;
            if (info?.full) {
              setStatus('full');
              retryLater(FULL_RETRY_MS);
              return;
            }
            setStatus('reconnecting');
            retryLater(retryMs);
          })
          .catch(() => {
            setStatus('reconnecting');
            retryLater(retryMs);
          });
      };
    };
    open();
    return () => {
      stopped = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, [room, enabled, clientId, name, role]);

  // Close the room stream when the hook unmounts. A stream being replaced by a rename
  // is closed by the next run, or by its own fallback timer.
  useEffect(() => () => {
    streamRef.current?.es.close();
    streamRef.current = null;
  }, []);

  // ---- leave: tell the relay at once when this tab leaves the room ----
  // A rename reconnects the stream with the new name but keeps the same membership,
  // so name is not in the deps: only a new room, going offline or closing the plan leaves.
  useEffect(() => {
    if (!room || !enabled) return;
    const leave = () => sendLeave(room, clientId);
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      leave();
    };
  }, [room, enabled, clientId]);

  // ---- live position: browser location when allowed, else the map's start point ----
  useEffect(() => {
    if (!room || !enabled || status !== 'live') return;
    let stopped = false;
    let sent: LngLat | null = null;
    const post = (lngLat: LngLat) => {
      if (stopped) return;
      // Skip updates smaller than about a metre (0.00001 degrees).
      if (sent && Math.abs(sent[0] - lngLat[0]) < 1e-5 && Math.abs(sent[1] - lngLat[1]) < 1e-5) return;
      sent = lngLat;
      void fetch(appUrl(`/api/group/${encodeURIComponent(room)}/location`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ client: clientId, lng: lngLat[0], lat: lngLat[1] }),
      }).catch(() => {
        // The relay went away; EventSource reconnects and the effect runs again.
      });
    };
    const geo = typeof navigator !== 'undefined' ? navigator.geolocation : undefined;
    const fallbackTimer = window.setTimeout(() => {
      if (!sent) post(fallback);
    }, 2500);
    let watchId: number | null = null;
    if (geo) {
      watchId = geo.watchPosition(
        (pos) => post([pos.coords.longitude, pos.coords.latitude]),
        () => {
          // Denied, unavailable or timed out: the fallback timer sends the start point.
        },
        { enableHighAccuracy: false, maximumAge: 10_000, timeout: 8000 },
      );
    }
    return () => {
      stopped = true;
      window.clearTimeout(fallbackTimer);
      if (watchId !== null && geo) geo.clearWatch(watchId);
    };
  }, [room, enabled, status, clientId, fallback]);

  /** Posts one action; on a refused request, carries the relay's error word so the UI can say why. */
  const post = useCallback(
    async (action: string, body: Record<string, unknown>): Promise<{ ok: boolean; error: string | null }> => {
      if (!room || !enabled) return { ok: false, error: null };
      try {
        const response = await fetch(appUrl(`/api/group/${encodeURIComponent(room)}/${action}`), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ client: clientId, ...body }),
        });
        if (response.ok) return { ok: true, error: null };
        const data = (await response.json().catch(() => null)) as { error?: unknown } | null;
        return { ok: false, error: typeof data?.error === 'string' ? data.error : null };
      } catch {
        return { ok: false, error: null };
      }
    },
    [room, enabled, clientId],
  );

  const requestStop = useCallback(
    (input: { type: StopType; lng: number; lat: number }) =>
      post('request', { id: makeRequestId(), type: input.type, lng: input.lng, lat: input.lat }),
    [post],
  );

  const vote = useCallback(
    async (requestId: string, choice: Vote) => (await post('vote', { requestId, vote: choice })).ok,
    [post],
  );

  return {
    status,
    state,
    members: state?.members ?? NO_MEMBERS,
    requests: state?.requests ?? NO_REQUESTS,
    requestStop,
    vote,
  };
}
