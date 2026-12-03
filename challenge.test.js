import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createChallenge } from './challenge.js';

function startRound(challenge, now) {
  challenge.observeStart(true, now - 3250);
  challenge.observeStart(true, now - 3125);
  challenge.observeStart(true, now - 3000);
  return challenge.snapshot(now);
}

test('scores immediately and at 29,999 ms, then freezes without a timer tick', () => {
  const challenge = createChallenge();
  assert.equal(challenge.scoreHuss(99), null);
  assert.deepEqual(startRound(challenge, 100), { phase: 'running', score: 0, secondsLeft: 30 });
  assert.deepEqual(challenge.scoreHuss(100), { combo: null });
  assert.equal(challenge.observeStart(true, 500), false);
  assert.deepEqual(challenge.scoreHuss(30_099), { combo: null });
  assert.equal(challenge.scoreHuss(30_100), null);
  assert.deepEqual(challenge.snapshot(31_000), { phase: 'complete', score: 2, secondsLeft: 0 });
});

test('awards each configured milestone exactly once', () => {
  const challenge = createChallenge();
  startRound(challenge, 0);
  const awards = [];
  for (let score = 1; score <= 42; score++) {
    const { combo } = challenge.scoreHuss(score * 100);
    if (combo) awards.push(combo);
  }
  assert.deepEqual(awards, [5, 10, 20, 30, 40]);
});

test('keeps the partial score on interruption, then starts replay at zero', () => {
  const challenge = createChallenge();
  startRound(challenge, 0);
  challenge.scoreHuss(700);
  challenge.interrupt(1_700);
  assert.deepEqual(challenge.snapshot(10_000), { phase: 'interrupted', score: 1, secondsLeft: 29 });
  assert.equal(challenge.scoreHuss(10_000), null);
  challenge.observeStart(false, 6_000);
  challenge.observeStart(false, 6_250);
  assert.deepEqual(startRound(challenge, 10_000), { phase: 'running', score: 0, secondsLeft: 30 });
  challenge.reset();
  assert.deepEqual(challenge.snapshot(11_000), { phase: 'idle', score: 0, secondsLeft: 0 });
});

test('a late camera interruption leaves the round complete', () => {
  const challenge = createChallenge();
  startRound(challenge, 0);
  challenge.interrupt(30_000);
  assert.equal(challenge.snapshot(30_001).phase, 'complete');
});

test('a brief pose flicker does not launch the countdown, and lowering hands after launch is fine', () => {
  const challenge = createChallenge();
  challenge.observeStart(true, 0);
  challenge.observeStart(false, 200);
  challenge.observeStart(true, 210);
  challenge.observeStart(true, 335);
  assert.equal(challenge.observeStart(true, 459), false);
  assert.equal(challenge.observeStart(true, 460), true);
  assert.deepEqual(challenge.snapshot(460), { phase: 'countdown', score: 0, secondsLeft: 3 });
  challenge.observeStart(false, 500);
  assert.equal(challenge.scoreHuss(1_460), null);
  assert.equal(challenge.snapshot(1_460).secondsLeft, 2);
  assert.equal(challenge.snapshot(2_460).secondsLeft, 1);
  assert.deepEqual(challenge.snapshot(3_600), { phase: 'running', score: 0, secondsLeft: 30 });
});

test('a long gap between camera frames cannot confirm a start pose', () => {
  const challenge = createChallenge();
  challenge.observeStart(true, 0);
  assert.equal(challenge.observeStart(true, 500), false);
  challenge.observeStart(true, 625);
  assert.equal(challenge.observeStart(true, 750), true);
});

test('holding the start pose across the finish cannot trigger a replay', () => {
  const challenge = createChallenge();
  startRound(challenge, 5_000);
  assert.equal(challenge.observeStart(true, 35_001), false);
  assert.equal(challenge.observeStart(true, 36_000), false);
  challenge.observeStart(false, 36_100);
  challenge.observeStart(true, 36_200);
  assert.equal(challenge.observeStart(true, 37_000), false);
  challenge.observeStart(false, 37_100);
  challenge.observeStart(false, 37_350);
  challenge.observeStart(true, 37_400);
  challenge.observeStart(true, 37_525);
  assert.equal(challenge.observeStart(true, 37_650), true);
});

test('stop and reset both cancel a pending countdown', () => {
  for (const cancel of [challenge => challenge.interrupt(1000), challenge => challenge.reset()]) {
    const challenge = createChallenge();
    challenge.observeStart(true, 0);
    challenge.observeStart(true, 125);
    challenge.observeStart(true, 250);
    cancel(challenge);
    assert.equal(challenge.snapshot(4000).phase, 'idle');
    assert.equal(challenge.scoreHuss(4000), null);
  }
});
