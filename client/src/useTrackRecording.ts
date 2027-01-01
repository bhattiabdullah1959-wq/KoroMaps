import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  appendPoint, buildGpx, downloadText, finishTrack, gpxFileName, loadActive, loadTracks, newTrack, pauseTrack,
  renameInList, resumeTrack, saveActive, saveTracks, trackStats, type SavedTrack, type TrackPoint, type TrackStats,
} from './data/tracker.ts';

export type GeoState = 'idle' | 'requesting' | 'on' | 'denied' | 'unavailable' | 'error';

export type RecordingState = {
  /** The track being recorded, or null. */
  active: SavedTrack | null;
  /** True when recording is on the phone but the GPS watch is stopped. */
  paused: boolean;
  /** Finished tracks, newest first. */
  tracks: SavedTrack[];
  geo: GeoState;
  /** One plain sentence about the GPS or the last action; null when all is well. */
  message: string | null;
};

export type Tracker = {
  state: RecordingState;
  stats: TrackStats | null;
  start: () => void;
  pause: () => void;
  resume: () => void;
  finish: () => SavedTrack | null;
  discard: () => void;
  /** Writes the GPX file to the browser's downloads; returns the file name. */
  exportTrack: (track: SavedTrack) => string;
  removeTrack: (id: string) => void;
  renameTrack: (id: string, name: string) => void;
};

type WakeLockSentinelLike = {
  release: () => Promise<void>;
  /** A browser also drops the lock itself; the sentinel then fires "release". */
  addEventListener?: (type: 'release', listener: () => void, options?: { once?: boolean }) => void;
};

/**
 * Records GPS tracks on the web with `navigator.geolocation.watchPosition`.
 *
 * The watch runs while the page is in the foreground and the screen is on. Where the
 * browser supports the Screen Wake Lock, the screen is kept awake so a long walk does
 * not lose GPS when it dims. The track is written to localStorage on every accepted
 * point, and the unfinished track is restored (paused) after a reload.
 *
 * Background recording with the screen locked is done by the Koro Maps iPhone app.
 */
