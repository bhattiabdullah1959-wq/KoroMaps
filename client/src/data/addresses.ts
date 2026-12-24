/**
 * Victorian street addresses from OpenStreetMap, read from one compact gzipped
 * fixture (`victoria-addresses.bin.gz`, built by `scripts/fetch-victoria-addresses.py`).
 *
 * The file holds every unique OSM address node in Victoria (about 2.4 million
 * rows after removing duplicates) in a columnar form: a JSON header with street
 * names, localities and row offsets,
 * then rows grouped by street with delta-coded coordinates. Rows are decoded
 * only for the streets a query matches, so a search touches a few hundred rows
 * and the loaded copy stays small enough for a phone.
 */
import { appUrl } from './base.ts';
import { metresBetween, type LngLat } from './geo.ts';

export type AddressPlace = {
  name: string;
  postcode: string;
  words: string[];
};

export type AddressIndex = {
  count: number;
  licence: string;
  attribution: string;
  streets: string[];
  /** Folded, abbreviation-expanded words of each street name, same order as `streets`. */
  streetWords: string[][];
  places: AddressPlace[];
  /** Byte offset in `body` where each street's rows start; one extra entry is the end. */
  starts: Int32Array;
  body: Uint8Array;
};

export type AddressHit = {
  house: string;
  street: string;
  locality: string;
  postcode: string;
  lng: number;
  lat: number;
  distance: number;
  /** House number typed exactly (not only a prefix). */
  exactHouse: boolean;
  /** Every word typed matched the street or house number; no locality word needed. */
  exactWords: boolean;
};

/** Common Australian street abbreviations expanded the same way in queries and names. */
const ABBREV: Record<string, string> = {
  st: 'street', rd: 'road', ave: 'avenue', av: 'avenue', dr: 'drive', ct: 'court',
  pl: 'place', pde: 'parade', hwy: 'highway', ln: 'lane', cres: 'crescent',
  bvd: 'boulevard', blvd: 'boulevard', tce: 'terrace', esp: 'esplanade',
  cl: 'close', gr: 'grove', sq: 'square', hts: 'heights', mt: 'mount',
  nth: 'north', sth: 'south', est: 'east', wst: 'west',
};

