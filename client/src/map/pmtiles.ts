/**
 * Minimal PMTiles v3 reader for the Koro Maps vector basemap.
 *
 * The archive is a single file: a 127-byte header, a root directory, JSON
 * metadata, optional leaf directories and the tile blobs. This reader works on
 * the whole file in memory (about 10-20 MB for Victoria) so it does not depend
 * on HTTP range requests and works the same from a service worker cache.
 *
 * Spec: https://github.com/protomaps/PMTiles/blob/main/spec/v3/spec.md
 * No imports and no DOM-only APIs here, so the Node tests can load this file
 * directly; gzip uses `DecompressionStream`, which exists in browsers and in
 * Node 22.
 */

export const PMTILES_HEADER_BYTES = 127;

/** PMTiles v3 compression codes (see spec chapter 3.3). */
export const PMTILES_COMPRESSION = { unknown: 0, none: 1, gzip: 2, brotli: 3, zstd: 4 } as const;

export type PmtilesHeader = {
  version: number;
  rootDirOffset: number;
  rootDirLength: number;
  metadataOffset: number;
  metadataLength: number;
  leafDirsOffset: number;
  leafDirsLength: number;
  tileDataOffset: number;
  tileDataLength: number;
  /** Number of tile coordinates in the archive, before run-length encoding (0 when unknown). */
  addressedTiles: number;
  /** Number of tile entries (run length > 0) in all directories (0 when unknown). */
  tileEntries: number;
  /** Number of tile blobs in the tile data section (0 when unknown). */
  tileContents: number;
  clustered: boolean;
  /** Compression of the directories and metadata: 1 none, 2 gzip (3 brotli and 4 zstd are not supported here). */
  internalCompression: number;
  /** Compression of each tile blob: 1 none, 2 gzip. */
  tileCompression: number;
  /** 0 unknown, 1 MVT vector tile. */
  tileType: number;
  minZoom: number;
  maxZoom: number;
  /** Bounds and centre in degrees. */
  minLon: number;
  minLat: number;
  maxLon: number;
  maxLat: number;
  centerZoom: number;
  centerLon: number;
  centerLat: number;
};

/** One directory entry: a tile (runLength > 0) or a leaf directory (runLength === 0). */
export type PmtilesEntry = {
  tileId: number;
  /** Relative to the tile data section for tiles, or to the leaf directories section for leaves. */
  offset: number;
  length: number;
  runLength: number;
};

export type PmtilesVectorLayer = { id: string; [key: string]: unknown };

export type PmtilesMetadata = {
  name?: string;
  attribution?: string;
  description?: string;
  version?: string;
  vector_layers?: PmtilesVectorLayer[];
  [key: string]: unknown;
};

/** TileJSON 3.0 object describing the archive (see the TileJSON spec). */
export type PmtilesTileJson = {
  tilejson: '3.0.0';
  scheme: 'xyz';
  tiles: string[];
  minzoom: number;
  maxzoom: number;
  bounds: [number, number, number, number];
  center: [number, number, number];
  attribution?: string;
  vector_layers?: PmtilesVectorLayer[];
  name?: string;
  description?: string;
  version?: string;
};

export type PmtilesArchive = {
  header: PmtilesHeader;
  metadata: PmtilesMetadata | null;
  /** Raw MVT bytes of one tile (gunzipped), or null when the archive has no such tile. */
  tile(z: number, x: number, y: number): Promise<Uint8Array | null>;
  /** TileJSON for this archive. `urlTemplate` is the tiles URL prefix, e.g. `basemap/{z}/{x}/{y}`. */
  tileJson(urlTemplate?: string): PmtilesTileJson;
};

// ---------------------------------------------------------------------------
// Tile ids: PMTiles numbers tiles along one Hilbert curve per zoom level.
// ---------------------------------------------------------------------------

/**
 * Hilbert curve index of (x, y) on a 2^z grid, 0 .. 4^z - 1.
 * Follows the reference implementation in the PMTiles JS client.
 */
