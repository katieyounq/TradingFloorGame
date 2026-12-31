/**
 * Level 1 "Price Check": builds a seeded round of yield moves and scores the player's up/down calls.
 * Yields and moves are generated as whole basis points and converted to decimals once, so displayed yields
 * never carry floating-point noise (e.g. 0.0425, not 0.042499999).
 */
import { createRng } from '../sim/random.js';
import { bondPrice } from '../engine/bonds.js';

export const PRICE_CHECK = Object.freeze({ questions: 10, passMark: 8, secondsPerQuestion: 8, face: 1000000 });

const MATURITIES = [2, 5, 10, 30];
const FREQUENCY = 2;
const MIN_YIELD_BP = 50;
const MAX_YIELD_BP = 600;
const BP_PER_UNIT = 10000;
// Normal day vs big data day: 80% of moves are 1–15 bp, 20% are 16–30 bp.
const NORMAL_DAY_SHARE = 0.8;

function randomInt(rng, min, max) {
  return min + Math.floor(rng.next() * (max - min + 1));
}

function shuffle(rng, items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = randomInt(rng, 0, i);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Each maturity twice, the remaining slots drawn at random, in shuffled order. */
function roundMaturities(rng) {
  const base = [...MATURITIES, ...MATURITIES];
  while (base.length < PRICE_CHECK.questions) base.push(MATURITIES[randomInt(rng, 0, MATURITIES.length - 1)]);
  return shuffle(rng, base);
}

function moveSizeBp(rng) {
  return rng.next() < NORMAL_DAY_SHARE ? randomInt(rng, 1, 15) : randomInt(rng, 16, 30);
}

/**
 * Coupon of a recently auctioned Treasury: the highest 1/8% step (12.5 bp) not above the yield.
 * Integer arithmetic (bp * 2 / 25 = number of eighths), then one division, so the rate is a clean decimal.
 */
function auctionCouponRate(yieldBp) {
  const eighths = Math.floor((yieldBp * 2) / 25);
  return (eighths * 125) / 100000;
}

function createQuestion(rng, years) {
  const oldBp = randomInt(rng, MIN_YIELD_BP, MAX_YIELD_BP);
  const size = moveSizeBp(rng);
  let moveBp = rng.next() < 0.5 ? size : -size;
  if (oldBp + moveBp < MIN_YIELD_BP || oldBp + moveBp > MAX_YIELD_BP) moveBp = -moveBp;

  const bond = { couponRate: auctionCouponRate(oldBp), years, frequency: FREQUENCY };
  const oldYield = oldBp / BP_PER_UNIT;
  const newYield = (oldBp + moveBp) / BP_PER_UNIT;
  const oldPrice = bondPrice({ ...bond, yieldRate: oldYield });
  const newPrice = bondPrice({ ...bond, yieldRate: newYield });

  return {
    bond,
    face: PRICE_CHECK.face,
    oldYield,
    newYield,
    moveBp,
    oldPrice,
    newPrice,
    answer: newPrice > oldPrice ? 'up' : 'down',
  };
}

/**
 * Builds a Price Check round. Deterministic per seed.
 * @param {number} seed integer
 * @returns {object[]} PRICE_CHECK.questions questions (see src/contracts.js for the Question shape and units)
 * @throws {TypeError} if seed is not an integer
 */
export function createPriceCheckRound(seed) {
  const rng = createRng(seed);
  return roundMaturities(rng).map((years) => createQuestion(rng, years));
}

/**
 * Scores one call.
 * @param {object} question a Question from createPriceCheckRound
 * @param {'up'|'down'|null} choice null = timed out (wrong)
 * @returns {{ correct: boolean, priceChange: number, pnl: number, dollarsPerBp: number }}
 *   priceChange in points per 100 face; pnl in dollars on question.face; dollarsPerBp in dollars per 1 bp, > 0
 */
export function checkAnswer(question, choice) {
  const priceChange = question.newPrice - question.oldPrice;
  const pnl = (priceChange * question.face) / 100;
  return {
    correct: choice === question.answer,
    priceChange,
    pnl,
    dollarsPerBp: Math.abs(pnl) / Math.abs(question.moveBp),
  };
}

/**
 * @param {Array<{ correct: boolean }>} results
 * @returns {{ correct: number, total: number, passed: boolean }} passed when correct >= PRICE_CHECK.passMark
 */
export function roundResult(results) {
  const correct = results.filter((result) => result.correct === true).length;
  return { correct, total: results.length, passed: correct >= PRICE_CHECK.passMark };
}
