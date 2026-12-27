import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CLOSED, FOUR_WD_ONLY, GATED, SEASONAL, assessRouteTracks, decodeTracks4wd, pointSegmentMetres, trackWarnings,
  type Track4wdFile,
} from '../src/data/tracks4wd.ts';

type Pt = [number, number];

/** Encoder for the synthetic test fixture; the real one lives in scripts/fetch-victoria-4wd.py. */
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

function fixture(ways: Track4wdFile['ways'], gates: Track4wdFile['gates'] = []): Track4wdFile {
  return {
    format: 'koro-4wd-1',
    licence: 'ODbL-1.0',
    attribution: '© OpenStreetMap contributors',
    source: 'https://www.openstreetmap.org/copyright',
    retrieved: '2026-12-24',
    bbox: [140.95, -39.2, 150.1, -33.98],
    surfaces: ['unknown', 'sealed', 'gravel', 'dirt', 'clay', 'sand', 'rock', 'mud', 'grass'],
    names: ['', 'Test Track', 'Seasonal Track'],
    ways,
    gates,
  };
}

const SIGNAL = encode([[144.9, -37.8], [144.91, -37.8], [144.92, -37.8]]);

test('the fixture decodes ways, grades, surfaces, flags and gates', () => {
  const file = fixture(
    [
      [SIGNAL, 4, 2, FOUR_WD_ONLY | GATED, 1],
      [SIGNAL, 2, 3, SEASONAL, 2],
      [SIGNAL, 0, 0, CLOSED, 0],
    ],
    [[144.91, -37.8, 1, 0], [144.92, -37.8, 2, 2]],
  );
  const data = decodeTracks4wd(file);
  assert.equal(data.lines.length, 3);
  assert.equal(data.gates.length, 2);
  const first = data.lines[0].properties;
  assert.equal(first.grade, 4);
  assert.equal(first.surface, 'gravel');
  assert.equal(first.fourWd, true);
  assert.equal(first.gated, true);
  assert.equal(first.seasonal, false);
  assert.equal(first.closed, false);
  assert.equal(first.name, 'Test Track');
  assert.equal(data.lines[1].properties.seasonal, true);
  assert.equal(data.lines[2].properties.closed, true);
  assert.equal(data.lines[2].properties.name, undefined);
  assert.equal(data.gates[0].properties.kind, 1);
  assert.equal(data.gates[1].properties.name, 'Seasonal Track');
  assert.equal(data.attribution, '© OpenStreetMap contributors (ODbL-1.0)');
});

test('a route along a grade 4 4WD-only track is flagged as unsuitable for a standard SUV', () => {
  const data = decodeTracks4wd(fixture([[SIGNAL, 4, 2, FOUR_WD_ONLY, 1]], [[144.905, -37.8, 0, 0]]));
  const route: Pt[] = [[144.9, -37.8], [144.905, -37.8], [144.91, -37.8], [144.92, -37.8]];
  const check = assessRouteTracks(data.index, route);
  assert.equal(check.verdict, 'unsuitable');
  assert.ok(check.byGrade[4] > 1500, `grade 4 metres ${check.byGrade[4]}`);
  assert.ok(check.fourWdM > 1500);
  assert.ok(check.trackM > 1500);
  assert.equal(check.worstGrade, 4);
  assert.equal(check.tracks[0].name, 'Test Track');
  const warnings = trackWarnings(check);
  assert.ok(warnings.some((w) => w.level === 'danger' && w.title.startsWith('4WD only')));
});

test('a route on a sealed or good unsealed road is clear', () => {
  const data = decodeTracks4wd(fixture([[SIGNAL, 2, 2, 0, 1]]));
  const route: Pt[] = [[144.9, -37.8], [144.92, -37.8]];
  const check = assessRouteTracks(data.index, route);
  assert.equal(check.verdict, 'clear');
  assert.deepEqual(trackWarnings(check), []);
  assert.ok(check.byGrade[2] > 1500, 'grade 2 metres counted');
});

test('a route that stays away from every track is clear', () => {
  const data = decodeTracks4wd(fixture([[SIGNAL, 5, 7, 0, 1]]));
  const route: Pt[] = [[144.9, -37.9], [144.95, -37.9]];
  const check = assessRouteTracks(data.index, route);
  assert.equal(check.verdict, 'clear');
  assert.equal(check.trackM, 0);
  assert.equal(check.worstGrade, 0);
  assert.deepEqual(check.tracks, []);
});

test('grade 3, seasonal, gated, soft surfaces and unrated tracks give warnings, not a ban', () => {
  const grade3 = decodeTracks4wd(fixture([[SIGNAL, 3, 2, 0, 1]]));
  const c3 = assessRouteTracks(grade3.index, [[144.9, -37.8], [144.92, -37.8]]);
  assert.equal(c3.verdict, 'caution');
  assert.ok(trackWarnings(c3).some((w) => w.level === 'warn' && w.title.includes('grade 3')));

  const seasonal = decodeTracks4wd(fixture([[SIGNAL, 2, 2, SEASONAL | GATED, 2]], [[144.91, -37.8, 2, 2]]));
  const cs = assessRouteTracks(seasonal.index, [[144.9, -37.8], [144.92, -37.8]]);
  assert.equal(cs.verdict, 'caution');
  const ws = trackWarnings(cs);
  assert.ok(ws.some((w) => w.title.includes('Seasonal')));
  assert.ok(ws.some((w) => w.title.includes('Gated')));

  const mud = decodeTracks4wd(fixture([[SIGNAL, 2, 7, 0, 0]]));
  const cm = assessRouteTracks(mud.index, [[144.9, -37.8], [144.92, -37.8]]);
  assert.equal(cm.verdict, 'caution');
  assert.ok(cm.softM > 1500);
  assert.ok(trackWarnings(cm).some((w) => w.title.includes('Mud, sand or rock')));

  const unrated = decodeTracks4wd(fixture([[SIGNAL, 0, 0, 0, 0]]));
  const cu = assessRouteTracks(unrated.index, [[144.9, -37.8], [144.92, -37.8]]);
  assert.equal(cu.verdict, 'caution');
  assert.ok(trackWarnings(cu).some((w) => w.title.includes('unrated')));
});

