import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodePolyline, decodeTrails, type TrailFile } from '../src/data/trails.ts';
import { buildFastGraph, nearestNodesFast, routeFast } from '../src/data/fastgraph.ts';
import type { RoadFeature, RoadProps } from '../src/data/network.ts';

type Pt = [number, number];

/** Encoder for the test fixture only; the real one lives in scripts/fetch-victoria-trails.py. */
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

/** Small synthetic tests keep the start/goal reach tight so a straight-line approach cannot replace a path. */
const near = { startMaxM: 40, goalMaxM: 40 };
const way = (coords: Pt[], props: Partial<RoadProps> = {}): RoadFeature => ({
  type: 'Feature',
  geometry: { type: 'LineString', coordinates: coords },
  properties: { highway: 'path', class: 'local', oneway: false, ...props },
});

test('polyline decoding round-trips [lng, lat] at 5 decimals', () => {
  const pts: Pt[] = [[144.96, -37.8], [144.96123, -37.80123], [144.97, -37.79], [145.0, -37.75]];
  assert.deepEqual(decodePolyline(encode(pts)), pts);
  assert.deepEqual(decodePolyline(encode([pts[0]])), [pts[0]]);
});

test('decodeTrails turns flags into road properties and keeps off-road lines for the map', () => {
  const A: Pt = [144.96, -37.8];
  const B: Pt = [144.97, -37.8];
  const C: Pt = [144.98, -37.8];
  const file: TrailFile = {
    format: 'michi-trails-1',
    licence: 'ODbL-1.0',
    attribution: '© OpenStreetMap contributors',
    source: 'https://www.openstreetmap.org/copyright',
    retrieved: '2026-12-15',
    kinds: ['path', 'track', 'primary'],
    names: ['', 'Main Yarra Trail'],
    // path: rough + no bikes + one-way, named; track: rough + no walkers + drawn reversed; primary: plain road
    ways: [
      [encode([A, B]), 0, 1 | 2 | 8, 1],
      [encode([B, C]), 1, 1 | 4 | 16, 0],
      [encode([A, C]), 2, 8, 0],
    ],
    trails: [[1, 144.96, -37.8, 0, 5500]],
  };
  const trails = decodeTrails(file);
  assert.equal(trails.features.length, 3);
  const [path, track, road] = trails.features;
  assert.equal(path.properties.highway, 'path');
  assert.equal(path.properties.name, 'Main Yarra Trail');
  assert.equal(path.properties.rough, true);
  assert.equal(path.properties.noBike, true);
  assert.equal(path.properties.oneway, true);
  assert.equal(path.properties.offroad, true);
  assert.deepEqual(path.geometry.coordinates, [A, B]);
  assert.equal(track.properties.rough, true);
  assert.equal(track.properties.noWalk, true);
  assert.equal(track.properties.reversed, true);
  assert.equal(track.properties.oneway, false);
  assert.equal(track.properties.offroad, true);
  assert.equal(road.properties.class, 'primary');
  assert.equal(road.properties.offroad, undefined);
  assert.equal(trails.lines.length, 2, 'only the trail and track go in the map layer, not the connector road');
  assert.equal(trails.lines[0].properties.trail, 'path');
});

test('compact graph: walkers may go either way on a one-way street; bikes may not', () => {
  const A: Pt = [144.9, -37.8];
  const B: Pt = [144.91, -37.8];
  const g = buildFastGraph([way([A, B], { highway: 'residential', oneway: true })], { twoWay: true });
  const bikeBack = routeFast(g, B, A, { profile: 'mtb', fixedSpeedKph: 16, ...near });
  assert.equal(bikeBack, null, 'no bike route against a one-way street');
  const walkBack = routeFast(g, B, A, { profile: 'walk', fixedSpeedKph: 5, ...near });
  assert.ok(walkBack, 'walkers may walk against the one-way');
  assert.ok(Math.abs(walkBack.distanceM - 880) < 20, 'about 880 m');
  assert.ok(walkBack.coordinates.length >= 2);
});

