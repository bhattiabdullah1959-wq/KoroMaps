import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPhotoList, MAX_CAR_PHOTOS, PHOTO_MAX_DATA_URL } from '../src/data/photos.ts';

test('stored photos keep only valid image data and at most four per car', () => {
  const good = Array.from({ length: 6 }, (_, i) => ({ id: `p${i}`, dataUrl: 'data:image/jpeg;base64,AAAA' }));
  assert.equal(cleanPhotoList(good).length, MAX_CAR_PHOTOS);
  assert.deepEqual(cleanPhotoList(good.slice(0, 1)), [good[0]]);
  assert.deepEqual(cleanPhotoList('not a list'), []);
  assert.deepEqual(cleanPhotoList(null), []);
  assert.deepEqual(cleanPhotoList([
    null,
    'photo',
    { id: '', dataUrl: 'data:image/png;base64,AAAA' },
    { id: 'a', dataUrl: 'https://example.com/a.jpg' },
    { id: 'b', dataUrl: 'data:text/html;base64,AAAA' },
    { id: 'c', dataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(PHOTO_MAX_DATA_URL) },
    { id: 'ok', dataUrl: 'data:image/jpeg;base64,AAAA' },
  ]), [{ id: 'ok', dataUrl: 'data:image/jpeg;base64,AAAA' }]);
});
