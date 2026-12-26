import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BATTERY_PRESET_KEY, BATTERY_PRESETS, batteryLabel, readManualBatteryPct, resolveBatteryPct, writeManualBatteryPct,
} from '../src/data/battery.ts';

const data = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem(key: string) { return data.has(key) ? data.get(key) as string : null; },
    setItem(key: string, value: string) { data.set(key, String(value)); },
    removeItem(key: string) { data.delete(key); },
    clear() { data.clear(); },
    key(index: number) { return [...data.keys()][index] ?? null; },
    get length() { return data.size; },
  },
});

test('battery: default is auto (null)', () => {
  localStorage.clear();
  assert.equal(readManualBatteryPct(), null);
  assert.equal(resolveBatteryPct(null, null), null);
  assert.equal(resolveBatteryPct(undefined, null), null);
});

test('battery: preset list has auto and low-battery choices', () => {
  assert.equal(BATTERY_PRESETS[0].value, null);
  assert.ok(BATTERY_PRESETS.some((p) => p.value === 10));
  assert.ok(BATTERY_PRESETS.some((p) => p.value === 100));
});

test('battery: write/read stores clamped and rounded values', () => {
  localStorage.clear();
  writeManualBatteryPct(10);
  assert.equal(localStorage.getItem(BATTERY_PRESET_KEY), '10');
  assert.equal(readManualBatteryPct(), 10);

  writeManualBatteryPct(150);
  assert.equal(readManualBatteryPct(), 100);
  writeManualBatteryPct(-5);
  assert.equal(readManualBatteryPct(), 0);
  writeManualBatteryPct(42.6);
  assert.equal(readManualBatteryPct(), 43);

  writeManualBatteryPct(null);
  assert.equal(localStorage.getItem(BATTERY_PRESET_KEY), null);
  assert.equal(readManualBatteryPct(), null);

  writeManualBatteryPct(Number.NaN);
  assert.equal(readManualBatteryPct(), null);
});

test('battery: invalid or out-of-range stored values are handled', () => {
  writeManualBatteryPct(50);
  localStorage.setItem(BATTERY_PRESET_KEY, 'abc');
  assert.equal(readManualBatteryPct(), null);
  localStorage.setItem(BATTERY_PRESET_KEY, '');
  assert.equal(readManualBatteryPct(), null);
  localStorage.setItem(BATTERY_PRESET_KEY, 'NaN');
  assert.equal(readManualBatteryPct(), null);
  localStorage.setItem(BATTERY_PRESET_KEY, '150');
  assert.equal(readManualBatteryPct(), 100);
  localStorage.setItem(BATTERY_PRESET_KEY, '-9');
  assert.equal(readManualBatteryPct(), 0);
  localStorage.setItem(BATTERY_PRESET_KEY, '12.6');
  assert.equal(readManualBatteryPct(), 13);
});

test('battery: manual preset overrides browser, browser used when auto', () => {
  assert.equal(resolveBatteryPct(87.4, 10), 10);
  assert.equal(resolveBatteryPct(87.4, 100), 100);
  assert.equal(resolveBatteryPct(87.4, null), 87);
  assert.equal(resolveBatteryPct(150, null), 100);
  assert.equal(resolveBatteryPct(-3, null), 0);
  assert.equal(resolveBatteryPct(null, 50), 50);
  assert.equal(resolveBatteryPct(undefined, 50), 50);
  assert.equal(resolveBatteryPct(null, null), null);
  assert.equal(resolveBatteryPct(55, Number.NaN), 55);
  assert.equal(batteryLabel(50), '50%');
  assert.equal(batteryLabel(null), 'Not known');
});
