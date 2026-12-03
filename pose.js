const FIRST_HOLD_MS = 10;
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
  const openPalm = extended === 4 && rise >= .85 * Math.abs(wrist.x - middleTip.x)
    && FINGERS.every(base => landmarks[base + 3].y < landmarks[base].y)
    && hasOpenThumbAndSpread(world, distance);
  const label = category?.score >= .65 && ['Left', 'Right'].includes(category.categoryName)
    ? category.categoryName : null;

  return {
    wrist: { x: wrist.x, y: wrist.y / aspectRatio },
    palm: { x: (wrist.x + middleKnuckle.x) / 2, y: (wrist.y + middleKnuckle.y) / (2 * aspectRatio) },
    matches: compact && angle >= 20 && angle <= 70,
    openPalm,
    label,
  };
}

function hasOpenThumbAndSpread(world, distance) {
  const palmWidth = distance(world[5], world[17]);
  return palmWidth > 0
    && distance(world[8], world[20]) >= 1.15 * palmWidth
    && distance(world[2], world[4]) >= 1.45 * distance(world[2], world[3])
    && distance(world[4], world[5]) >= .75 * palmWidth;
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
  if (time - track.labelSince >= FIRST_HOLD_MS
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
        if (!paired.includes(track)) {
          clearPending(track);
          track.used = false;
        } else if (time - track.seen > MAX_FRAME_GAP_MS) {
          clearPending(track);
        }
      }

      const visible = hands.map((hand, index) => {
        const track = paired[index] ?? {};
        if (!paired[index]) tracks.push(track);
        Object.assign(track, { wrist: hand.wrist, palm: hand.palm, seen: time });
        updateLabel(track, hand.label, time, tracks);

        if (hand.matches) {
          track.poseSince ??= time;
        } else {
          track.poseSince = undefined;
          track.used = false;
        }
        return track;
      });

      const fresh = visible.filter(track => !track.used && track.poseSince !== undefined);
      let winner;
      let progress = 0;
      if (nextHand) {
        const known = visible.find(track => track.label === nextHand);
        winner = known ? fresh.find(track => track === known) : fresh.find(track =>
          !track.label && hands[visible.indexOf(track)].label === nextHand);
      } else {
        const ready = fresh.filter(track => track.label && time - track.poseSince >= FIRST_HOLD_MS);
        ready.sort((a, b) => a.poseSince - b.poseSince || a.label.localeCompare(b.label));
        winner = ready[0];
        progress = Math.max(0, ...fresh.map(track => (time - track.poseSince) / FIRST_HOLD_MS));
      }
      const countedHand = winner ? winner.label ?? nextHand : null;
      if (winner) {
        tracks = tracks.filter(track => track === winner || track.label !== countedHand);
        winner.label = countedHand;
        nextHand = countedHand === 'Left' ? 'Right' : 'Left';
        // A pose already underway must end before it can count in another turn.
        for (const track of visible) {
          if (track.poseSince !== undefined) track.used = true;
        }
      }

      return {
        countedHand,
        countedIndex: winner ? visible.indexOf(winner) : -1,
        nextHand,
        progress: countedHand ? 1 : Math.min(.99, progress),
      };
    },
  };
}