export function hilbertIndex(z: number, x: number, y: number): number {
  if (!Number.isInteger(z) || z < 0 || z > 26) throw new Error(`PMTiles: zoom ${z} is outside 0..26`);
  const size = 1 << z;
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= size || y >= size) {
    throw new Error(`PMTiles: tile (${x}, ${y}) is outside zoom ${z}`);
  }
  let d = 0;
  let a = z - 1;
  let tx = x;
  let ty = y;
  for (let s = 1 << a; s > 0; s >>= 1) {
    const rx = tx & s;
    const ry = ty & s;
    d += ((3 * rx) ^ ry) * (1 << a);
    // Rotate the quadrant into the next smaller curve (n = s in the reference code).
    if (ry === 0) {
      if (rx !== 0) {
        const nx = s - 1 - ty;
        const ny = s - 1 - tx;
        tx = nx;
        ty = ny;
      } else {
        const nx = ty;
        ty = tx;
        tx = nx;
      }
    }
    a -= 1;
  }
  return d;
}

/**
 * PMTiles tile id for (z, x, y): the count of tiles in all smaller zoom levels
 * (4^0 + 4^1 + ... + 4^(z-1)) plus the Hilbert index within zoom z.
 */
export function tileId(z: number, x: number, y: number): number {
  const d = hilbertIndex(z, x, y);
  return ((1 << z) * (1 << z) - 1) / 3 + d;
}

// ---------------------------------------------------------------------------
// Varints and directories
// ---------------------------------------------------------------------------

function readVarint(bytes: Uint8Array, pos: { i: number }): number {
  let result = 0;
  let scale = 1;
  for (let n = 0; n < 8; n++) {
    if (pos.i >= bytes.length) throw new Error('PMTiles: truncated varint');
    const b = bytes[pos.i++];
    result += (b & 0x7f) * scale;
    if ((b & 0x80) === 0) return result;
    scale *= 128;
  }
  throw new Error('PMTiles: varint is too long');
}

type Decoded = { entries: PmtilesEntry[]; end: number };

function offsetFromValue(value: number, index: number, entries: PmtilesEntry[]): number {
  // 0 means "directly after the previous entry" (the writer stores contiguous tiles that way).
  if (value === 0 && index > 0) return entries[index - 1].offset + entries[index - 1].length;
  return value - 1;
}

/** PMTiles v3 layout: count, all tile id deltas, all run lengths, all lengths, all offsets. */
function decodeGrouped(bytes: Uint8Array): Decoded {
  const pos = { i: 0 };
  const count = readVarint(bytes, pos);
  if (count < 1 || count > 65_536) throw new Error('PMTiles: directory entry count is not plausible');
  const entries: PmtilesEntry[] = [];
  let last = 0;
  for (let k = 0; k < count; k++) {
    const delta = readVarint(bytes, pos);
    if (k > 0 && delta < 1) throw new Error('PMTiles: tile ids are not in order');
    last += delta;
    entries.push({ tileId: last, offset: 0, length: 0, runLength: 0 });
  }
  for (let k = 0; k < count; k++) entries[k].runLength = readVarint(bytes, pos);
  for (let k = 0; k < count; k++) entries[k].length = readVarint(bytes, pos);
  for (let k = 0; k < count; k++) entries[k].offset = offsetFromValue(readVarint(bytes, pos), k, entries);
  return { entries, end: pos.i };
}

/** Tolerant layout: count, then (tile id delta, run length, length, offset) for each entry. */
function decodeInterleaved(bytes: Uint8Array): Decoded {
  const pos = { i: 0 };
  const count = readVarint(bytes, pos);
  if (count < 1 || count > 65_536) throw new Error('PMTiles: directory entry count is not plausible');
  const entries: PmtilesEntry[] = [];
  let last = 0;
  for (let k = 0; k < count; k++) {
    const delta = readVarint(bytes, pos);
    if (k > 0 && delta < 1) throw new Error('PMTiles: tile ids are not in order');
    last += delta;
    const runLength = readVarint(bytes, pos);
    const length = readVarint(bytes, pos);
    const offset = offsetFromValue(readVarint(bytes, pos), k, entries);
    entries.push({ tileId: last, offset, length, runLength });
  }
  return { entries, end: pos.i };
}

