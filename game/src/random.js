// Seeded randomness: the same seed always builds the same labyrinth,
// which keeps screenshot scenes reproducible. mulberry32, tiny and fast.
window.LL = window.LL || {};

LL.makeRng = function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  const rng = function rng() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  rng.int = function int(maxExclusive) {
    return Math.floor(rng() * maxExclusive);
  };
  rng.pick = function pick(list) {
    return list[rng.int(list.length)];
  };
  rng.shuffle = function shuffle(list) {
    for (let i = list.length - 1; i > 0; i -= 1) {
      const j = rng.int(i + 1);
      const tmp = list[i];
      list[i] = list[j];
      list[j] = tmp;
    }
    return list;
  };
  return rng;
};

// Turn any ?seed= text into a stable 32-bit seed.
LL.seedFromText = function seedFromText(text) {
  let hash = 2166136261;
  const s = String(text);
  for (let i = 0; i < s.length; i += 1) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};
