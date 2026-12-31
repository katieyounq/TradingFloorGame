/**
 * Level 2 "Yield Hunter": pick the highest yield to maturity of three bonds.
 *
 * Questions 1–5 ('sameIssuer'): three bonds of one issuer and one maturity with different coupons and prices.
 *   YTM gaps are widened to 5–20 bp so they can be told apart. Traps: the highest coupon is not the answer in at
 *   least 3 questions and the highest current yield in at least 2, so the player must look past both to YTM.
 * Questions 6–10 ('credit'): a 2y, a 5y and a 10y bond with distinct ratings on one Treasury curve; YTM = Treasury
 *   yield at that maturity + spread, so a long A bond on a steep curve can beat a short BBB.
 * Per-round rules are met by drawing constrained questions again from the same seeded generator until they hold,
 * so a round stays deterministic per seed. All yields are whole bp; prices come from bondPrice.
 */
import { createRng, randomInt, shuffle, drawUntilValid } from '../sim/random.js';
import { eighthsToRate, auctionCouponRate, MIN_YIELD_BP, MAX_YIELD_BP } from '../sim/yields.js';
import { bondPrice, currentYield } from '../engine/bonds.js';
import { BP_PER_UNIT } from '../engine/units.js';

export const YIELD_HUNTER = Object.freeze({ questions: 10, passMark: 7, secondsPerQuestion: 20, lossGivenDefault: 0.6 });

const FREQUENCY = 2;
const SAME_ISSUER_QUESTIONS = 5;
const CREDIT_QUESTIONS = 5;

// 'sameIssuer' rules.
const SAME_ISSUER_YEARS = [2, 3, 5, 7, 10];
const ISSUER_YIELD_BP = [150, 600];
const YTM_GAP_BP = [5, 20];
const COUPON_EIGHTHS = [4, 64];            // 0.5%–8% in 1/8% steps
const PRICE_BAND = [85, 115];
const LABELS = ['Bond A', 'Bond B', 'Bond C'];
// Three questions where neither the highest coupon nor the highest current yield is the answer: this meets both
// round rules (>= 3 coupon traps, >= 2 current-yield traps).
const TRAP_QUESTIONS = 3;

// 'credit' rules.
const CREDIT_YEARS = [2, 5, 10];
const CURVE_2Y_BP = [150, 500];
const SLOPE_BP = [-50, 150];
const SPREAD_BP = { UST: [0, 0], AA: [30, 80], A: [60, 130], BBB: [100, 220], BB: [180, 350] };
const RATINGS = Object.keys(SPREAD_BP);
const MAX_BB_QUESTIONS = 2;
// "Widest spread is not the answer" needs the curve to pay more at one maturity than the spread gap plus the 10 bp
// top gap; on a nearly flat curve that is impossible, so curves with |slope| under 25 bp are redrawn.
const MIN_ABS_SLOPE_BP = 25;
const MIN_TOP_GAP_BP = 10;
const WIDEST_LOSES_QUESTIONS = 2;

function indexOfMax(values) {
  return values.indexOf(Math.max(...values));
}

/**
 * Annual default rate at which a 60% loss given default wipes out the spread, e.g. 150 bp -> 0.025 (2.5% a year).
 * @param {number|null} spreadBp  whole bp over Treasuries; null for Treasuries and 'sameIssuer' bonds
 * @returns {number|null} decimal per year, or null when there is no credit spread
 */
function breakEvenDefaultRate(spreadBp) {
  // Loss given default 60% (40% recovery).
  return spreadBp === null ? null : spreadBp / BP_PER_UNIT / YIELD_HUNTER.lossGivenDefault;
}

function makeBond({ label, rating, years, couponRate, ytmBp, spreadBp }) {
  const ytm = ytmBp / BP_PER_UNIT;
  const price = bondPrice({ couponRate, yieldRate: ytm, years, frequency: FREQUENCY });
  return {
    label, rating, years, couponRate, price, ytm, currentYield: currentYield({ price, couponRate }), spreadBp,
    breakEvenDefaultRate: breakEvenDefaultRate(spreadBp),
  };
}

