import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createChallenge } from './challenge.js';

test('scores immediately and at 29,999 ms, then freezes without a timer tick', () => {
  const challenge = createChallenge();
  assert.equal(challenge.scoreHuss(99), null);
  assert.equal(challenge.start(100), true);
  assert.deepEqual(challenge.snapshot(100), { phase: 'running', score: 0, secondsLeft: 30 });
  assert.deepEqual(challenge.scoreHuss(100), { combo: null });
  assert.equal(challenge.start(500), false);
  assert.deepEqual(challenge.scoreHuss(30_099), { combo: null });
  assert.equal(challenge.scoreHuss(30_100), null);
  assert.deepEqual(challenge.snapshot(31_000), { phase: 'complete', score: 2, secondsLeft: 0 });
});

test('awards each configured milestone exactly once', () => {
  const challenge = createChallenge();
  challenge.start(0);
  const awards = [];
  for (let score = 1; score <= 42; score++) {
    const { combo } = challenge.scoreHuss(score * 100);
    if (combo) awards.push(combo);
  }
  assert.deepEqual(awards, [5, 10, 20, 30, 40]);
});

test('keeps the partial score on interruption, then starts replay at zero', () => {
  const challenge = createChallenge();
  challenge.start(0);
  challenge.scoreHuss(700);
  challenge.interrupt(1_700);
  assert.deepEqual(challenge.snapshot(10_000), { phase: 'interrupted', score: 1, secondsLeft: 29 });
  assert.equal(challenge.scoreHuss(10_000), null);
  assert.equal(challenge.start(10_000), true);
  assert.deepEqual(challenge.snapshot(10_000), { phase: 'running', score: 0, secondsLeft: 30 });
  challenge.reset();
  assert.deepEqual(challenge.snapshot(11_000), { phase: 'idle', score: 0, secondsLeft: 0 });
});

test('a late camera interruption leaves the round complete', () => {
  const challenge = createChallenge();
  challenge.start(0);
  challenge.interrupt(30_000);
  assert.equal(challenge.snapshot(30_001).phase, 'complete');
});
