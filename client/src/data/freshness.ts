/**
 * How old the saved data is, and whether the server has newer copies.
 *
 * Fuel prices and the PTV timetable are bundled fixtures, so they work offline but age:
 * the fuel snapshot is about a day behind the pump and the timetable ends on a fixed date.
 * This module reads the dates from the fixtures, says in plain words how old they are, and
 * checks for newer copies when the device has internet. Every network call is wrapped: an
 * offline phone, a dead network or a bad reply never throws into the screen and never
 * removes the saved copy.
 */

import { appUrl } from './base.ts';
import { activeRegion } from './region.ts';

export const FUEL_URL = appUrl('/fixtures/fuel-prices.json');
export const TIMETABLE_URL = appUrl('/fixtures/victoria-transit.json');
export const STORAGE_KEY = 'michi-freshness-v1';
/** The header that asks the service worker for the live timetable instead of the saved copy. */
export const REFRESH_HEADER = 'X-Michi-Refresh';
/** The service worker adds this header when it had to answer with the saved copy. */
export const SAVED_COPY_HEADER = 'X-Michi-Cached';

/** Automatic checks run at most this often; the manual button always runs. */
export const AUTO_CHECK_MS = 6 * 60 * 60 * 1000;
export const REQUEST_TIMEOUT_MS = 8_000;
/** Fuel prices are a daily snapshot: two days old is normal, a week old is stale. */
export const FUEL_AGING_DAYS = 2;
export const FUEL_STALE_DAYS = 7;
/** The timetable warns this many days before it ends. */
export const TIMETABLE_WARN_DAYS = 14;

export type Level = 'fresh' | 'aging' | 'stale';

export type FuelMeta = {
  fetched: string | null;
  snapshot: string | null;
  pricesUpdated: string | null;
};

export type TimetableMeta = {
  validFrom: string | null;
  validTo: string | null;
};

export type Rundown = {
  level: Level;
  /** Days since the fuel snapshot, or days until the timetable ends. Null when unknown. */
  days: number | null;
  summary: string;
  detail: string;
};

export type FreshnessState = {
  online: boolean;
  fuel: Rundown;
  timetable: Rundown;
  lastCheckAt: number | null;
  /** True when the server has a newer timetable that is not saved on this device yet. */
  newerTimetable: boolean;
};

export type CheckStatus = 'offline' | 'skipped' | 'up_to_date' | 'updated' | 'failed';

export type CheckOutcome = {
  status: CheckStatus;
  /** One sentence for the screen; empty when the check was skipped. */
  message: string;
  state: FreshnessState;
};

export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

export type FreshnessDeps = {
  fetchImpl?: typeof fetch;
  online?: () => boolean;
  storage?: StorageLike | null;
  now?: () => number;
  timeoutMs?: number;
  /** False in a region with no timetable: no timetable request is made. */
  hasTimetable?: boolean;
  /** False in a region with no fuel price list (outside Victoria): no fuel request is made. */
  hasFuelPrices?: boolean;
};

type Stored = {
  lastCheckAt: number | null;
  lastAttemptAt: number | null;
  fuel: FuelMeta | null;
  timetable: TimetableMeta | null;
  timetableTag: string | null;
  newerTimetable: boolean;
};

const EMPTY: Stored = {
  lastCheckAt: null,
  lastAttemptAt: null,
  fuel: null,
  timetable: null,
  timetableTag: null,
  newerTimetable: false,
};

const DAY_MS = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Midnight of the device's local day, as a UTC millisecond count (so days compare evenly). */
export function localDay(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
}

/** "2026-12-15" -> midnight UTC of that day, or null for anything else. */
export function parseIsoDay(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return Date.UTC(Number(m[1]), month - 1, day);
}

/** "20270314" (the timetable's form) -> midnight UTC of that day, or null. */
export function parseCompactDay(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(value.trim());
  if (!m) return null;
  return parseIsoDay(`${m[1]}-${m[2]}-${m[3]}`);
}

/** "14 Mar 2027", written by hand so the tests do not depend on a locale. */
export function formatDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/** Reads the date fields from a parsed fuel-prices.json, or null when none is present. */
export function readFuelMeta(data: unknown): FuelMeta | null {
  if (!data || typeof data !== 'object') return null;
  const row = data as Record<string, unknown>;
  const meta: FuelMeta = {
    fetched: text(row.fetched),
    snapshot: text(row.snapshot),
    pricesUpdated: text(row.prices_updated) ?? text(row.pricesUpdated),
  };
  if (!meta.fetched && !meta.snapshot && !meta.pricesUpdated) return null;
  return meta;
}

