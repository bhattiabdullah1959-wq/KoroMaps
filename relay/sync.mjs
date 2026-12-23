/**
 * Validation for the per-account copy of the garage and saved places
 * (Home and Work). The relay stores these in the accounts file next to the
 * account itself. Anything malformed is refused so one bad request cannot
 * break the stored copy that other devices read.
 */
export const MAX_SYNC_CARS = 50;

const KINDS = new Set(['street', 'town', 'trail', 'address']);
const MAX_STR = {
  carId: 200,
  make: 80,
  model: 80,
  variant: 120,
  fuel: 24,
  nickname: 40,
  placeId: 300,
  placeName: 300,
  klass: 120,
};

const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const isText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);

function cleanCar(value) {
  if (!isObject(value)) return null;
  if (!isText(value.id, MAX_STR.carId)) return null;
  if (!isFiniteNumber(value.year) || value.year < 1900 || value.year > 2100) return null;
  if (typeof value.make !== 'string' || value.make.length > MAX_STR.make) return null;
  if (typeof value.model !== 'string' || value.model.length > MAX_STR.model) return null;
  if (typeof value.variant !== 'string' || value.variant.length > MAX_STR.variant) return null;
  if (!isText(value.fuel, MAX_STR.fuel)) return null;
  if (!isFiniteNumber(value.l100) || value.l100 <= 0 || value.l100 > 200) return null;
  if (!isFiniteNumber(value.tankL) || value.tankL <= 0 || value.tankL > 2000) return null;
  if (typeof value.hybrid !== 'boolean') return null;
  if (value.nickname !== undefined) {
    if (typeof value.nickname !== 'string' || value.nickname.length > MAX_STR.nickname) return null;
  }
  if (value.custom !== undefined && typeof value.custom !== 'boolean') return null;
  if (value.officialL100 !== undefined) {
    if (!isFiniteNumber(value.officialL100) || value.officialL100 <= 0 || value.officialL100 > 200) return null;
  }
  // Electric and plug-in cars: l100/tankL carry kWh per 100 km and battery kWh
  // (fuel 'EV'), and these optional fields say it is chargeable and how far it goes.
  if (value.energy !== undefined && value.energy !== 'electric' && value.energy !== 'phev') return null;
  if (value.kwh100 !== undefined && (!isFiniteNumber(value.kwh100) || value.kwh100 <= 0 || value.kwh100 > 200)) return null;
  if (value.batteryKwh !== undefined && (!isFiniteNumber(value.batteryKwh) || value.batteryKwh <= 0 || value.batteryKwh > 2000)) return null;
  if (value.electricRangeKm !== undefined && (!isFiniteNumber(value.electricRangeKm) || value.electricRangeKm <= 0 || value.electricRangeKm > 2000)) return null;
  const car = {
    id: value.id,
    year: value.year,
    make: value.make,
    model: value.model,
    variant: value.variant,
    fuel: value.fuel,
    l100: value.l100,
    hybrid: value.hybrid,
    tankL: value.tankL,
  };
  if (value.custom === true) car.custom = true;
  if (isFiniteNumber(value.officialL100)) car.officialL100 = value.officialL100;
  if (value.energy === 'electric' || value.energy === 'phev') car.energy = value.energy;
  if (isFiniteNumber(value.kwh100)) car.kwh100 = value.kwh100;
  if (isFiniteNumber(value.batteryKwh)) car.batteryKwh = value.batteryKwh;
  if (isFiniteNumber(value.electricRangeKm)) car.electricRangeKm = value.electricRangeKm;
  if (typeof value.nickname === 'string' && value.nickname.trim()) car.nickname = value.nickname;
  return car;
}

/** Returns a clean garage, or null when the value is not a valid garage. */
export function cleanGarage(value) {
  if (!isObject(value) || !Array.isArray(value.cars) || value.cars.length > MAX_SYNC_CARS) return null;
  const cars = [];
  const ids = new Set();
  for (const raw of value.cars) {
    const car = cleanCar(raw);
    if (!car || ids.has(car.id)) return null;
    ids.add(car.id);
    cars.push(car);
  }
  if (value.activeId !== null && value.activeId !== undefined && typeof value.activeId !== 'string') return null;
  const activeId = typeof value.activeId === 'string' && ids.has(value.activeId)
    ? value.activeId
    : (cars[0]?.id ?? null);
  return { cars, activeId };
}

function cleanPlace(value) {
  if (!isObject(value)) return null;
  if (!isText(value.id, MAX_STR.placeId)) return null;
  if (!isText(value.name, MAX_STR.placeName)) return null;
  if (typeof value.kind !== 'string' || !KINDS.has(value.kind)) return null;
  if (typeof value.klass !== 'string' || value.klass.length > MAX_STR.klass) return null;
  if (!isFiniteNumber(value.lng) || Math.abs(value.lng) > 180) return null;
  if (!isFiniteNumber(value.lat) || Math.abs(value.lat) > 90) return null;
  if (value.distance !== undefined && (!isFiniteNumber(value.distance) || value.distance < 0)) return null;
  const place = {
    id: value.id,
    name: value.name,
    kind: value.kind,
    lng: value.lng,
    lat: value.lat,
    klass: value.klass,
  };
  if (value.distance !== undefined) place.distance = value.distance;
  return place;
}

/** Returns clean Home and Work, or null when the value is not a valid pair. */
export function cleanPlaces(value) {
  if (!isObject(value)) return null;
  if (value.home !== null && !cleanPlace(value.home)) return null;
  if (value.work !== null && !cleanPlace(value.work)) return null;
  return {
    home: value.home === null ? null : cleanPlace(value.home),
    work: value.work === null ? null : cleanPlace(value.work),
  };
}

/**
 * Reads a sync write body: `{ garage?, places?, rev? }`.
 * `rev`, when present, is the account copy revision the browser last saw. Returns the
 * clean sections to store, or a short reason why it was refused.
 */
export function cleanSyncPatch(body) {
  if (!isObject(body)) return { ok: false, error: 'bad body' };
  const hasGarage = Object.prototype.hasOwnProperty.call(body, 'garage');
  const hasPlaces = Object.prototype.hasOwnProperty.call(body, 'places');
  if (!hasGarage && !hasPlaces) return { ok: false, error: 'nothing to sync' };
  const out = { ok: true, hasGarage, hasPlaces, rev: undefined };
  if (Object.prototype.hasOwnProperty.call(body, 'rev')) {
    if (!Number.isInteger(body.rev) || body.rev < 0) return { ok: false, error: 'bad rev' };
    out.rev = body.rev;
  }
  if (hasGarage) {
    const garage = cleanGarage(body.garage);
    if (!garage) return { ok: false, error: 'bad garage' };
    out.garage = garage;
  }
  if (hasPlaces) {
    const places = cleanPlaces(body.places);
    if (!places) return { ok: false, error: 'bad saved places' };
    out.places = places;
  }
  return out;
}
