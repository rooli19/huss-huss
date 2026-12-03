import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPoseDetector, observeHand } from './pose.js';

function hand(label, x = label === 'Left' ? .25 : .75, matches = true) {
  return { label, matches, wrist: { x, y: .7 }, palm: { x: x + .03, y: .58 } };
}

function hold(detector, hands, time, offsets = [0, 10]) {
  return offsets.map(offset => detector.update(hands, time + offset));
}

test('counts at 10 ms with either hand first', () => {
  for (const first of ['Left', 'Right']) {
    const detector = createPoseDetector();
    const frames = hold(detector, [hand(first)], 0, [0, 5, 9, 10]);
    assert.deepEqual(frames.map(frame => frame.countedHand), [null, null, null, first]);
    assert.equal(frames[1].progress, .5);
    assert.equal(frames[3].nextHand, first === 'Left' ? 'Right' : 'Left');
  }
});

test('can count on the second camera frame when it arrives after 10 ms', () => {
  const detector = createPoseDetector();
  assert.equal(detector.update([hand('Right')], 0).countedHand, null);
  assert.equal(detector.update([hand('Right')], 33).countedHand, 'Right');
});

test('counts the expected hand on its first qualifying frame, even before its track is locked', () => {
  const detector = createPoseDetector();
  hold(detector, [hand('Left')], 0);
  assert.equal(detector.update([hand('Right', .75, false)], 28).countedHand, null);
  assert.equal(detector.update([hand('Right')], 30).countedHand, 'Right');
  assert.equal(detector.update([hand('Right')], 31).countedHand, null);
  assert.equal(detector.update([hand('Left')], 50).countedHand, 'Left');
});

test('requires the opposite hand even after the previous hand leaves and returns', () => {
  const detector = createPoseDetector();
  assert.equal(hold(detector, [hand('Left')], 0).at(-1).countedHand, 'Left');
  detector.update([], 250);
  assert.equal(hold(detector, [hand('Left')], 500).at(-1).countedHand, null);
  assert.equal(detector.update([hand('Right')], 800).countedHand, 'Right');
  assert.equal(detector.update([hand('Left')], 1100).countedHand, 'Left');
});

test('counts a returning hand at a new position without waiting for its old track to expire', () => {
  const detector = createPoseDetector();
  hold(detector, [hand('Left')], 0);
  assert.equal(detector.update([hand('Right')], 30).countedHand, 'Right');
  assert.equal(detector.update([hand('Left', .45)], 50).countedHand, 'Left');
});

test('counts the second hand while the first is held and tolerates changing result order', () => {
  const detector = createPoseDetector();
  const left = hand('Left');
  const right = hand('Right');
  hold(detector, [left], 0);
  const outcome = detector.update([right, left], 240);
  assert.equal(outcome.countedHand, 'Right');
  assert.equal(outcome.countedIndex, 0);
  assert.equal(hold(detector, [right, left], 340).at(-1).countedHand, null);
  detector.update([right, hand('Left', .25, false)], 390);
  assert.equal(detector.update([right, left], 420).countedHand, 'Left');
});

test('a simultaneous hold only counts once', () => {
  const detector = createPoseDetector();
  const hands = [hand('Right'), hand('Left')];
  assert.equal(hold(detector, hands, 0).at(-1).countedHand, 'Left');
  assert.equal(hold(detector, hands, 240).at(-1).countedHand, null);
});

test('ignores unstable labels before identity lock and label flips afterward', () => {
  const detector = createPoseDetector();
  const left = hand('Left');
  const flipped = hand('Right', .27);
  assert.equal(detector.update([hand(null, .25)], 0).countedHand, null);
  detector.update([left], 60);
  assert.equal(detector.update([flipped], 120).countedHand, null);
  assert.equal(hold(detector, [left], 180).at(-1).countedHand, 'Left');
  detector.update([], 290);
  assert.equal(hold(detector, [flipped], 330).at(-1).countedHand, null);
  assert.equal(detector.update([flipped], 440).nextHand, 'Right');
});

