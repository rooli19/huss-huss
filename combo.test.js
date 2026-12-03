import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createComboPicker } from './combo.js';

test('offers all five reaction styles and screen spots', () => {
  const picks = Array.from({ length: 5 }, (_, index) => {
    const picker = createComboPicker(() => index / 5);
    return { ...picker.reaction(), spot: picker.spot() };
  });
  assert.deepEqual(picks.map(pick => pick.icon), ['😱', '🥶', '🥵', '🤫', '😈']);
  assert.equal(new Set(picks.map(pick => pick.spot)).size, 5);
  assert.equal(new Set(picks.map(pick => pick.text)).size, 5);
});

test('keeps consecutive emojis and positions different even with identical random values', () => {
  const picker = createComboPicker(() => 0);
  const choose = () => ({ ...picker.reaction(), spot: picker.spot() });
  const first = choose();
  const second = choose();
  const third = choose();
  assert.notEqual(first.icon, second.icon);
  assert.notEqual(second.icon, third.icon);
  assert.notEqual(first.spot, second.spot);
  assert.notEqual(second.spot, third.spot);
});

test('tries another position for a blocked burst and still picks if all are blocked', () => {
  const picker = createComboPicker(() => 0);
  const hits = [];
  const first = picker.spot(spot => {
    hits.push(spot);
    return hits.length > 1;
  });
  assert.equal(first, hits[1]);
  const second = picker.spot(() => false);
  assert.notEqual(first, second);
});
