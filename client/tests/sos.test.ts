import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SOS_CATEGORIES, SOS_CODE_BYTES, SOS_TTL_HOURS, decodeSos, encodeSos, isSosExpired, makeSosSignal, sosCategory, sosExpiresAt,
  sosIntervalLabel, sosIntervalSeconds, sosPositionText, sosRemainingMs, sosShareText, sosTimeText,
  type SosCategoryId, type SosSignal,
} from '../src/data/sos.ts';
import {
  MAX_TRAIL_POINTS, addTrailPoint, clearSos, newTrail, parseTrail, pruneTrail, readActiveSos, readSosTrail, writeActiveSos, writeSosTrail,
  type SosTrail,
} from '../src/data/sosStore.ts';

const MADE = Date.UTC(2026, 11, 24, 3, 4, 5);
const base: SosSignal = {
  category: 4, createdAt: MADE, lat: -37.123456, lng: 144.987654, elevationM: 214, batteryPct: 74, ttlHours: 48,
};

test('six SOS presets with unique codes and ids, each with a first action and a guide', () => {
  assert.equal(SOS_CATEGORIES.length, 6);
  assert.deepEqual(SOS_CATEGORIES.map((c) => c.code), [1, 2, 3, 4, 5, 6]);
  assert.equal(new Set(SOS_CATEGORIES.map((c) => c.id)).size, 6);
  for (const c of SOS_CATEGORIES) {
    assert.ok(c.label.length > 2, `label for ${c.code}`);
    assert.ok(c.short.length > 3, `short for ${c.code}`);
    assert.ok(c.first.length > 20, `first action for ${c.code}`);
    assert.ok(c.guideId.length > 2, `guide id for ${c.code}`);
    assert.equal(sosCategory(c.code).code, c.code);
  }
  assert.equal(sosCategory(2).label, 'Crash or injury');
  // The general label is used as "Start <label> SOS" on guide cards, so it must not end in SOS.
  assert.equal(sosCategory(6).label, 'General');
});

test('a signal round-trips through the compact code', () => {
  const sig = makeSosSignal({
    category: 4, lat: -37.123456, lng: 144.987654, elevationM: 214.4, batteryPct: 73.6, createdAt: MADE,
  });
  assert.deepEqual(sig, base);
  const code = encodeSos(sig);
  assert.ok(code.startsWith('K1.'), code);
  assert.equal(code.length, 27, '18 bytes in base64url is 24 characters plus K1.');
  assert.equal(new TextEncoder().encode(code).length, 27, 'the code is well inside the 150-byte SMS target');
  assert.deepEqual(decodeSos(code), base);
  assert.equal(SOS_CODE_BYTES, 18);
  assert.equal(SOS_TTL_HOURS, 48);
});

test('unknown elevation and battery round-trip as null', () => {
  const sig = makeSosSignal({ category: 6, lat: -36.5, lng: 145.5, createdAt: MADE });
  const back = decodeSos(encodeSos(sig));
  assert.ok(back);
  assert.equal(back.elevationM, null);
  assert.equal(back.batteryPct, null);
  assert.equal(back.category, 6);
  assert.equal(back.ttlHours, 48);
});

test('a code is found inside a shared message and inside a link', () => {
  const code = encodeSos(base);
  const text = sosShareText(base, 'https://bhattiabdullah1959-wq.github.io/KoroMaps/app/');
  assert.ok(text.includes(code));
  assert.deepEqual(decodeSos(text), base);
  assert.deepEqual(decodeSos(`https://example.app/KoroMaps/app/#sos=${code}`), base);
  assert.deepEqual(decodeSos(`  ${code}\n`), base);
});

test('bad input never decodes to a position', () => {
  const bytes = (fn: (b: Uint8Array, view: DataView) => void) => {
    const b = new Uint8Array(SOS_CODE_BYTES);
    const view = new DataView(b.buffer);
    b[0] = 1;
    b[1] = 4;
    view.setUint32(2, Math.floor(MADE / 1000), false);
    view.setInt32(6, -37123456, false);
    view.setInt32(10, 144987654, false);
    view.setInt16(14, 10, false);
    b[16] = 50;
    b[17] = 48;
    fn(b, view);
    return 'K1.' + Buffer.from(b).toString('base64url');
  };
  assert.equal(decodeSos(''), null);
  assert.equal(decodeSos('hello there'), null);
  assert.equal(decodeSos('K1.'), null);
  assert.equal(decodeSos('K1.AAAA'), null);
  assert.equal(decodeSos('K2.' + encodeSos(base).slice(3)), null);
  assert.equal(decodeSos('K1.!!!!not-base64!!!!'), null);
  assert.equal(decodeSos(bytes((b) => { b[0] = 2; })), null, 'wrong version');
  assert.equal(decodeSos(bytes((b) => { b[1] = 0; })), null, 'category 0');
  assert.equal(decodeSos(bytes((b) => { b[1] = 7; })), null, 'category 7');
  assert.equal(decodeSos(bytes((_b, v) => { v.setInt32(6, 95000000, false); })), null, 'latitude past 90');
  assert.equal(decodeSos(bytes((_b, v) => { v.setInt32(10, -181000000, false); })), null, 'longitude past -180');
  assert.ok(decodeSos(bytes(() => {})));
});

