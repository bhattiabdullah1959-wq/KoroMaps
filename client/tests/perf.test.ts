import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHONE_MAX_PIXEL_RATIO, isPhoneLike, mapPixelRatio } from '../src/map/perf.ts';

test('phone detection needs a small touch screen, not just touch', () => {
  assert.equal(isPhoneLike(390, 844, true), true, 'phone portrait');
  assert.equal(isPhoneLike(844, 390, true), true, 'phone landscape');
  assert.equal(isPhoneLike(360, 640, false), false, 'desktop window without touch');
  assert.equal(isPhoneLike(820, 1180, true), false, 'tablet is not capped');
  assert.equal(isPhoneLike(1920, 1080, true), false, 'touch laptop is not capped');
});

test('the map pixel ratio is capped on phones and left alone on PC', () => {
  assert.equal(mapPixelRatio(3, 390, 844, true), PHONE_MAX_PIXEL_RATIO, '3x phone draws at 1.5x');
  assert.equal(mapPixelRatio(2, 430, 932, true), PHONE_MAX_PIXEL_RATIO, '2x phone draws at 1.5x');
  assert.equal(mapPixelRatio(1, 390, 844, true), 1, 'a 1x phone is not raised');
  assert.equal(mapPixelRatio(2, 1440, 900, false), 2, 'PC keeps its native ratio');
  assert.equal(mapPixelRatio(3, 1512, 982, false), 3, 'high-density PC keeps its native ratio');
  assert.equal(mapPixelRatio(0, 1440, 900, false), 1, 'bad ratio falls back to 1');
});
