/**
 * GPS track recording and GPX export for the web app.
 *
 * A track is a list of timestamped points. Points closer than 3 m to the last kept
 * point and fixes with accuracy worse than 50 m are dropped, so a phone sitting still
 * does not draw a scribble or add fake distance. Tracks are saved in localStorage
 * under `michi-tracks-v1` (internal key, kept from the first version so saved data
 * survives renames); the track being recorded is mirrored in `michi-track-active-v1`
 * so a reload or a crashed tab does not lose it.
 *
 * A web page cannot record with the screen off or the app closed; phones pause
 * geolocation when the tab sleeps. The Koro Maps iPhone app records in the background
 * with the screen locked. On the web the recorder keeps the screen awake where the
 * browser allows it (Screen Wake Lock).
 */
import { metresBetween } from './geo.ts';

export type TrackPoint = {
  lng: number;
  lat: number;
  /** Epoch milliseconds. */
  t: number;
  ele?: number | null;
  acc?: number | null;
};

export type SavedTrack = {
  id: string;
  name: string;
  startedAt: number;
  endedAt: number | null;
  points: TrackPoint[];
  /** Milliseconds spent paused, left out of the track time. */
  pausedMs?: number;
  /** Epoch milliseconds when the recording was paused and is still paused. */
  pausedAt?: number | null;
  /** Epoch milliseconds of the last resume, so the clock keeps going before the next fix. */
  resumedAt?: number | null;
};

export type TrackStats = {
  distanceM: number;
  durationS: number;
  gainM: number;
  lossM: number;
  minEle: number | null;
  maxEle: number | null;
  lastEle: number | null;
  points: number;
};

export const TRACKS_KEY = 'michi-tracks-v1';
export const ACTIVE_TRACK_KEY = 'michi-track-active-v1';
export const MIN_GAP_M = 3;
export const MAX_ACCURACY_M = 50;
const ELE_GATE_M = 2;
const MAX_SAVED_POINTS = 20000;

/** True when a new fix should be added to the track. Pure. */
export function acceptPoint(last: TrackPoint | null, p: TrackPoint): boolean {
  if (!Number.isFinite(p.lng) || !Number.isFinite(p.lat)) return false;
  if (p.acc != null && p.acc > MAX_ACCURACY_M) return false;
  if (!last) return true;
  if (p.t < last.t) return false;
  return metresBetween([last.lng, last.lat], [p.lng, p.lat]) >= MIN_GAP_M;
}

/** Adds a fix to a track, returning a new track (or the same one when rejected). */
export function appendPoint(track: SavedTrack, p: TrackPoint): SavedTrack {
  const last = track.points.length > 0 ? track.points[track.points.length - 1] : null;
  if (!acceptPoint(last, p)) return track;
  if (track.points.length >= MAX_SAVED_POINTS) return track;
  return { ...track, points: [...track.points, p] };
}

/**
 * Distance, time, climb and descent of a track. Pure.
 * Paused time is not part of the track time: the clock stops at `pausedAt` while the
 * recording is on hold, then carries on from `resumedAt`, and `pausedMs` is taken off
 * the span from the first point to the end.
 */
export function trackStats(track: Pick<SavedTrack, 'points' | 'startedAt' | 'endedAt' | 'pausedMs' | 'pausedAt' | 'resumedAt'>): TrackStats {
  const pts = track.points;
  let distanceM = 0;
  let gainM = 0;
  let lossM = 0;
  let minEle: number | null = null;
  let maxEle: number | null = null;
  let lastEle: number | null = null;
  let ref: number | null = null;
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) distanceM += metresBetween([pts[i - 1].lng, pts[i - 1].lat], [pts[i].lng, pts[i].lat]);
    const e = pts[i].ele;
    if (e != null && Number.isFinite(e)) {
      if (minEle === null || e < minEle) minEle = e;
      if (maxEle === null || e > maxEle) maxEle = e;
      lastEle = e;
      if (ref === null) ref = e;
      else if (e - ref >= ELE_GATE_M) {
        gainM += e - ref;
        ref = e;
      } else if (ref - e >= ELE_GATE_M) {
        lossM += ref - e;
        ref = e;
      }
    }
  }
  const first = pts.length > 0 ? pts[0].t : track.startedAt;
  const last = pts.length > 0 ? pts[pts.length - 1].t : track.startedAt;
  const end = track.endedAt ?? track.pausedAt ?? Math.max(last, track.resumedAt ?? 0);
  return {
    distanceM,
    durationS: Math.max(0, Math.round((end - first - (track.pausedMs ?? 0)) / 1000)),
    gainM: Math.round(gainM),
    lossM: Math.round(lossM),
    minEle: minEle === null ? null : Math.round(minEle),
    maxEle: maxEle === null ? null : Math.round(maxEle),
    lastEle: lastEle === null ? null : Math.round(lastEle),
    points: pts.length,
  };
}