test('makeSosSignal rejects impossible values and clamps the rest', () => {
  assert.throws(() => makeSosSignal({ category: 1, lat: Number.NaN, lng: 145, createdAt: MADE }), RangeError);
  assert.throws(() => makeSosSignal({ category: 1, lat: 95, lng: 145, createdAt: MADE }), RangeError);
  assert.throws(() => makeSosSignal({ category: 9 as SosCategoryId, lat: -37, lng: 145, createdAt: MADE }), RangeError);
  const hot = makeSosSignal({ category: 2, lat: -37, lng: 145, elevationM: 99999, batteryPct: 150, createdAt: MADE });
  assert.equal(hot.batteryPct, 100);
  assert.equal(hot.elevationM, null, 'out-of-range elevation is treated as unknown');
  const flat = makeSosSignal({ category: 2, lat: -37, lng: 145, elevationM: -2000, batteryPct: -5, createdAt: MADE });
  assert.equal(flat.batteryPct, 0);
  assert.equal(flat.elevationM, null);
  const zero = makeSosSignal({ category: 2, lat: -37, lng: 145, elevationM: 0, batteryPct: 0, createdAt: MADE });
  assert.equal(zero.elevationM, 0, 'sea level is a real elevation, not unknown');
  assert.equal(zero.batteryPct, 0);
});

test('the code expires 48 hours after it was made', () => {
  const at = sosExpiresAt(base);
  assert.equal(at, MADE + 48 * 3600 * 1000);
  assert.equal(isSosExpired(base, at - 1), false);
  assert.equal(isSosExpired(base, at), true);
  assert.equal(sosRemainingMs(base, at - 60000), 60000);
  assert.equal(sosRemainingMs(base, at + 5000), 0);
  const short = makeSosSignal({ category: 3, lat: -37, lng: 145, createdAt: MADE, ttlHours: 2 });
  assert.equal(encodeSos(short).length, 27);
  assert.equal(decodeSos(encodeSos(short))?.ttlHours, 2);
  assert.equal(isSosExpired(short, MADE + 2 * 3600 * 1000), true);
});

test('breadcrumb cadence: 30 s in hour one, 5 min to hour 12, 15 min after that or under 20% battery', () => {
  assert.equal(sosIntervalSeconds(0, 80), 30);
  assert.equal(sosIntervalSeconds(59.9, 100), 30);
  assert.equal(sosIntervalSeconds(60, 80), 300);
  assert.equal(sosIntervalSeconds(12 * 60 - 1, 80), 300);
  assert.equal(sosIntervalSeconds(12 * 60, 80), 900);
  assert.equal(sosIntervalSeconds(47 * 60 + 59, 80), 900);
  assert.equal(sosIntervalSeconds(48 * 60, 80), null);
  assert.equal(sosIntervalSeconds(50, 19), 900, 'low battery drops to 15 min at once');
  assert.equal(sosIntervalSeconds(50, 20), 30, '20% is not yet low');
  assert.equal(sosIntervalSeconds(50, null), 30, 'unknown battery keeps the normal cadence');
  assert.equal(sosIntervalSeconds(-5, 80), 30);
  assert.equal(sosIntervalLabel(30), 'every 30 seconds');
  assert.equal(sosIntervalLabel(300), 'every 5 minutes');
  assert.equal(sosIntervalLabel(900), 'every 15 minutes');
  assert.match(sosIntervalLabel(null), /stopped/);
});

test('position text has five decimals and the share message carries the key facts', () => {
  assert.equal(sosPositionText(base), '-37.12346, 144.98765');
  const text = sosShareText(base, 'https://example.app/KoroMaps/app/');
  assert.match(text, /^SOS - Lost or off-track\. I need help\./);
  assert.ok(text.includes('Position: -37.12346, 144.98765'));
  assert.ok(text.includes('Elevation: about 214 m.'));
  assert.ok(text.includes('Phone battery: 74%.'));
  assert.ok(text.includes('Koro Maps SOS code: K1.'));
  assert.ok(text.includes(`Open on a map: https://example.app/KoroMaps/app/#sos=K1.`));
  assert.ok(text.includes('call 000'));
  const lean = sosShareText(makeSosSignal({ category: 6, lat: -37, lng: 145, createdAt: MADE }));
  assert.ok(!lean.includes('Elevation:'));
  assert.ok(!lean.includes('Phone battery:'));
  assert.ok(!lean.includes('Open on a map:'));
  assert.match(sosTimeText(MADE), /\d{2}:\d{2}/);
});

