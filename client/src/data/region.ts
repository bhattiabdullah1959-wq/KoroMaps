import { northOfQldBorder } from './qldBorder.ts';

/**
 * Which state or territory map is loaded. Each region is a pack of fixtures with the
 * same file names as Victoria: Victoria keeps its long-standing files under
 * /fixtures/victoria-*.…; every other region keeps the same files under
 * /fixtures/au-<id>/ with its own prefix (for example /fixtures/au-act/act-highways.geojson).
 * The choice is saved on the device and defaults to Victoria.
 */
export type RegionId = 'vic' | 'act' | 'tas' | 'nsw' | 'nt' | 'sa' | 'qld' | 'wa';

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
  /** False when the app has no timetable for the region yet (every region has one now). */
  hasTimetable: boolean;
  /** True when Koro Maps has a published fuel price list for the region (Victoria only). */
  hasFuelPrices: boolean;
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
    hasTimetable: true,
    hasFuelPrices: true,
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
    hasTimetable: true,
    hasFuelPrices: false,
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
    transitCredit: 'Public Transport Tasmania / Tasmanian Department of State Growth, GTFS feed (CC BY 4.0)',
    hasTimetable: true,
    hasFuelPrices: false,
    faresNote: {
      title: 'Free on Metro buses until 30 June 2027',
      text: 'Metro Tasmania buses are free until 30 June 2027 under the Tasmanian Government free travel initiative: no ticket or Greencard is needed on Metro services. Other operators, such as Tassielink coaches and Derwent Ferries, set their own fares; a Greencard or Transportme smartcard saves 20% where it is accepted. The app does not work out fares here: check current fares with Transport Services.',
      url: 'https://www.transport.tas.gov.au/public_transport/bus_timetables/ticketing',
      label: 'Transport Services Tasmania',
    },
  },
  nsw: {
    id: 'nsw',
    name: 'New South Wales',
    stateLabel: 'New South Wales',
    allLabel: 'All NSW',
    box: { west: 140.95, south: -37.6, east: 153.7, north: -28.1 },
    dir: 'au-nsw/',
    prefix: 'nsw-',
    origin: [151.2093, -33.8688],
    originLabel: 'Sydney',
    homeBounds: [[140.95, -37.6], [153.7, -28.1]],
    searchHint: 'This map holds New South Wales addresses with a house number, suburbs and towns, named trails, and shops and services from OpenStreetMap. Try an address with a house number and street name, a suburb like Parramatta, a town like Wagga Wagga, a named trail, or a shop like Kmart or Bunnings.',
    transitCredit: 'Transport for NSW, GTFS timetables (CC BY 4.0)',
    hasTimetable: true,
    hasFuelPrices: false,
    faresNote: {
      title: 'Opal card, contactless or single trip ticket',
      text: 'In Sydney, the Blue Mountains, Central Coast, Hunter, Illawarra and Southern Highlands, tap on and off with an Opal card or a contactless bank card or phone at the same adult fare. Buses are cashless; buy single trip tickets at train stations and ferry wharves. Outside these areas NSW TrainLink coaches and regional buses set their own tickets. The app does not work out fares here: check current fares and caps with Transport for NSW.',
      url: 'https://transportnsw.info/tickets-fares',
      label: 'Transport for NSW',
    },
  },
  nt: {
    id: 'nt',
    name: 'the Northern Territory',
    stateLabel: 'Northern Territory',
    allLabel: 'All NT',
    box: { west: 128.95, south: -26.1, east: 138.1, north: -10.9 },
    dir: 'au-nt/',
    prefix: 'nt-',
    origin: [130.8418, -12.4634],
    originLabel: 'Darwin',
    homeBounds: [[128.95, -26.1], [138.1, -10.9]],
    searchHint: 'This map holds Northern Territory addresses with a house number, suburbs and towns, named trails, and shops and services from OpenStreetMap. Try an address with a house number and street name, a suburb like Palmerston, a town like Alice Springs, a named trail, or a shop like Kmart or Bunnings.',
    transitCredit: 'Northern Territory Government, Darwin and Alice Springs bus GTFS feeds (CC BY 4.0)',
    hasTimetable: true,
    hasFuelPrices: false,
    faresNote: {
      title: 'Free buses until 24 January 2027',
      text: 'Darwin, Palmerston, Alice Springs and connecting rural buses are free until the last services on 24 January 2027. From 25 January 2027 fares return and are cashless: tap on when you board and tap off when you leave with a Visa or Mastercard credit or debit card, or a phone or watch wallet. Cash is not accepted. An adult, student or concession fare costs $1 and covers 3 hours of travel. The app does not work out fares here: check current fares with the Northern Territory Government.',
      url: 'https://nt.gov.au/driving/public-transport-cycling/public-buses/fares',
      label: 'Northern Territory Government',
    },
  },
  sa: {
    id: 'sa',
    name: 'South Australia',
    stateLabel: 'South Australia',
    allLabel: 'All SA',
    box: { west: 129, south: -38.1, east: 141.05, north: -25.9 },
    dir: 'au-sa/',
    prefix: 'sa-',
    origin: [138.5999, -34.9285],
    originLabel: 'Adelaide',
    homeBounds: [[129, -38.1], [141.05, -25.9]],
    searchHint: 'This map holds South Australia addresses with a house number, suburbs and towns, named trails, and shops and services from OpenStreetMap. Try an address with a house number and street name, a suburb like Glenelg, a town like Mount Gambier, a named trail, or a shop like Kmart or Bunnings.',
    transitCredit: 'Adelaide Metro / Government of South Australia, GTFS feed (CC BY 4.0), via Transitous',
    hasTimetable: true,
    hasFuelPrices: false,
    faresNote: {
      title: 'metroCARD, Tap and Pay or paper ticket',
      text: 'Adelaide Metro fares are the same on buses, trains and trams, and each fare covers 2 hours of travel. Pay with a metroCARD, Tap and Pay (a Visa, Mastercard or American Express bank card or phone), the Buy & Go app, or a paper Singletrip or Daytrip ticket from the driver. The app does not work out fares here: check current fares with Adelaide Metro.',
      url: 'https://www.adelaidemetro.com.au/fares-and-passes/adelaide-metro-fares',
      label: 'Adelaide Metro',
    },
  },
  qld: {
    id: 'qld',
    name: 'Queensland',
    stateLabel: 'Queensland',
    allLabel: 'All QLD',
    box: { west: 138, south: -29.2, east: 154, north: -9.9 },
    dir: 'au-qld/',
    prefix: 'qld-',
    origin: [153.0251, -27.4698],
    originLabel: 'Brisbane',
    homeBounds: [[138, -29.2], [154, -9.9]],
    searchHint: 'This map holds Queensland addresses with a house number, suburbs and towns, named trails, and shops and services from OpenStreetMap. Try an address with a house number and street name, a suburb like Surfers Paradise, a town like Cairns, a named trail, or a shop like Kmart or Bunnings.',
    transitCredit: 'Translink / Queensland Department of Transport and Main Roads, GTFS feeds (CC BY 4.0), via Transitous',
    hasTimetable: true,
    hasFuelPrices: false,
    faresNote: {
      title: 'go card or paper ticket',
      text: 'In South East Queensland, tap on and off with a go card, or buy a paper ticket for buses, trains, ferries and the tram. Regional town buses set their own tickets and fares. The app does not work out fares here: check current fares and ticket types with Translink.',
      url: 'https://translink.com.au/tickets-and-fares',
      label: 'Translink',
    },
  },
  wa: {
    id: 'wa',
    name: 'Western Australia',
    stateLabel: 'Western Australia',
    allLabel: 'All WA',
    box: { west: 112.9, south: -35.2, east: 129.05, north: -13.6 },
    dir: 'au-wa/',
    prefix: 'wa-',
    origin: [115.8605, -31.9505],
    originLabel: 'Perth',
    homeBounds: [[112.9, -35.2], [129, -13.6]],
    searchHint: 'This map holds Western Australia addresses with a house number, suburbs and towns, named trails, and shops and services from OpenStreetMap. Try an address with a house number and street name, a suburb like Fremantle, a town like Broome, a named trail, or a shop like Kmart or Bunnings.',
    transitCredit: 'Public Transport Authority of Western Australia / Transperth, GTFS feed (CC BY 4.0), via Transitous',
    hasTimetable: true,
    hasFuelPrices: false,
    faresNote: {
      title: 'SmartRider, contactless or paper ticket',
      text: 'Pay with a SmartRider card for the cheapest fare, a contactless Visa or Mastercard bank card or phone at the cash fare, or a paper ticket. Buy paper tickets from machines at train stations and ferry jetties, or from bus drivers (exact fare only, no change). Concessions need a SmartRider. The app does not work out fares here: check current fares with Transperth.',
      url: 'https://www.transperth.wa.gov.au/tickets-fares/fares',
      label: 'Transperth',
    },
  },
};

