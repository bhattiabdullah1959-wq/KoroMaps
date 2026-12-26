import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parseMapLabelIndex } from '../src/data/mapLabels.ts';

test('the Australia fuel fixture lists petrol pumps in every state', () => {
  const raw = readFileSync(new URL('../public/fixtures/australia-fuel.json.gz', import.meta.url));
  const idx = parseMapLabelIndex(JSON.parse(gunzipSync(raw).toString('utf8')));
  const t = idx.types.findIndex((d) => d.id === 'au_fuel');
  assert.ok(t >= 0, 'au_fuel type');
  const rows = idx.byType[t];
  assert.ok(rows.length > 5000, `only ${rows.length} petrol pumps`);
  assert.ok(rows.some((r) => r.lng < 118), 'a pump in Western Australia');
  assert.ok(rows.some((r) => r.lng > 130 && r.lng < 136 && r.lat > -14), 'a pump in the Northern Territory (Darwin)');
  assert.ok(rows.some((r) => r.lng > 145 && r.lat > -28), 'a pump in Queensland');
  assert.ok(rows.some((r) => r.lat < -41), 'a pump in Tasmania');
  assert.ok(rows.some((r) => r.lng > 147 && r.lng < 149 && r.lat > -34 && r.lat < -32 && /Dubbo/.test(r.name)), 'a pump in Dubbo, New South Wales');
});
