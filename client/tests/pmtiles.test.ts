import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import {
  PMTILES_COMPRESSION, gunzipBytes, hilbertIndex, loadPmtiles, openPmtiles, parseDirectory, parseHeader, tileId,
  type PmtilesEntry,
} from '../src/map/pmtiles.ts';

// ---------------------------------------------------------------------------
// Synthetic PMTiles v3 builder
// ---------------------------------------------------------------------------

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

function varint(n: number): number[] {
  const out: number[] = [];
  let value = n;
  while (value >= 128) {
    out.push((value % 128) | 0x80);
    value = Math.floor(value / 128);
  }
  out.push(value);
  return out;
}

/** PMTiles v3 layout: count, deltas, run lengths, lengths, offsets. */
function encodeGrouped(entries: PmtilesEntry[]): Uint8Array {
  const out: number[] = [...varint(entries.length)];
  let last = 0;
  for (const e of entries) { out.push(...varint(e.tileId - last)); last = e.tileId; }
  for (const e of entries) out.push(...varint(e.runLength));
  for (const e of entries) out.push(...varint(e.length));
  entries.forEach((e, i) => {
    const prev = entries[i - 1];
    const contiguous = i > 0 && e.offset === prev.offset + prev.length;
    out.push(...varint(contiguous ? 0 : e.offset + 1));
  });
  return Uint8Array.from(out);
}

/** Simpler layout: count (optional), then (delta, run length, length, offset) per entry. */
function encodeInterleaved(entries: PmtilesEntry[], withCount = true): Uint8Array {
  const out: number[] = withCount ? [...varint(entries.length)] : [];
  let last = 0;
  entries.forEach((e, i) => {
    const prev = entries[i - 1];
    const contiguous = i > 0 && e.offset === prev.offset + prev.length;
    out.push(...varint(e.tileId - last)); last = e.tileId;
    out.push(...varint(e.runLength), ...varint(e.length), ...varint(contiguous ? 0 : e.offset + 1));
  });
  return Uint8Array.from(out);
}

type SyntheticTile = { z: number; x: number; y: number; bytes: Uint8Array };

type ArchiveOptions = {
  tiles: SyntheticTile[];
  /** Put every tile after the first in a leaf directory. */
  useLeaf?: boolean;
  /** Directory layout: PMTiles v3 grouped (default) or the simpler per-entry layouts. */
  dirLayout?: 'grouped' | 'interleaved' | 'interleaved-nocount';
  /** Compression codes written to the header (1 none, 2 gzip). */
  dirCompression?: number;
  tileCompression?: number;
  /** Actually gzip the directory and metadata bytes, or the tile bytes. Defaults: code === 2. */
  gzipDirs?: boolean;
  gzipTiles?: boolean;
  metadata?: Record<string, unknown>;
  minZoom?: number;
  maxZoom?: number;
  centerZoom?: number;
};

