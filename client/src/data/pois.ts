/**
 * Shops and services for search, from OpenStreetMap (ODbL), read from one gzipped
 * JSON fixture: `victoria-pois.json.gz`.
 *
 * Each row in the fixture is [name, brand, category index, locality, lat, lng], and a
 * petrol station with opening hours has a seventh value: the `opening_hours` text.
 * When the brand is not part of the name (for example "K Hub" with brand "Kmart"),
 * the place is shown as "K Hub (Kmart)" and the brand is searched too, so "kmart"
 * finds every Kmart and K Hub store. The names are folded once when the index is
 * built, so a search over about sixty thousand places stays fast on a phone.
 */
import { appUrl } from './base.ts';
import { fold, foldedMatch } from './streets.ts';

export type Poi = {
  /** Display name: the name, or "Name (Brand)" when the brand is not part of the name. */
  name: string;
  /** Brand when it is not part of the name; else "". */
  brand: string;
  /** Category label, e.g. "Department store". */
  cat: string;
  /** Locality, e.g. "Mildura"; may be "". */
  loc: string;
  lng: number;
  lat: number;
  /** Folded name, for matching. */
  fn: string;
  /** Folded brand, for matching; "" when the brand is already in the name. */
  fb: string;
  /** Folded locality, so "kmart mildura" finds the Mildura store. */
  floc: string;
  /** Opening hours text for petrol stations; "" when not tagged. */
  oh: string;
};

export type PoiIndex = {
  places: Poi[];
  count: number;
  licence: string;
  attribution: string;
};

export const POI_FIXTURE = '/fixtures/victoria-pois.json.gz';

/** Heading text for a place in the plan sheet and result rows, e.g. "Department store, Mildura". */
export function poiKlass(p: Pick<Poi, 'cat' | 'loc'>): string {
  return p.loc ? `${p.cat}, ${p.loc}` : p.cat;
}

/** Reads the fixture JSON strictly enough to trust every row; bad rows are left out. */
export function parsePoiIndex(doc: unknown): PoiIndex {
  if (!doc || typeof doc !== 'object') throw new Error('poi fixture is not an object');
  const d = doc as { v?: unknown; cats?: unknown; pois?: unknown; licence?: unknown; attribution?: unknown };
  if (d.v !== 1 || !Array.isArray(d.cats) || !Array.isArray(d.pois)) throw new Error('poi fixture has an unknown layout');
  const cats = d.cats.map((c) => (typeof c === 'string' ? c : ''));
  const places: Poi[] = [];
  for (const raw of d.pois) {
    if (!Array.isArray(raw) || raw.length < 6 || raw.length > 7) continue;
    const [name, brand, catIdx, loc, lat, lng] = raw as [unknown, unknown, unknown, unknown, unknown, unknown];
    const oh = raw.length === 7 && typeof raw[6] === 'string' ? raw[6].replace(/\s+/g, ' ').trim() : '';
    if (typeof name !== 'string' || name.length === 0 || typeof lat !== 'number' || typeof lng !== 'number') continue;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    const cat = cats[typeof catIdx === 'number' ? catIdx : -1] ?? '';
    if (!cat) continue;
    const fn = fold(name);
    if (!fn) continue;
    const b = typeof brand === 'string' ? brand.trim() : '';
    const fb = b && !fn.includes(fold(b)) ? fold(b) : '';
    places.push({
      name: b && fb ? `${name} (${b})` : name,
      brand: fb ? b : '',
      cat,
      loc: typeof loc === 'string' ? loc.trim() : '',
      lng,
      lat,
      fn,
      fb,
      floc: fold(typeof loc === 'string' ? loc : ''),
      oh,
    });
  }
  if (places.length === 0) throw new Error('poi fixture has no places');
  return {
    places,
    count: places.length,
    licence: typeof d.licence === 'string' ? d.licence : '',
    attribution: typeof d.attribution === 'string' ? d.attribution : '',
  };
}

let cache: Promise<PoiIndex> | null = null;

/**
 * Loads the shop index on first use. The file is gzipped on disk; the browser
 * decompresses it with DecompressionStream and keeps the parsed index in memory.
 */
export function loadPoiIndex(): Promise<PoiIndex> {
  cache ??= fetch(appUrl(POI_FIXTURE))
    .then(async (r) => {
      if (!r.ok) throw new Error(`pois ${r.status}`);
      if (!r.body) throw new Error('poi fixture has no body');
      const stream = r.body.pipeThrough(new DecompressionStream('gzip'));
      return parsePoiIndex(await new Response(stream).json());
    })
    .catch((err) => {
      cache = null;
      throw err;
    });
  return cache;
}

/** A match at the start of the folded text or of a word in it; not inside a word. */
function wordHit(hay: string, needle: string): { at: number; exact: boolean } | null {
  if (!hay) return null;
  let from = 0;
  for (;;) {
    const at = hay.indexOf(needle, from);
    if (at < 0) return null;
    if (at === 0 || hay[at - 1] === ' ') return { at, exact: at === 0 && hay.length === needle.length };
    from = at + 1;
  }
}

/**
 * Where the folded query matches the place's name or brand. A match starts a word,
 * so "kmart" finds "Kmart" and "Kmart Tyre & Auto" but not "Dae Bark Mart". A
 * multi-word query that names a place also matches when every word starts a word in
 * the name, brand or locality and at least one is in the name or brand, so "kmart
 * mildura" finds the Mildura Kmart without "mildura" alone listing every shop in town.
 * In that fallback a word shorter than three letters must be a whole word, so "k hub"
 * finds the K Hub stores and not "Kensington Compost Hub".
 */
export function poiMatch(p: Pick<Poi, 'fn' | 'fb' | 'floc'>, needle: string): { at: number; exact: boolean } | null {
  const hitName = wordHit(p.fn, needle);
  const hitBrand = p.fb ? wordHit(p.fb, needle) : null;
  if (hitName && hitBrand) {
    if (hitName.exact || (!hitBrand.exact && hitName.at <= hitBrand.at)) return hitName;
    return hitBrand;
  }
  if (hitName || hitBrand) return hitName ?? hitBrand;
  if (needle.includes(' ')) {
    const words = needle.split(' ');
    const nameHay = `${p.fn} ${p.fb}`;
    const hay = `${nameHay} ${p.floc}`;
    if (words.every((w) => wordHit(hay, w) !== null && (w.length >= 3 || hay.split(' ').includes(w))) && words.some((w) => wordHit(nameHay, w) !== null)) {
      return { at: 30, exact: false };
    }
  }
  return null;
}
