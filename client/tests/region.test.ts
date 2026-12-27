import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeRegion, regionFile, regionFor, REGIONS } from '../src/data/region.ts';
import { appUrl } from '../src/data/base.ts';

test('a position picks the region whose roads hold it', () => {
  assert.equal(regionFor(149.13, -35.28), 'act', 'Canberra');
  assert.equal(regionFor(149.23, -35.35), 'act', 'Queanbeyan, beside the ACT border');
  assert.equal(regionFor(144.96, -37.81), 'vic', 'Melbourne');
  assert.equal(regionFor(146.91, -36.08), 'vic', 'Albury, on the Victorian border');
  assert.equal(regionFor(151.21, -33.87), null, 'Sydney: no pack yet');
  assert.equal(regionFor(147.325, -42.88), 'tas', 'Hobart');
  assert.equal(regionFor(143.95, -39.85), 'tas', 'King Island');
  assert.equal(regionFor(147.33, -42.88), 'tas', 'Hobart again');
});

test('another region reads the same fixture names from its own folder', () => {
  assert.equal(regionFile('/fixtures/victoria-highways.geojson.gz', 'act'), '/fixtures/au-act/act-highways.geojson.gz');
  assert.equal(regionFile('/fixtures/victoria-towns.geojson', 'act'), '/fixtures/au-act/act-towns.geojson');
  assert.equal(regionFile('/fixtures/victoria-basemap.pmtiles', 'vic'), '/fixtures/victoria-basemap.pmtiles');
  assert.equal(regionFile('/fixtures/victoria-basemap.pmtiles', 'tas'), '/fixtures/au-tas/tas-basemap.pmtiles');
  for (const [id, r] of Object.entries(REGIONS)) {
    assert.ok(r.searchHint.length > 40, `${id} search hint`);
    assert.equal(r.searchHint.includes('Melbourne'), id === 'vic', `${id} hint mentions Melbourne only for Victoria`);
    assert.ok(r.transitCredit.length > 10, `${id} transit credit`);
    assert.equal(r.transitCredit.includes('Public Transport Victoria'), id === 'vic', `${id} PTV credit only for Victoria`);
    assert.equal(r.faresNote !== null, id === 'act', `${id} fare note is the ACT one`);
  }
  assert.equal(regionFile('/fixtures/victoria-highways.geojson.gz', 'tas'), '/fixtures/au-tas/tas-highways.geojson.gz');
  assert.equal(regionFile('/api/hazards', 'act'), '/api/hazards');
  assert.equal(regionFile('/fixtures/melbourne.geojson', 'act'), '/fixtures/melbourne.geojson');
});

test('the default region is Victoria and its paths do not change', () => {
  assert.equal(activeRegion.id, 'vic');
  assert.equal(appUrl('/fixtures/victoria-highways.geojson'), '/fixtures/victoria-highways.geojson');
  assert.equal(appUrl('/fixtures/victoria-pois.json.gz'), '/fixtures/victoria-pois.json.gz');
  assert.equal(appUrl('/api/hazards'), '/api/hazards');
});