function buildArchive(opts: ArchiveOptions): ArrayBuffer {
  const compressDirs = opts.gzipDirs ?? opts.dirCompression === PMTILES_COMPRESSION.gzip;
  const compressTiles = opts.gzipTiles ?? opts.tileCompression === PMTILES_COMPRESSION.gzip;
  const dirCode = opts.dirCompression ?? PMTILES_COMPRESSION.none;
  const tileCode = opts.tileCompression ?? PMTILES_COMPRESSION.none;
  const layout = opts.dirLayout ?? 'grouped';
  const encodeDir = (entries: PmtilesEntry[]) => {
    const plain = layout === 'grouped' ? encodeGrouped(entries)
      : layout === 'interleaved' ? encodeInterleaved(entries, true)
        : encodeInterleaved(entries, false);
    return compressDirs ? new Uint8Array(gzipSync(plain)) : plain;
  };

  // Tile blobs are stored in ascending tile id order (clustered).
  const sorted = opts.tiles
    .map((t) => ({ ...t, id: tileId(t.z, t.x, t.y) }))
    .sort((a, b) => a.id - b.id);
  const blobs: Uint8Array[] = [];
  const entries: PmtilesEntry[] = [];
  let offset = 0;
  for (const t of sorted) {
    const blob = compressTiles ? new Uint8Array(gzipSync(t.bytes)) : t.bytes;
    blobs.push(blob);
    entries.push({ tileId: t.id, offset, length: blob.length, runLength: 1 });
    offset += blob.length;
  }
  const tileData = concat(...blobs);

  let rootEntries: PmtilesEntry[];
  let leafBytes = new Uint8Array(0);
  if (opts.useLeaf && entries.length > 1) {
    const leaf = encodeDir(entries.slice(1));
    leafBytes = leaf;
    rootEntries = [entries[0], { tileId: entries[1].tileId, offset: 0, length: leaf.length, runLength: 0 }];
  } else {
    rootEntries = entries;
  }
  const rootBytes = encodeDir(rootEntries);
  const metaPlain = new TextEncoder().encode(JSON.stringify(opts.metadata ?? {
    name: 'Test basemap',
    attribution: '© OpenStreetMap contributors',
    version: '1',
    vector_layers: [{ id: 'water' }, { id: 'parks' }, { id: 'urban' }, { id: 'rivers' }, { id: 'roads' }],
  }));
  const metaBytes = compressDirs ? new Uint8Array(gzipSync(metaPlain)) : metaPlain;

  const rootOffset = 127;
  const metadataOffset = rootOffset + rootBytes.length;
  const leafOffset = metadataOffset + metaBytes.length;
  const tileDataOffset = leafOffset + leafBytes.length;
  const total = tileDataOffset + tileData.length;

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  out.set(new TextEncoder().encode('PMTiles'), 0);
  view.setUint8(7, 3);
  view.setBigUint64(8, BigInt(rootOffset), true);
  view.setBigUint64(16, BigInt(rootBytes.length), true);
  view.setBigUint64(24, BigInt(metadataOffset), true);
  view.setBigUint64(32, BigInt(metaBytes.length), true);
  view.setBigUint64(40, BigInt(leafOffset), true);
  view.setBigUint64(48, BigInt(leafBytes.length), true);
  view.setBigUint64(56, BigInt(tileDataOffset), true);
  view.setBigUint64(64, BigInt(tileData.length), true);
  view.setBigUint64(72, BigInt(sorted.length), true);
  view.setBigUint64(80, BigInt(sorted.length), true);
  view.setBigUint64(88, BigInt(sorted.length), true);
  view.setUint8(96, 1); // clustered
  view.setUint8(97, dirCode);
  view.setUint8(98, tileCode);
  view.setUint8(99, 1); // MVT
  const zooms = sorted.map((t) => t.z);
  view.setUint8(100, opts.minZoom ?? Math.min(...zooms));
  view.setUint8(101, opts.maxZoom ?? Math.max(...zooms));
  view.setInt32(102, Math.round(140.95 * 1e7), true);
  view.setInt32(106, Math.round(-39.2 * 1e7), true);
  view.setInt32(110, Math.round(150.1 * 1e7), true);
  view.setInt32(114, Math.round(-33.98 * 1e7), true);
  view.setUint8(118, opts.centerZoom ?? 6);
  view.setInt32(119, Math.round(145.5 * 1e7), true);
  view.setInt32(123, Math.round(-37 * 1e7), true);
  out.set(rootBytes, rootOffset);
  out.set(metaBytes, metadataOffset);
  if (leafBytes.length > 0) out.set(leafBytes, leafOffset);
  out.set(tileData, tileDataOffset);
  return out.buffer;
}

const bytes = (...values: number[]) => Uint8Array.from(values);

/** Web Mercator tile for a longitude/latitude at zoom z. */
function lngLatToTile(z: number, lng: number, lat: number): { x: number; y: number } {
  const n = 2 ** z;
  const x = Math.floor(((lng + 180) / 360) * n);
  const rad = (lat * Math.PI) / 180;
  const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
  return { x, y };
}

// ---------------------------------------------------------------------------
// Tile ids
// ---------------------------------------------------------------------------