/**
 * Textbook YTM approximation (C + (100 − P) / N) / ((100 + P) / 2), with C the annual coupon per 100 and N years.
 * A player estimating by hand must reach the right answer, so every 'sameIssuer' question is checked with it.
 */
function approximateYield(bond) {
  return (bond.couponRate * 100 + (100 - bond.price) / bond.years) / ((100 + bond.price) / 2);
}

function isTrap(bonds, answer) {
  return indexOfMax(bonds.map((bond) => bond.couponRate)) !== answer
    && indexOfMax(bonds.map((bond) => bond.currentYield)) !== answer;
}

/** A bond of the issuer at this YTM with a random 1/8% coupon whose price lies in 85–115. */
function issuerBond(rng, seed, label, years, ytmBp, usedEighths) {
  return drawUntilValid('yieldHunter issuerBond', seed, () => {
    const eighths = randomInt(rng, ...COUPON_EIGHTHS);
    if (usedEighths.includes(eighths)) return null;
    const bond = makeBond({ label, rating: null, years, couponRate: eighthsToRate(eighths), ytmBp, spreadBp: null });
    if (bond.price < PRICE_BAND[0] || bond.price > PRICE_BAND[1]) return null;
    usedEighths.push(eighths);
    return bond;
  });
}

function sameIssuerQuestion(rng, seed, trap) {
  return drawUntilValid('yieldHunter sameIssuerQuestion', seed, () => {
    const years = SAME_ISSUER_YEARS[randomInt(rng, 0, SAME_ISSUER_YEARS.length - 1)];
    const lowBp = randomInt(rng, ...ISSUER_YIELD_BP);
    const middleBp = lowBp + randomInt(rng, ...YTM_GAP_BP);
    const ytmsBp = shuffle(rng, [lowBp, middleBp, middleBp + randomInt(rng, ...YTM_GAP_BP)]);
    const usedEighths = [];
    const bonds = ytmsBp.map((ytmBp, i) => issuerBond(rng, seed, LABELS[i], years, ytmBp, usedEighths));
    const answer = indexOfMax(ytmsBp);
    const approximationAgrees = indexOfMax(bonds.map(approximateYield)) === answer
      && new Set(bonds.map(approximateYield)).size === 3;
    const valid = approximationAgrees && (!trap || isTrap(bonds, answer));
    return valid ? { kind: 'sameIssuer', curve: null, bonds, answer } : null;
  });
}

/**
 * One Treasury curve for the round: 2y 1.50–5.00%, slope −50..+150 bp (|slope| >= 25), 5y = 2y + 0.6 × slope,
 * all within 0.5–6%.
 */
function creditCurveBp(rng, seed) {
  return drawUntilValid('yieldHunter creditCurve', seed, () => {
    const twoBp = randomInt(rng, ...CURVE_2Y_BP);
    const lowest = Math.max(SLOPE_BP[0], MIN_YIELD_BP - twoBp);
    const slope = randomInt(rng, lowest, Math.min(SLOPE_BP[1], MAX_YIELD_BP - twoBp));
    if (Math.abs(slope) < MIN_ABS_SLOPE_BP) return null;
    return { 2: twoBp, 5: twoBp + Math.round(0.6 * slope), 10: twoBp + slope };
  });
}

function creditLabel(rating, years) {
  return `${rating === 'UST' ? 'Treasury' : `${rating} corporate`} ${years}y`;
}

/**
 * A 'credit' question: maturities 2, 5 and 10 years with three distinct ratings, redrawn until the top YTM beats the
 * second by >= 10 bp and the question's role holds (widest spread loses, or answer is not the 10-year).
 */