/** Tolerant layout without a leading count: (tile id delta, run length, length, offset) until the end. */
function decodeInterleavedNoCount(bytes: Uint8Array): Decoded {
  const pos = { i: 0 };
  const entries: PmtilesEntry[] = [];
  let last = 0;
  while (pos.i < bytes.length) {
    const delta = readVarint(bytes, pos);
    if (entries.length > 0 && delta < 1) throw new Error('PMTiles: tile ids are not in order');
    last += delta;
    const runLength = readVarint(bytes, pos);
    const length = readVarint(bytes, pos);
    const offset = offsetFromValue(readVarint(bytes, pos), entries.length, entries);
    entries.push({ tileId: last, offset, length, runLength });
    if (entries.length > 65_536) throw new Error('PMTiles: too many directory entries');
  }
  return { entries, end: pos.i };
}

/** Sizes of the tile data and leaf directory sections, used to reject a wrong directory layout. */
export type DirectoryLimits = {
  tileDataLength?: number;
  leafDirsLength?: number;
};

function plausible(decoded: Decoded, total: number, limits: DirectoryLimits): boolean {
  if (decoded.end !== total) return false;
  const list = decoded.entries;
  if (list.length === 0) return false;
  for (let k = 0; k < list.length; k++) {
    const e = list[k];
    if (!Number.isInteger(e.tileId) || e.tileId < 0) return false;
    if (!Number.isInteger(e.offset) || e.offset < 0) return false;
    if (!Number.isInteger(e.length) || e.length < 1) return false;
    if (!Number.isInteger(e.runLength) || e.runLength < 0) return false;
    if (k > 0) {
      // A run covers tile ids tileId .. tileId + runLength - 1, so the next entry must start
      // after it (a leaf entry covers at least its own first tile). This also tells the
      // grouped and per-entry layouts apart when both happen to parse.
      const prev = list[k - 1];
      if (e.tileId < prev.tileId + Math.max(1, prev.runLength)) return false;
    }
    if (e.runLength === 0) {
      // Leaf directory: it lives in the leaf directory section.
      if (limits.leafDirsLength != null && e.offset + e.length > limits.leafDirsLength) return false;
    } else if (limits.tileDataLength != null && e.offset + e.length * e.runLength > limits.tileDataLength) {
      // Tile entry: its run of blobs must fit inside the tile data section.
      return false;
    }
  }
  return true;
}

/**
 * Decodes one uncompressed directory. The PMTiles v3 grouped layout is tried
 * first; the simpler per-entry layouts are accepted too when the grouped read
 * does not give a complete, ordered directory that fits the archive sections.
 * Pass the section sizes (`limits`) whenever they are known; they tell the
 * layouts apart.
 */
export function parseDirectory(bytes: Uint8Array, limits: DirectoryLimits = {}): PmtilesEntry[] {
  for (const attempt of [decodeGrouped, decodeInterleaved, decodeInterleavedNoCount]) {
    try {
      const decoded = attempt(bytes);
      if (plausible(decoded, bytes.length, limits)) return decoded.entries;
    } catch {
      // Try the next layout.
    }
  }
  throw new Error('PMTiles: directory could not be decoded');
}