test('tile ids follow the PMTiles Hilbert order', () => {
  assert.equal(tileId(0, 0, 0), 0);
  // Spec chapter 4.1 table for zoom 1: (0,0)=1, (0,1)=2, (1,1)=3, (1,0)=4.
  assert.equal(tileId(1, 0, 0), 1);
  assert.equal(tileId(1, 0, 1), 2);
  assert.equal(tileId(1, 1, 1), 3);
  assert.equal(tileId(1, 1, 0), 4);
  assert.equal(tileId(2, 0, 0), 5);
  // Spec chapter 4.1 example: zoom 12, x 3423, y 1763 -> 19078479.
  assert.equal(tileId(12, 3423, 1763), 19078479);
  // The Hilbert index is the tile id minus the count of smaller zooms.
  assert.equal(hilbertIndex(1, 0, 1), 1);
  assert.equal(hilbertIndex(2, 1, 1), tileId(2, 1, 1) - 5);
  assert.throws(() => tileId(1, 2, 0), /outside zoom 1/);
  assert.throws(() => tileId(1, 0, -1), /outside zoom 1/);
  assert.throws(() => tileId(27, 0, 0), /outside 0\.\.26/);
  assert.throws(() => tileId(-1, 0, 0), /outside 0\.\.26/);
});

// ---------------------------------------------------------------------------
// Header and directories
// ---------------------------------------------------------------------------

test('parseHeader reads every field of a version 3 header', () => {
  const buf = buildArchive({
    tiles: [
      { z: 2, x: 0, y: 0, bytes: bytes(1, 2, 3) },
      { z: 3, x: 4, y: 2, bytes: bytes(4, 5, 6, 7) },
    ],
    dirCompression: 2,
    tileCompression: 2,
    minZoom: 2,
    maxZoom: 3,
    centerZoom: 5,
  });
  const h = parseHeader(buf);
  assert.equal(h.version, 3);
  assert.equal(h.rootDirOffset, 127, 'root directory starts right after the header');
  assert.ok(h.rootDirLength > 0);
  assert.equal(h.metadataOffset, h.rootDirOffset + h.rootDirLength);
  assert.ok(h.metadataLength > 0);
  assert.equal(h.leafDirsOffset, h.metadataOffset + h.metadataLength);
  assert.equal(h.leafDirsLength, 0, 'flat archive has no leaf directories');
  assert.equal(h.tileDataOffset, h.leafDirsOffset);
  assert.ok(h.tileDataLength > 0);
  assert.equal(h.tileDataOffset + h.tileDataLength, buf.byteLength, 'sections fill the file');
  assert.equal(h.addressedTiles, 2);
  assert.equal(h.tileEntries, 2);
  assert.equal(h.tileContents, 2);
  assert.equal(h.clustered, true);
  assert.equal(h.internalCompression, PMTILES_COMPRESSION.gzip);
  assert.equal(h.tileCompression, PMTILES_COMPRESSION.gzip);
  assert.equal(h.tileType, 1, 'MVT vector tiles');
  assert.equal(h.minZoom, 2);
  assert.equal(h.maxZoom, 3);
  assert.ok(Math.abs(h.minLon - 140.95) < 1e-7, `minLon ${h.minLon}`);
  assert.ok(Math.abs(h.minLat - -39.2) < 1e-7, `minLat ${h.minLat}`);
  assert.ok(Math.abs(h.maxLon - 150.1) < 1e-7, `maxLon ${h.maxLon}`);
  assert.ok(Math.abs(h.maxLat - -33.98) < 1e-7, `maxLat ${h.maxLat}`);
  assert.equal(h.centerZoom, 5);
  assert.ok(Math.abs(h.centerLon - 145.5) < 1e-7);
  assert.ok(Math.abs(h.centerLat - -37) < 1e-7);
});

test('directories decode in the grouped v3 layout and the simpler per-entry layouts', () => {
  const entries: PmtilesEntry[] = [
    { tileId: 5, offset: 0, length: 10, runLength: 1 },
    { tileId: 9, offset: 40, length: 7, runLength: 0 },
    { tileId: 12, offset: 100, length: 3, runLength: 2 },
  ];
  // Section sizes tell the layouts apart: tile blobs end at 106, leaf dirs at 47.
  const limits = { tileDataLength: 106, leafDirsLength: 47 };
  assert.deepEqual(parseDirectory(encodeGrouped(entries), limits), entries);
  assert.deepEqual(parseDirectory(encodeInterleaved(entries, true), limits), entries);
  // Without the leading count the parser reads entries to the end of the buffer.
  assert.deepEqual(parseDirectory(encodeInterleaved(entries, false), limits), entries);
  // Contiguous offsets are stored as 0 and rebuilt from the previous entry.
  const contiguous: PmtilesEntry[] = [
    { tileId: 5, offset: 0, length: 10, runLength: 1 },
    { tileId: 6, offset: 10, length: 4, runLength: 1 },
  ];
  assert.deepEqual(parseDirectory(encodeGrouped(contiguous), { tileDataLength: 14, leafDirsLength: 0 }), contiguous);
  // An entry whose run of blobs overruns the tile data section is rejected.
  assert.throws(() => parseDirectory(encodeGrouped(entries), { tileDataLength: 50, leafDirsLength: 47 }), /could not be decoded/);
  assert.throws(() => parseDirectory(bytes(1, 2, 3)), /could not be decoded/);
  assert.throws(() => parseDirectory(new Uint8Array(0)), /could not be decoded/);
});