test('compact graph: road bikes skip rough tracks and steps; mountain bikes use them', () => {
  const A: Pt = [144.9, -37.8];
  const B: Pt = [144.91, -37.8];
  const C: Pt = [144.92, -37.8];
  // A rough track A-B with a sealed road A-C-B as the alternative.
  const g = buildFastGraph([
    way([A, B], { highway: 'track', rough: true, offroad: true }),
    way([A, C], { highway: 'residential' }),
    way([C, B], { highway: 'residential' }),
  ]);
  const mtb = routeFast(g, A, B, { profile: 'mtb', fixedSpeedKph: 16, ...near })!;
  assert.ok(mtb);
  assert.ok(mtb.offroadM > 800, `mountain bike takes the rough track, offroad ${Math.round(mtb.offroadM)} m`);
  assert.ok(mtb.distanceM < 1000, 'the direct track is the shortest way');
  assert.ok(Math.abs(mtb.durationS - mtb.distanceM / (16 / 3.6)) < 1, 'time is distance over the stated pace');

  const road = routeFast(g, A, B, { profile: 'roadbike', fixedSpeedKph: 22, ...near })!;
  assert.ok(road);
  assert.equal(road.offroadM, 0, 'road bikes stay off the rough track');
  assert.ok(road.coordinates.some((c) => c[0] === C[0] && c[1] === C[1]), 'the road bike goes through the sealed road point');
});

test('compact graph: bikes skip footways that are not shared; walkers use them', () => {
  const A: Pt = [144.9, -37.8];
  const B: Pt = [144.91, -37.8];
  const C: Pt = [144.92, -37.8];
  const N: Pt = [144.91, -37.79]; // the cycleway bends north, so it is longer than the straight footway
  const g = buildFastGraph([
    way([A, B], { highway: 'footway', noBike: true, offroad: true }),
    way([B, C], { highway: 'footway', noBike: true, offroad: true }),
    way([A, N, C], { highway: 'cycleway', offroad: true }),
  ]);
  const mtb = routeFast(g, A, C, { profile: 'mtb', fixedSpeedKph: 16, ...near })!;
  assert.ok(mtb);
  assert.ok(mtb.coordinates.some((c) => c[0] === N[0] && c[1] === N[1]), 'mountain bike takes the shared path around the footway');
  assert.ok(!mtb.coordinates.some((c) => c[0] === B[0] && c[1] === B[1]));
  assert.ok(mtb.distanceM > 2600, 'the shared path is the longer way');
  const walk = routeFast(g, A, C, { profile: 'walk', fixedSpeedKph: 5, ...near })!;
  assert.ok(walk);
  assert.ok(walk.coordinates.some((c) => c[0] === B[0] && c[1] === B[1]), 'walker takes the direct footway');
  assert.ok(Math.abs(walk.distanceM - 1760) < 30);
});

test('compact graph: a junction in the middle of a way connects the branch', () => {
  const A: Pt = [144.9, -37.8];
  const B: Pt = [144.91, -37.8];
  const C: Pt = [144.92, -37.8];
  const D: Pt = [144.91, -37.79];
  // A-B-C is one way with B in its middle; the branch D-B meets it at B.
  const g = buildFastGraph([way([A, B, C], { highway: 'cycleway', offroad: true }), way([D, B], { highway: 'cycleway', offroad: true })]);
  const r = routeFast(g, D, C, { profile: 'mtb', fixedSpeedKph: 16, ...near })!;
  assert.ok(r, 'the branch connects at the shared middle point');
  assert.ok(r.coordinates.some((c) => c[0] === B[0] && c[1] === B[1]));
});

test('compact graph: an isolated stub near the start does not block a ride', () => {
  const A: Pt = [144.9, -37.8];
  const B: Pt = [144.91, -37.8];
  const stub: Pt = [144.9, -37.8001]; // 11 m from the start, connected to nothing else
  const g = buildFastGraph([
    way([A, B], { highway: 'cycleway', offroad: true }),
    way([stub, [144.9001, -37.8002]], { highway: 'path', offroad: true }),
  ]);
  const near = nearestNodesFast(g, A, 12, 1000);
  assert.ok(near.length >= 2);
  const r = routeFast(g, A, B, { profile: 'mtb', fixedSpeedKph: 16, ...near });
  assert.ok(r, 'the router starts on the connected trail, not the isolated stub');
  assert.ok(Math.abs(r.distanceM - 880) < 20);
});

