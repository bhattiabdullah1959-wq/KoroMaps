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
import { loadGarage, parseGarage } from './garage.ts';
import { loadPlaces, parsePlacesValue, type SavedPlaces } from './savedPlaces.ts';

export const SYNC_OWNER_KEY = 'michi-sync-owner';
export const SYNC_DIRTY_KEY = 'michi-sync-dirty';
export const SYNC_GARAGE_BASE_KEY = 'michi-sync-garage-base';
export const SYNC_PLACES_BASE_KEY = 'michi-sync-places-base';
export const SYNC_REV_KEY = 'michi-sync-rev';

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
    ...(car.custom ? { custom: true } : {}),
    ...(car.officialL100 !== undefined ? { officialL100: car.officialL100 } : {}),
    // Electric and plug-in figures must sync too, or the other device sees a petrol car.
    ...(car.energy ? { energy: car.energy } : {}),
    ...(car.kwh100 !== undefined ? { kwh100: car.kwh100 } : {}),
    ...(car.batteryKwh !== undefined ? { batteryKwh: car.batteryKwh } : {}),
    ...(car.electricRangeKm !== undefined ? { electricRangeKm: car.electricRangeKm } : {}),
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

function carEqual(a: Garage['cars'][number], b: Garage['cars'][number]): boolean {
  return JSON.stringify(canonCar(a)) === JSON.stringify(canonCar(b));
}

export function garageEqual(a: Garage | null | undefined, b: Garage | null | undefined): boolean {
  if (!a || !b) return a === b;
  return JSON.stringify(canonGarage(a)) === JSON.stringify(canonGarage(b));
}

function placeEqual(a: SavedPlaces['home'], b: SavedPlaces['home']): boolean {
  return JSON.stringify(canonPlace(a)) === JSON.stringify(canonPlace(b));
}

