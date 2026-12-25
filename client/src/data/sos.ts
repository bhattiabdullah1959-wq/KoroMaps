/**
 * Emergency SOS: six presets, a 48-hour expiry, and a compact code that carries the
 * category, position, elevation and battery in about 27 characters.
 *
 * The code looks like `K1.<base64url>` and holds 18 bytes:
 *   version (1) | category (1) | made-at seconds (4) | lat*1e6 (4) | lng*1e6 (4) |
 *   elevation in metres (2, -32768 = unknown) | battery % (1, 255 = unknown) | ttl hours (1)
 *
 * Nothing here talks to the network: the code is built on the device and the person
 * shares it (message, link, or read it out). Koro Maps does not alert anyone by itself.
 */
import { formatClock, formatYmdWeekday, melbourneTime } from './transit.ts';

export type SosCategoryId = 1 | 2 | 3 | 4 | 5 | 6;

export type SosCategory = {
  code: SosCategoryId;
  id: 'snake' | 'crash' | 'stranded' | 'lost' | 'medical' | 'general';
  label: string;
  /** One line shown on the category button. */
  short: string;
  /** What to do first, shown on the active SOS screen. */
  first: string;
  /** Field guide card that opens from this category. */
  guideId: string;
};

export const SOS_CATEGORIES: SosCategory[] = [
  {
    code: 1, id: 'snake', label: 'Snake bite',
    short: 'Keep still, bandage, call 000',
    first: 'Keep the person still and lying down. Apply a firm pressure bandage over the bite and up the limb. Do not wash, cut or use a tourniquet. Call 000.',
    guideId: 'snake-bite',
  },
  {
    code: 2, id: 'crash', label: 'Crash or injury',
    short: 'Do not move them, call 000',
    first: 'Do not move anyone who may have a head, neck or back injury unless there is danger. Call 000. Keep them warm and still.',
    guideId: 'concussion',
  },
  {
    code: 3, id: 'stranded', label: 'Stranded or bogged',
    short: 'Stay with the car, share position',
    first: 'Stay with the vehicle. Share your position. Do not start a recovery you cannot do safely. If the car is on a track, stay clear of it.',
    guideId: 'bogged',
  },
  {
    code: 4, id: 'lost', label: 'Lost or off-track',
    short: 'Stop, stay put, share SOS code',
    first: 'Stop and stay where you are if it is safe. Keep the phone warm and share this SOS code. Stay visible in an open spot.',
    guideId: 'stay-put',
  },
  {
    code: 5, id: 'medical', label: 'Medical, heat or water',
    short: 'Shade, cool down, call 000',
    first: 'Move to shade and cool the person down. Give cool water in small sips only if they are fully awake. Call 000 for confusion, fainting or vomiting.',
    guideId: 'heatstroke',
  },
  {
    code: 6, id: 'general', label: 'General',
    short: 'Starts after a 3-second countdown',
    first: 'Share your position and stay where you are if it is safe. Call 000 if you can. Keep the phone warm.',
    guideId: 'emergency-call',
  },
];

export const SOS_TTL_HOURS = 48;
export const SOS_CODE_PREFIX = 'K1.';
export const SOS_UNKNOWN_BATTERY = 255;
export const SOS_UNKNOWN_ELEVATION = -32768;
/** Bytes in the decoded code. */
export const SOS_CODE_BYTES = 18;
/** Distance moved before a new breadcrumb is kept, even between timed fixes. */
export const SOS_MOVE_METRES = 25;

export type SosSignal = {
  category: SosCategoryId;
  /** Epoch ms when the SOS was made. */
  createdAt: number;
  lat: number;
  lng: number;
  elevationM: number | null;
  batteryPct: number | null;
  /** How long the code stays valid; 48 hours. */
  ttlHours: number;
};

export function sosCategory(code: SosCategoryId): SosCategory {
  return SOS_CATEGORIES.find((c) => c.code === code) ?? SOS_CATEGORIES[SOS_CATEGORIES.length - 1];
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
const clampInt = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));

export type NewSos = {
  category: SosCategoryId;
  lat: number;
  lng: number;
  elevationM?: number | null;
  batteryPct?: number | null;
  /** Epoch ms. Defaults to now. */
  createdAt?: number;
  ttlHours?: number;
};

