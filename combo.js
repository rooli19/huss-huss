const REACTIONS = [
  { theme: 'shock', icon: '😱', text: 'NO WAY!' },
  { theme: 'ice', icon: '🥶', text: 'ICE COLD' },
  { theme: 'heat', icon: '🥵', text: 'TOO HOT!' },
  { theme: 'quiet', icon: '🤫', text: 'QUIET STREAK' },
  { theme: 'menace', icon: '😈', text: 'MENACE MODE' },
];
const SPOTS = ['upper-center', 'middle-left', 'middle-right', 'lower-left', 'lower-right'];

export function createComboPicker(random = Math.random) {
  let lastReaction;
  let lastSpot;

  return {
    reaction() {
      const alternatives = REACTIONS.filter(reaction => reaction !== lastReaction);
      lastReaction = alternatives[Math.floor(random() * alternatives.length)];
      return lastReaction;
    },

    spot(isClear = () => true) {
      const alternatives = SPOTS.filter(spot => spot !== lastSpot);
      const start = Math.floor(random() * alternatives.length);
      const ordered = [...alternatives.slice(start), ...alternatives.slice(0, start)];
      lastSpot = ordered.find(isClear) ?? ordered[0];
      return lastSpot;
    },
  };
}
