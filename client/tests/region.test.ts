import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeRegion, otherRegionFor, placeStateLabel, regionFile, regionFor, REGIONS } from '../src/data/region.ts';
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
  assert.equal(regionFor(141.02, -27.5), 'qld', 'east of 141°E and north of the QLD–NSW border is Queensland');
  assert.equal(regionFor(130, -26.05), 'sa', 'south of the 26°S line');
  assert.equal(regionFor(130, -25.95), 'nt', 'north of the 26°S line');
  assert.equal(regionFor(139, -25.95), 'sa', 'SA reaches 141°E south of 26°S');
  assert.equal(regionFor(153.0251, -27.4698), 'qld', 'Brisbane');
  assert.equal(regionFor(145.7781, -16.9186), 'qld', 'Cairns');
  assert.equal(regionFor(153.43, -28.02), 'qld', 'Gold Coast');
  assert.equal(regionFor(151.934, -28.6547), 'qld', 'Stanthorpe');
  assert.equal(regionFor(152.0344, -28.2194), 'qld', 'Warwick');
  assert.equal(regionFor(152.2937, -28.3419), 'qld', 'Killarney');
  assert.equal(regionFor(150.31, -28.547), 'qld', 'Goondiwindi, on the river border');
  assert.equal(regionFor(153.54, -28.176), 'nsw', 'Tweed Heads, beside Coolangatta');
  assert.equal(regionFor(152.0195, -29.0546), 'nsw', 'Tenterfield');
  assert.equal(regionFor(153.2773, -28.8135), 'nsw', 'Lismore');
  assert.equal(regionFor(153.395, -28.327), 'nsw', 'Murwillumbah');
  assert.equal(regionFor(150.36, -28.6), 'nsw', 'Boggabilla, across the river from Goondiwindi');
  assert.equal(regionFor(141.02, -29.1), 'nsw', 'east of 141°E and south of the QLD–NSW border is NSW');
  assert.equal(regionFor(138.12, -19.92), 'qld', 'Camooweal, just east of 138°E');
  assert.equal(regionFor(137.98, -20), 'nt', 'west of 138°E is the NT');
  assert.equal(regionFor(138.5, -25.5), 'qld', 'Queensland reaches 138°E north of 26°S');
  assert.equal(regionFor(137.98, -25.95), 'nt', 'north of 26°S and west of 138°E');
  assert.equal(regionFor(137.98, -26.05), 'sa', 'south of 26°S and west of 138°E');
  assert.equal(regionFor(115.8605, -31.9505), 'wa', 'Perth');
  assert.equal(regionFor(115.747, -32.056), 'wa', 'Fremantle');
  assert.equal(regionFor(121.4667, -30.75), 'wa', 'Kalgoorlie');
  assert.equal(regionFor(122.2305, -17.9614), 'wa', 'Broome');
  assert.equal(regionFor(117.8836, -35.0228), 'wa', 'Albany');
  assert.equal(regionFor(128.88, -31.68), 'wa', 'Eucla, just west of 129°E');
  assert.equal(regionFor(128.98, -20), 'wa', 'west of 129°E beside the NT');
  assert.equal(regionFor(128.98, -31.5), 'wa', 'west of 129°E beside SA');
  assert.equal(regionFor(129.02, -20), 'nt', 'east of 129°E is the NT');
  assert.equal(regionFor(129.02, -31.5), 'sa', 'east of 129°E is SA');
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
  assert.equal(regionFile('/fixtures/victoria-basemap.pmtiles', 'qld'), '/fixtures/au-qld/qld-basemap.pmtiles');
  assert.equal(regionFile('/fixtures/victoria-highways.geojson.gz', 'wa'), '/fixtures/au-wa/wa-highways.geojson.gz');
  for (const [id, r] of Object.entries(REGIONS)) {
    assert.ok(r.searchHint.length > 40, `${id} search hint`);
    assert.equal(r.searchHint.includes('Melbourne'), id === 'vic', `${id} hint mentions Melbourne only for Victoria`);
    assert.ok(r.transitCredit.length > 10, `${id} transit credit`);
    assert.equal(r.transitCredit.includes('Public Transport Victoria'), id === 'vic', `${id} PTV credit only for Victoria`);
    assert.equal(r.faresNote !== null, id !== 'vic', `${id} fare note is shown outside Victoria`);
    assert.equal(/^No public transport timetable/.test(r.transitCredit), false, `${id} timetable credit`);
    assert.equal(r.hasTimetable, !/^No public transport timetable/.test(r.transitCredit), `${id} hasTimetable matches its credit`);
    assert.equal(r.hasTimetable, true, `${id} every region has a timetable`);
    assert.equal(r.hasFuelPrices, id === 'vic', `${id} only Victoria has a fuel price list`);
  }
  assert.equal(regionFile('/fixtures/victoria-highways.geojson.gz', 'tas'), '/fixtures/au-tas/tas-highways.geojson.gz');
  assert.equal(regionFile('/api/hazards', 'act'), '/api/hazards');
  assert.equal(regionFile('/fixtures/melbourne.geojson', 'act'), '/fixtures/melbourne.geojson');
});

