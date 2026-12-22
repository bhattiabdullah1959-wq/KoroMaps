export type Vehicle = {
  id: string;
  year: number;
  make: string;
  model: string;
  variant: string;
  /** Fuel code (U91, P95, P98, DSL, LPG) the station prices use. */
  fuel: string;
  /** Official combined fuel consumption in litres per 100 km. */
  l100: number;
  hybrid: boolean;
};

export type VehicleFile = {
  source: string;
  licence: string;
  attribution: string;
  retrieved: string;
  note: string;
  fuelTypes: Record<string, string>;
  vehicles: Vehicle[];
};

/** Case, accents and punctuation folded for matching, like the iOS PlaceIndex. */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function vehicleTitle(vehicle: Vehicle): string {
  const trim = vehicle.variant ? ` ${vehicle.variant}` : '';
  return `${vehicle.year} ${vehicle.make} ${vehicle.model}${trim}`;
}

/** True when a garage search has at least two letters or digits after folding. */
export function isCarSearch(query: string): boolean {
  return fold(query).length >= 2;
}

/** Fuel words a garage search can match, keyed by the price-feed fuel code. */
const FUEL_SEARCH_WORDS: Record<string, string> = {
  U91: 'unleaded 91 petrol',
  P95: 'premium 95 petrol',
  P98: 'premium 98 petrol',
  PDSL: 'premium diesel',
  DSL: 'diesel',
  LPG: 'lpg',
  E10: 'e10 petrol',
  E85: 'e85 petrol',
};

/** The fuel words a car is listed under, so "diesel" finds a diesel car by its fuel. */
function fuelSearchWords(vehicle: Vehicle): string {
  const fuel = FUEL_SEARCH_WORDS[vehicle.fuel] ?? vehicle.fuel.toLowerCase();
  return vehicle.hybrid ? `${fuel} hybrid` : fuel;
}

/**
 * Finds a car by make, model, trim, year or fuel (petrol, diesel, LPG, hybrid,
 * unleaded, premium). Every word typed must appear somewhere in the car's
 * description or its fuel type; a match on the make and model ranks above a
 * match that only hits the trim or the fuel, then newer model years come first.
 */
export function searchVehicles(vehicles: Vehicle[], query: string, limit = 30): Vehicle[] {
  const folded = fold(query);
  if (folded.length < 2) return [];
  const tokens = folded.split(' ');
  type Hit = { vehicle: Vehicle; score: number; order: number };
  const hits: Hit[] = [];

  for (let order = 0; order < vehicles.length; order++) {
    const vehicle = vehicles[order];
    const makeModel = fold(`${vehicle.make} ${vehicle.model}`);
    const haystack = fold(`${vehicle.year} ${vehicle.make} ${vehicle.model} ${vehicle.variant} ${fuelSearchWords(vehicle)}`);
    let ok = true;
    let firstIndex = 0;
    for (const token of tokens) {
      const at = haystack.indexOf(token);
      if (at < 0) {
        ok = false;
        break;
      }
      firstIndex += at;
    }
    if (!ok) continue;

    let score = firstIndex;
    if (makeModel === folded) score -= 200;
    else if (makeModel.startsWith(folded)) score -= 120;
    else if (makeModel.includes(folded)) score -= 60;
    if (haystack.startsWith(folded)) score -= 40;
    const words = makeModel.split(' ');
    if (tokens.some((t) => words.some((w) => w.startsWith(t)))) score -= 20;
    hits.push({ vehicle, score, order });
  }

  hits.sort((a, b) => a.score - b.score || b.vehicle.year - a.vehicle.year || a.order - b.order);
  return hits.slice(0, limit).map((h) => h.vehicle);
}
