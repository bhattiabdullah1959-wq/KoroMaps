import { isOpenAt } from './hours.ts';
import { projectOntoRoute, type RouteResult } from './network.ts';

/** Extra load or towing that raises fuel use above the car's own figure. */
export type LoadKey = 'roof' | 'loaded' | 'camper' | 'caravan';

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
  /** Lowest petrol octane the car can use: 91 (any unleaded), 95, or 98. Absent means standard (91). */
  minOctane?: 91 | 95 | 98;
  /** Diesel cars only: true means it must run on premium diesel (PDSL). */
  premiumDiesel?: boolean;
  /** Fuel brands the driver will use; empty or absent means any brand. */
  brands?: string[];
  /** Roof load, heavy load or towing: raises fuel use by a set percentage. */
  load?: LoadKey;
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
  /** Cheapest price among the fuel codes the car accepts at this station. */
  price: number;
  /** The fuel code whose price was used. */
  fuelCode: string;
  offRouteM: number;
  alongM: number;
  /** Open when the drive arrives: true, false, or null when the hours are not known. */
  open: boolean | null;
  /** Planned arrival time in ms, when a departure time was given; else null. */
  arriveMs: number | null;
};

export type FuelStop = StationOnRoute & {
  arriveFuelL: number;
  fillL: number;
  costAud: number;
};

/** A stretch of the drive with no station that sells a matching fuel and has a published price. */
export type FuelGap = {
  fromM: number;
  toM: number;
  lengthM: number;
  /** "the start", a station name, or "the finish". */
  from: string;
  to: string;
};

/** The point where a full tank runs down to the reserve before the next matching station. */
export type FuelNoReturn = {
  /** Distance along the drive where the reserve is reached, when the tank was full at the gap start. */
  atM: number;
  /** Length of the stretch that crosses the gap. */
  gapM: number;
  /** Distance along the drive of the next matching station (or the finish). */
  nextAtM: number;
  nextName: string;
};

