/**
 * Seeded random numbers, so simulations and tests are repeatable.
 *
 * createRng(seed: integer) -> { next(), normal() }
 *   next():   uniform number in [0, 1)
 *   normal(): standard normal number (mean 0, variance 1)
 * The same seed always produces the same sequence.
 * The seed is reduced to 32 bits (seed >>> 0), so seeds differing by a multiple of 2^32 give the same sequence.
 */
export function createRng(seed) {
  if (!Number.isInteger(seed)) {
    throw new TypeError('createRng: seed must be an integer');
  }

  // mulberry32 (Tommy Ettinger, public domain): 32-bit state, period 2^32.
  let state = seed >>> 0;

  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // Box-Muller transform. 1 - next() lies in (0, 1], so the logarithm is always finite.
  function normal() {
    const u1 = 1 - next();
    const u2 = next();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  return { next, normal };
}
