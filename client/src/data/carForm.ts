import type { Vehicle } from './cars.ts';
import { FUEL_BRANDS, LOAD_OPTIONS, type Car, type LoadKey } from './fuel.ts';

/** Fuel codes a driver can choose: the liquid fuels the car list and price feed use. */
export const CAR_FUELS = ['U91', 'P95', 'P98', 'DSL', 'LPG'] as const;
export const CAR_YEAR_MIN = 1900;
export const CAR_YEAR_MAX = 2100;
export const CAR_L100_MIN = 0.1;
export const CAR_L100_MAX = 200;
export const CAR_TANK_MIN = 5;
export const CAR_TANK_MAX = 400;
export const CAR_MAKE_MAX = 80;
export const CAR_MODEL_MAX = 80;
export const CAR_VARIANT_MAX = 120;
export const CAR_NICKNAME_MAX = 24;

export type CarFormValues = {
  year: string;
  make: string;
  model: string;
  variant: string;
  fuel: string;
  l100: string;
  tank: string;
  nickname: string;
  hybrid: boolean;
  /** Lowest petrol grade: '91' any unleaded, '95', or '98' only. */
  minOctane: string;
  /** Diesel only: premium diesel (PDSL) required. */
  premiumDiesel: boolean;
  /** Allowed fuel brands; empty means any brand. */
  brands: string[];
  /** Load or towing choice: 'none' or a LoadKey. */
  load: string;
};

export const PETROL_MIN_OCTANES = ['91', '95', '98'] as const;

export type CarFormResult = { ok: true; car: Car } | { ok: false; error: string };

/** An empty form. `model` can start from a search that found no car. */
export function blankCarForm(model = ''): CarFormValues {
  return {
    year: '',
    make: '',
    model: model.slice(0, CAR_MODEL_MAX),
    variant: '',
    fuel: 'U91',
    l100: '',
    tank: '',
    nickname: '',
    hybrid: false,
    minOctane: '91',
    premiumDiesel: false,
    brands: [],
    load: 'none',
  };
}

/** The lowest petrol grade a car from the official list needs by its fuel. */
function fuelOctane(fuel: string): string {
  if (fuel === 'P98') return '98';
  if (fuel === 'P95') return '95';
  return '91';
}

/** The form filled from a car already in the garage. */
export function carFormFromCar(car: Car): CarFormValues {
  return {
    year: String(car.year),
    make: car.make,
    model: car.model,
    variant: car.variant,
    fuel: car.fuel,
    l100: car.l100.toFixed(1),
    tank: car.tankL.toFixed(1),
    nickname: car.nickname ?? '',
    hybrid: car.hybrid,
    minOctane: String(car.minOctane ?? fuelOctane(car.fuel)),
    premiumDiesel: car.premiumDiesel === true || car.fuel === 'PDSL',
    brands: [...(car.brands ?? [])],
    load: car.load ?? 'none',
  };
}

/** The form filled from an official list car before it is added (tank is left for the driver). */
export function carFormFromVehicle(v: Vehicle): CarFormValues {
  return {
    year: String(v.year),
    make: v.make,
    model: v.model,
    variant: v.variant,
    fuel: v.fuel,
    l100: v.l100.toFixed(1),
    tank: '',
    nickname: '',
    hybrid: v.hybrid,
    minOctane: fuelOctane(v.fuel),
    premiumDiesel: v.fuel === 'PDSL',
    brands: [],
    load: 'none',
  };
}

function decimal(text: string): number {
  return Number(text.trim().replace(',', '.'));
}

/**
 * Checks the form and builds the car. Catalogue cars keep the official figure in
 * `officialL100`, so a changed figure can be marked "your figure"; custom cars get
 * `custom: true` and no official figure.
 */
export function buildCar(
  values: CarFormValues,
  ctx: { id: string; custom: boolean; officialL100?: number },
): CarFormResult {
  const yearText = values.year.trim();
  const year = Number(yearText);
  if (!/^\d{4}$/.test(yearText) || year < CAR_YEAR_MIN || year > CAR_YEAR_MAX) {
    return { ok: false, error: `Enter a model year from ${CAR_YEAR_MIN} to ${CAR_YEAR_MAX}.` };
  }
  const make = values.make.trim();
  if (!make) return { ok: false, error: 'Enter the make of the car.' };
  if (make.length > CAR_MAKE_MAX) {
    return { ok: false, error: `Keep the make to ${CAR_MAKE_MAX} characters or fewer.` };
  }
  const model = values.model.trim();
  if (!model) return { ok: false, error: 'Enter the model of the car.' };
  if (model.length > CAR_MODEL_MAX) {
    return { ok: false, error: `Keep the model to ${CAR_MODEL_MAX} characters or fewer.` };
  }
  const variant = values.variant.trim();
  if (variant.length > CAR_VARIANT_MAX) {
    return { ok: false, error: `Keep the variant to ${CAR_VARIANT_MAX} characters or fewer.` };
  }
  if (!(CAR_FUELS as readonly string[]).includes(values.fuel)) {
    return { ok: false, error: 'Choose the fuel type.' };
  }
  const l100 = decimal(values.l100);
  if (!Number.isFinite(l100) || l100 < CAR_L100_MIN || l100 > CAR_L100_MAX) {
    return { ok: false, error: `Enter the fuel consumption in L/100 km, from ${CAR_L100_MIN} to ${CAR_L100_MAX}.` };
  }
  const tank = decimal(values.tank);
  if (!Number.isFinite(tank) || tank < CAR_TANK_MIN || tank > CAR_TANK_MAX) {
    return { ok: false, error: `Enter the tank size in litres, from ${CAR_TANK_MIN} to ${CAR_TANK_MAX}.` };
  }
  const nickname = values.nickname.trim();
  if (nickname.length > CAR_NICKNAME_MAX) {
    return { ok: false, error: `Keep the name to ${CAR_NICKNAME_MAX} characters or fewer.` };
  }

  const minOctaneText = values.minOctane || '91';
  if (!(PETROL_MIN_OCTANES as readonly string[]).includes(minOctaneText)) {
    return { ok: false, error: 'Choose the lowest petrol grade the car can use.' };
  }
  const minOctane = Number(minOctaneText) as 91 | 95 | 98;
  const loadKey = values.load || 'none';
  if (!LOAD_OPTIONS.some((o) => o.key === loadKey)) {
    return { ok: false, error: 'Choose the load or towing for this car.' };
  }
  const knownBrands = new Set<string>(FUEL_BRANDS);
  const brands = [...new Set((values.brands ?? []).filter((b) => knownBrands.has(b)))];

  const car: Car = {
    id: ctx.id,
    year,
    make,
    model,
    variant,
    fuel: values.fuel,
    l100: Math.round(l100 * 10) / 10,
    hybrid: values.hybrid,
    tankL: Math.round(tank * 10) / 10,
  };
  const petrol = !['DSL', 'PDSL', 'LPG', 'E85'].includes(values.fuel);
  if (petrol && minOctane > 91) car.minOctane = minOctane;
  if (values.fuel === 'DSL' && values.premiumDiesel) car.premiumDiesel = true;
  if (brands.length > 0) car.brands = brands;
  if (loadKey !== 'none') car.load = loadKey as LoadKey;
  if (ctx.custom) car.custom = true;
  else if (ctx.officialL100 !== undefined) car.officialL100 = Math.round(ctx.officialL100 * 10) / 10;
  if (nickname) car.nickname = nickname;
  return { ok: true, car };
}
