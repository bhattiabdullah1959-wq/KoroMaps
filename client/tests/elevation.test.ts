import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  centreElevation, climbPerKm, decodeContours, decodeElevationGrid, elevationAt, routeElevation, sampleLine,
  type ContourFile, type ElevationMeta,
} from '../src/data/elevation.ts';

type Pt = [number, number];

function encode(coords: Pt[]): string {
  let out = '';
  let prevLng = 0;
  let prevLat = 0;
  for (const [lng, lat] of coords) {
    const ilng = Math.round(lng * 1e5);
    const ilat = Math.round(lat * 1e5);
    for (const delta of [ilng - prevLng, ilat - prevLat]) {
      let v = delta < 0 ? ~(delta << 1) : delta << 1;
      while (v >= 0x20) {
        out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
        v >>= 5;
      }
      out += String.fromCharCode(v + 63);
    }
    prevLng = ilng;
    prevLat = ilat;
  }
  return out;
}

/** Builds a grid 0.0025 degrees apart with the given rows (north first). */
function grid(rows: number[][], west = 144, north = -37.4): ReturnType<typeof decodeElevationGrid> {
  const cols = rows[0].length;
  const meta: ElevationMeta = {
    format: 'koro-elevation-1',
    licence: 'test',
    attribution: 'test',
    source: 'test',
    retrieved: '2026-12-24',
    bbox: [west, north - (rows.length - 1) * 0.0025, west + (cols - 1) * 0.0025, north],
    cols,
    rows: rows.length,
    spacing: 0.0025,
    encoding: 'int16le',
    scale: 1,
    nodata: -32768,
    data: 'test.bin.gz',
    min: Math.min(...rows.flat()),
    max: Math.max(...rows.flat()),
  };
  const raw = new Uint8Array(cols * rows.length * 2);
  const view = new DataView(raw.buffer);
  let i = 0;
  for (const row of rows) for (const v of row) view.setInt16(i++ * 2, v, true);
  return decodeElevationGrid(meta, raw);
}

test('the grid decodes little-endian int16 values and interpolates between posts', () => {
  const g = grid([[100, 200, 300], [100, 200, 300], [100, 200, 300]]);
  assert.equal(elevationAt(g, 144, -37.4), 100, 'north-west corner');
  const east = elevationAt(g, 144.0025, -37.4);
  assert.ok(east !== null && Math.abs(east - 200) < 1e-6, `second post: ${east}`);
  const last = elevationAt(g, 144.005, -37.4);
  assert.ok(last !== null && Math.abs(last - 300) < 1e-6, `east post: ${last}`);
  const mid = elevationAt(g, 144.00375, -37.4);
  assert.ok(mid !== null && Math.abs(mid - 250) < 1e-6, `half way between 200 and 300: ${mid}`);
  const south = elevationAt(g, 144, -37.4 - 0.005);
  assert.equal(south, 100, 'south edge');
});

test('sea cells clamped below zero read 0 m, and points outside the grid read null', () => {
  const g = grid([[-100, 20, 40], [-100, 20, 40], [-100, 20, 40]]);
  assert.equal(elevationAt(g, 144, -37.4), 0);
  assert.equal(elevationAt(g, 143.9, -37.4), null);
  assert.equal(elevationAt(g, 144, -38), null);
});

test('a downhill route reports descent, a low point and zero climb', () => {
  const g = grid([[0, 20, 40, 60, 80], [0, 20, 40, 60, 80], [0, 20, 40, 60, 80], [0, 20, 40, 60, 80], [0, 20, 40, 60, 80]]);
  const uphill = routeElevation(g, [[144, -37.405], [144.01, -37.405]]);
  assert.ok(uphill);
  assert.equal(uphill.minM, 0);
  assert.equal(uphill.maxM, 80);
  assert.equal(uphill.gainM, 80);
  assert.equal(uphill.lossM, 0);
  assert.ok(uphill.maxGradePct > 8 && uphill.maxGradePct < 10, `steepest ${uphill.maxGradePct}%`);
  assert.ok(climbPerKm(uphill) > 85 && climbPerKm(uphill) < 95, `climb per km ${climbPerKm(uphill)}`);
  const downhill = routeElevation(g, [[144.01, -37.405], [144, -37.405]]);
  assert.ok(downhill);
  assert.equal(downhill.gainM, 0);
  assert.equal(downhill.lossM, 80);
});

