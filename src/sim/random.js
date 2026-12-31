/**
 * Seeded random numbers, so simulations and tests are repeatable.
 *
 * createRng(seed: integer) -> { next(), normal() }
 *   next():   uniform number in [0, 1)
 *   normal(): standard normal number (mean 0, variance 1)
 * The same seed always produces the same sequence.
 * The seed is reduced to 32 bits (seed >>> 0), so seeds differing by a multiple of 2^32 give the same sequence.
 * Also exports engine-internal helpers built on an rng: randomInt, shuffle and drawUntilValid.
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

const MAX_DRAW_ATTEMPTS = 10000;

/**
 * Uniform whole number in [min, max] (both inclusive). Engine-internal helper.
 * @param {{ next(): number }} rng  from createRng
 * @param {number} min  integer
 * @param {number} max  integer >= min
 * @returns {number}
 */
export function randomInt(rng, min, max) {
  return min + Math.floor(rng.next() * (max - min + 1));
}

/**
 * Fisher-Yates shuffle into a new array; the input is not changed. Engine-internal helper.
 * @param {{ next(): number }} rng  from createRng
 * @param {Array} items
 * @returns {Array} the same items in random order
 */
export function shuffle(rng, items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = randomInt(rng, 0, i);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Seeded rejection sampling with a cap: calls draw() until it returns a value other than null.
 * The cap keeps a constraint that later becomes unsatisfiable from freezing the page.
 * @param {string} name  the generator, for the error message
 * @param {number} seed  the round's seed, for the error message
 * @param {() => *} draw  returns a valid result, or null to draw again
 * @returns {*} the first valid result
 * @throws {Error} naming the generator and seed after 10,000 attempts without a valid draw
 */
export function drawUntilValid(name, seed, draw) {
  for (let attempt = 0; attempt < MAX_DRAW_ATTEMPTS; attempt += 1) {
    const result = draw();
    if (result !== null) return result;
  }
  throw new Error(`${name}: no valid draw after ${MAX_DRAW_ATTEMPTS} attempts (seed ${seed})`);
}
