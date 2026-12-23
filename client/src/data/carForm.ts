import type { Vehicle } from './cars.ts';
import {
  DEFAULT_ELECTRICITY_CENTS, ELECTRICITY_PRICE_MAX, ELECTRICITY_PRICE_MIN, EV_FUEL,
  loadElectricityPriceCents, type Car,
} from './fuel.ts';

/** Fuel codes a driver can choose: the liquid fuels the car list and price feed use, plus EV. */
export const CAR_FUELS = ['U91', 'P95', 'P98', 'DSL', 'LPG', 'EV'] as const;
export const CAR_YEAR_MIN = 1900;
export const CAR_YEAR_MAX = 2100;
export const CAR_L100_MIN = 0.1;
export const CAR_L100_MAX = 200;
export const CAR_TANK_MIN = 5;
export const CAR_TANK_MAX = 400;
/** Electric car: energy use in kWh per 100 km and battery size in kWh. */
export const CAR_KWH100_MIN = 1;
export const CAR_KWH100_MAX = 100;
export const CAR_BATTERY_MIN = 5;
export const CAR_BATTERY_MAX = 400;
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
  /** Litres per 100 km, or kWh per 100 km when fuel is 'EV'. */
  l100: string;
  /** Tank size in litres, or battery size in kWh when fuel is 'EV'. */
  tank: string;
  nickname: string;
  hybrid: boolean;
  /** Plug-in hybrid: charges from a plug and also has a liquid fuel engine. */
  phev: boolean;
  /** Plug-in hybrid: electricity use on the battery, kWh per 100 km. */
  kwh100: string;
  /** Plug-in hybrid: battery size, kWh. */
  battery: string;
  /** Electricity price for charging, cents per kWh. */
  electricity: string;
};

export type CarFormResult =
  | { ok: true; car: Car; electricityCents?: number }
  | { ok: false; error: string };

/** True when the form is for a pure battery electric car. */
export function isElectricForm(values: Pick<CarFormValues, 'fuel'>): boolean {
  return values.fuel === EV_FUEL;
}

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
    phev: false,
    kwh100: '',
    battery: '',
    electricity: String(DEFAULT_ELECTRICITY_CENTS),
  };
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
    phev: car.energy === 'phev',
    kwh100: car.kwh100 !== undefined ? car.kwh100.toFixed(1) : '',
    battery: car.batteryKwh !== undefined ? car.batteryKwh.toFixed(1) : '',
    electricity: String(loadElectricityPriceCents()),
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
    phev: v.energy === 'phev',
    kwh100: v.kwh100 !== undefined ? v.kwh100.toFixed(1) : '',
    battery: v.batteryKwh !== undefined ? v.batteryKwh.toFixed(1) : '',
    electricity: String(loadElectricityPriceCents()),
  };
}

function decimal(text: string): number {
  return Number(text.trim().replace(',', '.'));
}

/**
 * Checks the form and builds the car. Catalogue cars keep the official figure in
 * `officialL100`, so a changed figure can be marked "your figure"; custom cars get
 * `custom: true` and no official figure.
 *
 * A pure electric car (fuel 'EV') keeps its energy use in kWh per 100 km in `l100` and
 * its battery size in kWh in `tankL`, so the range formula and the sync format stay the
 * same as for a fuel car. A plug-in hybrid keeps its liquid fuel figures and adds its
 * electric ones in `kwh100` and `batteryKwh`.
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
  const electric = values.fuel === EV_FUEL;
  const phev = !electric && values.phev === true;

  let l100: number;
  let tank: number;
  if (electric) {
    l100 = decimal(values.l100);
    if (!Number.isFinite(l100) || l100 < CAR_KWH100_MIN || l100 > CAR_KWH100_MAX) {
      return { ok: false, error: `Enter the energy use in kWh/100 km, from ${CAR_KWH100_MIN} to ${CAR_KWH100_MAX}.` };
    }
    tank = decimal(values.tank);
    if (!Number.isFinite(tank) || tank < CAR_BATTERY_MIN || tank > CAR_BATTERY_MAX) {
      return { ok: false, error: `Enter the battery size in kWh, from ${CAR_BATTERY_MIN} to ${CAR_BATTERY_MAX}.` };
    }
  } else {
    l100 = decimal(values.l100);
    if (!Number.isFinite(l100) || l100 < CAR_L100_MIN || l100 > CAR_L100_MAX) {
      return { ok: false, error: `Enter the fuel consumption in L/100 km, from ${CAR_L100_MIN} to ${CAR_L100_MAX}.` };
    }
    tank = decimal(values.tank);
    if (!Number.isFinite(tank) || tank < CAR_TANK_MIN || tank > CAR_TANK_MAX) {
      return { ok: false, error: `Enter the tank size in litres, from ${CAR_TANK_MIN} to ${CAR_TANK_MAX}.` };
    }
  }

  let kwh100: number | undefined;
  let batteryKwh: number | undefined;
  if (phev) {
    kwh100 = decimal(values.kwh100 ?? '');
    if (!Number.isFinite(kwh100) || kwh100 < CAR_KWH100_MIN || kwh100 > CAR_KWH100_MAX) {
      return { ok: false, error: `Enter the plug-in's electricity use in kWh/100 km, from ${CAR_KWH100_MIN} to ${CAR_KWH100_MAX}.` };
    }
    batteryKwh = decimal(values.battery ?? '');
    if (!Number.isFinite(batteryKwh) || batteryKwh < CAR_BATTERY_MIN || batteryKwh > CAR_BATTERY_MAX) {
      return { ok: false, error: `Enter the plug-in's battery size in kWh, from ${CAR_BATTERY_MIN} to ${CAR_BATTERY_MAX}.` };
    }
  }

  let electricityCents: number | undefined;
  if (electric || phev) {
    electricityCents = decimal(values.electricity ?? '');
    if (!Number.isFinite(electricityCents) || electricityCents < ELECTRICITY_PRICE_MIN || electricityCents > ELECTRICITY_PRICE_MAX) {
      return { ok: false, error: `Enter the electricity price in cents per kWh, from ${ELECTRICITY_PRICE_MIN} to ${ELECTRICITY_PRICE_MAX}.` };
    }
  }

  const nickname = values.nickname.trim();
  if (nickname.length > CAR_NICKNAME_MAX) {
    return { ok: false, error: `Keep the name to ${CAR_NICKNAME_MAX} characters or fewer.` };
  }

  const car: Car = {
    id: ctx.id,
    year,
    make,
    model,
    variant,
    fuel: values.fuel,
    l100: Math.round(l100 * 10) / 10,
    hybrid: electric ? false : phev ? true : values.hybrid,
    tankL: Math.round(tank * 10) / 10,
  };
  if (electric) car.energy = 'electric';
  if (phev) {
    car.energy = 'phev';
    car.kwh100 = Math.round(kwh100! * 10) / 10;
    car.batteryKwh = Math.round(batteryKwh! * 10) / 10;
  }
  if (ctx.custom) car.custom = true;
  else if (electric || phev) {
    // For an electric catalogue car the official figure is kWh/100 km, kept in the same slot.
    if (ctx.officialL100 !== undefined) car.officialL100 = Math.round(ctx.officialL100 * 10) / 10;
  } else if (ctx.officialL100 !== undefined) car.officialL100 = Math.round(ctx.officialL100 * 10) / 10;
  if (nickname) car.nickname = nickname;
  return electricityCents !== undefined
    ? { ok: true, car, electricityCents: Math.round(electricityCents * 10) / 10 }
    : { ok: true, car };
}