/** The day the fuel snapshot was taken: fetched, else snapshot, else prices_updated. */
export function fuelDay(meta: FuelMeta | null): number | null {
  if (!meta) return null;
  return parseIsoDay(meta.fetched) ?? parseIsoDay(meta.snapshot) ?? parseIsoDay(meta.pricesUpdated);
}

/** Reads the validity window from a parsed victoria-transit.json, or null when it has none. */
export function readTimetableMeta(data: unknown): TimetableMeta | null {
  if (!data || typeof data !== 'object') return null;
  const row = data as Record<string, unknown>;
  const rawFrom = text(row.validFrom);
  const rawTo = text(row.validTo);
  const from = parseCompactDay(rawFrom) ?? parseIsoDay(rawFrom);
  const to = parseCompactDay(rawTo) ?? parseIsoDay(rawTo);
  if (from === null && to === null) return null;
  return {
    validFrom: from === null ? null : (rawFrom as string),
    validTo: to === null ? null : (rawTo as string),
  };
}

/** How old the fuel snapshot is, in words, with a warning level. */
export function fuelRundown(meta: FuelMeta | null, nowMs: number, hasFuelPrices = true): Rundown {
  if (!hasFuelPrices) {
    return {
      level: 'fresh',
      days: null,
      summary: 'Fuel prices cover Victoria only.',
      detail: 'Drives here show fuel use without prices or fuel stops.',
    };
  }
  const day = fuelDay(meta);
  if (day === null) {
    return {
      level: 'aging',
      days: null,
      summary: 'Fuel price date is not known.',
      detail: 'Check for updates when you have internet.',
    };
  }
  const age = Math.max(0, Math.round((localDay(nowMs) - day) / DAY_MS));
  const level: Level = age <= FUEL_AGING_DAYS ? 'fresh' : age <= FUEL_STALE_DAYS ? 'aging' : 'stale';
  const summary = age === 0
    ? 'Fuel prices are from today.'
    : age === 1
      ? 'Fuel prices are 1 day old.'
      : `Fuel prices are ${age} days old.`;
  const detail = level === 'fresh'
    ? 'Prices are a snapshot, about a day behind the pump.'
    : level === 'aging'
      ? 'Prices are a snapshot. Check for updates when you have internet.'
      : 'Prices may be out of date. Check for updates when you have internet.';
  return { level, days: age, summary, detail };
}

/** When the timetable starts and ends, and whether that is close or past. */
export function timetableRundown(meta: TimetableMeta | null, nowMs: number, hasTimetable = true): Rundown {
  if (!hasTimetable) {
    return {
      level: 'fresh',
      days: null,
      summary: 'No public transport timetable for this region yet.',
      detail: '',
    };
  }
  const end = meta ? parseCompactDay(meta.validTo) ?? parseIsoDay(meta.validTo) : null;
  if (end === null) {
    return {
      level: 'aging',
      days: null,
      summary: 'Timetable dates are not known yet.',
      detail: 'Open the timetable once, or check for updates when you have internet.',
    };
  }
  const daysLeft = Math.round((end - localDay(nowMs)) / DAY_MS);
  const endText = formatDay(end);
  if (daysLeft < 0) {
    return {
      level: 'stale',
      days: daysLeft,
      summary: `The timetable ended on ${endText}.`,
      detail: 'Public transport times may be wrong. Check for updates when you have internet.',
    };
  }
  if (daysLeft === 0) {
    return {
      level: 'aging',
      days: 0,
      summary: `The timetable ends today, ${endText}.`,
      detail: 'Check for updates when you have internet.',
    };
  }
  if (daysLeft <= TIMETABLE_WARN_DAYS) {
    return {
      level: 'aging',
      days: daysLeft,
      summary: `The timetable ends in ${daysLeft} day${daysLeft === 1 ? '' : 's'}, on ${endText}.`,
      detail: 'Check for updates when you have internet.',
    };
  }
  return { level: 'fresh', days: daysLeft, summary: `Timetable is valid to ${endText}.`, detail: '' };
}

/** The worst of the two levels, for the small status dot. */
export function overallLevel(state: Pick<FreshnessState, 'fuel' | 'timetable'>): Level {
  const rank: Record<Level, number> = { fresh: 0, aging: 1, stale: 2 };
  return rank[state.fuel.level] >= rank[state.timetable.level] ? state.fuel.level : state.timetable.level;
}