// ---------------------------------------------------------------------------
// Opening archives and reading tiles
// ---------------------------------------------------------------------------

test('a flat archive opens with uncompressed directories and tiles', async () => {
  const p00 = bytes(10, 0, 0);
  const p11 = bytes(11, 1, 1, 1);
  const p10 = bytes(12, 2, 0);
  const buf = buildArchive({
    tiles: [
      { z: 2, x: 0, y: 0, bytes: p00 },
      { z: 2, x: 1, y: 1, bytes: p11 },
      { z: 2, x: 1, y: 0, bytes: p10 },
    ],
    dirCompression: 1,
    tileCompression: 1,
  });
  const archive = await openPmtiles(buf);
  assert.equal(archive.header.leafDirsLength, 0);
  assert.equal(archive.metadata?.name, 'Test basemap');
  assert.equal(archive.metadata?.attribution, '© OpenStreetMap contributors');
  assert.deepEqual(archive.metadata?.vector_layers?.map((l) => l.id), ['water', 'parks', 'urban', 'rivers', 'roads']);
  assert.deepEqual(await archive.tile(2, 0, 0), p00);
  assert.deepEqual(await archive.tile(2, 1, 1), p11);
  assert.deepEqual(await archive.tile(2, 1, 0), p10);
  assert.equal(await archive.tile(2, 0, 1), null, 'tile not in the archive');
  assert.equal(await archive.tile(1, 0, 0), null, 'zoom below minZoom');
  assert.equal(await archive.tile(3, 0, 0), null, 'zoom above maxZoom');
  assert.equal(await archive.tile(2, 4, 0), null, 'x outside the zoom grid');
  assert.equal(await archive.tile(2, 0, -1), null, 'y outside the zoom grid');
  assert.equal(await archive.tile(2.5, 0, 0), null, 'fractional zoom');
});

test('a gzipped archive with a leaf directory serves every tile', async () => {
  const tiles = [
    { z: 2, x: 0, y: 0, bytes: bytes(1, 1, 1) },
    { z: 2, x: 1, y: 1, bytes: bytes(2, 2, 2, 2) },
    { z: 2, x: 1, y: 0, bytes: bytes(3, 3, 3, 3, 3) },
    { z: 2, x: 0, y: 1, bytes: bytes(4, 4) },
    { z: 3, x: 4, y: 2, bytes: bytes(5, 5, 5) },
  ];
  const buf = buildArchive({
    tiles,
    useLeaf: true,
    dirCompression: 2,
    tileCompression: 2,
  });
  const archive = await openPmtiles(buf);
  assert.ok(archive.header.leafDirsLength > 0, 'leaf directory section is present');
  assert.equal(archive.header.internalCompression, 2);
  assert.equal(archive.header.tileCompression, 2);
  for (const t of tiles) {
    assert.deepEqual(await archive.tile(t.z, t.x, t.y), t.bytes, `tile ${t.z}/${t.x}/${t.y}`);
  }
  assert.equal(await archive.tile(3, 4, 3), null, 'absent tile in the leaf range');
  assert.equal(await archive.tile(3, 0, 0), null, 'absent tile below the leaf range');
  // Repeated lookups use the cached directories.
  assert.deepEqual(await archive.tile(2, 1, 0), tiles[2].bytes);
});

