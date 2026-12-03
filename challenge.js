const ROUND_MS = 30_000;
const COUNTDOWN_MS = 3000;
const START_HOLD_MS = 250;
const MAX_POSE_FRAME_GAP_MS = 150;
const EMPTY_ROUND = { phase: 'idle', score: 0, secondsLeft: 0 };

export function createChallenge() {
  let deadline;
  let countdownDeadline;
  let heldSince;
  let lastPoseFrame;
  let releasedSince;
  let armed = true;
  let round = EMPTY_ROUND;

  function snapshot(now) {
    if (countdownDeadline !== undefined) {
      if (now < countdownDeadline) {
        return { phase: 'countdown', score: 0, secondsLeft: Math.ceil((countdownDeadline - now) / 1000) };
      }
      countdownDeadline = undefined;
      deadline = now + ROUND_MS;
      round = { phase: 'running', score: 0, secondsLeft: ROUND_MS / 1000 };
    }
    if (round.phase === 'running') {
      const secondsLeft = Math.max(0, Math.ceil((deadline - now) / 1000));
      if (secondsLeft !== round.secondsLeft) {
        round = { ...round, secondsLeft, phase: secondsLeft ? 'running' : 'complete' };
      }
    }
    return round;
  }

  return {
    snapshot,

    observeStart(showingTen, now) {
      const { phase } = snapshot(now);
      if (phase === 'running' || phase === 'countdown') return false;

      if (!showingTen) {
        heldSince = undefined;
        releasedSince ??= now;
        if (now - releasedSince >= START_HOLD_MS) armed = true;
        return false;
      }

      releasedSince = undefined;
      if (!armed) return false;
      if (heldSince === undefined || now - lastPoseFrame > MAX_POSE_FRAME_GAP_MS) heldSince = now;
      lastPoseFrame = now;
      if (now - heldSince < START_HOLD_MS) return false;
      heldSince = undefined;
      armed = false;
      countdownDeadline = now + COUNTDOWN_MS;
      return true;
    },

    scoreHuss(now) {
      if (snapshot(now).phase !== 'running') return null;
      const score = round.score + 1;
      round = { ...round, score };
      const isMilestone = score === 5 || score % 10 === 0;
      return { combo: isMilestone ? score : null };
    },

    interrupt(now) {
      countdownDeadline = undefined;
      heldSince = undefined;
      releasedSince = undefined;
      armed = true;
      if (snapshot(now).phase === 'running') round = { ...round, phase: 'interrupted' };
    },

    reset() {
      if (countdownDeadline !== undefined || heldSince !== undefined) armed = false;
      countdownDeadline = undefined;
      heldSince = undefined;
      releasedSince = undefined;
      round = EMPTY_ROUND;
    },
  };
}
