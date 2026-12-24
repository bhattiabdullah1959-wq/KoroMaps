/**
 * Device-side storage for an active SOS and its breadcrumb trail.
 * Active SOS: the latest SOS code, so a reload (or reopening the safety sheet) picks the
 * SOS up again. Trail: position points kept on this device only; nothing is uploaded.
 */
import { metresBetween } from './geo.ts';
import { SOS_MOVE_METRES, SOS_TTL_HOURS, decodeSos, encodeSos, isSosExpired, type SosCategoryId, type SosSignal } from './sos.ts';

export const SOS_ACTIVE_KEY = 'michi.sos.active.v1';
export const SOS_TRAIL_KEY = 'michi.sos.trail.v1';
/** About 48 hours at the slowest cadence, with room for movement-triggered points. */
export const MAX_TRAIL_POINTS = 2400;

export type SosTrailPoint = {
  /** Epoch ms. */
  t: number;
  lat: number;
  lng: number;
  /** GPS accuracy in metres, when known. */
  acc: number | null;
  /** Phone battery %, when known. */
  bat: number | null;
  /** Elevation in metres, when known. */
  ele: number | null;
};

export type SosTrail = {
  category: SosCategoryId;
  createdAt: number;
  points: SosTrailPoint[];
};

function optInt(value: unknown, lo: number, hi: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.min(hi, Math.max(lo, Math.round(value)));
}

function isCategory(value: unknown): value is SosCategoryId {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 6;
}

export function newTrail(signal: Pick<SosSignal, 'category' | 'createdAt'>): SosTrail {
  return { category: signal.category, createdAt: signal.createdAt, points: [] };
}

/** Strict reader for a stored trail; unreadable points are dropped, a bad shape returns null. */
export function parseTrail(raw: unknown): SosTrail | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!isCategory(obj.category)) return null;
  if (typeof obj.createdAt !== 'number' || !Number.isFinite(obj.createdAt)) return null;
  if (!Array.isArray(obj.points)) return null;
  const points: SosTrailPoint[] = [];
  for (const item of obj.points) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    if (typeof p.t !== 'number' || !Number.isFinite(p.t)) continue;
    if (typeof p.lat !== 'number' || !Number.isFinite(p.lat) || Math.abs(p.lat) > 90) continue;
    if (typeof p.lng !== 'number' || !Number.isFinite(p.lng) || Math.abs(p.lng) > 180) continue;
    points.push({
      t: p.t,
      lat: p.lat,
      lng: p.lng,
      acc: optInt(p.acc, 0, 100000),
      bat: optInt(p.bat, 0, 100),
      ele: optInt(p.ele, -1000, 8000),
    });
  }
  return { category: obj.category, createdAt: obj.createdAt, points: points.slice(-MAX_TRAIL_POINTS) };
}

/** Drops points older than the SOS lifetime, and any with a timestamp in the future. */
export function pruneTrail(points: SosTrailPoint[], now: number, ttlHours = SOS_TTL_HOURS): SosTrailPoint[] {
  const oldest = now - ttlHours * 3600 * 1000;
  return points.filter((p) => p.t >= oldest && p.t <= now + 60 * 1000);
}

/**
 * Adds a breadcrumb when one is due: the first point, when the person has moved 25 m or
 * more, or when the timed interval has passed. Returns the same trail when nothing is due.
 */
export function addTrailPoint(
  trail: SosTrail,
  point: { lat: number; lng: number; acc?: number | null; bat?: number | null; ele?: number | null },
  now: number,
  intervalS: number | null,
): SosTrail {
  if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return trail;
  const last = trail.points[trail.points.length - 1];
  const moved = last ? metresBetween([last.lng, last.lat], [point.lng, point.lat]) : Infinity;
  const cadence = Math.max(5, intervalS ?? 900);
  const due = !last || moved >= SOS_MOVE_METRES || now - last.t >= cadence * 1000;
  if (!due) return trail;
  const next: SosTrailPoint = {
    t: now,
    lat: Math.round(point.lat * 1e6) / 1e6,
    lng: Math.round(point.lng * 1e6) / 1e6,
    acc: optInt(point.acc, 0, 100000),
    bat: optInt(point.bat, 0, 100),
    ele: optInt(point.ele, -1000, 8000),
  };
  return { ...trail, points: pruneTrail([...trail.points, next], now).slice(-MAX_TRAIL_POINTS) };
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The active SOS, or null when there is none or it is older than its 48 hours. */
export function readActiveSos(now = Date.now()): SosSignal | null {
  const store = storage();
  if (!store) return null;
  let code: string | null = null;
  try {
    code = store.getItem(SOS_ACTIVE_KEY);
  } catch {
    return null;
  }
  if (!code) return null;
  const signal = decodeSos(code);
  if (!signal || isSosExpired(signal, now)) {
    // The SOS is over (or unreadable): drop both its code and its breadcrumb trail.
    try {
      store.removeItem(SOS_ACTIVE_KEY);
      if (signal) store.removeItem(SOS_TRAIL_KEY);
    } catch {
      /* storage can be full or blocked; nothing to do */
    }
    return null;
  }
  return signal;
}

export function writeActiveSos(signal: SosSignal): void {
  try {
    storage()?.setItem(SOS_ACTIVE_KEY, encodeSos(signal));
  } catch {
    /* storage can be full or blocked; the SOS still works on screen */
  }
}

export function clearActiveSos(): void {
  try {
    storage()?.removeItem(SOS_ACTIVE_KEY);
  } catch {
    /* ignore */
  }
}

export function readSosTrail(): SosTrail | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(SOS_TRAIL_KEY);
    return raw ? parseTrail(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function writeSosTrail(trail: SosTrail): void {
  try {
    storage()?.setItem(SOS_TRAIL_KEY, JSON.stringify(trail));
  } catch {
    /* ignore */
  }
}

/** Ends an SOS on this device: removes the active code and the breadcrumb trail. */
export function clearSos(): void {
  clearActiveSos();
  try {
    storage()?.removeItem(SOS_TRAIL_KEY);
  } catch {
    /* ignore */
  }
}