function creditQuestion(rng, seed, curveBp, curve, { allowBB, widestLoses, answerNotTen }) {
  const pool = allowBB ? RATINGS : RATINGS.filter((rating) => rating !== 'BB');
  return drawUntilValid('yieldHunter creditQuestion', seed, () => {
    const ratings = shuffle(rng, pool).slice(0, 3);
    const yearsOrder = shuffle(rng, CREDIT_YEARS);
    const spreads = ratings.map((rating) => randomInt(rng, ...SPREAD_BP[rating]));
    const ytmsBp = yearsOrder.map((years, i) => curveBp[years] + spreads[i]);
    const answer = indexOfMax(ytmsBp);
    const sorted = [...ytmsBp].sort((a, b) => b - a);
    // Strictly narrower than the widest spread, so a tie for widest never counts as "widest loses".
    const ok = sorted[0] - sorted[1] >= MIN_TOP_GAP_BP
      && (!widestLoses || spreads[answer] < Math.max(...spreads))
      && (!answerNotTen || yearsOrder[answer] !== 10);
    if (!ok) return null;
    const bonds = ratings.map((rating, i) => {
      const years = yearsOrder[i];
      const ytmBp = ytmsBp[i];
      const spreadBp = rating === 'UST' ? null : spreads[i];
      const couponRate = auctionCouponRate(ytmBp);   // new issue: just below par
      return makeBond({ label: creditLabel(rating, years), rating, years, couponRate, ytmBp, spreadBp });
    });
    return { kind: 'credit', curve, bonds, answer };
  });
}

function creditQuestions(rng, seed) {
  const curveBp = creditCurveBp(rng, seed);
  const curve = { 2: curveBp[2] / BP_PER_UNIT, 5: curveBp[5] / BP_PER_UNIT, 10: curveBp[10] / BP_PER_UNIT };
  const roles = shuffle(rng, Array.from({ length: CREDIT_QUESTIONS }, (_, i) => ({
    widestLoses: i < WIDEST_LOSES_QUESTIONS,
    answerNotTen: i === WIDEST_LOSES_QUESTIONS,
  })));
  let bbQuestions = 0;
  return roles.map((role) => {
    const question = creditQuestion(rng, seed, curveBp, curve, { ...role, allowBB: bbQuestions < MAX_BB_QUESTIONS });
    if (question.bonds.some((bond) => bond.rating === 'BB')) bbQuestions += 1;
    return question;
  });
}

/**
 * Builds a Yield Hunter round. Deterministic per seed.
 * @param {number} seed integer
 * @returns {object[]} YIELD_HUNTER.questions questions: { kind, curve, bonds, answer } where curve is
 *   { 2, 5, 10 } Treasury yields (decimals) for 'credit' questions and null for 'sameIssuer'; each bond is
 *   { label, rating, years, couponRate, price (per 100), ytm (decimal), currentYield (decimal),
 *   spreadBp (bp over the Treasury curve; null for Treasuries and 'sameIssuer' bonds), breakEvenDefaultRate
 *   (decimal per year = spread / 0.6 loss given default; null whenever spreadBp is null) }; answer = index of the
 *   highest ytm. See src/contracts.js for every rule.
 * @throws {TypeError} if seed is not an integer
 * @throws {Error} if a constrained draw finds no valid question within 10,000 attempts (names the seed)
 */
export function createYieldHunterRound(seed) {
  const rng = createRng(seed);
  const traps = shuffle(rng, Array.from({ length: SAME_ISSUER_QUESTIONS }, (_, i) => i < TRAP_QUESTIONS));
  return [...traps.map((trap) => sameIssuerQuestion(rng, seed, trap)), ...creditQuestions(rng, seed)];
}

/**
 * @param {object} question  from createYieldHunterRound
 * @param {number|null} index  the player's pick; null = timed out (wrong)
 * @returns {{ correct: boolean, best: number }} best = index of the highest ytm
 */
export function checkYieldHunter(question, index) {
  return { correct: index === question.answer, best: question.answer };
}

/**
 * @param {Array<{ correct: boolean }>} results
 * @returns {{ correct: number, total: number, passed: boolean }} passed when correct >= YIELD_HUNTER.passMark
 */
export function yieldHunterResult(results) {
  const correct = results.filter((result) => result.correct === true).length;
  return { correct, total: results.length, passed: correct >= YIELD_HUNTER.passMark };
}