test('a track closed to public vehicles is flagged as unsuitable', () => {
  const data = decodeTracks4wd(fixture([[SIGNAL, 2, 3, CLOSED, 0]]));
  const check = assessRouteTracks(data.index, [[144.9, -37.8], [144.92, -37.8]]);
  assert.equal(check.verdict, 'unsuitable');
  assert.ok(trackWarnings(check).some((w) => w.title.includes('Not suitable') && w.detail.includes('closed to public vehicles')));
});

test('a short touch where a track crosses a road is not counted as a hazard', () => {
  const crossing = encode([[144.91, -37.81], [144.91, -37.79]]);
  const data = decodeTracks4wd(fixture([[crossing, 5, 7, 0, 0]]));
  const check = assessRouteTracks(data.index, [[144.9, -37.8], [144.92, -37.8]]);
  assert.ok(check.byGrade[5] < 60, `metres on the crossing track ${check.byGrade[5]}`);
  assert.equal(check.verdict, 'clear');
});

test('tracks that cross a road at right angles or at 45 degrees are not counted', () => {
  const north1 = encode([[144.905, -37.805], [144.905, -37.795]]);
  const north2 = encode([[144.91, -37.805], [144.91, -37.795]]);
  const north3 = encode([[144.915, -37.805], [144.915, -37.795]]);
  const diagonal = encode([[144.92, -37.802], [144.923, -37.798]]);
  const data = decodeTracks4wd(fixture([
    [north1, 4, 2, CLOSED, 0],
    [north2, 5, 7, CLOSED | FOUR_WD_ONLY, 0],
    [north3, 0, 0, CLOSED, 0],
    [diagonal, 4, 2, CLOSED, 0],
  ]));
  const check = assessRouteTracks(data.index, [[144.9, -37.8], [144.93, -37.8]]);
  assert.ok(check.trackM < 25, `track metres ${check.trackM}`);
  assert.equal(check.verdict, 'clear');
  assert.deepEqual(trackWarnings(check), []);
});

test('a route that follows a track through a bend is still counted', () => {
  const bend = encode([[144.9, -37.8], [144.92, -37.8], [144.92, -37.79]]);
  const data = decodeTracks4wd(fixture([[bend, 4, 2, FOUR_WD_ONLY, 1]]));
  const check = assessRouteTracks(data.index, [[144.9, -37.8], [144.91, -37.8], [144.92, -37.8], [144.92, -37.79]]);
  assert.equal(check.verdict, 'unsuitable');
  assert.ok(check.byGrade[4] > 2500, `grade 4 metres ${check.byGrade[4]}`);
  assert.equal(check.tracks[0].name, 'Test Track');
});

test('a track beside a main road is not counted; the same stretch on a local road is counted', () => {
  // The road runs east along the track, 5 m south of it. The track is closed and grade 4.
  const track = encode([[144.9, -37.79995], [144.92, -37.79995]]);
  const data = decodeTracks4wd(fixture([[track, 4, 2, CLOSED, 1]]));
  const route: Pt[] = [[144.9, -37.8], [144.92, -37.8]];
  const spans = (roadClass: 'main' | 'minor') => [{ fromM: 0, toM: 2000, roadClass }];
  const onMain = assessRouteTracks(data.index, route, spans('main'));
  assert.equal(onMain.trackM, 0);
  assert.equal(onMain.verdict, 'clear');
  assert.deepEqual(trackWarnings(onMain), []);
  const onMinor = assessRouteTracks(data.index, route, spans('minor'));
  assert.ok(onMinor.closedM > 1500, `closed metres ${onMinor.closedM}`);
  assert.equal(onMinor.verdict, 'unsuitable');
  // A piece outside every span (the approach leg) is never counted.
  const outside = assessRouteTracks(data.index, route, [{ fromM: 500, toM: 1000, roadClass: 'minor' }]);
  assert.ok(outside.trackM < 600, `track metres ${outside.trackM}`);
});

test('point to segment distance is in metres on the ground', () => {
  const d = pointSegmentMetres([144.905, -37.8], [144.9, -37.8], [144.91, -37.8]);
  assert.ok(d < 1, `on the line: ${d}`);
  const north = pointSegmentMetres([144.905, -37.799], [144.9, -37.8], [144.91, -37.8]);
  assert.ok(north > 100 && north < 115, `about 111 m north: ${north}`);
});

test('the real 4WD fixture loads and its ways decode', () => {
  const file = JSON.parse(readFileSync(new URL('../public/fixtures/victoria-4wd.json', import.meta.url), 'utf8')) as Track4wdFile;
  assert.equal(file.format, 'koro-4wd-1');
  assert.ok(file.ways.length > 10000, `ways ${file.ways.length}`);
  assert.ok(file.gates.length > 100, `gates ${file.gates.length}`);
  assert.ok(file.surfaces.length === 9 && file.names.length > 100);
  const data = decodeTracks4wd(file);
  assert.ok(data.lines.length > 10000);
  assert.ok(data.lines.some((l) => l.properties.grade >= 4 && l.properties.fourWd));
  assert.ok(data.gates.every((g) => {
    const [lng, lat] = g.geometry.coordinates;
    return lng > 140 && lng < 151 && lat < -33 && lat > -40;
  }));
});
