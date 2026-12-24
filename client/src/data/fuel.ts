import { projectOntoRoute, type RouteResult } from './network.ts';

export type Car = {
  id: string;
  year: number;
  make: string;
  model: string;
  variant: string;
  /** Fuel code the station prices use: U91, P95, P98, DSL, LPG, E10 or E85. */
  fuel: string;
  /** Official combined consumption in litres per 100 km. */
  l100: number;
  hybrid: boolean;
  /** Litres in a full tank, entered by the driver. */
  tankL: number;
  nickname?: string;
  /** True when the driver added this car themselves; it is not from the official list. */
  custom?: boolean;
  /** Official combined figure for a catalogue car, kept so an edited figure can be marked "your figure". */
  officialL100?: number;
};

export type Station = {
  id: string;
  name: string;
  brand: string;
  address: string;
  lat: number;
  lng: number;
  /** Cents per litre by fuel code. Missing code or missing station = no published price. */
  prices: Record<string, number>;
};

export type FuelFile = {
  source: string;
  licence: string;
  attribution: string;
  snapshot: string;
  fetched: string;
  prices_updated: string;
  delay_note: string;
  fuelTypes: Record<string, string>;
  stations: Station[];
};

export type StationOnRoute = {
  station: Station;
  price: number;
  offRouteM: number;
  alongM: number;
};

export type FuelStop = StationOnRoute & {
  arriveFuelL: number;
  fillL: number;
  costAud: number;
};

export type FuelPlan = {
  fuelCode: string;
  fuelLabel: string;
  rangeM: number;
  tankL: number;
  tripFuelL: number;
  needsStop: boolean;
  stops: FuelStop[];
  /** Why a stop is needed but none could be planned; null when the plan worked. */
  failure: string | null;
  /** Cheapest station for this fuel near the route, used for the cost estimate. */
  cheapest: StationOnRoute | null;
  /** What the trip's fuel would cost at the cheapest station's price, when known. */
  tripCostAud: number | null;
  /** How many stations near the route publish a price for this fuel. */
  stationCount: number;
};

export const FUEL_NAMES: Record<string, string> = {
  U91: 'Unleaded 91',
  P95: 'Premium 95',
  P98: 'Premium 98',
  DSL: 'Diesel',
  PDSL: 'Premium diesel',
  E10: 'E10',
  E85: 'E85',
  LPG: 'LPG',
};

export function fuelLabel(code: string, fuelTypes?: Record<string, string> | null): string {
  return fuelTypes?.[code] ?? FUEL_NAMES[code] ?? code;
}

export function carTitle(car: Car): string {
  const model = `${car.year} ${car.make} ${car.model}${car.variant ? ` ${car.variant}` : ''}`;
  return car.nickname ? `${car.nickname} (${model})` : model;
}

/** Last model year whose figure comes from the older Fuel Consumption Guide test. */
export const OLDER_TEST_LAST_YEAR = 2003;

/** True when a car's fuel figure comes from the older (pre-2004) test, not ADR 81/02. */
export function isOlderTest(year: number): boolean {
  return year <= OLDER_TEST_LAST_YEAR;
}

/** True when the fuel figure shown belongs to the driver, not to an official guide. */
export function l100IsUser(car: Pick<Car, 'custom' | 'officialL100' | 'l100'>): boolean {
  if (car.custom) return true;
  return car.officialL100 !== undefined && Math.abs(car.l100 - car.officialL100) >= 0.05;
}

/**
 * Note shown after a car's "L/100 km" figure: " (your figure)" for a car the driver added
 * or a figure the driver changed, " (older test)" for a 1990-2003 official figure, else "".
 */
export function carFigureNote(car: Pick<Car, 'year' | 'custom' | 'officialL100' | 'l100'>): string {
  if (l100IsUser(car)) return ' (your figure)';
  return isOlderTest(car.year) ? ' (older test)' : '';
}

/** Distance on a full tank: tank litres / (litres per 100 km) * 100. */
export function fullTankRangeM(car: Car): number {
  if (!(car.tankL > 0) || !(car.l100 > 0)) return 0;
  return (car.tankL / car.l100) * 100 * 1000;
}

export function litresFor(distanceM: number, l100: number): number {
  return (distanceM / 1000) * (l100 / 100);
}

/** Stations within `maxOffRouteM` of the route that publish a price for `fuelCode`. */
export function stationsOnRoute(
  route: Pick<RouteResult, 'coordinates'>,
  stations: Station[],
  fuelCode: string,
  maxOffRouteM = 2000,
): StationOnRoute[] {
  const coords = route.coordinates;
  if (coords.length === 0) return [];
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const c of coords) {
    if (c[0] < minLng) minLng = c[0];
    if (c[0] > maxLng) maxLng = c[0];
    if (c[1] < minLat) minLat = c[1];
    if (c[1] > maxLat) maxLat = c[1];
  }
  // 2 km plus slack, in rough degrees.
  const pad = 0.03;
  const out: StationOnRoute[] = [];
  for (const station of stations) {
    if (station.lng < minLng - pad || station.lng > maxLng + pad) continue;
    if (station.lat < minLat - pad || station.lat > maxLat + pad) continue;
    const price = station.prices?.[fuelCode];
    if (typeof price !== 'number' || !(price > 0)) continue;
    const projection = projectOntoRoute(coords, [station.lng, station.lat]);
    if (!projection || projection.offRouteM > maxOffRouteM) continue;
    out.push({ station, price, offRouteM: projection.offRouteM, alongM: projection.alongM });
  }
  out.sort((a, b) => a.alongM - b.alongM || a.price - b.price);
  return out;
}

