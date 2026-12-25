import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  GUIDE_CARDS, GUIDE_CATEGORIES, guideCard, guideCardsFor, guideForSos, parseGuideBookmarks, toggleGuideBookmark,
} from '../src/data/fieldGuide.ts';
import { SOS_CATEGORIES, type SosCategoryId } from '../src/data/sos.ts';

test('four guide topics, each with cards', () => {
  assert.deepEqual(GUIDE_CATEGORIES.map((c) => c.id), ['first-aid', 'recovery', 'bushfire', 'survival']);
  for (const c of GUIDE_CATEGORIES) {
    assert.ok(c.title.length > 2);
    assert.ok(c.blurb.length > 10);
    assert.ok(guideCardsFor(c.id).length >= 3, `${c.id} has at least 3 cards`);
  }
  assert.ok(GUIDE_CARDS.length >= 16, `guide has ${GUIDE_CARDS.length} cards`);
  assert.equal(GUIDE_CATEGORIES.reduce((n, c) => n + guideCardsFor(c.id).length, 0), GUIDE_CARDS.length);
});

test('every card is complete and has a unique id', () => {
  const ids = new Set<string>();
  for (const card of GUIDE_CARDS) {
    assert.ok(!ids.has(card.id), `duplicate card id ${card.id}`);
    ids.add(card.id);
    assert.ok(card.title.length >= 5, `${card.id} title`);
    assert.ok(card.summary.length >= 20, `${card.id} summary`);
    assert.ok(GUIDE_CATEGORIES.some((c) => c.id === card.category), `${card.id} category`);
    assert.ok(Array.isArray(card.steps) && card.steps.length >= 3, `${card.id} has at least 3 steps`);
    for (const step of card.steps) {
      assert.ok(step.trim().length >= 15, `${card.id} step too short: ${step}`);
    }
    for (const dont of card.donts ?? []) {
      assert.ok(dont.trim().length >= 8, `${card.id} do-not too short: ${dont}`);
    }
    assert.equal(typeof card.call000, 'boolean');
    if (card.call000) {
      assert.ok(card.steps.some((s) => s.includes('000')), `${card.id} says when to call 000`);
    }
    if (card.sos != null) {
      assert.ok(SOS_CATEGORIES.some((c) => c.code === card.sos), `${card.id} sos code exists`);
      const label = SOS_CATEGORIES.find((c) => c.code === card.sos)?.label ?? '';
      assert.ok(!/SOS$/i.test(label), `${card.id} sos label does not repeat SOS: ${label}`);
    }
    assert.equal(guideCard(card.id)?.id, card.id);
  }
  assert.equal(guideCard('no-such-card'), null);
});

test('every SOS preset opens a real guide card, and the first-aid cards cover their preset', () => {
  for (const c of SOS_CATEGORIES) {
    const card = guideCard(c.guideId);
    assert.ok(card, `SOS ${c.code} guide ${c.guideId}`);
    assert.equal(guideForSos(c.code)?.id, card.id);
  }
  const mapped = new Set(GUIDE_CARDS.filter((c) => c.sos != null).map((c) => c.sos as SosCategoryId));
  for (const code of [1, 2, 3, 4, 5, 6] as SosCategoryId[]) {
    assert.ok(mapped.has(code), `SOS ${code} has a linked guide card`);
  }
  assert.equal(guideCard('emergency-call')?.sos, 6);
  assert.equal(guideCard('snake-bite')?.sos, 1);
  assert.equal(guideCard('bogged')?.sos, 3);
  assert.equal(guideCard('stay-put')?.sos, 4);
  assert.equal(guideCard('heatstroke')?.sos, 5);
});

test('the key safety facts are on the cards', () => {
  const snake = guideCard('snake-bite');
  assert.ok(snake);
  const snakeText = [...snake.steps, ...(snake.donts ?? [])].join(' ').toLowerCase();
  assert.ok(snakeText.includes('pressure bandage'));
  assert.ok(snakeText.includes('do not wash') || snakeText.includes('do not use a tourniquet'));
  const bleed = guideCard('bleeding');
  assert.ok(bleed && bleed.steps.join(' ').toLowerCase().includes('press'));
  const heat = guideCard('heatstroke');
  assert.ok(heat && heat.steps.join(' ').toLowerCase().includes('cool'));
  const emergency = guideCard('emergency-call');
  assert.ok(emergency && emergency.steps.join(' ').includes('112') && emergency.steps.join(' ').includes('Satellite'));
  const bogged = guideCard('bogged');
  assert.ok(bogged && bogged.donts && bogged.donts.join(' ').toLowerCase().includes('tow ball'));
  const compass = guideCard('compass-contours');
  assert.ok(compass);
  const compassText = compass.steps.join(' ').toLowerCase();
  assert.ok(compassText.includes('pointing uphill is a gully'), 'a V pointing uphill is a gully');
  assert.ok(compassText.includes('pointing downhill is a spur'), 'a V pointing downhill is a spur');
  const shelter = guideCard('shelter-fire');
  assert.ok(shelter && shelter.steps.join(' ').includes('two ways out'), 'sheltering room has two ways out');
});

test('saved cards accept only real card ids, with no duplicates', () => {
  assert.deepEqual(parseGuideBookmarks(null), []);
  assert.deepEqual(parseGuideBookmarks('snake-bite'), []);
  assert.deepEqual(parseGuideBookmarks(['snake-bite', 'nope', 7, 'snake-bite', 'bogged']), ['snake-bite', 'bogged']);
  assert.deepEqual(toggleGuideBookmark([], 'bogged'), ['bogged']);
  assert.deepEqual(toggleGuideBookmark(['bogged'], 'bogged'), []);
  const before = ['bogged'];
  assert.equal(toggleGuideBookmark(before, 'missing'), before, 'unknown ids leave the list alone');
});
