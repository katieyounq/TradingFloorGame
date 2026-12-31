/**
 * Simulated Treasury yields inside the realism band. All yields are whole bp.
 * randomCurve(rng) -> Curve; dailyMoveBp(rng) -> signed whole bp.
 */
import { TENORS } from '../engine/curve.js';
import { BP_PER_UNIT } from '../engine/units.js';
import { randomInt, drawUntilValid } from './random.js';

/** Realism band for simulated Treasury yields, in bp: 0.5–6%, and the 30y never below 1%. */
export const MIN_YIELD_BP = 50;
export const MAX_YIELD_BP = 600;
const MIN_30Y_BP = 100;
// 2s10s from -100 bp (deeply inverted, as in 2023) to +250 bp (very steep, as in 2010): normal, flat and inverted
// shapes all occur.
const MIN_2S10S_BP = -100;
const MAX_2S10S_BP = 250;
// Deep inversions have only happened with short rates well above 2%: below a 2.5% 2y, 2s10s stays >= −25 bp.
const LOW_RATE_2Y_BP = 250;
const MAX_LOW_RATE_INVERSION_BP = 25;
// Normal day vs big data day: 80% of moves are 1–15 bp, 20% are 16–30 bp.
const NORMAL_DAY_SHARE = 0.8;

/**
 * Spreads of each tenor over the 10y, in bp, shaped by the 2s10s slope. The 5y sits about 55% of the way from
 * the 2y to the 10y, the bill below the 2y on a normal curve and above it on an inverted one, and the 30y a little
 * above the 10y (10s30s rises with the slope). Small random noise allows humps.
 */
function tenorOffsetsBp(rng) {
  const slope = randomInt(rng, MIN_2S10S_BP, MAX_2S10S_BP);
  const offset2 = -slope;
  return {
    0.25: offset2 - Math.round(0.3 * slope) + randomInt(rng, -15, 15),
    2: offset2,
    5: offset2 + Math.round(0.55 * slope) + randomInt(rng, -10, 10),
    10: 0,
    30: Math.round(0.25 * slope) + randomInt(rng, 0, 50),
  };
}

/**
 * A realistic random Treasury curve: one base level (the 10y) plus a spread per tenor.
 * The base is drawn from the range that keeps every tenor within 0.5–6% and the 30y at 1% or higher. A curve
 * inverted by more than 25 bp (2s10s) with the 2y below 2.5% is redrawn.
 * @param {{ next(): number }} rng  from createRng
 * @returns {{ yields: { 0.25: number, 2: number, 5: number, 10: number, 30: number } }} decimal yields, whole bp
 * @throws {Error} if no acceptable curve is drawn within 10,000 attempts (not reachable with these bands)
 */
export function randomCurve(rng) {
  // The rng is passed in, so its seed is unknown here; callers' own messages name the round seed.
  return drawUntilValid('randomCurve', 'n/a', () => {
    const offsets = tenorOffsetsBp(rng);
    const values = TENORS.map((tenor) => offsets[tenor]);
    const lowest = Math.max(MIN_YIELD_BP - Math.min(...values), MIN_30Y_BP - offsets[30]);
    const highest = MAX_YIELD_BP - Math.max(...values);
    const baseBp = randomInt(rng, lowest, highest);
    const slopeBp = -offsets[2];   // 2s10s: the 2y sits `slope` below the 10y
    if (baseBp + offsets[2] < LOW_RATE_2Y_BP && slopeBp < -MAX_LOW_RATE_INVERSION_BP) return null;
    const yields = {};
    for (const tenor of TENORS) yields[tenor] = (baseBp + offsets[tenor]) / BP_PER_UNIT;
    return { yields };
  });
}

/**
 * Coupon rate from a whole number of 1/8% (12.5 bp) steps, as one division so the decimal is clean.
 * @param {number} eighths  integer >= 0
 * @returns {number} decimal coupon rate, e.g. 37 -> 0.04625
 */
export function eighthsToRate(eighths) {
  return (eighths * 125) / 100000;
}

/**
 * Coupon of a newly auctioned bond: the highest 1/8% step not above the yield, so it prices just below par.
 * Integer arithmetic (bp × 2 / 25 = number of eighths), then one division.
 * @param {number} yieldBp  whole bp
 * @returns {number} decimal coupon rate, e.g. 437 bp -> 0.04375
 */
export function auctionCouponRate(yieldBp) {
  return eighthsToRate(Math.floor((yieldBp * 2) / 25));
}

/**
 * One day's yield move.
 * @param {{ next(): number }} rng  from createRng
 * @returns {number} signed whole bp, never 0: ~80% have size 1–15, ~20% size 16–30; up and down equally likely
 */
export function dailyMoveBp(rng) {
  const size = rng.next() < NORMAL_DAY_SHARE ? randomInt(rng, 1, 15) : randomInt(rng, 16, 30);
  return rng.next() < 0.5 ? size : -size;
}