export type FuelPlan = {
  fuelCode: string;
  /** What the plan looks for at a station: the fuel name, or the grades the car accepts. */
  fuelLabel: string;
  /** The station fuel codes the car can use, cheapest grade first. */
  fuelCodes: string[];
  rangeM: number;
  /** Litres kept as a fuel reserve (15% of the tank). */
  reserveL: number;
  /** Distance on a full tank before the reserve is reached. */
  safeRangeM: number;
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
  /** How many stations near the route publish a price for a fuel the car accepts. */
  stationCount: number;
  /** Stations left out of the stops because their opening hours say closed at arrival. */
  closed: StationOnRoute[];
  /** Matching stations with no opening hours tagged that the drive reaches between 22:00 and 06:00 device local time. */
  lateUntagged: StationOnRoute[];
  /** Fuel left on arrival in the planned case; null when no plan could be made. */
  arriveFuelL: number | null;
  /** True when the planned arrival fuel is below the reserve. */
  belowReserve: boolean;
  /** Stretches longer than the safe range with no matching station. */
  gaps: FuelGap[];
  /** The first long gap as a point of no return; null when no gap is longer than the safe range. */
  noReturn: FuelNoReturn | null;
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

/** Start hour of the late-night window, in device local time: 22:00. */
export const LATE_NIGHT_START_HOUR = 22;
/** End hour of the late-night window, in device local time: 06:00 (not included). */
export const LATE_NIGHT_END_HOUR = 6;

/**
 * True when a planned arrival is between 22:00 and 06:00 on the device's local clock.
 * Midnight wraps: 23:00 and 05:30 are late night; 06:00 is not.
 */
export function isLateNightArrival(arriveMs: number | null | undefined): boolean {
  if (arriveMs == null || !Number.isFinite(arriveMs)) return false;
  const hour = new Date(arriveMs).getHours();
  return hour >= LATE_NIGHT_START_HOUR || hour < LATE_NIGHT_END_HOUR;
}

/** Share of the tank kept as a reserve when warning about arrival fuel and long gaps. */
export const RESERVE_FRACTION = 0.15;

/** Load and towing choices in the garage, with the extra fuel use each adds. */
export const LOAD_OPTIONS: { key: 'none' | LoadKey; label: string; pct: number }[] = [
  { key: 'none', label: 'No load or towing', pct: 0 },
  { key: 'roof', label: 'Roof racks or roof load (+10%)', pct: 10 },
  { key: 'loaded', label: 'Loaded 4WD or full load (+20%)', pct: 20 },
  { key: 'camper', label: 'Camper trailer (+25%)', pct: 25 },
  { key: 'caravan', label: 'Caravan or heavy trailer (+35%)', pct: 35 },
];

/** Major fuel brands in the price feed that a driver can pick as the only allowed brands. */
export const FUEL_BRANDS = [
  'BP', '7-Eleven', 'Ampol', 'Reddy Express', 'EG Ampol', 'United', 'Shell', 'Liberty',
  'Metro Petroleum', 'Caltex', 'Independent', 'ASTRON', 'Riordan Fuels', 'Apco Service Stations',
  'Mobil', 'Endeavour Energy Fuels', 'U-Go', 'BP Bowser Bean',
] as const;

/** Extra fuel use in percent for the car's load or towing choice (0 when none). */
export function loadPct(car: Pick<Car, 'load'>): number {
  return LOAD_OPTIONS.find((o) => o.key === (car.load ?? 'none'))?.pct ?? 0;
}

/** The car's fuel figure with its load or towing multiplier applied, in L/100 km. */
export function effectiveL100(car: Pick<Car, 'l100' | 'load'>): number {
  return car.l100 * (1 + loadPct(car) / 100);
}

/** "camper trailer" or "" — the load word used after "with". */
export function loadLabel(car: Pick<Car, 'load'>): string {
  switch (car.load) {
    case 'roof': return 'roof load';
    case 'loaded': return 'a full load';
    case 'camper': return 'camper trailer';
    case 'caravan': return 'caravan';
    default: return '';
  }
}

export function fuelLabel(code: string, fuelTypes?: Record<string, string> | null): string {
  return fuelTypes?.[code] ?? FUEL_NAMES[code] ?? code;
}

/**
 * The station fuel codes the car can use, cheapest grade first. A petrol car takes its
 * own grade and any higher grade; `minOctane` raises the floor (95 or 98 only). A diesel
 * car takes diesel and premium diesel, or premium diesel only with `premiumDiesel`.
 */
export function acceptedFuelCodes(car: Pick<Car, 'fuel' | 'minOctane' | 'premiumDiesel'>): string[] {
  const fuel = car.fuel;
  if (fuel === 'DSL') return car.premiumDiesel ? ['PDSL'] : ['DSL', 'PDSL'];
  if (fuel === 'PDSL') return ['PDSL'];
  if (fuel === 'LPG') return ['LPG'];
  if (fuel === 'E85') return ['E85'];
  const own = fuel === 'P98' ? 98 : fuel === 'P95' ? 95 : 91;
  const min = Math.max(own, car.minOctane ?? 91);
  return (['U91', 'E10', 'P95', 'P98'] as const).filter((code) => {
    const octane = code === 'P98' ? 98 : code === 'P95' ? 95 : 91;
    return octane >= min;
  });
}

/** Plain words for the fuel a car needs, used in fuel stops, warnings and failures. */
export function fuelRequirement(car: Pick<Car, 'fuel' | 'minOctane' | 'premiumDiesel'>, fuelTypes?: Record<string, string> | null): string {
  const codes = acceptedFuelCodes(car);
  if (codes.length === 1) return fuelLabel(codes[0], fuelTypes);
  if (car.fuel === 'DSL') return 'diesel or premium diesel';
  if (codes.includes('U91')) return 'unleaded petrol (91, E10, 95 or 98)';
  if (codes.includes('P95')) return '95 or 98 petrol';
  return codes.map((code) => fuelLabel(code, fuelTypes)).join(' or ');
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

/** Distance on a full tank: tank litres / (litres per 100 km) * 100, with any load applied. */
export function fullTankRangeM(car: Car): number {
  if (!(car.tankL > 0) || !(car.l100 > 0)) return 0;
  return (car.tankL / effectiveL100(car)) * 100 * 1000;
}

export function litresFor(distanceM: number, l100: number): number {
  return (distanceM / 1000) * (l100 / 100);
}

/**
 * Stations within `maxOffRouteM` of the route that publish a price for a fuel code the
 * car accepts (one code, or a list — the cheapest accepted code at that station is used).
 * When `brands` is a non-empty list, only stations of those brands are returned.
 */
export function stationsOnRoute(
  route: Pick<RouteResult, 'coordinates'>,
  stations: Station[],
  fuelCode: string | string[],
  maxOffRouteM = 2000,
  brands?: string[] | null,
): StationOnRoute[] {
  const codes = Array.isArray(fuelCode) ? fuelCode : [fuelCode];
  const brandSet = brands && brands.length > 0 ? new Set(brands.map((b) => b.toLowerCase())) : null;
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
    if (brandSet && !brandSet.has(String(station.brand ?? '').toLowerCase())) continue;
    if (station.lng < minLng - pad || station.lng > maxLng + pad) continue;
    if (station.lat < minLat - pad || station.lat > maxLat + pad) continue;
    let price = Infinity;
    let code = '';
    for (const c of codes) {
      const p = station.prices?.[c];
      if (typeof p === 'number' && p > 0 && p < price) {
        price = p;
        code = c;
      }
    }
    if (!code) continue;
    const projection = projectOntoRoute(coords, [station.lng, station.lat]);
    if (!projection || projection.offRouteM > maxOffRouteM) continue;
    out.push({ station, price, fuelCode: code, offRouteM: projection.offRouteM, alongM: projection.alongM });
  }
  out.sort((a, b) => a.alongM - b.alongM || a.price - b.price);
  return out;
}

/** A top-up smaller than this barely adds range; such a stop is skipped. */
const MIN_FILL_L = 0.5;

/** Word for one end of a gap: "the start", "the finish" or the station name. */
function pointName(name: string): string {
  return name;
}

/**
 * Works out whether a full tank covers the drive, and if not, where to refuel.
 *
 * The car starts full and uses its fuel figure with any load or towing multiplier.
 * A stop is only chosen from stations on the route that publish a price for a fuel
 * the car accepts, are of an allowed brand, and can be reached on the fuel left. It
 * keeps a 15% reserve (`RESERVE_FRACTION`): a station "finishes" when a fill there
 * reaches the destination with the reserve left. Among finishing stations it prefers
 * the cheapest. When none finishes, it waits until the fuel left is down to the
 * reserve, fills to full at the cheapest station that far along, and repeats; if no
 * station is that far along it fills at the furthest reachable one. A stop for a few
 * litres at every cheap station near the start of the reach is avoided this way.
 * Nothing here uses a price that is not in the feed: a station without a published
 * price is never picked.
 *
 * It also looks at the whole route for gaps between stations that sell a matching
 * fuel: a stretch longer than the safe range (a full tank down to the reserve) is a
 * gap, and the end of the safe range at the start of the first gap is the point of
 * no return. Arrival fuel below the reserve sets `belowReserve`.
 *
 * When `hours` is given (departure time and the opening hours of each station from
 * OpenStreetMap), a station whose hours say it is closed at the planned arrival time
 * is not used: it is kept out of the gaps, the cheapest price and the stops, and
 * listed in `closed`. Stations with no readable hours count as open. Matching stations
 * with no tagged hours that the drive reaches between 22:00 and 06:00 device local
 * time are listed in `lateUntagged`, so the screen can warn about late-night surprises.
 *
 * `noPriceList` is set when Koro Maps has no fuel price list for the region the drive is
 * in (the published prices cover Victoria only). The station list is then left out: the
 * plan still gives the range, the fuel the drive uses and the arrival fuel, never names a
 * station, and when one tank is not enough the failure is that note, not a claim that no
 * station is near the route.
 */
export function planFuel(
  route: RouteResult,
  car: Car,
  stations: Station[],
  fuelTypes?: Record<string, string> | null,
  maxOffRouteM = 2000,
  hours?: { departMs: number; stationHours: Map<string, string> } | null,
  noPriceList: string | null = null,
): FuelPlan {
  const label = fuelRequirement(car, fuelTypes);
  const fuelCodes = acceptedFuelCodes(car);
  const useL100 = effectiveL100(car);
  const rangeM = fullTankRangeM(car);
  const reserveL = Math.round(car.tankL * RESERVE_FRACTION * 100) / 100;
  const tripFuelL = litresFor(route.distanceM, useL100);
  const needed = tripFuelL > car.tankL + 1e-9;
  const perMetre = car.l100 > 0 ? useL100 / 100 / 1000 : 0;
  const safeRangeM = perMetre > 0 ? Math.max(0, (car.tankL - reserveL) / perMetre) : 0;

  const arriveMsAt = (alongM: number): number => {
    if (!hours) return 0;
    const frac = route.distanceM > 0 ? Math.min(1, Math.max(0, alongM / route.distanceM)) : 0;
    return hours.departMs + route.durationS * 1000 * frac;
  };
  const judged: StationOnRoute[] = stationsOnRoute(route, noPriceList === null ? stations : [], fuelCodes, maxOffRouteM, car.brands).map((c) => {
    const arriveMs = hours ? arriveMsAt(c.alongM) : null;
    const oh = hours?.stationHours.get(c.station.id);
    const open = hours && oh ? isOpenAt(oh, new Date(arriveMs as number), c.station) : null;
    return { ...c, open, arriveMs };
  });
  const closed = judged.filter((c) => c.open === false).sort((a, b) => a.alongM - b.alongM);
  const lateUntagged = judged
    .filter((c) => c.open === null && isLateNightArrival(c.arriveMs))
    .sort((a, b) => a.alongM - b.alongM);
  const candidates = judged.filter((c) => c.open !== false);
  const cheapest =
    candidates.length > 0
      ? candidates.reduce((best, c) => (c.price < best.price || (c.price === best.price && c.alongM < best.alongM) ? c : best))
      : null;
  const tripCostAud = cheapest ? (tripFuelL * cheapest.price) / 100 : null;

  // Gaps between matching stations along the route (start and finish included). Without a
  // price list no station counts, so there is no gap to warn about.
  const gaps: FuelGap[] = [];
  if (noPriceList === null) {
    const points: { alongM: number; name: string }[] = [{ alongM: 0, name: 'the start' }];
    for (const c of candidates) points.push({ alongM: c.alongM, name: c.station.name });
    points.push({ alongM: route.distanceM, name: 'the finish' });
    points.sort((a, b) => a.alongM - b.alongM);
    for (let i = 1; i < points.length; i++) {
      const gapM = points[i].alongM - points[i - 1].alongM;
      if (gapM > safeRangeM + 1) {
        gaps.push({
          fromM: points[i - 1].alongM,
          toM: points[i].alongM,
          lengthM: gapM,
          from: pointName(points[i - 1].name),
          to: pointName(points[i].name),
        });
      }
    }
  }
  const noReturn: FuelNoReturn | null = gaps.length > 0
    ? {
        atM: gaps[0].fromM + Math.min(safeRangeM, gaps[0].lengthM),
        gapM: gaps[0].lengthM,
        nextAtM: gaps[0].toM,
        nextName: gaps[0].to,
      }
    : null;

  const base = {
    fuelCode: car.fuel,
    fuelLabel: label,
    fuelCodes,
    rangeM,
    reserveL,
    safeRangeM,
    tankL: car.tankL,
    tripFuelL,
    cheapest,
    tripCostAud,
    stationCount: candidates.length,
    closed,
    lateUntagged,
    gaps,
    noReturn,
  };

  if (!needed) {
    const arriveFuelL = Math.max(0, car.tankL - tripFuelL);
    return { ...base, needsStop: false, stops: [], failure: null, arriveFuelL, belowReserve: arriveFuelL < reserveL - 1e-9 };
  }
  if (!(rangeM > 0)) {
    return { ...base, needsStop: true, stops: [], failure: 'This car has no usable range on a full tank.', arriveFuelL: null, belowReserve: false };
  }
  if (noPriceList !== null) {
    return { ...base, needsStop: true, stops: [], failure: noPriceList, arriveFuelL: null, belowReserve: false };
  }
  const brandNote = car.brands && car.brands.length > 0 ? ` from ${car.brands.join(', ')}` : '';
  if (candidates.length === 0) {
    const failure = judged.length > 0
      ? `Every station${brandNote} selling ${label} near this route is closed when you arrive, so Koro Maps cannot plan a fuel stop.`
      : `No station${brandNote} selling ${label} is near this route, so Koro Maps cannot plan a fuel stop.`;
    return {
      ...base,
      needsStop: true,
      stops: [],
      failure,
      arriveFuelL: null,
      belowReserve: false,
    };
  }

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
    if (fuelL >= remainingM * perMetre + reserveL - 1e-9) break;

    const reachM = positionM + fuelL / perMetre;
    const reachable = candidates.filter((c) => c.alongM > positionM + 100 && c.alongM <= reachM - 50);
    if (reachable.length === 0) {
      // The failed plan shows no stops, so the reason never names a station from it.
      failure =
        `No station${brandNote} selling ${label} with a published price is within reach of the fuel left ` +
        `(about ${Math.max(0, Math.round((reachM - positionM) / 1000))} km), so Koro Maps cannot plan fuel stops for this drive.`;
      break;
    }
    // A station finishes the drive when a fill there reaches the destination with the reserve left.
    const finishers = reachable.filter((c) => (route.distanceM - c.alongM) * perMetre + reserveL <= car.tankL + 1e-9);
    // A station just past the last fill can take only a few drops; driving on to the
    // next station costs the same and avoids a "Put in 0.0 L" stop.
    const roomAt = (c: StationOnRoute) => car.tankL - Math.max(0, fuelL - (c.alongM - positionM) * perMetre);
    const useful = reachable.filter((c) => roomAt(c) >= MIN_FILL_L);
    // With no station that finishes the drive on one fill, wait until the fuel left is
    // down to the reserve before topping up: a stop for a few litres at the cheapest
    // station near the start of the reach only leads to another stop a few km later.
    // If no station is that far along, take the furthest reachable one.
    const needed = useful.filter((c) => (c.alongM - positionM) * perMetre >= fuelL - reserveL - 1e-9);
    const furthest = useful.reduce<StationOnRoute | null>((a, c) => (!a || c.alongM > a.alongM ? c : a), null);
    const pool = finishers.length > 0 ? finishers : needed.length > 0 ? needed : furthest ? [furthest] : reachable;
    pool.sort((a, b) => a.price - b.price || b.alongM - a.alongM);
    const chosen = pool[0];
    const arriveFuelL = Math.max(0, fuelL - (chosen.alongM - positionM) * perMetre);
    const needToFinishL = (route.distanceM - chosen.alongM) * perMetre;
    const capacityL = Math.max(0, car.tankL - arriveFuelL);
    // Buy only what the rest of the drive needs on top of the fuel still in the tank,
    // so the car arrives at the finish with the reserve left, not the reserve plus the
    // fuel it reached the stop with.
    const fillL = Math.min(capacityL, Math.max(0, needToFinishL + reserveL - arriveFuelL));
    stops.push({
      ...chosen,
      arriveFuelL,
      fillL,
      costAud: (fillL * chosen.price) / 100,
    });
    positionM = chosen.alongM;
    fuelL = arriveFuelL + fillL;
  }

  const leftL = fuelL - (route.distanceM - positionM) * perMetre;
  if (!failure && leftL < -1e-9) {
    failure = `No reachable station${brandNote} could cover the remaining distance on ${label}, so Koro Maps cannot plan fuel stops for this drive.`;
  }
  if (!failure && stops.length === 0) {
    failure = `No stop${brandNote} could cover the remaining distance on ${label}.`;
  }
  if (failure) {
    return { ...base, needsStop: true, stops: [], failure, arriveFuelL: null, belowReserve: false };
  }
  const arriveFuelL = Math.max(0, leftL);
  return { ...base, needsStop: true, stops, failure: null, arriveFuelL, belowReserve: arriveFuelL < reserveL - 1e-9 };
}

/**
 * The next planned fuel stop still ahead of the car during guidance: `alongM` is how far
 * the car has driven along the route in route metres. A stop the car has reached or passed
 * is skipped. Returns the stop, its 1-based stop number and the metres still to drive.
 * Null when no planned stop is left. Pure, so guidance can show the next stop in a test.
 */
export function nextFuelStopAhead(
  stops: FuelStop[],
  alongM: number,
): { stop: FuelStop; number: number; aheadM: number } | null {
  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i];
    if (stop.alongM > alongM) return { stop, number: i + 1, aheadM: stop.alongM - alongM };
  }
  return null;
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