test('a flat route has no climb and no steepness; a route off the grid is null', () => {
  const g = grid([[50, 50, 50], [50, 50, 50], [50, 50, 50]]);
  const flat = routeElevation(g, [[144, -37.405], [144.005, -37.405]]);
  assert.ok(flat);
  assert.equal(flat.gainM, 0);
  assert.equal(flat.lossM, 0);
  assert.equal(flat.maxGradePct, 0);
  assert.equal(routeElevation(g, [[143, -37], [144, -37]]), null);
});

test('sampleLine walks a line every step and keeps both ends', () => {
  const pts = sampleLine([[144, -37.8], [144.01, -37.8]], 50);
  assert.ok(pts.length > 15 && pts.length < 22, `points ${pts.length}`);
  assert.deepEqual(pts[0], [144, -37.8]);
  assert.deepEqual(pts[pts.length - 1], [144.01, -37.8]);
});

test('contours decode to lines with elevation and the index flag', () => {
  const file: ContourFile = {
    format: 'koro-contours-1',
    licence: 'test',
    attribution: 'Terrain: Mapzen terrain tiles',
    source: 'test',
    retrieved: '2026-12-24',
    bbox: [140.95, -39.2, 150.1, -33.98],
    interval: 100,
    index: 500,
    levels: [100, 150, 500],
    ways: [
      [encode([[144, -37.8], [144.01, -37.8]]), 0],
      [encode([[144, -37.81], [144.01, -37.81]]), 1],
      [encode([[144, -37.82], [144.01, -37.82], [144.01, -37.83]]), 2],
      ['', 0],
    ],
  };
  const c = decodeContours(file);
  assert.equal(c.lines.length, 3);
  assert.deepEqual(c.lines.map((l) => l.properties), [
    { e: 100, i: false },
    { e: 150, i: false },
    { e: 500, i: true },
  ]);
  assert.equal(c.interval, 100);
  assert.equal(c.indexEvery, 500);
  assert.equal(c.lines[2].geometry.coordinates.length, 3);
});

test('centre elevation rounds to the nearest metre and handles a missing grid', () => {
  const g = grid([[100, 200, 300], [100, 200, 300], [100, 200, 300]]);
  assert.equal(centreElevation(g, { lng: 144.00125, lat: -37.4 }), 150);
  assert.equal(centreElevation(null, { lng: 144, lat: -37.4 }), null);
  assert.equal(centreElevation(g, null), null);
});

test('the real elevation fixtures decode and cover Victoria', () => {
  const meta = JSON.parse(readFileSync(new URL('../public/fixtures/victoria-elevation.json', import.meta.url), 'utf8')) as ElevationMeta;
  assert.equal(meta.format, 'koro-elevation-1');
  assert.equal(meta.cols, 3661);
  assert.equal(meta.rows, 2089);
  assert.equal(meta.spacing, 0.0025);
  const contours = JSON.parse(readFileSync(new URL('../public/fixtures/victoria-contours.json', import.meta.url), 'utf8')) as ContourFile;
  assert.equal(contours.format, 'koro-contours-1');
  assert.equal(contours.interval, 100);
  assert.ok(contours.ways.length > 1000, `contour ways ${contours.ways.length}`);
  const c = decodeContours(contours);
  assert.ok(c.lines.length > 1000);
  assert.ok(c.lines.every((l) => l.properties.e > 0 && l.properties.e % 100 === 0));
  assert.ok(c.lines.some((l) => l.properties.i));
});