function foldText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['\u2018\u2019]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Folded words with street abbreviations expanded. Apostrophes are left out, so
 * "O'Brien Road" gives "obrien", "road" and "Ashby's" gives "ashbys". */
export function foldWords(text: string): string[] {
  const folded = foldText(text);
  if (!folded) return [];
  return folded.split(' ').map((w) => ABBREV[w] ?? w);
}

/** Words for a name in the index: the folded words, and for a name with an apostrophe also
 * its spaced words ("o", "brien", "road"), so a query that writes a space for the
 * apostrophe still matches. */
function foldWordVariants(text: string): string[] {
  const words = foldWords(text);
  if (!/['\u2018\u2019]/.test(text)) return words;
  const out = [...words];
  for (const w of foldWords(text.replace(/['\u2018\u2019]/g, ' '))) {
    if (!out.includes(w)) out.push(w);
  }
  return out;
}

/** House numbers keep their hyphen or slash as a hyphen, so 27-31 and 12A stay distinct. */
function foldHouse(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function readVarint(body: Uint8Array, at: number): [number, number] {
  let value = 0;
  let shift = 0;
  for (;;) {
    const byte = body[at++];
    value |= (byte & 0x7f) << shift;
    if (byte < 0x80) return [value, at];
    shift += 7;
  }
}

function unzigzag(value: number): number {
  return value & 1 ? -((value + 1) >> 1) : value >> 1;
}

const UTF8 = new TextDecoder();

function decodeHouse(body: Uint8Array, at: number, length: number): string {
  let ascii = '';
  for (let i = 0; i < length; i++) {
    const byte = body[at + i];
    if (byte >= 128) return UTF8.decode(body.subarray(at, at + length));
    ascii += String.fromCharCode(byte);
  }
  return ascii;
}

/** Parses the decompressed bytes of `victoria-addresses.bin.gz`. */
export function parseAddressIndex(raw: Uint8Array): AddressIndex {
  if (raw.byteLength < 5) throw new Error('address fixture is empty');
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const metaLen = view.getUint32(0, true);
  if (4 + metaLen > raw.byteLength) throw new Error('address fixture header is cut off');
  const meta = JSON.parse(UTF8.decode(raw.subarray(4, 4 + metaLen))) as {
    v?: number;
    count?: number;
    licence?: string;
    attribution?: string;
    streets?: string[];
    locs?: string[];
    starts?: number[];
  };
  if (meta.v !== 1 || !Array.isArray(meta.streets) || !Array.isArray(meta.locs) || !Array.isArray(meta.starts)) {
    throw new Error('address fixture has an unknown format');
  }
  if (meta.starts.length !== meta.streets.length + 1) throw new Error('address fixture street table is broken');
  const body = raw.subarray(4 + metaLen);
  return {
    count: Number(meta.count ?? 0),
    licence: String(meta.licence ?? ''),
    attribution: String(meta.attribution ?? ''),
    streets: meta.streets,
    // Guards against imported values that list several streets in one field.
    streetWords: meta.streets.map((name) => (name.includes(';') || name.length > 60 ? [] : foldWordVariants(name))),
    places: meta.locs.map((code) => {
      const tab = code.indexOf('\t');
      const name = tab < 0 ? code : code.slice(0, tab);
      const postcode = tab < 0 ? '' : code.slice(tab + 1);
      return { name, postcode, words: [...foldWordVariants(name), ...(postcode ? [postcode] : [])] };
    }),
    starts: Int32Array.from(meta.starts),
    body,
  };
}

function wordMatches(word: string, token: string): boolean {
  return word === token || (token.length >= 2 && word.startsWith(token));
}

function wordsMatchAny(words: string[], token: string): boolean {
  for (const w of words) {
    if (wordMatches(w, token)) return true;
  }
  return false;
}

/**
 * Finds addresses for a query that includes a house number, for example
 * "265 Union Street Brunswick West", "12 collins st" or "265 union st 3055".
 * Every word typed must match the street or locality; the house number may be
 * typed in full or as a start ("12" also offers 12A). Results nearest the
 * origin come first among equally exact matches.
 */
export function searchAddresses(
  index: AddressIndex,
  query: string,
  origin: LngLat,
  limit = 8,
): AddressHit[] {
  const raw = query.trim().split(/\s+/).filter(Boolean);
  if (raw.length < 2) return [];
  // The first word with a digit is the house number, so "27-31 Melville Road" and
  // "12A Smith Street" stay in one piece; any later number (a postcode) filters the locality.
  const houseAt = raw.findIndex((t) => /\d/.test(t));
  if (houseAt < 0) return [];
  const houseQuery = foldHouse(raw[houseAt]);
  if (!houseQuery) return [];
  const rest = foldWords(raw.filter((_, i) => i !== houseAt).join(' '));
  if (rest.length === 0) return [];

  const hits: AddressHit[] = [];
  const { streets, streetWords, places, starts, body } = index;

  for (let s = 0; s < streets.length; s++) {
    const sWords = streetWords[s];
    let matchedByStreet = 0;
    const remaining: string[] = [];
    for (const token of rest) {
      if (wordsMatchAny(sWords, token)) matchedByStreet++;
      else remaining.push(token);
    }
    // A street is a candidate only when the query names it (not only a suburb or postcode).
    if (matchedByStreet === 0) continue;

    let at = starts[s];
    const end = starts[s + 1];
    let lat = 0;
    let lng = 0;
    let first = true;
    while (at < end) {
      const len = body[at++];
      const house = decodeHouse(body, at, len);
      at += len;
      let v: number;
      [v, at] = readVarint(body, at);
      const place = places[v];
      if (!place) break;
      let a: number;
      let b: number;
      [a, at] = readVarint(body, at);
      [b, at] = readVarint(body, at);
      if (first) {
        lat = unzigzag(a);
        lng = unzigzag(b);
        first = false;
      } else {
        lat += unzigzag(a);
        lng += unzigzag(b);
      }
      if (remaining.length > 0 && !remaining.every((token) => wordsMatchAny(place.words, token))) continue;
      const h = foldHouse(house);
      if (h !== houseQuery) {
        // A partial number may add a letter or range (12 -> 12A, 12-14) but never a digit (12 !-> 120).
        if (!h.startsWith(houseQuery) || /^[0-9]/.test(h.slice(houseQuery.length))) continue;
      }
      const lngLat: LngLat = [lng / 10000, lat / 10000];
      hits.push({
        house,
        street: streets[s],
        locality: place.name,
        postcode: place.postcode,
        lng: lngLat[0],
        lat: lngLat[1],
        distance: metresBetween(origin, lngLat),
        exactHouse: h === houseQuery,
        exactWords: remaining.length === 0,
      });
    }
  }

  // The same address can be listed twice: from an address point (with postcode) and from
  // a building outline whose place has no postcode. Drop the row without the postcode
  // when a row with the same house, street and locality has one.
  const placeKey = (h: AddressHit) => `${foldHouse(h.house)}|${h.street.toLowerCase()}|${foldWords(h.locality).join(' ')}`;
  const withCode = new Set<string>();
  for (const h of hits) {
    if (h.postcode) withCode.add(placeKey(h));
  }
  const unique = hits.filter((h) => h.postcode !== '' || !withCode.has(placeKey(h)));

  unique.sort(
    (x, y) =>
      Number(y.exactHouse) - Number(x.exactHouse) ||
      Number(y.exactWords) - Number(x.exactWords) ||
      x.distance - y.distance ||
      x.street.localeCompare(y.street) ||
      x.house.localeCompare(y.house),
  );
  return unique.slice(0, limit);
}

let indexCache: Promise<AddressIndex> | null = null;

/**
 * Loads the address index on first use. The file is gzipped on disk; the browser
 * decompresses it with DecompressionStream and keeps the parsed index in memory.
 */
export function loadAddressIndex(): Promise<AddressIndex> {
  indexCache ??= fetch(appUrl('/fixtures/victoria-addresses.bin.gz'))
    .then(async (r) => {
      if (!r.ok) throw new Error(`addresses ${r.status}`);
      if (!r.body) throw new Error('address fixture has no body');
      const stream = r.body.pipeThrough(new DecompressionStream('gzip'));
      const raw = new Uint8Array(await new Response(stream).arrayBuffer());
      return parseAddressIndex(raw);
    })
    .catch((err) => {
      indexCache = null;
      throw err;
    });
  return indexCache;
}
