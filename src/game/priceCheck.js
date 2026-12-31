/**
 * Level 1 "Price Check": builds a seeded round of yield moves and scores the player's up/down calls and, on the
 * last questions, P&L sizing calls. Each round uses one random Treasury curve, so the yields of different maturities
 * form a plausible market. Yields and moves are whole basis points converted to decimals once, so
 * displayed yields never carry floating-point noise (e.g. 0.0425, not 0.042499999).
 */
import { createRng, randomInt, shuffle } from '../sim/random.js';
import { randomCurve, dailyMoveBp, auctionCouponRate, MIN_YIELD_BP, MAX_YIELD_BP } from '../sim/yields.js';
import { bondPrice, toThirtySeconds } from '../engine/bonds.js';
import { BP_PER_UNIT } from '../engine/units.js';

export const PRICE_CHECK = Object.freeze({
  questions: 10, passMark: 8, secondsPerQuestion: 8, face: 1000000, sizingQuestions: 3,
});

const MATURITIES = [2, 5, 10, 30];
const FREQUENCY = 2;
// |pnl| ranges on $1mm: a 2y move is almost always under $5k, a 30y move usually over $20k.
const SIZING_RANGES = Object.freeze([
  Object.freeze({ label: 'Under $5k', min: 0, max: 5000 }),
  Object.freeze({ label: '$5k–$20k', min: 5000, max: 20000 }),
  Object.freeze({ label: 'Over $20k', min: 20000, max: Infinity }),
]);

/** Each maturity twice, the remaining slots drawn at random, in shuffled order. */
function roundMaturities(rng) {
  const base = [...MATURITIES, ...MATURITIES];
  while (base.length < PRICE_CHECK.questions) base.push(MATURITIES[randomInt(rng, 0, MATURITIES.length - 1)]);
  return shuffle(rng, base);
}

/** Index of the sizing range containing |pnl| (min inclusive, max exclusive). */
function sizingAnswer(pnl) {
  const size = Math.abs(pnl);
  return SIZING_RANGES.findIndex((range) => size >= range.min && size < range.max);
}

function createQuestion(rng, curve, years, withSizing) {
  const oldBp = Math.round(curve.yields[years] * BP_PER_UNIT);
  let moveBp = dailyMoveBp(rng);
  if (oldBp + moveBp < MIN_YIELD_BP || oldBp + moveBp > MAX_YIELD_BP) moveBp = -moveBp;

  const bond = { couponRate: auctionCouponRate(oldBp), years, frequency: FREQUENCY };
  const oldYield = oldBp / BP_PER_UNIT;
  const newYield = (oldBp + moveBp) / BP_PER_UNIT;
  const oldPrice = bondPrice({ ...bond, yieldRate: oldYield });
  const newPrice = bondPrice({ ...bond, yieldRate: newYield });
  const question = {
    bond,
    face: PRICE_CHECK.face,
    oldYield,
    newYield,
    moveBp,
    oldPrice,
    newPrice,
    oldPrice32: toThirtySeconds(oldPrice),
    newPrice32: toThirtySeconds(newPrice),
    answer: newPrice > oldPrice ? 'up' : 'down',
  };
  if (withSizing) {
    const pnl = ((newPrice - oldPrice) * PRICE_CHECK.face) / 100;
    question.sizing = { ranges: SIZING_RANGES, answer: sizingAnswer(pnl) };
  }
  return question;
}

/**
 * Builds a Price Check round. Deterministic per seed. All questions start from one random curve: a question's
 * oldYield is that curve's yield at its maturity. The last PRICE_CHECK.sizingQuestions questions carry `sizing`.
 * @param {number} seed integer
 * @returns {object[]} PRICE_CHECK.questions questions (see src/contracts.js for the Question shape and units)
 * @throws {TypeError} if seed is not an integer
 */
export function createPriceCheckRound(seed) {
  const rng = createRng(seed);
  const curve = randomCurve(rng);
  const firstSizing = PRICE_CHECK.questions - PRICE_CHECK.sizingQuestions;
  return roundMaturities(rng).map((years, index) => createQuestion(rng, curve, years, index >= firstSizing));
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
 * Scores one P&L sizing call.
 * @param {object} question a Question from createPriceCheckRound
 * @param {number|null} rangeIndex index into question.sizing.ranges; null = timed out (wrong)
 * @returns {boolean} true if the range contains |pnl|; false if wrong, timed out or the question has no sizing
 */
export function checkSizing(question, rangeIndex) {
  return question.sizing !== undefined && rangeIndex === question.sizing.answer;
}

/**
 * @param {Array<{ correct: boolean, sizingCorrect?: boolean }>} results
 * @returns {{ correct: number, total: number, passed: boolean, bonus: number }}
 *   passed when correct >= PRICE_CHECK.passMark; bonus = number of correct sizing calls (not needed to pass)
 */
export function roundResult(results) {
  const correct = results.filter((result) => result.correct === true).length;
  const bonus = results.filter((result) => result.sizingCorrect === true).length;
  return { correct, total: results.length, passed: correct >= PRICE_CHECK.passMark, bonus };
}