test('a fix in another region than the active one is named for the switch offer', () => {
  assert.equal(otherRegionFor(138.6007, -34.9285), 'sa', 'Adelaide while Victoria is active');
  assert.equal(otherRegionFor(151.2093, -33.8688), 'nsw', 'Sydney');
  assert.equal(otherRegionFor(144.9631, -37.8136), null, 'Melbourne is the active region');
  assert.equal(otherRegionFor(147.3272, -42.8821), 'tas', 'Hobart');
  assert.equal(otherRegionFor(0, 0), null, 'outside every pack');
});

test('a place across a state border gets its own state name', () => {
  assert.equal(placeStateLabel(153.537, -28.1787), 'New South Wales', 'Tweed Heads, held in the Queensland pack');
  assert.equal(placeStateLabel(144.9631, -37.8136), 'Victoria', 'Melbourne');
  assert.equal(placeStateLabel(146.91, -36.08), 'New South Wales', 'Albury, on the NSW side of the Murray');
  assert.equal(placeStateLabel(146.89, -36.12), 'Victoria', 'Wodonga, on the Victorian side');
  assert.equal(placeStateLabel(148.3057, -36.5048), 'New South Wales', 'Thredbo, in the Snowy Mountains');
  assert.equal(placeStateLabel(148.9396, -37.0435), 'New South Wales', 'Delegate, near the Victorian border');
  assert.equal(placeStateLabel(148.27, -36.456), 'New South Wales', 'Mount Kosciuszko');
  assert.equal(placeStateLabel(148.89, -37.188), 'Victoria', 'Bendoc, across the border');
  assert.equal(placeStateLabel(148.1008, -36.583), 'Victoria', 'Tom Groggin, on the Victorian side of the upper Murray');
  assert.equal(placeStateLabel(147.9211, -36.0541), 'Victoria', 'Tintaldra, on the Victorian side of the Murray');
  assert.equal(placeStateLabel(138.6007, -34.9285), 'South Australia', 'Adelaide');
  assert.equal(placeStateLabel(0, 0), 'Victoria', 'outside every pack keeps the active name');
});

test('the Snowy Mountains towns are in New South Wales', () => {
  assert.equal(regionFor(148.3057, -36.5048), 'nsw', 'Thredbo');
  assert.equal(regionFor(148.9396, -37.0435), 'nsw', 'Delegate');
  assert.equal(regionFor(148.27, -36.456), 'nsw', 'Mount Kosciuszko');
  assert.equal(otherRegionFor(148.3057, -36.5048), 'nsw', 'Thredbo offers the New South Wales map');
  assert.equal(regionFor(148.1008, -36.583), 'vic', 'Tom Groggin, Victoria');
  assert.equal(regionFor(148.89, -37.188), 'vic', 'Bendoc, Victoria');
  assert.equal(regionFor(149.1499, -37.5657), 'vic', 'Cann River, Victoria');
  assert.equal(regionFor(149.9035, -37.064), 'nsw', 'Eden, New South Wales');
});

test('the default region is Victoria and its paths do not change', () => {
  assert.equal(activeRegion.id, 'vic');
  assert.equal(appUrl('/fixtures/victoria-highways.geojson'), '/fixtures/victoria-highways.geojson');
  assert.equal(appUrl('/fixtures/victoria-pois.json.gz'), '/fixtures/victoria-pois.json.gz');
  assert.equal(appUrl('/api/hazards'), '/api/hazards');
});
