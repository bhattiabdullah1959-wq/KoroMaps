import type { Car } from './fuel';

export const GARAGE_KEY = 'michi.garage.v1';
/** Must match MAX_SYNC_CARS in relay/sync.mjs: the relay refuses larger garages. */
export const MAX_GARAGE_CARS = 50;

export type Garage = {
  cars: Car[];
  activeId: string | null;
};

export function garageIsFull(garage: Garage): boolean {
  return garage.cars.length >= MAX_GARAGE_CARS;
}

/** True when a legacy or merged garage is over the limit the relay accepts. */
export function garageOverLimit(garage: Garage): boolean {
  return garage.cars.length > MAX_GARAGE_CARS;
}

/** Reads a stored garage strictly; returns null when any part is malformed. */
export function parseGarage(value: unknown): Garage | null {
  if (!value || typeof value !== 'object') return null;
  const parsed = value as { cars?: unknown; activeId?: unknown };
  if (!Array.isArray(parsed.cars) || !parsed.cars.every(isCar)) return null;
  const cars = parsed.cars as Car[];
  const activeId = cars.some((c) => c.id === parsed.activeId) ? (parsed.activeId as string) : (cars[0]?.id ?? null);
  return { cars, activeId };
}

function isCar(value: unknown): value is Car {
  if (!value || typeof value !== 'object') return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    typeof c.year === 'number' &&
    typeof c.make === 'string' &&
    typeof c.model === 'string' &&
    typeof c.variant === 'string' &&
    typeof c.fuel === 'string' &&
    typeof c.l100 === 'number' &&
    c.l100 > 0 &&
    typeof c.tankL === 'number' &&
    c.tankL > 0 &&
    typeof c.hybrid === 'boolean' &&
    (c.nickname === undefined || typeof c.nickname === 'string') &&
    (c.custom === undefined || typeof c.custom === 'boolean') &&
    (c.officialL100 === undefined ||
      (typeof c.officialL100 === 'number' && Number.isFinite(c.officialL100) && c.officialL100 > 0 && c.officialL100 <= 200)) &&
    (c.energy === undefined || c.energy === 'electric' || c.energy === 'phev') &&
    (c.kwh100 === undefined || (typeof c.kwh100 === 'number' && Number.isFinite(c.kwh100) && c.kwh100 > 0 && c.kwh100 <= 200)) &&
    (c.batteryKwh === undefined ||
      (typeof c.batteryKwh === 'number' && Number.isFinite(c.batteryKwh) && c.batteryKwh > 0 && c.batteryKwh <= 2000)) &&
    (c.electricRangeKm === undefined ||
      (typeof c.electricRangeKm === 'number' && Number.isFinite(c.electricRangeKm) && c.electricRangeKm > 0 && c.electricRangeKm <= 2000))
  );
}

/** The garage lives in this browser only. Nothing about a car leaves the device. */
export function loadGarage(): Garage {
  try {
    const raw = localStorage.getItem(GARAGE_KEY);
    if (!raw) return { cars: [], activeId: null };
    const parsed = JSON.parse(raw) as { cars?: unknown; activeId?: unknown };
    const cars = Array.isArray(parsed.cars) ? parsed.cars.filter(isCar) : [];
    const activeId = cars.some((c) => c.id === parsed.activeId) ? (parsed.activeId as string) : (cars[0]?.id ?? null);
    return { cars, activeId };
  } catch {
    return { cars: [], activeId: null };
  }
}

export function saveGarage(garage: Garage) {
  try {
    localStorage.setItem(GARAGE_KEY, JSON.stringify(garage));
  } catch {
    // Private browsing or a full quota: the garage still works for this visit.
  }
}