function findEntry(entries: PmtilesEntry[], id: number): PmtilesEntry | null {
  // Last entry whose first tile id is <= id.
  let lo = 0;
  let hi = entries.length - 1;
  let found: PmtilesEntry | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const e = entries[mid];
    if (e.tileId <= id) {
      found = e;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

// ---------------------------------------------------------------------------
// Header, gzip and archive
// ---------------------------------------------------------------------------

function toBytes(input: ArrayBuffer | Uint8Array): Uint8Array {
  return input instanceof Uint8Array ? input : new Uint8Array(input);
}

/** Parses the 127-byte PMTiles v3 header. Offsets and lengths are kept in bytes; positions in degrees. */
export function parseHeader(input: ArrayBuffer | Uint8Array): PmtilesHeader {
  const bytes = toBytes(input);
  if (bytes.length < PMTILES_HEADER_BYTES) throw new Error('PMTiles: file is shorter than the 127-byte header');
  let magic = '';
  for (let i = 0; i < 7; i++) magic += String.fromCharCode(bytes[i]);
  if (magic !== 'PMTiles') throw new Error('PMTiles: wrong magic number (this is not a PMTiles file)');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const version = view.getUint8(7);
  if (version !== 3) throw new Error(`PMTiles: archive version ${version} is not supported (need version 3)`);
  const u64 = (offset: number): number => Number(view.getBigUint64(offset, true));
  const e7 = (offset: number): number => view.getInt32(offset, true) / 10_000_000;
  return {
    version,
    rootDirOffset: u64(8),
    rootDirLength: u64(16),
    metadataOffset: u64(24),
    metadataLength: u64(32),
    leafDirsOffset: u64(40),
    leafDirsLength: u64(48),
    tileDataOffset: u64(56),
    tileDataLength: u64(64),
    addressedTiles: u64(72),
    tileEntries: u64(80),
    tileContents: u64(88),
    clustered: view.getUint8(96) === 1,
    internalCompression: view.getUint8(97),
    tileCompression: view.getUint8(98),
    tileType: view.getUint8(99),
    minZoom: view.getUint8(100),
    maxZoom: view.getUint8(101),
    minLon: e7(102),
    minLat: e7(106),
    maxLon: e7(110),
    maxLat: e7(114),
    centerZoom: view.getUint8(118),
    centerLon: e7(119),
    centerLat: e7(123),
  };
}

function isGzip(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

/**
 * Gunzips bytes with the platform `DecompressionStream` (browsers and Node 22).
 * Throws a clear error where the API is missing.
 */
export async function gunzipBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('PMTiles: this browser cannot decompress gzip data (DecompressionStream is missing)');
  }
  try {
    const stream = new Blob([bytes as unknown as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'));
    const out = await new Response(stream).arrayBuffer();
    return new Uint8Array(out);
  } catch (err) {
    throw new Error(`PMTiles: gzip data is damaged (${err instanceof Error ? err.message : String(err)})`);
  }
}

/**
 * Decompresses one section if needed. The header code decides (2 = gzip), and
 * the gzip magic bytes are also checked so an archive that labels its gzip
 * sections as uncompressed still opens.
 */
async function maybeGunzip(bytes: Uint8Array, compression: number): Promise<Uint8Array> {
  if (compression === PMTILES_COMPRESSION.brotli || compression === PMTILES_COMPRESSION.zstd) {
    throw new Error(`PMTiles: compression code ${compression} is not supported (only none and gzip are read)`);
  }
  if (compression === PMTILES_COMPRESSION.gzip || isGzip(bytes)) return gunzipBytes(bytes);
  return bytes;
}

function sliceBytes(buf: ArrayBuffer, offset: number, length: number, what: string): Uint8Array {
  if (!Number.isFinite(offset) || !Number.isFinite(length) || offset < 0 || length < 0 || offset + length > buf.byteLength) {
    throw new Error(`PMTiles: ${what} range ${offset}+${length} is outside the archive (${buf.byteLength} bytes)`);
  }
  return new Uint8Array(buf, offset, length);
}

/** Opens a PMTiles v3 archive that is already in memory. */
export async function openPmtiles(buf: ArrayBuffer): Promise<PmtilesArchive> {
  const header = parseHeader(buf);
  const decoder = new TextDecoder();

  let metadata: PmtilesMetadata | null = null;
  if (header.metadataLength > 0) {
    const raw = sliceBytes(buf, header.metadataOffset, header.metadataLength, 'metadata');
    const plain = await maybeGunzip(raw, header.internalCompression);
    try {
      const parsed: unknown = JSON.parse(decoder.decode(plain));
      metadata = parsed && typeof parsed === 'object' ? (parsed as PmtilesMetadata) : null;
    } catch {
      metadata = null;
    }
  }

  const dirCache = new Map<string, Promise<PmtilesEntry[]>>();
  const readDirectory = (offset: number, length: number): Promise<PmtilesEntry[]> => {
    const key = `${offset}:${length}`;
    const cached = dirCache.get(key);
    if (cached) return cached;
    const pending = (async () => {
      const raw = sliceBytes(buf, offset, length, 'directory');
      const plain = await maybeGunzip(raw, header.internalCompression);
      const entries = parseDirectory(plain, {
        tileDataLength: header.tileDataLength,
        leafDirsLength: header.leafDirsLength,
      });
      if (entries.length === 0) throw new Error('PMTiles: empty directory');
      return entries;
    })();
    dirCache.set(key, pending);
    pending.catch(() => dirCache.delete(key));
    return pending;
  };

  // Root directory is read once up front so a damaged archive fails at open time.
  const rootDir = await readDirectory(header.rootDirOffset, header.rootDirLength);

  const tile = async (z: number, x: number, y: number): Promise<Uint8Array | null> => {
    if (!Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y)) return null;
    if (z < 0 || z > 26) return null;
    const size = 1 << z;
    if (x < 0 || y < 0 || x >= size || y >= size) return null;
    if (z < header.minZoom || z > header.maxZoom) return null;
    const id = tileId(z, x, y);
    let entries = rootDir;
    let entry = findEntry(entries, id);
    let depth = 0;
    while (entry && entry.runLength === 0) {
      depth += 1;
      if (depth > 8) throw new Error('PMTiles: leaf directories are nested too deeply');
      entries = await readDirectory(header.leafDirsOffset + entry.offset, entry.length);
      entry = findEntry(entries, id);
    }
    if (!entry) return null;
    const index = id - entry.tileId;
    if (index < 0 || index >= entry.runLength) return null;
    const offset = header.tileDataOffset + entry.offset + index * entry.length;
    if (offset < 0 || offset + entry.length > buf.byteLength) {
      throw new Error(`PMTiles: tile ${z}/${x}/${y} points outside the archive`);
    }
    const raw = new Uint8Array(buf, offset, entry.length);
    return maybeGunzip(raw, header.tileCompression);
  };

  const tileJson = (urlTemplate = 'basemap/{z}/{x}/{y}'): PmtilesTileJson => ({
    tilejson: '3.0.0',
    scheme: 'xyz',
    tiles: [urlTemplate],
    minzoom: header.minZoom,
    maxzoom: header.maxZoom,
    bounds: [header.minLon, header.minLat, header.maxLon, header.maxLat],
    center: [header.centerLon, header.centerLat, header.centerZoom],
    ...(metadata?.attribution ? { attribution: metadata.attribution } : {}),
    ...(metadata?.vector_layers ? { vector_layers: metadata.vector_layers } : {}),
    ...(metadata?.name ? { name: metadata.name } : {}),
    ...(metadata?.description ? { description: metadata.description } : {}),
    ...(metadata?.version ? { version: metadata.version } : {}),
  });

  return { header, metadata, tile, tileJson };
}

/**
 * Fetches a PMTiles archive and opens it. The whole file is held in memory, so
 * a browser HTTP cache or the service worker cache serves it without range
 * requests after the first visit.
 */
export async function loadPmtiles(url: string): Promise<PmtilesArchive> {
  let res: Response | null = null;
  try {
    res = await fetch(url, { cache: 'force-cache' });
  } catch {
    res = null;
  }
  if (!res || !res.ok) res = await fetch(url);
  if (!res.ok) throw new Error(`PMTiles: could not load ${url} (HTTP ${res.status})`);
  return openPmtiles(await res.arrayBuffer());
}