test('simpler per-entry directories also open from an archive', async () => {
  for (const dirLayout of ['interleaved', 'interleaved-nocount'] as const) {
    const tiles = [
      { z: 2, x: 0, y: 0, bytes: bytes(7, 1) },
      { z: 2, x: 1, y: 0, bytes: bytes(7, 2, 3) },
      { z: 2, x: 1, y: 1, bytes: bytes(7, 4, 5, 6) },
    ];
    const buf = buildArchive({ tiles, useLeaf: true, dirLayout, dirCompression: 2, tileCompression: 2 });
    const archive = await openPmtiles(buf);
    for (const t of tiles) {
      assert.deepEqual(await archive.tile(t.z, t.x, t.y), t.bytes, `${dirLayout} tile ${t.z}/${t.x}/${t.y}`);
    }
    assert.equal(await archive.tile(2, 0, 1), null);
  }
});

test('gzip sections still open when the header labels them as uncompressed', async () => {
  // The gzip magic bytes decide, so an archive written with code 1 for gzip data is tolerated.
  const buf = buildArchive({
    tiles: [
      { z: 2, x: 0, y: 0, bytes: bytes(8, 8, 8) },
      { z: 2, x: 1, y: 1, bytes: bytes(9, 9) },
    ],
    useLeaf: true,
    dirCompression: 1,
    gzipDirs: true,
    tileCompression: 1,
    gzipTiles: true,
  });
  const archive = await openPmtiles(buf);
  assert.equal(archive.metadata?.name, 'Test basemap');
  assert.deepEqual(await archive.tile(2, 1, 1), bytes(9, 9));
  assert.deepEqual(await archive.tile(2, 0, 0), bytes(8, 8, 8));
});

test('bad files fail with clear errors', async () => {
  const good = buildArchive({ tiles: [{ z: 0, x: 0, y: 0, bytes: bytes(1) }] });
  await assert.rejects(openPmtiles(new ArrayBuffer(50)), /shorter than the 127-byte header/);
  const wrongMagic = good.slice(0);
  new Uint8Array(wrongMagic)[0] = 0x41;
  await assert.rejects(openPmtiles(wrongMagic), /wrong magic number/);
  const wrongVersion = good.slice(0);
  new Uint8Array(wrongVersion)[7] = 4;
  await assert.rejects(openPmtiles(wrongVersion), /version 4 is not supported/);
  const cut = good.slice(0, 140);
  await assert.rejects(openPmtiles(cut), /outside the archive|damaged|truncated|could not be decoded/);
});

test('gunzipBytes round-trips gzip data and rejects damaged input', async () => {
  const plain = new TextEncoder().encode('hello Koro Maps '.repeat(20));
  const gz = new Uint8Array(gzipSync(plain));
  assert.deepEqual(await gunzipBytes(gz), plain);
  await assert.rejects(gunzipBytes(bytes(0x1f, 0x8b, 1, 2, 3)), /damaged/);
});

test('tileJson describes the archive for a tile source', async () => {
  const buf = buildArchive({
    tiles: [{ z: 0, x: 0, y: 0, bytes: bytes(1) }, { z: 1, x: 1, y: 0, bytes: bytes(2) }],
    dirCompression: 2,
    tileCompression: 2,
  });
  const archive = await openPmtiles(buf);
  const json = archive.tileJson('basemap/{z}/{x}/{y}');
  assert.equal(json.tilejson, '3.0.0');
  assert.equal(json.scheme, 'xyz');
  assert.deepEqual(json.tiles, ['basemap/{z}/{x}/{y}']);
  assert.equal(json.minzoom, 0);
  assert.equal(json.maxzoom, 1);
  assert.ok(Math.abs(json.bounds[0] - 140.95) < 1e-7 && Math.abs(json.bounds[3] - -33.98) < 1e-7);
  assert.ok(Math.abs(json.center[0] - 145.5) < 1e-7 && Math.abs(json.center[1] - -37) < 1e-7 && json.center[2] === 6);
  assert.equal(json.attribution, '© OpenStreetMap contributors');
  assert.equal(json.name, 'Test basemap');
  assert.equal(json.version, '1');
  assert.deepEqual(json.vector_layers?.map((l) => l.id), ['water', 'parks', 'urban', 'rivers', 'roads']);
  assert.deepEqual(archive.tileJson().tiles, ['basemap/{z}/{x}/{y}']);
});