/** A top-up smaller than this barely adds range; such a stop is skipped. */
const MIN_FILL_L = 0.5;

/**
 * Works out whether a full tank covers the drive, and if not, where to refuel.
 *
 * The car starts full. A stop is only chosen from stations on the route that
 * publish a price for the fuel the car takes and that can be reached on the fuel
 * left. Among those it prefers the cheapest station from which a full tank
 * reaches the destination, so it does not top up a few litres early in the drive
 * when one later station does the job; when none can finish, it fills to full at
 * the cheapest reachable station that can take at least half a litre and repeats
 * (so a station just past the last fill does not become a "Put in 0.0 L" stop). It
 * buys just enough when that is less than a full tank. Nothing here uses a price
 * that is not in the feed: a station without a published price is never picked.
 */
export function planFuel(
  route: RouteResult,
  car: Car,
  stations: Station[],
  fuelTypes?: Record<string, string> | null,
  maxOffRouteM = 2000,
): FuelPlan {
  const label = fuelLabel(car.fuel, fuelTypes);
  const rangeM = fullTankRangeM(car);
  const tripFuelL = litresFor(route.distanceM, car.l100);
  const needed = tripFuelL > car.tankL + 1e-9;

  const candidates = stationsOnRoute(route, stations, car.fuel, maxOffRouteM);
  const cheapest =
    candidates.length > 0
      ? candidates.reduce((best, c) => (c.price < best.price || (c.price === best.price && c.alongM < best.alongM) ? c : best))
      : null;
  const tripCostAud = cheapest ? (tripFuelL * cheapest.price) / 100 : null;

  const base = {
    fuelCode: car.fuel,
    fuelLabel: label,
    rangeM,
    tankL: car.tankL,
    tripFuelL,
    cheapest,
    tripCostAud,
    stationCount: candidates.length,
  };

  if (!needed) {
    return { ...base, needsStop: false, stops: [], failure: null };
  }
  if (!(rangeM > 0)) {
    return { ...base, needsStop: true, stops: [], failure: 'This car has no usable range on a full tank.' };
  }
  if (candidates.length === 0) {
    return {
      ...base,
      needsStop: true,
      stops: [],
      failure: `No station with a published ${label} price is near this route, so Koro Maps cannot plan a fuel stop.`,
    };
  }

  const perMetre = car.l100 / 100 / 1000;
  const stops: FuelStop[] = [];
  let positionM = 0;
  let fuelL = car.tankL;
  let failure: string | null = null;

  // Every stop moves forward to a different station, so the candidate count is a
  // safe upper bound. The check after the loop catches any plan that ran out of
  // stops before reaching the destination.
  const maxStops = candidates.length + 1;
  for (let guard = 0; guard < maxStops; guard++) {
    const remainingM = route.distanceM - positionM;
    if (fuelL >= remainingM * perMetre - 1e-9) break;

    const reachM = positionM + fuelL / perMetre;
    const reachable = candidates.filter((c) => c.alongM > positionM + 100 && c.alongM <= reachM - 50);
    if (reachable.length === 0) {
      // The failed plan shows no stops, so the reason never names a station from it.
      failure =
        `No station selling ${label} with a published price is within reach of the fuel left ` +
        `(about ${Math.max(0, Math.round((reachM - positionM) / 1000))} km), so Koro Maps cannot plan fuel stops for this drive.`;
      break;
    }
    const finishers = reachable.filter((c) => (route.distanceM - c.alongM) * perMetre <= car.tankL + 1e-9);
    // A station just past the last fill can take only a few drops; driving on to the
    // next station costs the same and avoids a "Put in 0.0 L" stop.
    const roomAt = (c: StationOnRoute) => car.tankL - Math.max(0, fuelL - (c.alongM - positionM) * perMetre);
    const useful = reachable.filter((c) => roomAt(c) >= MIN_FILL_L);
    const pool = finishers.length > 0 ? finishers : useful.length > 0 ? useful : reachable;
    pool.sort((a, b) => a.price - b.price || b.alongM - a.alongM);
    const chosen = pool[0];
    const arriveFuelL = Math.max(0, fuelL - (chosen.alongM - positionM) * perMetre);
    const needToFinishL = (route.distanceM - chosen.alongM) * perMetre;
    const capacityL = Math.max(0, car.tankL - arriveFuelL);
    const fillL = Math.min(capacityL, Math.max(0, needToFinishL));
    stops.push({
      ...chosen,
      arriveFuelL,
      fillL,
      costAud: (fillL * chosen.price) / 100,
    });
    positionM = chosen.alongM;
    fuelL = arriveFuelL + fillL;
  }

  if (!failure && fuelL < (route.distanceM - positionM) * perMetre - 1e-9) {
    failure = `No reachable station could cover the remaining distance on ${label}, so Koro Maps cannot plan fuel stops for this drive.`;
  }
  if (!failure && stops.length === 0) {
    failure = `No stop could cover the remaining distance on ${label}.`;
  }
  return { ...base, needsStop: true, stops: failure ? [] : stops, failure };
}

/**
 * Which fuel key the "One tank is not enough" popup has been shown for, and whether
 * to open it now. The key is null for a moment while an account check hides the car
 * on reconnect; keeping the remembered key stops an accepted or dismissed popup from
 * coming back for the same drive. A new drive, activity, back-road choice, stop list
 * or car resets the remembered key at its source.
 */
export function fuelAlertToOpen(
  alertedKey: string | null,
  alertKey: string | null,
): { alertedKey: string | null; open: boolean } {
  if (!alertKey) return { alertedKey, open: false };
  if (alertedKey === alertKey) return { alertedKey, open: false };
  return { alertedKey: alertKey, open: true };
}