/**
 * The New South Wales–Victoria border from the OpenStreetMap state boundary: the Murray
 * River from the South Australian border at 141°E (sampled with the NSW boundary ways) up
 * to its headwaters at 148.2°E, then the straight line from there to Cape Howe at 149.98°E.
 * Between 148.02°E and 148.2°E the upper Murray bends south to 36.8°S and back, so the line
 * keeps its southern arm (the headwaters reach) at one latitude per longitude; Thredbo,
 * Mount Kosciuszko and Delegate then sit north of the border, in New South Wales.
 * [lng, lat] pairs. Only the rectangle overlap of the two regions needs it: the Victoria
 * box is loose and reaches into southern New South Wales.
 */
const VIC_NSW_BORDER: [number, number][] = [[141.0,-34.03], [141.05,-34.053], [141.1,-34.063], [141.2,-34.074], [141.3,-34.117], [141.4,-34.134], [141.45,-34.159], [141.5,-34.186], [141.55,-34.199], [141.6,-34.165], [141.65,-34.126], [141.7,-34.103], [141.8,-34.114], [141.85,-34.13], [142.0,-34.117], [142.1,-34.161], [142.2,-34.186], [142.25,-34.25], [142.3,-34.316], [142.35,-34.427], [142.4,-34.464], [142.45,-34.608], [142.5,-34.689], [142.55,-34.765], [142.65,-34.741], [142.7,-34.664], [142.75,-34.585], [142.85,-34.637], [142.9,-34.666], [143.0,-34.679], [143.05,-34.692], [143.15,-34.706], [143.2,-34.731], [143.25,-34.762], [143.3,-34.907], [143.35,-34.976], [143.4,-35.169], [143.45,-35.2], [143.5,-35.217], [143.55,-35.268], [143.6,-35.309], [143.65,-35.386], [143.75,-35.401], [143.8,-35.435], [143.85,-35.469], [143.9,-35.494], [143.95,-35.507], [144.0,-35.546], [144.05,-35.563], [144.1,-35.602], [144.15,-35.651], [144.2,-35.687], [144.25,-35.731], [144.3,-35.752], [144.35,-35.796], [144.4,-35.859], [144.45,-35.93], [144.5,-35.964], [144.55,-36.008], [144.6,-36.046], [144.65,-36.064], [144.7,-36.087], [144.75,-36.113], [144.85,-36.08], [144.9,-36.036], [144.95,-35.974], [145.0,-35.922], [145.05,-35.838], [145.1,-35.827], [145.2,-35.838], [145.3,-35.854], [145.4,-35.843], [145.45,-35.822], [145.5,-35.812], [145.6,-35.864], [145.65,-35.896], [145.7,-35.934], [145.75,-35.957], [145.8,-35.978], [145.9,-35.962], [145.95,-35.987], [146.0,-36.009], [146.15,-36.018], [146.2,-36.034], [146.25,-36.023], [146.3,-36.032], [146.4,-36.0], [146.45,-35.973], [146.6,-35.983], [146.65,-36.014], [146.7,-36.031], [146.75,-36.047], [146.8,-36.067], [146.85,-36.08], [146.9,-36.096], [147.1,-36.026], [147.2,-36.043], [147.3,-36.051], [147.35,-36.015], [147.4,-35.959], [147.55,-35.978], [147.65,-35.953], [147.7,-35.939], [147.75,-35.959], [147.8,-35.97], [147.85,-35.986], [147.9,-36.011], [147.95,-36.042], [148.02,-36.2], [148.04,-36.364], [148.082,-36.429], [148.1,-36.456], [148.12,-36.48], [148.134,-36.567], [148.14,-36.795], [148.197,-36.797], [148.3,-36.839], [148.5,-36.921], [148.7,-37.001], [148.9,-37.082], [149.1,-37.161], [149.3,-37.239], [149.5,-37.318], [149.7,-37.396], [149.9,-37.474], [149.98,-37.505]];

