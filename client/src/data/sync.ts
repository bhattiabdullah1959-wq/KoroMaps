/**
 * Sync for the garage, Home and Work when an account is signed in.
 *
 * The relay keeps one copy per account and the browser keeps its own copy in
 * localStorage. Signing in on a new phone or a cleared browser pulls the
 * account copy into this browser. Local changes made while signed in are sent
 * to the account; changes made offline stay marked dirty and go out when the
 * connection returns. A browser's local-only data (no account yet) is merged
 * into the first account signed in on it; data left by a different account is
 * not copied into the next account.
 */
import type { Garage } from './garage.ts';
import { loadGarage } from './garage.ts';
import { loadPlaces, type SavedPlaces } from './savedPlaces.ts';

export const SYNC_OWNER_KEY = 'michi-sync-owner';
export const SYNC_DIRTY_KEY = 'michi-sync-dirty';

export type SyncSection = 'garage' | 'places';
export type SyncData = { garage: Garage | null; places: SavedPlaces | null };
export type SyncDirty = { garage: boolean; places: boolean };
export type LocalSync = { garage: Garage; places: SavedPlaces };
export type SyncPlan = {
  /** Data this browser should show and keep after the sync round. */
  apply: LocalSync;
  /** Sections that must be sent to the account because this browser has newer data. */
  push: { garage?: Garage; places?: SavedPlaces };
  /** True when the local copy belonged to no account or to another account. */
  resetDirty: boolean;
};

export function emptyGarage(): Garage {
  return { cars: [], activeId: null };
}

export function emptyPlaces(): SavedPlaces {
  return { home: null, work: null };
}

export function garageIsEmpty(garage: Garage | null | undefined): boolean {
  return !garage || garage.cars.length === 0;
}

export function placesIsEmpty(places: SavedPlaces | null | undefined): boolean {
  return !places || (!places.home && !places.work);
}

/** True while a signed-in account's copy has not loaded yet in this browser. */
export function syncCopyPending(accountId: string | null | undefined, loadedAccountId: string | null): boolean {
  return !!accountId && loadedAccountId !== accountId;
}

function canonCar(car: Garage['cars'][number]) {
  return {
    id: car.id,
    year: car.year,
    make: car.make,
    model: car.model,
    variant: car.variant,
    fuel: car.fuel,
    l100: car.l100,
    hybrid: car.hybrid,
    tankL: car.tankL,
    ...(car.nickname && car.nickname.trim() ? { nickname: car.nickname } : {}),
  };
}

function canonGarage(garage: Garage) {
  return { cars: garage.cars.map(canonCar), activeId: garage.activeId };
}

function canonPlace(place: SavedPlaces['home']) {
  if (!place) return null;
  return {
    id: place.id,
    name: place.name,
    kind: place.kind,
    lng: place.lng,
    lat: place.lat,
    klass: place.klass,
    ...(place.distance !== undefined ? { distance: place.distance } : {}),
  };
}

export function garageEqual(a: Garage | null | undefined, b: Garage | null | undefined): boolean {
  if (!a || !b) return a === b;
  return JSON.stringify(canonGarage(a)) === JSON.stringify(canonGarage(b));
}

export function placesEqual(a: SavedPlaces | null | undefined, b: SavedPlaces | null | undefined): boolean {
  if (!a || !b) return a === b;
  return JSON.stringify({ home: canonPlace(a.home), work: canonPlace(a.work) })
    === JSON.stringify({ home: canonPlace(b.home), work: canonPlace(b.work) });
}

function needsPushGarage(remote: Garage | null, merged: Garage): boolean {
  return remote === null ? !garageIsEmpty(merged) : !garageEqual(remote, merged);
}

function needsPushPlaces(remote: SavedPlaces | null, merged: SavedPlaces): boolean {
  return remote === null ? !placesIsEmpty(merged) : !placesEqual(remote, merged);
}

/**
 * Joins two garages without losing cars. Cars already on the account stay in
 * their order and cars found only in this browser are added after them. The
 * account's active car wins when it is still present.
 */
