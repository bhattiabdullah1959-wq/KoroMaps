import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVE_TRACK_KEY, MIN_GAP_M, TRACKS_KEY, acceptPoint, appendPoint, buildGpx, defaultTrackName, escapeXml,
  finishTrack, gpxFileName, loadActive, loadTracks, newTrack, pauseTrack, renameInList, resumeTrack, saveActive,
  saveTracks, trackStats,
  type SavedTrack, type TrackPoint,
} from '../src/data/tracker.ts';
import { DEFAULT_LAYER_PREFS, LAYER_PREFS_KEY, loadLayerPrefs, parseLayerPrefs, saveLayerPrefs } from '../src/data/layers.ts';

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (k: string) => { map.delete(k); },
    setItem: (k: string, v: string) => { map.set(k, String(v)); },
  } as Storage;
}

const T0 = Date.UTC(2026, 11, 24, 0, 30, 0);

function pt(lng: number, lat: number, t: number, ele?: number, acc?: number): TrackPoint {
  return { lng, lat, t, ...(ele != null ? { ele } : {}), ...(acc != null ? { acc } : {}) };
}

test('fixes with poor accuracy, tiny moves or older times are dropped', () => {
  const first = pt(144.96, -37.81, T0, 50, 8);
  assert.equal(acceptPoint(null, first), true);
  assert.equal(acceptPoint(null, pt(144.96, -37.81, T0, 50, 80)), false, 'accuracy worse than 50 m');
  assert.equal(acceptPoint(null, pt(Number.NaN, -37.81, T0)), false);
  assert.equal(acceptPoint(first, pt(144.96001, -37.81, T0 + 1000, 50, 5)), false, 'about 1 m, under the gap');
  const moved = pt(144.9601, -37.81, T0 + 2000, 51, 5);
  assert.ok(MIN_GAP_M > 0);
  assert.equal(acceptPoint(first, moved), true, 'about 9 m away');
  assert.equal(acceptPoint(first, pt(144.961, -37.81, T0 - 1, 50, 5)), false, 'older than the last point');
});

test('appendPoint keeps the old track object when nothing changes and returns a new one otherwise', () => {
  const track = newTrack(T0, 'abc');
  const same = appendPoint(track, pt(144.96, -37.81, T0 + 999999, 50, 90));
  assert.equal(same, track);
  const next = appendPoint(track, pt(144.96, -37.81, T0 + 1000, 50, 5));
  assert.notEqual(next, track);
  assert.equal(track.points.length, 0, 'the input is not changed');
  assert.equal(next.points.length, 1);
});

test('track statistics: distance, duration, gated climb and descent, elevation range', () => {
  let track = newTrack(T0, 't1');
  track = appendPoint(track, pt(144.96, -37.81, T0, 100));
  track = appendPoint(track, pt(144.961, -37.81, T0 + 60_000, 105));
  track = appendPoint(track, pt(144.962, -37.81, T0 + 120_000, 104.5));
  track = appendPoint(track, pt(144.963, -37.81, T0 + 180_000, 103.5));
  const s = trackStats({ ...track, endedAt: T0 + 180_000 });
  assert.ok(s.distanceM > 250 && s.distanceM < 280, `distance ${s.distanceM}`);
  assert.equal(s.durationS, 180);
  assert.equal(s.gainM, 5, '100 to 105 counts; the 1 m drop does not');
  assert.equal(s.lossM, 0, 'drops under 2 m below the 105 m reference do not count');
  assert.equal(s.minEle, 100);
  assert.equal(s.maxEle, 105);
  assert.equal(s.lastEle, 104);
  assert.equal(s.points, 4);
  assert.equal(trackStats(newTrack(T0, 'empty')).points, 0);
});

test('paused time is left out of the track time', () => {
  let track = newTrack(T0, 'p1');
  track = appendPoint(track, pt(144.96, -37.81, T0, 100));
  track = appendPoint(track, pt(144.961, -37.81, T0 + 60_000, 100));
  // Walk 75 s, then pause: the clock freezes.
  const paused = pauseTrack(track, T0 + 75_000);
  assert.equal(trackStats(paused).durationS, 75);
  assert.equal(pauseTrack(paused, T0 + 90_000), paused, 'a second pause changes nothing');
  // On hold for 10 minutes, then resume: the clock carries on from 75 s before the next fix.
  const resumed = resumeTrack(paused, T0 + 675_000);
  assert.equal(resumed.pausedMs, 600_000);
  assert.equal(resumed.pausedAt, undefined);
  assert.equal(trackStats(resumed).durationS, 75, 'no jump and no drop right after Resume');
  assert.equal(resumeTrack(resumed, T0 + 700_000), resumed, 'resume without a pause changes nothing');
  // One more minute of walking, then Finish.
  const later = appendPoint(resumed, pt(144.962, -37.81, T0 + 735_000, 100));
  assert.equal(trackStats(later).durationS, 135);
  const done = finishTrack(later, T0 + 740_000);
  assert.equal(done.endedAt, T0 + 740_000);
  assert.equal(done.pausedAt, undefined);
  assert.equal(trackStats(done).durationS, 140);
  // Finishing while paused leaves out the pause tail after the pause press.
  const pausedAgain = pauseTrack(later, T0 + 740_000);
  assert.equal(pausedAgain.pausedMs, 600_000);
  const doneWhilePaused = finishTrack(pausedAgain, T0 + 900_000);
  assert.equal(doneWhilePaused.pausedMs, 760_000);
  assert.equal(trackStats(doneWhilePaused).durationS, 140);
  // A track restored from storage while paused stops at its pause time; the gap while
  // the tab was closed is not counted when it resumes.
  const restored = { ...later, pausedAt: T0 + 735_000 };
  assert.equal(trackStats(restored).durationS, 135);
  const resumedLater = resumeTrack(restored, T0 + 1_335_000);
  assert.equal(resumedLater.pausedMs, 1_200_000);
  assert.equal(trackStats(resumedLater).durationS, 135);
  // The track time never goes below zero, even with a bad clock or a long pause.
  assert.equal(trackStats({ ...track, pausedMs: 999_000 }).durationS, 0);
});