/** Latitude of the NSW–Victoria border at a longitude (141°E to 149.98°E). */
function borderLatAt(lng: number): number {
  const first = VIC_NSW_BORDER[0];
  const last = VIC_NSW_BORDER[VIC_NSW_BORDER.length - 1];
  if (lng <= first[0]) return first[1];
  if (lng >= last[0]) return last[1];
  for (let i = 1; i < VIC_NSW_BORDER.length; i++) {
    const [x0, y0] = VIC_NSW_BORDER[i - 1];
    const [x1, y1] = VIC_NSW_BORDER[i];
    if (lng <= x1) return y0 + ((y1 - y0) * (lng - x0)) / (x1 - x0);
  }
  return last[1];
}

/**
 * The region of a position fix when it lies in another region than the active one, else
 * null. The map screen offers to switch to it, so a trip across a state border does not
 * leave the old state's map and timetable on screen.
 */
export function otherRegionFor(lng: number, lat: number): RegionId | null {
  const want = regionFor(lng, lat);
  return want !== null && want !== activeRegion.id ? want : null;
}

/**
 * State or territory name for a place at this point: the state the point lies in when
 * that is another region, else the active region's own name. Map packs are cut by
 * rectangles, so a pack holds towns just across a state border (Tweed Heads is in the
 * Queensland pack); those places get their real state on a search result and a plan.
 */