/** Builds a signal from the values at hand. Rounds position to about 10 cm. */
export function makeSosSignal(input: NewSos): SosSignal {
  if (!Number.isFinite(input.lat) || !Number.isFinite(input.lng)) throw new RangeError('SOS needs a position');
  if (Math.abs(input.lat) > 90 || Math.abs(input.lng) > 180) throw new RangeError('SOS position is out of range');
  if (!SOS_CATEGORIES.some((c) => c.code === input.category)) throw new RangeError('Unknown SOS category');
  const ttl = input.ttlHours == null ? SOS_TTL_HOURS : clampInt(input.ttlHours, 1, 168);
  const ele = input.elevationM != null && Number.isFinite(input.elevationM) && input.elevationM > -1000 && input.elevationM < 8000
    ? Math.round(input.elevationM)
    : null;
  const bat = input.batteryPct != null && Number.isFinite(input.batteryPct)
    ? clampInt(input.batteryPct, 0, 100)
    : null;
  return {
    category: input.category,
    createdAt: Math.round(input.createdAt ?? Date.now()),
    lat: round6(input.lat),
    lng: round6(input.lng),
    elevationM: ele,
    batteryPct: bat,
    ttlHours: ttl,
  };
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const LOOKUP: Record<string, number> = Object.fromEntries([...ALPHABET].map((ch, i) => [ch, i]));

function toBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += ALPHABET[b0 >> 2];
    out += ALPHABET[((b0 & 3) << 4) | (b1 >> 4)];
    if (i + 1 < bytes.length) out += ALPHABET[((b1 & 15) << 2) | (b2 >> 6)];
    if (i + 2 < bytes.length) out += ALPHABET[b2 & 63];
  }
  return out;
}

