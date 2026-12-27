/**
 * Which state or territory map is loaded. Each region is a pack of fixtures with the
 * same file names as Victoria: Victoria keeps its long-standing files under
 * /fixtures/victoria-*.…; every other region keeps the same files under
 * /fixtures/au-<id>/ with its own prefix (for example /fixtures/au-act/act-highways.geojson).
 * The choice is saved on the device and defaults to Victoria.
 */
export type RegionId = 'vic' | 'act' | 'tas';

export type Region = {
  id: RegionId;
  /** Full name for messages ("Koro Maps plans routes on roads in … only."). */
  name: string;
  /** Short state or territory name shown after a place kind ("Suburb, Victoria"). */
  stateLabel: string;
  /** Text of the button that zooms back out to the whole region. */
  allLabel: string;
  /** Box around the region's roads, with a little margin for towns on the border. */
  box: { west: number; south: number; east: number; north: number };
  /** Folder and file prefix the region's fixtures use under /fixtures/. */
  dir: string;
  prefix: string;
  /** Fallback start point (lng, lat) and its name when the browser has no position. */
  origin: [number, number];
  originLabel: string;
  /** Whole-region opening view: [[west, south], [east, north]]. */
  homeBounds: [[number, number], [number, number]];
  /** Words shown when a search finds nothing in this region. */
  searchHint: string;
  /** Timetable credit for the public transport planner. */
  transitCredit: string;
  /** Fare card for regions whose fares the app does not work out; null where it does (Victoria). */
  faresNote: { title: string; text: string; url: string; label: string } | null;
};

export const REGIONS: Record<RegionId, Region> = {
  vic: {
    id: 'vic',
    name: 'Victoria',
    stateLabel: 'Victoria',
    allLabel: 'All Victoria',
    box: { west: 140.6, south: -39.45, east: 150.55, north: -33.75 },
    dir: '',
    prefix: 'victoria-',
    origin: [144.969, -37.8165],
    originLabel: 'Melbourne CBD',
    homeBounds: [[140.6, -39.35], [150.45, -33.8]],
    searchHint: 'This map holds Melbourne CBD street names, Victorian addresses, suburbs and towns, named trails, and shops and services from OpenStreetMap. Try a street in the CBD, an address with a number like 265 Union Street Brunswick West, a suburb like Werribee, a town like Bendigo, a trail like Main Yarra Trail, or a shop like Kmart or Bunnings.',
    transitCredit: 'Public Transport Victoria / Department of Transport and Planning, GTFS Schedule (CC BY 4.0)',
    faresNote: null,
  },
  act: {
    id: 'act',
    name: 'the Australian Capital Territory',
    stateLabel: 'Australian Capital Territory',
    allLabel: 'All ACT',
    box: { west: 148.55, south: -36.05, east: 149.65, north: -34.95 },
    dir: 'au-act/',
    prefix: 'act-',
    origin: [149.13, -35.2809],
    originLabel: 'Canberra',
    homeBounds: [[148.55, -36.05], [149.65, -34.95]],
    searchHint: 'This map holds Australian Capital Territory addresses with a house number, suburbs and towns, named trails, and shops and services from OpenStreetMap. Try an address like 10 Lonsdale Street Braddon, a suburb like Belconnen, a town like Tharwa, a trail like Canberra Centenary Trail, or a shop like Kmart or Bunnings.',
    transitCredit: 'ACT Government / Transport Canberra, GTFS static feed (CC BY 4.0)',
    faresNote: {
      title: 'MyWay+ card or single ticket',
      text: 'Tap on and off with a MyWay+ card, phone or bank card. A single paper ticket costs more. Concessions need a MyWay+ concession card. The app does not work out fares here: check current fares with Transport Canberra.',
      url: 'https://www.transport.act.gov.au/tickets-and-myway/fares',
      label: 'Transport Canberra',
    },
  },
  tas: {
    id: 'tas',
    name: 'Tasmania',
    stateLabel: 'Tasmania',
    allLabel: 'All Tasmania',
    box: { west: 143.7, south: -43.75, east: 148.6, north: -39.15 },
    dir: 'au-tas/',
    prefix: 'tas-',
    origin: [147.325, -42.8821],
    originLabel: 'Hobart',
    homeBounds: [[143.8, -43.7], [148.5, -39.2]],
    searchHint: 'This map holds Tasmanian addresses with a house number, suburbs and towns, named trails, and shops and services from OpenStreetMap. Try an address like 1 Salamanca Place Hobart, a suburb like Sandy Bay, a town like Launceston, a trail like Overland Track, or a shop like Kmart or Bunnings.',
    transitCredit: 'No public transport timetable for Tasmania yet.',
    faresNote: null,
  },
};

export const REGION_KEY = 'koro-region';

function inside(box: Region['box'], lng: number, lat: number): boolean {
  return lng >= box.west && lng <= box.east && lat >= box.south && lat <= box.north;
}

/**
 * Region whose roads hold this point, or null when it is outside them all. The smallest
 * box wins: the ACT sits inside Victoria's loose rectangular box on the map.
 */
export function regionFor(lng: number, lat: number): RegionId | null {
  let best: RegionId | null = null;
  let bestArea = Infinity;
  for (const r of Object.values(REGIONS)) {
    if (!inside(r.box, lng, lat)) continue;
    const area = (r.box.east - r.box.west) * (r.box.north - r.box.south);
    if (area < bestArea) {
      best = r.id;
      bestArea = area;
    }
  }
  return best;
}

/** The region the app loads: the saved choice, else Victoria. Plain Node tests get Victoria. */
export const activeRegion: Region = (() => {
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(REGION_KEY) : null;
    if (saved && saved in REGIONS) return REGIONS[saved as RegionId];
  } catch {
    // Private mode or a blocked store: use the default.
  }
  return REGIONS.vic;
})();

/** Saves the chosen region for the next page load. */
export function saveRegion(id: RegionId): void {
  try {
    localStorage.setItem(REGION_KEY, id);
  } catch {
    // Private mode or a blocked store: the choice lasts for this page load only.
  }
}

/**
 * Rewrites a Victoria fixture path for another region's pack, e.g.
 * regionFile('/fixtures/victoria-highways.geojson', 'act') is
 * '/fixtures/au-act/act-highways.geojson'. Other paths and Victoria are unchanged.
 */
export function regionFile(path: string, id: RegionId): string {
  const head = '/fixtures/victoria-';
  if (id === 'vic' || !path.startsWith(head)) return path;
  const r = REGIONS[id];
  return `/fixtures/${r.dir}${r.prefix}${path.slice(head.length)}`;
}