test('compact graph: a ride starts on a road when the start sits in a footway-only cluster', () => {
  const S: Pt = [144.9, -37.8];
  const footEnd: Pt = [144.901, -37.8]; // 88 m east, joined only to more footway
  const road: Pt = [144.9, -37.7982]; // 200 m north on a cycleway
  const far: Pt = [144.91, -37.7982]; // the cycleway runs 880 m east
  const g = buildFastGraph([
    way([S, footEnd], { highway: 'footway', noBike: true, offroad: true }),
    way([road, far], { highway: 'cycleway', offroad: true }),
  ]);
  // Every node within 250 m of the start is footway that bikes may not use.
  const mtb = routeFast(g, S, far, { profile: 'mtb', fixedSpeedKph: 16 });
  assert.ok(mtb, 'the mountain bike starts on the nearest road instead of failing');
  assert.ok(Math.abs(mtb.distanceM - 1080) < 30, `about 200 m to the road plus 880 m along it, got ${Math.round(mtb.distanceM)} m`);
  assert.ok(mtb.coordinates.some((c) => c[0] === road[0] && c[1] === road[1]), 'the ride joins the cycleway');
  const roadBike = routeFast(g, S, far, { profile: 'roadbike', fixedSpeedKph: 22 });
  assert.ok(roadBike, 'the road bike also starts on the nearest road');
});

test('compact graph: a ride ends at a road when the goal sits in a footway-only cluster', () => {
  const A: Pt = [144.9, -37.8];
  const B: Pt = [144.91, -37.8];
  const gate: Pt = [144.905, -37.7982]; // 200 m north of the cycleway, on a footway only
  const g = buildFastGraph([
    way([A, B], { highway: 'cycleway', offroad: true }),
    way([gate, B], { highway: 'footway', noBike: true, offroad: true }),
  ]);
  const mtb = routeFast(g, A, gate, { profile: 'mtb', fixedSpeedKph: 16 });
  assert.ok(mtb, 'the mountain bike reaches the nearest road and walks the short way to the goal');
  const last = mtb.coordinates[mtb.coordinates.length - 1];
  assert.deepEqual(last, gate, 'the route finishes at the goal');
  const walk = routeFast(g, B, gate, { profile: 'walk', fixedSpeedKph: 5, ...near });
  assert.ok(walk, 'a walker still uses the footway as a goal');
});

test('the real fixture holds statewide trails and gives a real ride to Warburton', () => {
  const fixtures = '../public/fixtures/';
  const raw = JSON.parse(readFileSync(new URL(`${fixtures}victoria-trails.json`, import.meta.url), 'utf8')) as TrailFile;
  assert.equal(raw.format, 'michi-trails-1');
  assert.ok(raw.ways.length > 200_000, `expected the statewide network, got ${raw.ways.length} ways`);
  assert.ok(raw.names.includes('Main Yarra Trail'), 'named trails keep their names');
  assert.ok(raw.trails.length > 1000, 'named trails are offered as destinations');
  const heads = JSON.parse(readFileSync(new URL(`${fixtures}victoria-trail-heads.json`, import.meta.url), 'utf8'));
  assert.ok(heads.features.some((f: { properties: { name: string } }) => f.properties.name === 'Main Yarra Trail'));

  const trails = decodeTrails(raw);
  const cbd = JSON.parse(readFileSync(new URL(`${fixtures}melbourne.geojson`, import.meta.url), 'utf8')).features as RoadFeature[];
  const hw = JSON.parse(readFileSync(new URL(`${fixtures}victoria-highways.geojson`, import.meta.url), 'utf8')).features as RoadFeature[];
  const graph = buildFastGraph([...cbd, ...hw, ...trails.features], { twoWay: true });
  const towns = JSON.parse(readFileSync(new URL(`${fixtures}victoria-towns.geojson`, import.meta.url), 'utf8')).features;
  const warburton = towns.find((f: { properties: { name: string } }) => f.properties.name === 'Warburton');
  assert.ok(warburton, 'Warburton is in the town list');
  const at = warburton.geometry.coordinates as Pt;
  const origin: Pt = [144.969, -37.8165];

  const mtb = routeFast(graph, origin, at, { profile: 'mtb', fixedSpeedKph: 16 })!;
  assert.ok(mtb, 'a mountain bike route to Warburton exists');
  assert.ok(mtb.distanceM > 55_000 && mtb.distanceM < 95_000, `Warburton is about 70 km by trail and road, got ${Math.round(mtb.distanceM / 1000)} km`);
  assert.ok(mtb.offroadM > 3000, `the route uses real off-road trail, got ${Math.round(mtb.offroadM)} m`);
  assert.equal(mtb.freewayM, 0);
  assert.ok(mtb.durationS > 3600 * 3, 'hours by mountain bike');

  const road = routeFast(graph, origin, at, { profile: 'roadbike', fixedSpeedKph: 22 })!;
  assert.ok(road && road.distanceM > 20_000, 'road bike reaches Warburton too');
  assert.ok(road.durationS < mtb.durationS, 'road bike at 22 km/h is quicker than mountain bike at 16 km/h');
});