function fromBase64Url(text: string): Uint8Array | null {
  const clean = text.replace(/=+$/, '');
  if (!/^[A-Za-z0-9_-]+$/.test(clean)) return null;
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of clean) {
    const v = LOOKUP[ch];
    if (v == null) return null;
    buffer = (buffer << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  return Uint8Array.from(bytes);
}

/** Encodes a signal as `K1.<base64url>` (27 characters for an 18-byte code). */
export function encodeSos(signal: SosSignal): string {
  if (!Number.isFinite(signal.lat) || !Number.isFinite(signal.lng)) throw new RangeError('SOS needs a position');
  if (Math.abs(signal.lat) > 90 || Math.abs(signal.lng) > 180) throw new RangeError('SOS position is out of range');
  const b = new Uint8Array(SOS_CODE_BYTES);
  const view = new DataView(b.buffer);
  b[0] = 1;
  b[1] = signal.category;
  view.setUint32(2, Math.max(0, Math.min(0xffffffff, Math.round(signal.createdAt / 1000))), false);
  view.setInt32(6, Math.round(signal.lat * 1e6), false);
  view.setInt32(10, Math.round(signal.lng * 1e6), false);
  view.setInt16(14, signal.elevationM == null ? SOS_UNKNOWN_ELEVATION : clampInt(signal.elevationM, -1000, 7999), false);
  b[16] = signal.batteryPct == null ? SOS_UNKNOWN_BATTERY : clampInt(signal.batteryPct, 0, 100);
  b[17] = clampInt(signal.ttlHours, 1, 168);
  return SOS_CODE_PREFIX + toBase64Url(b);
}

const CODE_IN_TEXT = /K1\.[A-Za-z0-9_-]{10,64}/;

/**
 * Reads an SOS code from a bare code, a pasted message, or a link with `#sos=`.
 * Returns null for anything malformed, so a bad paste never shows a false position.
 */
export function decodeSos(input: string): SosSignal | null {
  if (typeof input !== 'string') return null;
  const text = input.trim();
  if (!text) return null;
  let candidate: string | null = null;
  if (text.startsWith(SOS_CODE_PREFIX)) candidate = text;
  else {
    const hash = text.match(/[#&?]sos=([^&\s]+)/);
    if (hash) candidate = decodeURIComponent(hash[1]);
    else {
      const found = text.match(CODE_IN_TEXT);
      if (found) candidate = found[0];
    }
  }
  if (!candidate || !candidate.startsWith(SOS_CODE_PREFIX)) return null;
  const raw = fromBase64Url(candidate.slice(SOS_CODE_PREFIX.length));
  if (!raw || raw.length !== SOS_CODE_BYTES) return null;
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  if (raw[0] !== 1) return null;
  const category = raw[1];
  if (category < 1 || category > 6) return null;
  const createdAt = view.getUint32(2, false) * 1000;
  const lat = view.getInt32(6, false) / 1e6;
  const lng = view.getInt32(10, false) / 1e6;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const eleRaw = view.getInt16(14, false);
  const elevationM = eleRaw === SOS_UNKNOWN_ELEVATION ? null : eleRaw;
  const batRaw = raw[16];
  const batteryPct = batRaw === SOS_UNKNOWN_BATTERY ? null : batRaw > 100 ? null : batRaw;
  const ttlRaw = raw[17];
  const ttlHours = ttlRaw >= 1 && ttlRaw <= 168 ? ttlRaw : SOS_TTL_HOURS;
  return { category: category as SosCategoryId, createdAt, lat, lng, elevationM, batteryPct, ttlHours };
}

export function sosExpiresAt(signal: Pick<SosSignal, 'createdAt' | 'ttlHours'>): number {
  return signal.createdAt + signal.ttlHours * 3600 * 1000;
}

export function sosRemainingMs(signal: Pick<SosSignal, 'createdAt' | 'ttlHours'>, now = Date.now()): number {
  return Math.max(0, sosExpiresAt(signal) - now);
}

export function isSosExpired(signal: Pick<SosSignal, 'createdAt' | 'ttlHours'>, now = Date.now()): boolean {
  return now >= sosExpiresAt(signal);
}

/**
 * How often to save a breadcrumb and refresh the position while an SOS is active:
 * 30 s for the first hour, 5 minutes for hours 1-12, 15 minutes for hours 12-48,
 * and 15 minutes as soon as the battery is below 20%. Returns null after 48 hours.
 */
export function sosIntervalSeconds(elapsedMin: number, batteryPct: number | null): number | null {
  if (!Number.isFinite(elapsedMin) || elapsedMin < 0) return 30;
  if (elapsedMin >= SOS_TTL_HOURS * 60) return null;
  if (batteryPct != null && batteryPct < 20) return 900;
  if (elapsedMin < 60) return 30;
  if (elapsedMin < 12 * 60) return 300;
  return 900;
}

export function sosIntervalLabel(seconds: number | null): string {
  if (seconds == null) return 'stopped (48 hours are up)';
  if (seconds <= 45) return `every ${seconds} seconds`;
  if (seconds < 3600) return `every ${Math.round(seconds / 60)} minutes`;
  return `every ${Math.round(seconds / 3600)} hours`;
}

/** Plain coordinate pair for reading out or pasting into another map. */
export function sosPositionText(signal: Pick<SosSignal, 'lat' | 'lng'>): string {
  return `${signal.lat.toFixed(5)}, ${signal.lng.toFixed(5)}`;
}

export function sosTimeText(ms: number): string {
  const t = melbourneTime(new Date(ms));
  return `${formatYmdWeekday(t.ymd)} at ${formatClock(t.minutes)}`;
}

/** The message a person sends to someone who can get help. */
export function sosShareText(signal: SosSignal, appUrl?: string): string {
  const cat = sosCategory(signal.category);
  const code = encodeSos(signal);
  const lines = [
    `SOS - ${cat.label}. I need help.`,
    `Position: ${sosPositionText(signal)}`,
    `Time: ${sosTimeText(signal.createdAt)} (Melbourne time).`,
  ];
  if (signal.elevationM != null) lines.push(`Elevation: about ${signal.elevationM} m.`);
  if (signal.batteryPct != null) lines.push(`Phone battery: ${signal.batteryPct}%.`);
  lines.push(`Koro Maps SOS code: ${code}`);
  if (appUrl) lines.push(`Open on a map: ${appUrl}#sos=${code}`);
  lines.push('Please call 000 and give them my position.');
  return lines.join('\n');
}