test('an unconfirmed track needs a confident current label to score the expected hand', () => {
  const detector = createPoseDetector('Right');
  detector.update([hand('Right', .75, false)], 0);
  assert.equal(detector.update([hand(null, .75)], 50).countedHand, null);
  assert.equal(detector.update([hand('Right')], 80).countedHand, 'Right');
  detector.update([hand(null, .75)], 120);
  assert.equal(detector.update([hand('Right')], 180).countedHand, null);
});

test('brief loss resets the first hold and a continuous pose cannot score after reset', () => {
  const detector = createPoseDetector();
  detector.update([hand('Left')], 0);
  detector.update([hand('Left')], 5);
  detector.update([], 8);
  assert.equal(detector.update([hand('Left')], 60).countedHand, null);
  assert.equal(detector.update([hand('Left')], 69).countedHand, null);
  assert.equal(detector.update([hand('Left')], 70).countedHand, 'Left');
  detector.reset();
  assert.equal(hold(detector, [hand('Left')], 170).at(-1).countedHand, null);
  detector.update([hand('Left', .25, false)], 200);
  assert.equal(hold(detector, [hand('Left')], 230).at(-1).countedHand, 'Left');
});

test('reset clears the required hand and restart can restore it', () => {
  const detector = createPoseDetector('Right');
  assert.equal(hold(detector, [hand('Left')], 0).at(-1).countedHand, null);
  detector.reset();
  assert.equal(hold(detector, [hand('Left')], 240).at(-1).countedHand, null);
  assert.equal(hold(detector, [hand('Right')], 660).at(-1).countedHand, 'Right');
});

function landmarks(angle, spread = 1, curled = false) {
  const rad = angle * Math.PI / 180;
  const world = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  for (const [finger, index] of [5, 9, 13, 17].entries()) {
    for (let joint = 0; joint < 4; joint++) {
      const length = .07 + (curled ? (joint % 2) * .02 : joint * .02);
      const offset = (finger - 1.5) * .02 * (joint === 3 ? spread : 1);
      world[index + joint] = {
        x: Math.cos(rad) * length + Math.sin(rad) * offset,
        y: -Math.sin(rad) * length + Math.cos(rad) * offset,
        z: 0,
      };
    }
  }
  const image = world.map(({ x, y }) => ({ x: x + .5, y: y * 4 / 3 + .7 }));
  return [image, world];
}

test('recognizes both diagonals and rejects upright, flat, down, splayed and curled poses', () => {
  const observe = (angle, spread, curled, score = .99) => observeHand(
    ...landmarks(angle, spread, curled), { categoryName: 'Left', score }, 4 / 3,
  );
  assert.equal(observe(40).matches, true);
  assert.equal(observe(140).matches, true);
  assert.equal(observe(40).label, 'Left');
  assert.equal(observe(40, 1, false, .60).label, null);
  for (const angle of [5, 85, 90, -40]) assert.equal(observe(angle).matches, false);
  assert.equal(observe(40, 2.5).matches, false);
  assert.equal(observe(40, 1, true).matches, false);
});

test('recognizes a raised palm only with all five fingers extended and spread', () => {
  const observe = (angle, spread, tuckedThumb = false, curled = false) => {
    const [image, world] = landmarks(angle, spread, curled);
    world[2] = { x: -.025, y: -.032, z: 0 };
    world[3] = { x: -.055, y: -.044, z: 0 };
    world[4] = tuckedThumb ? { x: -.031, y: -.05, z: 0 } : { x: -.092, y: -.059, z: 0 };
    return observeHand(image, world, { categoryName: 'Left', score: .99 }, 4 / 3).openPalm;
  };
  assert.equal(observe(90, 1.6), true);
  assert.equal(observe(70, 1.6), true);
  assert.equal(observe(90, 1.6, true), false);
  assert.equal(observe(90, 1.6, false, true), false);
  assert.equal(observe(90, 1), false);
  assert.equal(observe(10, 1.6), false);
});