test('the SOS trail keeps a point when it is due and skips it when it is not', () => {
  const start = newTrail(base);
  const t0 = MADE;
  const first = addTrailPoint(start, { lat: -37.1, lng: 145.1, acc: 12.4, bat: 80, ele: 120 }, t0, 30);
  assert.equal(first.points.length, 1);
  assert.equal(first.points[0].acc, 12);
  assert.equal(first.points[0].bat, 80);
  // Same spot five seconds later: not due yet.
  const same = addTrailPoint(first, { lat: -37.1, lng: 145.1, acc: 10 }, t0 + 5000, 30);
  assert.equal(same, first, 'no new point before the cadence and with no movement');
  // Moved 40 m: a point is due at once, even inside the cadence.
  const moved = addTrailPoint(first, { lat: -37.10036, lng: 145.1 }, t0 + 5000, 30);
  assert.equal(moved.points.length, 2);
  // Same spot after the cadence: due.
  const timed = addTrailPoint(moved, { lat: -37.10036, lng: 145.1 }, t0 + 5000 + 30000, 30);
  assert.equal(timed.points.length, 3);
  // Low-power cadence: 15 minutes, so 5 minutes later is not due.
  const slow = addTrailPoint(timed, { lat: -37.10036, lng: 145.1 }, t0 + 5000 + 30000 + 300000, 900);
  assert.equal(slow, timed);
  const slowDue = addTrailPoint(timed, { lat: -37.10036, lng: 145.1 }, t0 + 5000 + 30000 + 900000, 900);
  assert.equal(slowDue.points.length, 4);
  // A bad fix is ignored.
  assert.equal(addTrailPoint(slowDue, { lat: Number.NaN, lng: 145 }, t0 + 9e6, 30), slowDue);
});

test('the trail is capped, pruned to 48 hours, and read strictly', () => {
  let trail: SosTrail = newTrail(base);
  for (let i = 0; i < MAX_TRAIL_POINTS + 20; i++) {
    trail = addTrailPoint(trail, { lat: -37.1, lng: 145.1 + i * 0.001 }, MADE + i * 60000, 30);
  }
  assert.equal(trail.points.length, MAX_TRAIL_POINTS);
  const now = trail.points[trail.points.length - 1].t;
  const synthetic = [
    { t: now - 49 * 3600 * 1000, lat: -37, lng: 145, acc: null, bat: null, ele: null },
    { t: now - 47 * 3600 * 1000, lat: -37, lng: 145, acc: null, bat: null, ele: null },
    { t: now, lat: -37, lng: 145, acc: null, bat: null, ele: null },
    { t: now + 120000, lat: -37, lng: 145, acc: null, bat: null, ele: null },
  ];
  const pruned = pruneTrail(synthetic, now);
  assert.deepEqual(pruned.map((p) => p.t), [now - 47 * 3600 * 1000, now], 'older than 48 h and future points are dropped');

  assert.equal(parseTrail(null), null);
  assert.equal(parseTrail({}), null);
  assert.equal(parseTrail({ category: 9, createdAt: MADE, points: [] }), null);
  assert.equal(parseTrail({ category: 1, createdAt: MADE, points: 'nope' }), null);
  const mixed = parseTrail({
    category: 2,
    createdAt: MADE,
    points: [
      { t: MADE, lat: -37.1, lng: 145.1, acc: 8, bat: 90, ele: 50 },
      { t: MADE, lat: 200, lng: 145.1 },
      { t: 'bad', lat: -37, lng: 145 },
      null,
    ],
  });
  assert.ok(mixed);
  assert.equal(mixed.category, 2);
  assert.equal(mixed.points.length, 1);
  assert.deepEqual(mixed.points[0], { t: MADE, lat: -37.1, lng: 145.1, acc: 8, bat: 90, ele: 50 });
});

test('active SOS and trail persist on the device and an expired code is cleared on read', () => {
  const store = new Map<string, string>();
  const fake = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => store.clear(),
    key: () => null,
    get length() { return store.size; },
  } as unknown as Storage;
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true });
  try {
    assert.equal(readActiveSos(MADE), null, 'nothing stored yet');
    writeActiveSos(base);
    assert.deepEqual(readActiveSos(MADE + 1000), base);
    const trail = addTrailPoint(newTrail(base), { lat: -37.1, lng: 145.1, acc: 9 }, MADE, 30);
    writeSosTrail(trail);
    assert.equal(readActiveSos(sosExpiresAt(base)), null, 'expired codes are not resumed');
    assert.equal(store.size, 0, 'the expired active code and its trail are removed');

    writeActiveSos(base);
    writeSosTrail(trail);
    assert.deepEqual(readSosTrail(), trail);
    clearSos();
    assert.equal(readActiveSos(MADE), null);
    assert.equal(readSosTrail(), null);

    store.set('michi.sos.active.v1', 'not-a-code');
    assert.equal(readActiveSos(MADE), null);
    store.set('michi.sos.trail.v1', '{broken json');
    assert.equal(readSosTrail(), null);
  } finally {
    if (had) Object.defineProperty(globalThis, 'localStorage', had);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

test('storage helpers are safe when localStorage is missing (Node)', () => {
  assert.equal(readActiveSos(MADE), null);
  assert.equal(readSosTrail(), null);
  assert.doesNotThrow(() => writeActiveSos(base));
  assert.doesNotThrow(() => clearSos());
});
