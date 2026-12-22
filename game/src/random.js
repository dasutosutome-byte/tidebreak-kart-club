// Small deterministic PRNG (mulberry32) so ?seed= reproduces the same scenery,
// AI personalities and item rolls — screenshots and replays stay stable.
export function makeRng(seed = 1) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const rngRange = (rng, lo, hi) => lo + rng() * (hi - lo);
export const rngPick = (rng, arr) => arr[Math.floor(rng() * arr.length) % arr.length];
