const ROUND_MS = 30_000;
const EMPTY_ROUND = { phase: 'idle', score: 0, secondsLeft: 0 };

export function createChallenge() {
  let deadline;
  let round = EMPTY_ROUND;

  function snapshot(now) {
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

    start(now) {
      if (snapshot(now).phase === 'running') return false;
      deadline = now + ROUND_MS;
      round = { phase: 'running', score: 0, secondsLeft: ROUND_MS / 1000 };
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
      if (snapshot(now).phase === 'running') round = { ...round, phase: 'interrupted' };
    },

    reset() {
      round = EMPTY_ROUND;
    },
  };
}
