/**
 * Coordinates account sync: one pull at a time, pushes in order, account
 * epochs to ignore old replies, and retries only for temporary failures.
 * The screen supplies storage, API and state callbacks; tests can drive it
 * with fakes.
 */
import type { ApiResult } from './account.ts';
import { garageOverLimit, type Garage } from './garage.ts';
import type { SavedPlaces } from './savedPlaces.ts';
import {
  emptyGarage, emptyPlaces, garageEqual, planSync, placesEqual, syncCopyPending,
  type LocalSync, type SyncData, type SyncDirty, type SyncSection,
} from './sync.ts';

export const SYNC_RETRY_MS = 10_000;
/** How often a signed-in engine pulls other-device changes while online. */
export const SYNC_POLL_MS = 15_000;
export const SYNC_LOAD_ERROR = 'Could not load your garage and saved places from your account. Open Account to sign out, or reload to try again.';

export type SyncStorage = {
  loadLocal(): LocalSync;
  loadOwner(): string | null;
  saveOwner(userId: string): void;
  loadDirty(): SyncDirty;
  setDirty(section: SyncSection, dirty: boolean): void;
  loadGarageBase(): Garage | null;
  saveGarageBase(garage: Garage): void;
  loadPlacesBase(): SavedPlaces | null;
  savePlacesBase(places: SavedPlaces): void;
  loadRev(): number | null;
  saveRev(rev: number | null): void;
};

export type SyncDeps = {
  fetchSync(signal?: AbortSignal): Promise<ApiResult<SyncData>>;
  pushSync(patch: { garage?: Garage; places?: SavedPlaces }, rev: number | null): Promise<ApiResult<SyncData>>;
  storage: SyncStorage;
  applyLocal(local: LocalSync): void;
  onLoaded(accountId: string | null): void;
  onLoadError(message: string | null): void;
  onSessionExpired(): void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  retryMs?: number;
};

type Failure = { ok: false; error: string; status?: number; retryable: boolean };

export class SyncEngine {
  private deps: SyncDeps;
  private account: { id: string } | null = null;
  private online = true;
  private epoch = 0;
  private loadedId: string | null = null;
  private loadError: string | null = null;
  private inFlight = false;
  private queued = false;
  private pulling = false;
  private waiters: (() => void)[] = [];
  private retryTimer: unknown = null;
  private pollTimer: unknown = null;
  private disposed = false;
  private abort: AbortController | null = null;
  private pushChain: Promise<unknown> = Promise.resolve();
  /** Consecutive sends refused because another device saved first. */
  private pushConflicts = 0;
  private setTimer: (fn: () => void, ms: number) => unknown;
  private clearTimer: (handle: unknown) => void;
  private retryMs: number;

  constructor(deps: SyncDeps) {
    this.deps = deps;
    this.setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = deps.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
    this.retryMs = deps.retryMs ?? SYNC_RETRY_MS;
  }

  /** True until the signed-in account's copy has loaded in this browser. */
  isLocked(): boolean {
    return syncCopyPending(this.account?.id, this.loadedId);
  }

  setOnline(online: boolean): void {
    this.online = online;
    if (!online) {
      this.clearRetry();
      this.clearPoll();
    } else {
      this.schedulePoll();
    }
  }

  setAccount(account: { id: string } | null): void {
    const prevId = this.account?.id ?? null;
    const nextId = account?.id ?? null;
    this.account = account;
    if (prevId === nextId) return;
    // A new account (or signing out) invalidates every load and send in flight.
    this.epoch += 1;
    this.abort?.abort();
    this.abort = null;
    this.setLoaded(null);
    this.setLoadError(null);
    this.clearRetry();
    this.clearPoll();
    this.releaseWaiters();
    this.pushConflicts = 0;
    this.schedulePoll();
  }

  dispose(): void {
    this.disposed = true;
    this.epoch += 1;
    this.clearRetry();
    this.clearPoll();
    this.pushConflicts = 0;
    this.abort?.abort();
    this.abort = null;
    this.releaseWaiters();
  }

  /**
   * Marks a changed section dirty and sends it to the signed-in account.
   * Calls run in order, and a send waits for a pull in progress to finish.
   */
  pushSection(section: SyncSection, value: Garage | SavedPlaces): Promise<boolean> {
    const user = this.account;
    if (user && syncCopyPending(user.id, this.loadedId)) return Promise.resolve(false);
    this.deps.storage.setDirty(section, true);
    if (section === 'garage' && garageOverLimit(value as Garage)) return Promise.resolve(false);
    if (!user || !this.online) return Promise.resolve(false);
    const epoch = this.epoch;
    const run = async (): Promise<boolean> => {
      if (this.pulling) await new Promise<void>((resolve) => this.waiters.push(resolve));
      if (this.epoch !== epoch || this.account?.id !== user.id) return false;
      const rev = this.deps.storage.loadRev();
      const res = section === 'garage'
        ? await this.deps.pushSync({ garage: value as Garage }, rev)
        : await this.deps.pushSync({ places: value as SavedPlaces }, rev);
      if (this.epoch !== epoch || this.account?.id !== user.id) return false;
      if (!res.ok) {
        if (res.status === 409) {
          // Another device saved first: pull the account copy and merge against the
          // base instead of replacing the other device's change. Back off to the
          // retry timer when writes keep colliding.
          this.pushConflicts += 1;
          if (this.pushConflicts <= 2) void this.syncNow();
          else this.scheduleRetry();
          return false;
        }
        this.handleFailure(res, false);
        return false;
      }
      this.pushConflicts = 0;
      this.deps.storage.saveRev(typeof res.rev === 'number' ? res.rev : null);
      if (section === 'garage') this.deps.storage.saveGarageBase(res.data.garage ?? emptyGarage());
      else this.deps.storage.savePlacesBase(res.data.places ?? emptyPlaces());
      const local = this.deps.storage.loadLocal();
      const stillMatches = section === 'garage'
        ? garageEqual(local.garage, value as Garage)
        : placesEqual(local.places, value as SavedPlaces);
      if (stillMatches) this.deps.storage.setDirty(section, false);
      return true;
    };
    const next = this.pushChain.then(run, run);
    this.pushChain = next.catch(() => undefined);
    return next;
  }