test('GPX output is GPX 1.1 with UTC times, elevation when known, and escaped names', () => {
  const track: SavedTrack = {
    id: 'x',
    name: 'Walk & <hike>',
    startedAt: T0,
    endedAt: T0 + 6000,
    points: [pt(144.96, -37.81, T0, 123.45), pt(144.961, -37.81, T0 + 5000)],
  };
  const gpx = buildGpx(track);
  assert.ok(gpx.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(gpx.includes('<gpx version="1.1" creator="Koro Maps" xmlns="http://www.topografix.com/GPX/1/1">'));
  assert.ok(gpx.includes('<name>Walk &amp; &lt;hike&gt;</name>'));
  assert.ok(gpx.includes('<time>2026-12-24T00:30:00Z</time>'), 'no milliseconds in GPX times');
  assert.ok(gpx.includes('<trkpt lat="-37.810000" lon="144.960000"><ele>123.5</ele><time>2026-12-24T00:30:00Z</time></trkpt>'));
  assert.ok(gpx.includes('<trkpt lat="-37.810000" lon="144.961000"><time>2026-12-24T00:30:05Z</time></trkpt>'), 'no <ele> when unknown');
  assert.ok(gpx.trimEnd().endsWith('</gpx>'));
  assert.equal((gpx.match(/<trkpt /g) ?? []).length, 2);
  assert.equal(escapeXml(`a'b"c`), 'a&apos;b&quot;c');
});

test('file names and default track names are safe and readable', () => {
  assert.equal(gpxFileName('Morning walk'), 'Morning walk.gpx');
  assert.equal(gpxFileName('a/b:c*d?'), 'a-b-c-d-.gpx');
  assert.equal(gpxFileName('Already.gpx'), 'Already.gpx');
  assert.equal(gpxFileName('   '), 'track.gpx');
  assert.equal(defaultTrackName(T0), 'Track 24 Dec 2026, 11:30');
});

test('finished tracks round-trip through storage newest first, and rename works on a copy', () => {
  const store = memoryStorage();
  (globalThis as { localStorage?: Storage }).localStorage = store;
  const a: SavedTrack = { ...newTrack(T0, 'a'), name: 'Older' };
  const b: SavedTrack = { ...newTrack(T0 + 10_000, 'b'), name: 'Newer' };
  saveTracks([a, b]);
  assert.equal(store.getItem(TRACKS_KEY), JSON.stringify([a, b]));
  const loaded = loadTracks();
  assert.deepEqual(loaded.map((t) => t.id), ['b', 'a'], 'newest first');
  const renamed = renameInList(loaded, 'a', '  Renamed  ');
  assert.equal(renamed.find((t) => t.id === 'a')?.name, 'Renamed');
  assert.equal(loaded.find((t) => t.id === 'a')?.name, 'Older', 'input list untouched');
  assert.deepEqual(renameInList(loaded, 'a', '   '), loaded, 'an empty name is ignored');
  saveActive(a);
  assert.equal(loadActive()?.id, 'a');
  saveActive(null);
  assert.equal(store.getItem(ACTIVE_TRACK_KEY), null);
  assert.equal(loadActive(), null);
  store.setItem(TRACKS_KEY, 'not json');
  assert.deepEqual(loadTracks(), []);
  delete (globalThis as { localStorage?: Storage }).localStorage;
});

test('layer preferences default to all on for PC and all off for phones, and survive a round trip', () => {
  const store = memoryStorage();
  (globalThis as { localStorage?: Storage }).localStorage = store;
  assert.deepEqual(parseLayerPrefs(null), DEFAULT_LAYER_PREFS);
  assert.deepEqual(parseLayerPrefs('{bad'), DEFAULT_LAYER_PREFS);
  assert.deepEqual(parseLayerPrefs(JSON.stringify({ tracks4wd: false })), { tracks4wd: false, contours: true, hillshade: true });
  assert.deepEqual(loadLayerPrefs(), DEFAULT_LAYER_PREFS);
  // First run on a phone: all three heavy layers are off.
  assert.deepEqual(parseLayerPrefs(null, true), { tracks4wd: false, contours: false, hillshade: false });
  assert.deepEqual(loadLayerPrefs(true), { tracks4wd: false, contours: false, hillshade: false });
  // A saved choice, even all on, wins on a phone.
  saveLayerPrefs({ tracks4wd: true, contours: true, hillshade: true });
  assert.deepEqual(loadLayerPrefs(true), { tracks4wd: true, contours: true, hillshade: true });
  saveLayerPrefs({ tracks4wd: true, contours: false, hillshade: false });
  assert.equal(store.getItem(LAYER_PREFS_KEY), JSON.stringify({ tracks4wd: true, contours: false, hillshade: false }));
  assert.deepEqual(loadLayerPrefs(), { tracks4wd: true, contours: false, hillshade: false });
  delete (globalThis as { localStorage?: Storage }).localStorage;
});
