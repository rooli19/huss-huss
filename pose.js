const HOLD_MS = 10;
const RELEASE_MS = 120;
const MAX_FRAME_GAP_MS = 150;
const TRACK_MEMORY_MS = 250;
const MAX_LABEL_GAP_MS = 120;
const MAX_TRACK_DISTANCE = .14;
const FINGERS = [5, 9, 13, 17];

export function observeHand(landmarks, world, category, aspectRatio) {
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const [wrist, middleKnuckle, middleTip] = [0, 9, 12].map(index => landmarks[index]);
  const rise = (wrist.y - middleTip.y) / aspectRatio;
  const angle = Math.atan2(rise, Math.abs(wrist.x - middleTip.x)) * 180 / Math.PI;
  const extended = world?.length === 21 ? FINGERS.filter(base => (
    distance(world[base], world[base + 3]) > 1.55 * distance(world[base], world[base + 1])
    && distance(world[0], world[base + 3]) > 1.15 * distance(world[0], world[base + 1])
  )).length : 0;
  const compact = extended >= 3 && distance(world[8], world[20]) <= 1.8 * distance(world[5], world[17]);
  const label = category?.score >= .65 && ['Left', 'Right'].includes(category.categoryName)
    ? category.categoryName : null;

  return {
    wrist: { x: wrist.x, y: wrist.y / aspectRatio },
    palm: { x: (wrist.x + middleKnuckle.x) / 2, y: (wrist.y + middleKnuckle.y) / (2 * aspectRatio) },
    matches: compact && angle >= 20 && angle <= 70,
    label,
  };
}

function trackDistance(hand, track) {
  return (Math.hypot(hand.wrist.x - track.wrist.x, hand.wrist.y - track.wrist.y)
    + Math.hypot(hand.palm.x - track.palm.x, hand.palm.y - track.palm.y)) / 2;
}

function matchTracks(hands, tracks) {
  const choices = hands.map(hand => [
    { track: null, cost: MAX_TRACK_DISTANCE * 3 },
    ...tracks.map(track => ({ track, cost: trackDistance(hand, track) }))
      .filter(candidate => candidate.cost <= MAX_TRACK_DISTANCE),
  ]);
  if (!choices.length) return [];
  if (choices.length === 1) {
    return [choices[0].reduce((best, candidate) => candidate.cost < best.cost ? candidate : best).track];
  }

  let bestCost = Infinity;
  let bestPair;
  for (const first of choices[0]) {
    for (const second of choices[1]) {
      if (first.track && first.track === second.track) continue;
      const cost = first.cost + second.cost;
      if (cost < bestCost) {
        bestPair = [first.track, second.track];
        bestCost = cost;
      }
    }
  }
  return bestPair;
}

function clearPending(track) {
  track.poseSince = undefined;
  track.releaseSince = undefined;
  track.proposedLabel = null;
  track.labelSince = undefined;
}

function updateLabel(track, label, time, tracks) {
  if (track.label) return;
  if (time - track.labelSeen > MAX_LABEL_GAP_MS) track.proposedLabel = null;
  if (!label) return;
  if (label !== track.proposedLabel) {
    track.proposedLabel = label;
    track.labelSince = time;
  }
  track.labelSeen = time;
  if (time - track.labelSince >= HOLD_MS
    && !tracks.some(other => other !== track && other.label === label)) {
    track.label = label;
  }
}

export function createPoseDetector(initialNextHand = null) {
  let tracks = [];
  let nextHand = initialNextHand;

  return {
    reset() {
      nextHand = null;
      for (const track of tracks) {
        if (track.poseSince !== undefined) track.used = true;
      }
    },

    update(hands, time) {
      tracks = tracks.filter(track => time - track.seen <= TRACK_MEMORY_MS);
      const paired = matchTracks(hands, tracks);
      for (const track of tracks) {
        if (!paired.includes(track) || time - track.seen > MAX_FRAME_GAP_MS) clearPending(track);
      }

      const visible = hands.map((hand, index) => {
        const track = paired[index] ?? {};
        if (!paired[index]) tracks.push(track);
        Object.assign(track, { wrist: hand.wrist, palm: hand.palm, seen: time });
        updateLabel(track, hand.label, time, tracks);

        if (hand.matches) {
          track.poseSince ??= time;
          track.releaseSince = undefined;
        } else {
          track.poseSince = undefined;
          track.releaseSince ??= time;
          if (time - track.releaseSince >= RELEASE_MS) track.used = false;
        }
        return track;
      });

      const fresh = visible.filter(track => !track.used && track.poseSince !== undefined
        && (!nextHand || (track.label ?? track.proposedLabel) === nextHand));
      const ready = fresh.filter(track => track.label && time - track.poseSince >= HOLD_MS);
      ready.sort((a, b) => a.poseSince - b.poseSince || a.label.localeCompare(b.label));
      const countedHand = ready[0]?.label ?? null;
      if (countedHand) {
        nextHand = countedHand === 'Left' ? 'Right' : 'Left';
        // A pose already underway must end before it can count in another turn.
        for (const track of visible) {
          if (track.poseSince !== undefined) track.used = true;
        }
      }

      const progress = Math.max(0, ...fresh.map(track => (time - track.poseSince) / HOLD_MS));
      return {
        countedHand,
        countedIndex: countedHand ? visible.indexOf(ready[0]) : -1,
        nextHand,
        progress: countedHand ? 1 : Math.min(.99, progress),
      };
    },
  };
}