  /** Pulls the account copy, applies the merge plan, and sends local changes. */
  async syncNow(): Promise<void> {
    const user = this.account;
    if (!user || !this.online) return;
    if (this.inFlight) {
      this.queued = true;
      return;
    }
    const epoch = this.epoch;
    this.inFlight = true;
    try {
      // Edits already on their way must reach the relay before the copy is read.
      await this.pushChain;
      if (this.epoch !== epoch || this.account?.id !== user.id) return;
      const controller = new AbortController();
      this.abort = controller;
      this.setLoadError(null);
      let res: Awaited<ReturnType<SyncDeps['fetchSync']>>;
      this.pulling = true;
      try {
        res = await this.deps.fetchSync(controller.signal);
      } finally {
        this.pulling = false;
        this.releaseWaiters();
        if (this.abort === controller) this.abort = null;
      }
      if (this.epoch !== epoch || this.account?.id !== user.id) return;
      if (!res.ok) {
        this.handleFailure(res, true);
        return;
      }
      this.clearRetry();
      this.deps.storage.saveRev(typeof res.rev === 'number' ? res.rev : null);
      const dirty = this.deps.storage.loadDirty();
      const plan = planSync({
        remote: res.data,
        local: this.deps.storage.loadLocal(),
        owner: this.deps.storage.loadOwner(),
        userId: user.id,
        dirty,
        garageBase: this.deps.storage.loadGarageBase(),
        placesBase: this.deps.storage.loadPlacesBase(),
      });
      this.deps.storage.saveOwner(user.id);
      this.deps.storage.saveGarageBase(res.data.garage ?? emptyGarage());
      this.deps.storage.savePlacesBase(res.data.places ?? emptyPlaces());
      if (plan.resetDirty) {
        this.deps.storage.setDirty('garage', false);
        this.deps.storage.setDirty('places', false);
      } else {
        // A dirty section that already matches the account needs no send.
        if (dirty.garage && !plan.push.garage) this.deps.storage.setDirty('garage', false);
        if (dirty.places && !plan.push.places) this.deps.storage.setDirty('places', false);
      }
      this.deps.applyLocal(plan.apply);
      this.setLoaded(user.id);
      // Queue both sections before yielding, so a quick edit cannot slip between
      // them and get overwritten by the older plan for the other section.
      const pushes: Promise<boolean>[] = [];
      if (plan.push.garage) pushes.push(this.pushSection('garage', plan.push.garage));
      if (plan.push.places) pushes.push(this.pushSection('places', plan.push.places));
      if (pushes.length) await Promise.all(pushes);
    } finally {
      this.inFlight = false;
      if (this.queued) {
        this.queued = false;
        void this.syncNow();
      }
    }
  }

  private setLoaded(id: string | null): void {
    if (this.loadedId === id) return;
    this.loadedId = id;
    this.deps.onLoaded(id);
  }

  private setLoadError(message: string | null): void {
    if (this.loadError === message) return;
    this.loadError = message;
    this.deps.onLoadError(message);
  }

  private releaseWaiters(): void {
    const waiters = this.waiters;
    this.waiters = [];
    for (const wake of waiters) wake();
  }

  private clearRetry(): void {
    if (this.retryTimer === null) return;
    this.clearTimer(this.retryTimer);
    this.retryTimer = null;
  }

  private clearPoll(): void {
    if (this.pollTimer === null) return;
    this.clearTimer(this.pollTimer);
    this.pollTimer = null;
  }

  /** One background pull timer at a time; it keeps running only while signed in and online. */
  private schedulePoll(): void {
    if (this.disposed || !this.online || !this.account || this.pollTimer !== null) return;
    const epoch = this.epoch;
    const accountId = this.account.id;
    this.pollTimer = this.setTimer(() => {
      this.pollTimer = null;
      if (this.disposed || this.epoch !== epoch || this.account?.id !== accountId || !this.online) return;
      this.schedulePoll();
      // A hidden tab saves battery and data; the next tick after it is visible pulls again.
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void this.syncNow();
    }, SYNC_POLL_MS);
  }

  private scheduleRetry(): void {
    if (!this.online || this.retryTimer !== null) return;
    const epoch = this.epoch;
    this.retryTimer = this.setTimer(() => {
      this.retryTimer = null;
      if (this.epoch !== epoch) return;
      void this.syncNow();
    }, this.retryMs);
  }

  private handleFailure(res: Failure, forPull: boolean): void {
    if (res.status === 401 || res.status === 403) {
      this.clearRetry();
      this.deps.onSessionExpired();
    } else if (res.retryable) {
      this.scheduleRetry();
    } else if (forPull) {
      this.setLoadError(SYNC_LOAD_ERROR);
    }
  }
}