export function placesEqual(a: SavedPlaces | null | undefined, b: SavedPlaces | null | undefined): boolean {
  if (!a || !b) return a === b;
  return placeEqual(a.home, b.home) && placeEqual(a.work, b.work);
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

/**
 * Three-way garage merge for the same signed-in account. Cars added by another
 * device since the base stay, cars removed here are removed, local additions
 * and edits stay, and the active car follows a local switch when it is present.
 * Without a base (older data), every car from both sides is kept.
 */
export function mergeGarageChanges(remote: Garage | null, local: Garage | null, base: Garage | null): Garage {
  const localGarage = local ?? emptyGarage();
  if (remote === null) return localGarage;
  if (base === null) return mergeGarage(remote, localGarage);
  const baseById = new Map(base.cars.map((car) => [car.id, car]));
  const localById = new Map(localGarage.cars.map((car) => [car.id, car]));
  const remoteIds = new Set(remote.cars.map((car) => car.id));
  const cars: Garage['cars'] = [];
  for (const remoteCar of remote.cars) {
    const baseCar = baseById.get(remoteCar.id);
    const localCar = localById.get(remoteCar.id);
    if (!baseCar) {
      // Added on another device: keep it, unless this browser knows the same id.
      cars.push(localCar ?? remoteCar);
    } else if (localCar) {
      // A local change wins; otherwise the account copy (with remote changes) stays.
      cars.push(carEqual(baseCar, localCar) ? remoteCar : localCar);
    }
    // Present in the base and gone here: removed locally.
  }
  for (const localCar of localGarage.cars) {
    if (remoteIds.has(localCar.id)) continue;
    const baseCar = baseById.get(localCar.id);
    // Keep local additions, and local edits whose car was removed on the account.
    if (!baseCar || !carEqual(baseCar, localCar)) cars.push(localCar);
  }
  const ids = new Set(cars.map((car) => car.id));
  const pick = (id: string | null | undefined): string | null => (id && ids.has(id) ? id : null);
  const localActiveChanged = localGarage.activeId !== base.activeId;
  const activeId = (localActiveChanged ? pick(localGarage.activeId) : null)
    ?? pick(remote.activeId)
    ?? pick(localGarage.activeId)
    ?? cars[0]?.id
    ?? null;
  return { cars, activeId };
}

/** Joins Home and Work: the account's saved place wins when both have one. */
export function mergePlaces(remote: SavedPlaces | null, local: SavedPlaces | null): SavedPlaces {
  return {
    home: remote?.home ?? local?.home ?? null,
    work: remote?.work ?? local?.work ?? null,
  };
}

/**
 * Three-way merge for Home and Work. Each slot keeps a local change and takes
 * an unchanged slot from the account copy, so changing Work offline does not
 * delete a Home change made on another device. Without a base, the account's
 * places win when both have one.
 */
export function mergePlacesChanges(remote: SavedPlaces | null, local: SavedPlaces | null, base: SavedPlaces | null): SavedPlaces {
  const localPlaces = local ?? emptyPlaces();
  if (remote === null) return localPlaces;
  if (base === null) return mergePlaces(remote, localPlaces);
  return {
    home: placeEqual(base.home, localPlaces.home) ? remote.home : localPlaces.home,
    work: placeEqual(base.work, localPlaces.work) ? remote.work : localPlaces.work,
  };
}

export function planSync(input: {
  remote: SyncData;
  local: LocalSync;
  owner: string | null;
  userId: string;
  dirty: SyncDirty;
  garageBase?: Garage | null;
  placesBase?: SavedPlaces | null;
}): SyncPlan {
  const { remote, local, owner, userId, dirty, garageBase = null, placesBase = null } = input;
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

  // Same account: dirty sections merge with the account copy against the last
  // synced base so a change made on another device is not deleted; a missing
  // account section uploads this browser's copy.
  const push: SyncPlan['push'] = {};
  let garage: Garage;
  if (dirty.garage) {
    if (remoteGarage !== null) {
      garage = mergeGarageChanges(remoteGarage, local.garage, garageBase);
      if (!garageEqual(remoteGarage, garage)) push.garage = garage;
    } else {
      garage = local.garage;
      if (!garageIsEmpty(garage)) push.garage = garage;
    }
  } else if (remoteGarage !== null) {
    garage = remoteGarage;
  } else {
    garage = local.garage;
    if (!garageIsEmpty(local.garage)) push.garage = local.garage;
  }

  let places: SavedPlaces;
  if (dirty.places) {
    if (remotePlaces !== null) {
      places = mergePlacesChanges(remotePlaces, local.places, placesBase);
      if (!placesEqual(remotePlaces, places)) push.places = places;
    } else {
      places = local.places;
      if (!placesIsEmpty(places)) push.places = places;
    }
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

/** The account copy this browser last synced, used as the garage merge base. */
export function loadSyncGarageBase(): Garage | null {
  const s = store();
  if (!s) return null;
  try {
    const raw = s.getItem(SYNC_GARAGE_BASE_KEY);
    return raw ? parseGarage(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function saveSyncGarageBase(garage: Garage): void {
  const s = store();
  if (!s) return;
  try {
    s.setItem(SYNC_GARAGE_BASE_KEY, JSON.stringify(garage));
  } catch {
    // Private mode: the merge falls back to keeping every car from both sides.
  }
}

/** The account saved places this browser last synced, used as the merge base. */
export function loadSyncPlacesBase(): SavedPlaces | null {
  const s = store();
  if (!s) return null;
  try {
    const raw = s.getItem(SYNC_PLACES_BASE_KEY);
    return raw ? parsePlacesValue(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function saveSyncPlacesBase(places: SavedPlaces): void {
  const s = store();
  if (!s) return;
  try {
    s.setItem(SYNC_PLACES_BASE_KEY, JSON.stringify({ home: places.home, work: places.work }));
  } catch {
    // Private mode: the merge falls back to the account's places when both have one.
  }
}

/** The account copy revision this browser last loaded or saved, used to spot a stale send. */
export function loadSyncRev(): number | null {
  const s = store();
  if (!s) return null;
  try {
    const raw = s.getItem(SYNC_REV_KEY);
    if (!raw || !/^\d+$/.test(raw)) return null;
    const rev = Number(raw);
    return Number.isSafeInteger(rev) ? rev : null;
  } catch {
    return null;
  }
}

export function saveSyncRev(rev: number | null): void {
  const s = store();
  if (!s) return;
  try {
    if (typeof rev === 'number' && Number.isSafeInteger(rev) && rev >= 0) s.setItem(SYNC_REV_KEY, String(rev));
    else if (typeof s.removeItem === 'function') s.removeItem(SYNC_REV_KEY);
  } catch {
    // Private mode: sends carry no revision and the relay accepts them as before.
  }
}

/** Reads the browser's current local copy of the synced sections. */
export function loadLocalSync(): LocalSync {
  return { garage: loadGarage(), places: loadPlaces() };
}