/** "Checked just now." / "Checked 5 min ago." / "Checked 2 days ago." */
export function formatCheckedAgo(lastCheckAt: number | null, nowMs: number): string {
  if (lastCheckAt === null) return 'Not checked for updates yet.';
  const seconds = Math.max(0, Math.round((nowMs - lastCheckAt) / 1000));
  if (seconds < 60) return 'Checked just now.';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `Checked ${minutes} min ago.`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Checked ${hours} h ago.`;
  const days = Math.floor(hours / 24);
  return `Checked ${days} day${days === 1 ? '' : 's'} ago.`;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function readStored(storage: StorageLike | null): Stored {
  if (!storage) return { ...EMPTY };
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return { ...EMPTY };
    const data = JSON.parse(raw) as Partial<Stored> | null;
    if (!data || typeof data !== 'object') return { ...EMPTY };
    const fuel = data.fuel && typeof data.fuel === 'object' ? readFuelMeta(data.fuel) : null;
    const timetable = data.timetable && typeof data.timetable === 'object' ? readTimetableMeta(data.timetable) : null;
    return {
      lastCheckAt: typeof data.lastCheckAt === 'number' ? data.lastCheckAt : null,
      lastAttemptAt: typeof data.lastAttemptAt === 'number' ? data.lastAttemptAt : null,
      fuel,
      timetable,
      timetableTag: typeof data.timetableTag === 'string' ? data.timetableTag : null,
      newerTimetable: data.newerTimetable === true,
    };
  } catch {
    return { ...EMPTY };
  }
}

function writeStored(storage: StorageLike | null, record: Stored): void {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(record));
  } catch {
    // A full or blocked localStorage must not stop the check.
  }
}

export class Freshness {
  private fetchImpl: typeof fetch | null;
  private onlineFn: () => boolean;
  private storage: StorageLike | null;
  private nowFn: () => number;
  private timeoutMs: number;
  private hasTimetable: boolean;
  private hasFuelPrices: boolean;
  private record: Stored;

  /** One in-flight check at a time: two taps must not download the timetable twice. */
  private running: Promise<CheckOutcome> | null = null;

  constructor(deps: FreshnessDeps = {}) {
    this.fetchImpl = deps.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    this.onlineFn = deps.online ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
    this.storage = deps.storage === undefined ? defaultStorage() : deps.storage;
    this.nowFn = deps.now ?? (() => Date.now());
    this.timeoutMs = deps.timeoutMs ?? REQUEST_TIMEOUT_MS;
    this.hasTimetable = deps.hasTimetable ?? activeRegion.hasTimetable;
    this.hasFuelPrices = deps.hasFuelPrices ?? activeRegion.hasFuelPrices;
    this.record = readStored(this.storage);
  }

  /** The current view for the screen, from what is saved. Makes no network call. */
  state(): FreshnessState {
    const nowMs = this.nowFn();
    return {
      online: this.isOnline(),
      fuel: fuelRundown(this.record.fuel, nowMs, this.hasFuelPrices),
      timetable: timetableRundown(this.record.timetable, nowMs, this.hasTimetable),
      lastCheckAt: this.record.lastCheckAt,
      newerTimetable: this.record.newerTimetable,
    };
  }

  /** True when an automatic check is due: online and not checked in the last few hours. */
  needsAutoCheck(): boolean {
    if (!this.isOnline()) return false;
    const last = this.record.lastAttemptAt;
    return last === null || this.nowFn() - last >= AUTO_CHECK_MS;
  }

  /** Checks for newer data. Manual checks always run; automatic checks respect the cooldown. */
  check(options: { manual?: boolean } = {}): Promise<CheckOutcome> {
    if (this.running) return this.running;
    const manual = Boolean(options.manual);
    const nowMs = this.nowFn();
    if (!manual && this.record.lastAttemptAt !== null && nowMs - this.record.lastAttemptAt < AUTO_CHECK_MS) {
      return Promise.resolve({ status: 'skipped', message: '', state: this.state() });
    }
    this.running = this.runCheck(manual, nowMs).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private isOnline(): boolean {
    try {
      return Boolean(this.onlineFn());
    } catch {
      return false;
    }
  }

  private save(): void {
    writeStored(this.storage, this.record);
  }

  private async request(url: string, init: RequestInit = {}): Promise<Response | null> {
    if (!this.fetchImpl) return null;
    const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(this.timeoutMs)
      : undefined;
    try {
      return await this.fetchImpl(url, { ...init, signal: init.signal ?? signal });
    } catch {
      return null;
    }
  }

  private async runCheck(manual: boolean, nowMs: number): Promise<CheckOutcome> {
    if (!this.isOnline()) {
      // Do not start the automatic-check cooldown while offline: the app has to be free
      // to check the moment the phone gets a network back.
      return { status: 'offline', message: 'You are offline. Using the saved copy.', state: this.state() };
    }
    const previousAttemptAt = this.record.lastAttemptAt;
    this.record.lastAttemptAt = nowMs;
    this.save();

    // `reached` means the server (or the HTML cache in front of it) answered. A saved
    // copy handed back by the service worker on a dead network does not count: it marks
    // itself with SAVED_COPY_HEADER so the screen can say the check failed.
    let reached = false;
    let fuelOk = false;
    let fuelUpdated = false;
    let timetableRefreshed = false;
    const fromNetwork = (res: Response) => res.headers.get(SAVED_COPY_HEADER) !== '1';

    // Fuel prices are a small file: read the server copy and take its date. The service
    // worker saves the same fresh copy on the way through, so a reload uses it. A region
    // with no fuel price list (outside Victoria) asks the server for no fuel file.
    if (this.hasFuelPrices) {
      const fuelRes = await this.request(FUEL_URL, { cache: 'no-store' });
      if (fuelRes && fuelRes.ok && fromNetwork(fuelRes)) {
        reached = true;
        let data: unknown = null;
        try {
          data = await fuelRes.json();
        } catch {
          data = null;
        }
        const meta = readFuelMeta(data);
        if (meta) {
          const before = this.record.fuel;
          const beforeDay = fuelDay(before);
          const afterDay = fuelDay(meta);
          if (
            beforeDay !== null && afterDay !== null
            && (afterDay > beforeDay || (afterDay === beforeDay && meta.pricesUpdated !== before?.pricesUpdated && meta.pricesUpdated !== null))
          ) {
            fuelUpdated = true;
          }
          this.record.fuel = meta;
          fuelOk = true;
        }
      }
    }

    // A region with no timetable asks the server for no timetable file.
    if (this.hasTimetable) {
      // The timetable is 5 MB, so read its dates from the saved copy only when they are not
      // known yet, and ask the server for a cheap HEAD to see whether its file changed.
      if (!this.record.timetable || !this.record.timetable.validTo) {
        const saved = await this.request(TIMETABLE_URL);
        if (saved && saved.ok) {
          try {
            const meta = readTimetableMeta(await saved.json());
            if (meta) {
              this.record.timetable = meta;
            }
          } catch {
            // The dates stay unknown; the saved copy itself is untouched.
          }
        }
      } else {
      }

      const head = await this.request(TIMETABLE_URL, { method: 'HEAD', cache: 'no-store' });
      if (head && head.ok) {
        reached = true;
        const tag = head.headers.get('etag') || head.headers.get('last-modified');
        if (tag) {
          if (this.record.timetableTag && tag !== this.record.timetableTag) {
            this.record.newerTimetable = true;
          }
          this.record.timetableTag = tag;
        }
      }

      // Download the newer timetable when the driver asked, or by itself when the saved one
      // is about to end (or has ended), because then the old times are the bigger risk.
      const due = timetableRundown(this.record.timetable, nowMs).level !== 'fresh';
      if (this.record.newerTimetable && (manual || due)) {
        const fresh = await this.request(TIMETABLE_URL, {
          cache: 'no-store',
          headers: { [REFRESH_HEADER]: '1' },
        });
        if (fresh && fresh.ok && fromNetwork(fresh)) {
          reached = true;
          try {
            const meta = readTimetableMeta(await fresh.json());
            if (meta) {
              this.record.timetable = meta;
              this.record.newerTimetable = false;
              const tag = fresh.headers.get('etag') || fresh.headers.get('last-modified');
              if (tag) this.record.timetableTag = tag;
              timetableRefreshed = true;
            }
          } catch {
            // A cut-off download leaves the saved timetable in place.
          }
        }
      }

    }

    if (reached) this.record.lastCheckAt = nowMs;
    // A failed check (dead network, or a saved copy handed back by the service worker)
    // does not start the cooldown, so coming back online tries again at once.
    else this.record.lastAttemptAt = previousAttemptAt;
    this.save();
    const state = this.state();

    if (!reached) {
      return { status: 'failed', message: 'Could not check for updates. Try again when you have internet.', state };
    }
    if (fuelUpdated && timetableRefreshed) {
      return { status: 'updated', message: 'Newer fuel prices and timetable are saved. Reload Koro Maps to use them.', state };
    }
    if (timetableRefreshed) {
      return { status: 'updated', message: 'A newer timetable is saved. Reload Koro Maps to use it.', state };
    }
    if (fuelUpdated) {
      return { status: 'updated', message: 'Newer fuel prices are saved. Reload Koro Maps to use them.', state };
    }
    if (this.record.newerTimetable) {
      return { status: 'up_to_date', message: 'A newer timetable is available. Check for updates to download it.', state };
    }
    return { status: 'up_to_date', message: 'You have the latest saved data.', state };
  }
}