test('loadPmtiles fetches the whole file once and reports HTTP errors', async () => {
  const buf = buildArchive({
    tiles: [{ z: 0, x: 0, y: 0, bytes: bytes(4, 2) }, { z: 1, x: 1, y: 1, bytes: bytes(4, 3, 3) }],
    dirCompression: 2,
    tileCompression: 2,
  });
  const realFetch = globalThis.fetch;
  const seen: string[] = [];
  try {
    globalThis.fetch = (async (input: string | URL | Request) => {
      seen.push(String(input));
      return new Response(buf, { status: 200, headers: { 'Content-Type': 'application/vnd.pmtiles' } });
    }) as typeof fetch;
    const archive = await loadPmtiles('/fixtures/victoria-basemap.pmtiles');
    assert.deepEqual(seen, ['/fixtures/victoria-basemap.pmtiles'], 'one request for the whole file');
    assert.equal(archive.header.maxZoom, 1);
    assert.deepEqual(await archive.tile(1, 1, 1), bytes(4, 3, 3));
    globalThis.fetch = (async () => new Response('missing', { status: 404 })) as typeof fetch;
    await assert.rejects(loadPmtiles('/fixtures/none.pmtiles'), /HTTP 404/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

// ---------------------------------------------------------------------------
// The real Victoria basemap fixture (built by scripts/build-victoria-basemap.py)
// ---------------------------------------------------------------------------

const fixturePath = new URL('../public/fixtures/victoria-basemap.pmtiles', import.meta.url);
const hasFixture = existsSync(fixturePath);

test('the real Victoria basemap archive opens and holds MVT layers', { skip: hasFixture ? false : 'victoria-basemap.pmtiles is not built yet' }, async () => {
  const file = readFileSync(fixturePath);
  const buf = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer;
  const archive = await openPmtiles(buf);
  const h = archive.header;
  assert.equal(h.version, 3);
  assert.equal(h.tileType, 1, 'MVT vector tiles');
  assert.equal(h.minZoom, 0);
  assert.ok(h.maxZoom >= 12, `max zoom is ${h.maxZoom}`);
  assert.ok(h.minLon < 141.2 && h.maxLon > 149.9, `longitude bounds ${h.minLon}..${h.maxLon}`);
  assert.ok(h.minLat < -39.0 && h.maxLat > -34.2, `latitude bounds ${h.minLat}..${h.maxLat}`);
  const latin1 = (b: Uint8Array) => Buffer.from(b).toString('latin1');

  const mel = lngLatToTile(6, 144.97, -37.82);
  const t6 = await archive.tile(6, mel.x, mel.y);
  assert.ok(t6 && t6.length > 0, 'a zoom 6 tile over Melbourne exists');
  assert.ok(latin1(t6).includes('roads'), 'the zoom 6 tile has the roads layer');
  assert.ok(latin1(t6).includes('water'), 'the zoom 6 tile has the water layer');

  const bay = lngLatToTile(9, 144.9, -38.2);
  const tBay = await archive.tile(9, bay.x, bay.y);
  assert.ok(tBay && tBay.length > 0, 'a zoom 9 tile over Port Phillip Bay exists');
  assert.ok(latin1(tBay).includes('water'), 'the bay tile has the water layer');

  // The highest zoom always has a CBD tile; a zoom 13 tile must exist when the archive holds zoom 13.
  const cbdMax = lngLatToTile(h.maxZoom, 144.963, -37.814);
  const tMax = await archive.tile(h.maxZoom, cbdMax.x, cbdMax.y);
  assert.ok(tMax && tMax.length > 0, `a zoom ${h.maxZoom} tile over the CBD exists`);
  assert.ok(latin1(tMax).includes('roads'), `the zoom ${h.maxZoom} CBD tile has the roads layer`);
  if (h.maxZoom >= 13) {
    const cbd13 = lngLatToTile(13, 144.963, -37.814);
    const t13 = await archive.tile(13, cbd13.x, cbd13.y);
    assert.ok(t13 && t13.length > 0, 'a zoom 13 tile over the CBD exists');
    assert.ok(latin1(t13).includes('roads'), 'the zoom 13 CBD tile has the roads layer');
  }
  console.log(`basemap fixture: ${buf.byteLength} bytes, zoom ${h.minZoom}-${h.maxZoom}, zoom ${h.maxZoom} CBD tile ${tMax.length} bytes, compression codes internal ${h.internalCompression} tile ${h.tileCompression}`);
});