export function useTrackRecording(): Tracker {
  const [state, setState] = useState<RecordingState>(() => {
    const saved = loadActive();
    // A restored recording starts paused at its last point, so the time the tab was
    // closed does not count as part of the track.
    const lastT = saved && saved.points.length > 0 ? saved.points[saved.points.length - 1].t : null;
    const active = saved && saved.pausedAt == null ? { ...saved, pausedAt: lastT ?? saved.startedAt } : saved;
    return {
      active,
      paused: active != null,
      tracks: loadTracks(),
      geo: 'idle',
      message: active && active.points.length > 0 ? 'The last recording was not finished. Tap Resume to keep going, or Finish to save it.' : null,
    };
  });
  const activeRef = useRef<SavedTrack | null>(state.active);
  const pausedRef = useRef(state.paused);
  const tracksRef = useRef(state.tracks);
  const watchRef = useRef<number | null>(null);
  const wakeRef = useRef<WakeLockSentinelLike | null>(null);
  /** Automatic re-asks after a browser drop, at most 3 per recording run. */
  const wakeReasksRef = useRef(0);
  const aliveRef = useRef(true);

  pausedRef.current = state.paused;
  tracksRef.current = state.tracks;

  const stopWatch = useCallback(() => {
    if (watchRef.current != null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchRef.current);
    }
    watchRef.current = null;
  }, []);

  const releaseWake = useCallback(() => {
    const lock = wakeRef.current;
    wakeRef.current = null;
    if (lock) void lock.release().catch(() => {});
  }, []);

  const requestWake = useCallback(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> } };
    const ask = () => {
      if (!nav.wakeLock || wakeRef.current) return;
      if (!aliveRef.current || pausedRef.current || !activeRef.current) return;
      if (document.visibilityState === 'hidden') return;
      nav.wakeLock.request('screen').then((lock) => {
        // The request can finish after a pause, a hidden tab or the end of the recording.
        if (!aliveRef.current || pausedRef.current || !activeRef.current || document.visibilityState === 'hidden') {
          void lock.release().catch(() => {});
          return;
        }
        wakeRef.current = lock;
        // A browser can drop the lock on its own (low battery, switch to another app).
        // Clear it, and ask again while the recording runs and the tab is visible.
        const onRelease = () => {
          if (wakeRef.current !== lock) return;
          wakeRef.current = null;
          if (!aliveRef.current || pausedRef.current || !activeRef.current) return;
          if (document.visibilityState === 'hidden' || wakeReasksRef.current >= 3) return;
          wakeReasksRef.current += 1;
          ask();
        };
        if (typeof lock.addEventListener === 'function') lock.addEventListener('release', onRelease, { once: true });
      }).catch(() => {});
    };
    ask();
  }, []);

  const startWatch = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setState((s) => ({
        ...s,
        geo: 'unavailable',
        message: 'This browser has no location support. Use the Koro Maps iPhone app to record a track.',
      }));
      return;
    }
    if (watchRef.current != null) return;
    setState((s) => ({ ...s, geo: 'requesting', message: null }));
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (!aliveRef.current || pausedRef.current || !activeRef.current) return;
        const c = pos.coords;
        const ele = c.altitude != null && Number.isFinite(c.altitude) && (c.altitudeAccuracy == null || c.altitudeAccuracy <= 30)
          ? c.altitude
          : null;
        const point: TrackPoint = {
          lng: c.longitude,
          lat: c.latitude,
          t: pos.timestamp || Date.now(),
          ...(ele != null ? { ele } : {}),
          ...(c.accuracy != null ? { acc: c.accuracy } : {}),
        };
        const next = appendPoint(activeRef.current, point);
        if (next === activeRef.current) {
          setState((s) => (s.geo === 'on' ? s : { ...s, geo: 'on' }));
          return;
        }
        activeRef.current = next;
        saveActive(next);
        setState((s) => ({ ...s, active: next, geo: 'on', message: null }));
      },
      (err) => {
        if (!aliveRef.current) return;
        if (err.code === 1) {
          // Permission denied: stop the watch, put the recording on hold and let the wake
          // lock go, so the sheet shows Resume, the clock stops and the screen can sleep
          // until location is allowed again.
          stopWatch();
          releaseWake();
          pausedRef.current = true;
          const cur = activeRef.current;
          const next = cur ? pauseTrack(cur, Date.now()) : null;
          if (next && next !== cur) {
            activeRef.current = next;
            saveActive(next);
          }
          setState((s) => ({
            ...s,
            active: next ?? cur,
            paused: true,
            geo: 'denied',
            message: 'Location permission is off. Allow location for this site in your browser, then tap Resume.',
          }));
        } else {
          setState((s) => ({
            ...s,
            geo: 'error',
            message: err.code === 3
              ? 'Still waiting for a GPS fix. Move to an open spot; recording keeps trying.'
              : 'No GPS fix yet. Recording keeps trying.',
          }));
        }
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
    );
  }, [releaseWake, stopWatch]);

  const start = useCallback(() => {
    const now = Date.now();
    const track = newTrack(now);
    activeRef.current = track;
    saveActive(track);
    pausedRef.current = false;
    wakeReasksRef.current = 0;
    setState((s) => ({ ...s, active: track, paused: false, geo: 'requesting', message: null }));
    startWatch();
    requestWake();
  }, [requestWake, startWatch]);

  const pause = useCallback(() => {
    stopWatch();
    releaseWake();
    pausedRef.current = true;
    const cur = activeRef.current;
    const next = cur ? pauseTrack(cur, Date.now()) : null;
    if (next && next !== cur) {
      activeRef.current = next;
      saveActive(next);
    }
    const active = next ?? cur;
    setState((s) => ({ ...s, active, paused: true, geo: 'idle', message: 'Paused. Tap Resume to keep recording.' }));
  }, [releaseWake, stopWatch]);

  const resume = useCallback(() => {
    const cur = activeRef.current;
    if (!cur) return;
    const next = resumeTrack(cur, Date.now());
    if (next !== cur) {
      activeRef.current = next;
      saveActive(next);
    }
    pausedRef.current = false;
    wakeReasksRef.current = 0;
    setState((s) => ({ ...s, active: next, paused: false, geo: 'requesting', message: null }));
    startWatch();
    requestWake();
  }, [requestWake, startWatch]);

  const finish = useCallback((): SavedTrack | null => {
    stopWatch();
    releaseWake();
    const cur = activeRef.current;
    activeRef.current = null;
    pausedRef.current = true;
    saveActive(null);
    if (!cur || cur.points.length < 2) {
      setState((s) => ({ ...s, active: null, paused: true, geo: 'idle', message: 'The recording was too short to save. It needs at least 2 GPS points.' }));
      return null;
    }
    const done: SavedTrack = finishTrack(cur, Date.now());
    const tracks = [done, ...tracksRef.current];
    tracksRef.current = tracks;
    saveTracks(tracks);
    setState((s) => ({ ...s, active: null, paused: true, tracks, geo: 'idle', message: null }));
    return done;
  }, [releaseWake, stopWatch]);

  const discard = useCallback(() => {
    stopWatch();
    releaseWake();
    activeRef.current = null;
    pausedRef.current = true;
    saveActive(null);
    setState((s) => ({ ...s, active: null, paused: true, geo: 'idle', message: null }));
  }, [releaseWake, stopWatch]);

  const exportTrack = useCallback((track: SavedTrack): string => {
    const filename = gpxFileName(track.name);
    downloadText(filename, buildGpx(track));
    return filename;
  }, []);

  const removeTrack = useCallback((id: string) => {
    const tracks = tracksRef.current.filter((t) => t.id !== id);
    tracksRef.current = tracks;
    saveTracks(tracks);
    setState((s) => ({ ...s, tracks }));
  }, []);

  const renameTrack = useCallback((id: string, name: string) => {
    const tracks = renameInList(tracksRef.current, id, name);
    tracksRef.current = tracks;
    saveTracks(tracks);
    setState((s) => ({ ...s, tracks }));
  }, []);

  // The wake lock is dropped when the tab is hidden and must be asked for again when it returns.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && activeRef.current && !pausedRef.current) requestWake();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [requestWake]);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      stopWatch();
      releaseWake();
    };
  }, [releaseWake, stopWatch]);

  const stats = useMemo(() => (state.active ? trackStats(state.active) : null), [state.active]);

  return {
    state, stats, start, pause, resume, finish, discard, exportTrack, removeTrack, renameTrack,
  };
}