export function placeStateLabel(lng: number, lat: number): string {
  const want = regionFor(lng, lat);
  return want !== null && want !== activeRegion.id ? REGIONS[want].stateLabel : activeRegion.stateLabel;
}

export const REGION_KEY = 'koro-region';

function inside(box: Region['box'], lng: number, lat: number): boolean {
  return lng >= box.west && lng <= box.east && lat >= box.south && lat <= box.north;
}

/**
 * Region whose roads hold this point, or null when it is outside them all. The ACT sits
 * inside the Victoria and NSW rectangles and Tasmania's box touches Victoria's in Bass
 * Strait, so those two smallest boxes win first. Where the Victoria and NSW rectangles
 * overlap, the real state border (the Murray River and the line to Cape Howe) decides.
 * South Australia's box holds the 141°E line (its border with Victoria and NSW) and
 * the 26°S line (its border with the Northern Territory), so those two lines decide.
 * Queensland's box reaches over the 141°E corner into SA and the NT and over the
 * 138°E line into the NT; its border with NSW is a line with bends (the river and
 * range border, `QLD_NSW_BORDER`), so that polyline decides there.
 * Western Australia's eastern border is the 129°E line: west of it is WA, east of it
 * is SA or the NT.
 */
export function regionFor(lng: number, lat: number): RegionId | null {
  if (inside(REGIONS.act.box, lng, lat)) return 'act';
  if (inside(REGIONS.tas.box, lng, lat)) return 'tas';
  // 129°E is the border of WA with SA and the NT.
  if (lng < WA_EAST && inside(REGIONS.wa.box, lng, lat)) return 'wa';
  // 141°E is the border of SA with VIC, NSW and QLD: Victoria and NSW only count east of it.
  const inVic = inside(REGIONS.vic.box, lng, lat) && lng >= SA_EAST;
  const inNsw = inside(REGIONS.nsw.box, lng, lat) && lng >= SA_EAST;
  if (inVic && inNsw) return lat > borderLatAt(lng) ? 'nsw' : 'vic';
  if (inVic) return 'vic';
  const inQld = inside(REGIONS.qld.box, lng, lat);
  if (inNsw) return inQld && northOfQldBorder(lng, lat) ? 'qld' : 'nsw';
  if (inside(REGIONS.sa.box, lng, lat)) {
    if (lng > SA_EAST) {
      // East of 141°E: Queensland north of its border with NSW, else no pack yet.
      return inQld && northOfQldBorder(lng, lat) ? 'qld' : null;
    }
    // 26°S is the SA–NT border; the NT reaches 138°E, where Queensland starts.
    if (lat > SA_NT_BORDER_LAT && inside(REGIONS.nt.box, lng, lat)) return 'nt';
    return 'sa';
  }
  if (inQld) {
    // West of 138°E here is the NT; east of it is Queensland.
    if (lng < QLD_NT_BORDER_LNG && inside(REGIONS.nt.box, lng, lat)) return 'nt';
    return 'qld';
  }
  if (inside(REGIONS.nt.box, lng, lat)) return 'nt';
  return null;
}

/** The straight-line borders of South Australia: 141°E to Victoria and NSW, 26°S to the NT. */
const SA_EAST = 141;
const SA_NT_BORDER_LAT = -26;
/** The straight part of the NT–Queensland border runs along 138°E. */
const QLD_NT_BORDER_LNG = 138;
/** The border of Western Australia with South Australia and the NT is the 129°E line. */
const WA_EAST = 129;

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