export function mergeGarage(remote: Garage | null, local: Garage | null): Garage {
  const base = remote ?? emptyGarage();
  const localCars = local?.cars ?? [];
  const known = new Set(base.cars.map((c) => c.id));
  const cars = [...base.cars, ...localCars.filter((c) => !known.has(c.id))];
  const has = (id: string | null) => !!id && cars.some((c) => c.id === id);
  const activeId = has(base.activeId)
    ? base.activeId
    : has(local?.activeId ?? null)
      ? (local?.activeId ?? null)
      : (cars[0]?.id ?? null);
  return { cars, activeId };
}

/** Joins Home and Work: the account's saved place wins when both have one. */
export function mergePlaces(remote: SavedPlaces | null, local: SavedPlaces | null): SavedPlaces {
  return {
    home: remote?.home ?? local?.home ?? null,
    work: remote?.work ?? local?.work ?? null,
  };
}

export function planSync(input: {
  remote: SyncData;
  local: LocalSync;
  owner: string | null;
  userId: string;
  dirty: SyncDirty;
}): SyncPlan {
  const { remote, local, owner, userId, dirty } = input;
  const remoteGarage = remote.garage;
  const remotePlaces = remote.places;

  // The local copy was last used by another account: replace it with this
  // account's copy instead of uploading someone else's cars and places.
  if (owner !== null && owner !== userId) {
    return {
      apply: {
        garage: remoteGarage ?? emptyGarage(),
        places: remotePlaces ?? emptyPlaces(),
      },
      push: {},
      resetDirty: true,
    };
  }

  // No account has used this browser yet: keep local data and add anything the
  // account already has (first sign-in from a device used without an account).
  if (owner === null) {
    const garage = mergeGarage(remoteGarage, local.garage);
    const places = mergePlaces(remotePlaces, local.places);
    const push: SyncPlan['push'] = {};
    if (needsPushGarage(remoteGarage, garage)) push.garage = garage;
    if (needsPushPlaces(remotePlaces, places)) push.places = places;
    return { apply: { garage, places }, push, resetDirty: true };
  }

  // Same account: online changes in this browser win, other sections follow
  // the account copy, and a missing account section is uploaded when this
  // browser has data for it.
  const push: SyncPlan['push'] = {};
  let garage: Garage;
  if (dirty.garage) {
    garage = local.garage;
    push.garage = local.garage;
  } else if (remoteGarage !== null) {
    garage = remoteGarage;
  } else {
    garage = local.garage;
    if (!garageIsEmpty(local.garage)) push.garage = local.garage;
  }

  let places: SavedPlaces;
  if (dirty.places) {
    places = local.places;
    push.places = local.places;
  } else if (remotePlaces !== null) {
    places = remotePlaces;
  } else {
    places = local.places;
    if (!placesIsEmpty(local.places)) push.places = local.places;
  }

  return { apply: { garage, places }, push, resetDirty: false };
}

function store(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The account id whose copy of the garage and places is in this browser. */
export function loadSyncOwner(): string | null {
  const s = store();
  if (!s) return null;
  try {
    const raw = s.getItem(SYNC_OWNER_KEY);
    return raw && raw.trim() ? raw : null;
  } catch {
    return null;
  }
}

export function saveSyncOwner(userId: string): void {
  const s = store();
  if (!s) return;
  try {
    s.setItem(SYNC_OWNER_KEY, userId);
  } catch {
    // Private mode: sync still works for this visit.
  }
}

export function loadSyncDirty(): SyncDirty {
  const s = store();
  if (!s) return { garage: false, places: false };
  try {
    const parsed = JSON.parse(s.getItem(SYNC_DIRTY_KEY) ?? 'null') as { garage?: unknown; places?: unknown } | null;
    return { garage: parsed?.garage === true, places: parsed?.places === true };
  } catch {
    return { garage: false, places: false };
  }
}

export function setSyncDirty(section: SyncSection, dirty: boolean): void {
  const s = store();
  if (!s) return;
  try {
    const next = loadSyncDirty();
    next[section] = dirty;
    s.setItem(SYNC_DIRTY_KEY, JSON.stringify(next));
  } catch {
    // Storage blocked: the next sync round still sees the browser data.
  }
}

/** Reads the browser's current local copy of the synced sections. */
export function loadLocalSync(): LocalSync {
  return { garage: loadGarage(), places: loadPlaces() };
}