/** Puts a recording on hold at `now`: the track time stops counting. Pure. */
export function pauseTrack(track: SavedTrack, now: number): SavedTrack {
  if (track.pausedAt != null) return track;
  return { ...track, pausedAt: now };
}

/** Starts the clock again at `now`, adds the pause to `pausedMs` and marks the resume. Pure. */
export function resumeTrack(track: SavedTrack, now: number): SavedTrack {
  if (track.pausedAt == null) return track;
  const pausedMs = (track.pausedMs ?? 0) + Math.max(0, now - track.pausedAt);
  const { pausedAt: _pausedAt, ...rest } = track;
  return { ...rest, pausedMs, resumedAt: now };
}

/**
 * Finishes a recording at `now`. A pause still on hold ends with it, so the time after
 * the last point is not counted either. Pure.
 */
export function finishTrack(track: SavedTrack, now: number): SavedTrack {
  const pausedMs = (track.pausedMs ?? 0) + (track.pausedAt != null ? Math.max(0, now - track.pausedAt) : 0);
  const { pausedAt: _pausedAt, resumedAt: _resumedAt, ...rest } = track;
  return { ...rest, pausedMs, endedAt: now };
}

/** Escapes text for XML element content and attributes. */
export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function gpxTime(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** GPX 1.1 document for a track. Points without an elevation omit <ele>. Pure. */
export function buildGpx(track: SavedTrack): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Koro Maps" xmlns="http://www.topografix.com/GPX/1/1">',
    '  <metadata>',
    `    <name>${escapeXml(track.name)}</name>`,
    `    <time>${gpxTime(track.startedAt)}</time>`,
    '  </metadata>',
    '  <trk>',
    `    <name>${escapeXml(track.name)}</name>`,
    '    <trkseg>',
  ];
  for (const p of track.points) {
    const ele = p.ele != null && Number.isFinite(p.ele) ? `<ele>${p.ele.toFixed(1)}</ele>` : '';
    lines.push(
      `      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lng.toFixed(6)}">${ele}<time>${gpxTime(p.t)}</time></trkpt>`,
    );
  }
  lines.push('    </trkseg>', '  </trk>', '</gpx>', '');
  return lines.join('\n');
}

/** Safe `.gpx` file name for a track name. */
export function gpxFileName(name: string): string {
  const stem = name.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').slice(0, 80) || 'track';
  return stem.toLowerCase().endsWith('.gpx') ? stem : `${stem}.gpx`;
}

/** Default track name, e.g. "Track 24 Dec 2026, 10:30" (Melbourne time). Pure. */
export function defaultTrackName(ms: number): string {
  const parts = new Intl.DateTimeFormat('en-AU', {
    timeZone: 'Australia/Melbourne',
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date(ms));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `Track ${get('day')} ${get('month')} ${get('year')}, ${get('hour')}:${get('minute')}`;
}

/** A new recording. Pure apart from the id and clock. */
export function newTrack(now = Date.now(), id?: string): SavedTrack {
  return {
    id: id ?? `t${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    name: defaultTrackName(now),
    startedAt: now,
    endedAt: null,
    points: [],
  };
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readJson<T>(key: string): T | null {
  const s = storage();
  if (!s) return null;
  try {
    const raw = s.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  const s = storage();
  if (!s) return;
  try {
    if (value === null) s.removeItem(key);
    else s.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the live track stays in memory.
  }
}

/** Saved finished tracks, newest first. */
export function loadTracks(): SavedTrack[] {
  const list = readJson<SavedTrack[]>(TRACKS_KEY);
  if (!Array.isArray(list)) return [];
  return list
    .filter((t) => t && typeof t.id === 'string' && Array.isArray(t.points))
    .sort((a, b) => b.startedAt - a.startedAt);
}

export function saveTracks(tracks: SavedTrack[]): void {
  writeJson(TRACKS_KEY, tracks);
}

/** The track being recorded, if a previous page load left one unfinished. */
export function loadActive(): SavedTrack | null {
  const t = readJson<SavedTrack>(ACTIVE_TRACK_KEY);
  return t && typeof t.id === 'string' && Array.isArray(t.points) ? t : null;
}

export function saveActive(track: SavedTrack | null): void {
  writeJson(ACTIVE_TRACK_KEY, track);
}

/** Renames a track in a list, returning a new list. */
export function renameInList(tracks: SavedTrack[], id: string, name: string): SavedTrack[] {
  const clean = name.trim().slice(0, 80);
  if (!clean) return tracks;
  return tracks.map((t) => (t.id === id ? { ...t, name: clean } : t));
}

/** Offers a text file to the browser as a download. No-op outside a browser. */
export function downloadText(filename: string, text: string, mime = 'application/gpx+xml'): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) return;
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
