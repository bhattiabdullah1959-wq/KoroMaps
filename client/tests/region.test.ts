import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeRegion, regionFile, regionFor, REGIONS } from '../src/data/region.ts';
import { appUrl } from '../src/data/base.ts';

test('a position picks the region whose roads hold it', () => {
  assert.equal(regionFor(149.13, -35.28), 'act', 'Canberra');
  assert.equal(regionFor(149.23, -35.35), 'act', 'Queanbeyan, beside the ACT border');
  assert.equal(regionFor(144.96, -37.81), 'vic', 'Melbourne');
  assert.equal(regionFor(146.91, -36.08), 'nsw', 'Albury, on the NSW side of the Murray');
  assert.equal(regionFor(146.89, -36.12), 'vic', 'Wodonga, on the Victorian side');
  assert.equal(regionFor(142.12, -34.2), 'vic', 'Mildura');
  assert.equal(regionFor(144.75, -36.14), 'vic', 'Echuca');
  assert.equal(regionFor(143.56, -35.34), 'vic', 'Swan Hill');
  assert.equal(regionFor(147.37, -35.11), 'nsw', 'Wagga Wagga, inland NSW');
  assert.equal(regionFor(144.96, -35.53), 'nsw', 'Deniliquin');
  assert.equal(regionFor(149.24, -36.91), 'nsw', 'Bombala');
  assert.equal(regionFor(151.21, -33.87), 'nsw', 'Sydney');
  assert.equal(regionFor(151.0, -33.81), 'nsw', 'Parramatta');
  assert.equal(regionFor(141.46, -31.96), 'nsw', 'Broken Hill');
  assert.equal(regionFor(130.8418, -12.4634), 'nt', 'Darwin');
  assert.equal(regionFor(133.8807, -23.698), 'nt', 'Alice Springs');
  assert.equal(regionFor(131.0369, -25.3444), 'nt', 'Uluru');
  assert.equal(regionFor(138.5999, -34.9285), 'sa', 'Adelaide');
  assert.equal(regionFor(140.78, -37.83), 'sa', 'Mount Gambier');
  assert.equal(regionFor(137.77, -32.49), 'sa', 'Port Augusta');
  assert.equal(regionFor(134.75, -29.01), 'sa', 'Coober Pedy');
  assert.equal(regionFor(140.75, -34.18), 'sa', 'Renmark, west of the 141°E line');
  assert.equal(regionFor(140.77, -36.31), 'sa', 'Bordertown, just west of Victoria');
  assert.equal(regionFor(140.98, -37.5), 'sa', 'west of 141°E beside Victoria');
  assert.equal(regionFor(141.02, -37.5), 'vic', 'east of 141°E beside SA');
  assert.equal(regionFor(140.98, -33.5), 'sa', 'west of 141°E beside NSW');
  assert.equal(regionFor(141.02, -33.5), 'nsw', 'east of 141°E beside SA');
  assert.equal(regionFor(141.02, -27.5), null, 'east of 141°E there is Queensland: no pack yet');
  assert.equal(regionFor(130, -26.05), 'sa', 'south of the 26°S line');
  assert.equal(regionFor(130, -25.95), 'nt', 'north of the 26°S line');
  assert.equal(regionFor(139, -25.95), 'sa', 'SA reaches 141°E south of 26°S');
  assert.equal(regionFor(153.03, -27.47), null, 'Brisbane: no pack yet');
  assert.equal(regionFor(145.7781, -16.9186), null, 'Cairns: no pack yet');
  assert.equal(regionFor(147.325, -42.88), 'tas', 'Hobart');
  assert.equal(regionFor(143.95, -39.85), 'tas', 'King Island');
  assert.equal(regionFor(147.33, -42.88), 'tas', 'Hobart again');
});

test('another region reads the same fixture names from its own folder', () => {
  assert.equal(regionFile('/fixtures/victoria-highways.geojson.gz', 'act'), '/fixtures/au-act/act-highways.geojson.gz');
  assert.equal(regionFile('/fixtures/victoria-towns.geojson', 'act'), '/fixtures/au-act/act-towns.geojson');
  assert.equal(regionFile('/fixtures/victoria-basemap.pmtiles', 'vic'), '/fixtures/victoria-basemap.pmtiles');
  assert.equal(regionFile('/fixtures/victoria-basemap.pmtiles', 'tas'), '/fixtures/au-tas/tas-basemap.pmtiles');
  assert.equal(regionFile('/fixtures/victoria-highways.geojson.gz', 'nsw'), '/fixtures/au-nsw/nsw-highways.geojson.gz');
  assert.equal(regionFile('/fixtures/victoria-basemap.pmtiles', 'nt'), '/fixtures/au-nt/nt-basemap.pmtiles');
  assert.equal(regionFile('/fixtures/victoria-highways.geojson.gz', 'sa'), '/fixtures/au-sa/sa-highways.geojson.gz');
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
