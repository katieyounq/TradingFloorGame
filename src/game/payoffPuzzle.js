/**
 * Level 5 "Payoff Puzzle": match a diagram at expiry to one of four positions.
 *
 * Questions 1–5 are single long/short calls and puts (each of the four at least once); questions 6–10 are a bull
 * call spread, a bear put spread, a long straddle, a short straddle and a long strangle (each once, in random order).
 * Each diagram is either "payoff at expiry" (payoffAt) or "profit including premium" (profitAt), never a mix; every
 * round has 5 of each, shuffled. Premiums are Black-Scholes values on one simulated TFX 500 market per round
 * (3 months to expiry, put skew), so profit diagrams are realistic.
 * Distractors are plausible mistakes: the opposite side, call↔put, wrong strikes, or a missing or extra leg. Every
 * choice's diagram differs from every other's by at least 25 index points somewhere on the chart, so no two look
 * alike (in profit mode this also rules out positions that put-call parity makes near-identical, such as a bull
 * call spread and a bull put spread).
 */
import { createRng, randomInt, shuffle, drawUntilValid } from '../sim/random.js';
import { bsPrice, payoffAt, profitAt, skewVol } from '../engine/options.js';
import { BP_PER_UNIT } from '../engine/units.js';
import { MARKET_BANDS, formatLevel } from '../sim/index.js';

export const PAYOFF_PUZZLE = Object.freeze({ questions: 10, passMark: 8, secondsPerQuestion: 20, singles: 5 });

const SINGLE_TYPES = ['longCall', 'shortCall', 'longPut', 'shortPut'];
const MULTI_TYPES = ['bullCallSpread', 'bearPutSpread', 'longStraddle', 'shortStraddle', 'longStrangle'];
const MODES_PER_ROUND = 5;   // 5 'payoff' and 5 'profit' questions

// One market per round: realistic index level, rates, vol and skew.
const SPOT_HUNDREDS = [40, 60];            // index 4,000–6,000, a whole hundred (= the ATM strike)
const ATM_VOL_PCT = [15, 25];
const YEARS = 0.25;
const STRIKE_GAPS = [100, 150, 200, 250];  // index points between strikes in a question
const CHART_HALF_WIDTH_GAPS = 4;           // chart spans ATM ± 4 gaps (wider if a breakeven needs it), half-gap steps
const MIN_DIAGRAM_GAP = 25;                // index points: smallest visible difference between two choices
const CHOICES = 4;

function leg(kind, strike, qty, premiums) {
  return { kind, strike, qty, premium: premiums(kind, strike) };
}

/**
 * Position builders: (strikes, premiums) -> { label, legs }. Strikes in ascending order.
 * premiums(kind, strike) gives the Black-Scholes premium per option in index points.
 */
const POSITIONS = {
  longCall: ([k], p) => ({ label: `Long ${formatLevel(k)} call`, legs: [leg('call', k, 1, p)] }),
  shortCall: ([k], p) => ({ label: `Short ${formatLevel(k)} call`, legs: [leg('call', k, -1, p)] }),
  longPut: ([k], p) => ({ label: `Long ${formatLevel(k)} put`, legs: [leg('put', k, 1, p)] }),
  shortPut: ([k], p) => ({ label: `Short ${formatLevel(k)} put`, legs: [leg('put', k, -1, p)] }),
  bullCallSpread: ([lo, hi], p) => ({
    label: `Bull call spread: long ${formatLevel(lo)} call, short ${formatLevel(hi)} call`,
    legs: [leg('call', lo, 1, p), leg('call', hi, -1, p)],
  }),
  bearCallSpread: ([lo, hi], p) => ({
    label: `Bear call spread: short ${formatLevel(lo)} call, long ${formatLevel(hi)} call`,
    legs: [leg('call', lo, -1, p), leg('call', hi, 1, p)],
  }),
  bearPutSpread: ([lo, hi], p) => ({
    label: `Bear put spread: long ${formatLevel(hi)} put, short ${formatLevel(lo)} put`,
    legs: [leg('put', hi, 1, p), leg('put', lo, -1, p)],
  }),
  bullPutSpread: ([lo, hi], p) => ({
    label: `Bull put spread: short ${formatLevel(hi)} put, long ${formatLevel(lo)} put`,
    legs: [leg('put', hi, -1, p), leg('put', lo, 1, p)],
  }),
  longStraddle: ([k], p) => ({
    label: `Long straddle: long ${formatLevel(k)} call and ${formatLevel(k)} put`,
    legs: [leg('call', k, 1, p), leg('put', k, 1, p)],
  }),
  shortStraddle: ([k], p) => ({
    label: `Short straddle: short ${formatLevel(k)} call and ${formatLevel(k)} put`,
    legs: [leg('call', k, -1, p), leg('put', k, -1, p)],
  }),
  longStrangle: ([lo, hi], p) => ({
    label: `Long strangle: long ${formatLevel(lo)} put and ${formatLevel(hi)} call`,
    legs: [leg('put', lo, 1, p), leg('call', hi, 1, p)],
  }),
  shortStrangle: ([lo, hi], p) => ({
    label: `Short strangle: short ${formatLevel(lo)} put and ${formatLevel(hi)} call`,
    legs: [leg('put', lo, -1, p), leg('call', hi, -1, p)],
  }),
};

const OPPOSITE_SIDE = { longCall: 'shortCall', shortCall: 'longCall', longPut: 'shortPut', shortPut: 'longPut' };
const OTHER_TYPE = { longCall: 'longPut', longPut: 'longCall', shortCall: 'shortPut', shortPut: 'shortCall' };

/** Answer strikes for a question type, around the ATM strike (atm) with spacing gap. */
function answerStrikes(rng, type, atm, gap) {
  const offset = randomInt(rng, -1, 1) * gap;
  if (type === 'longStrangle') return [atm - gap, atm + gap];
  if (type === 'bullCallSpread' || type === 'bearPutSpread') {
    return [[atm - gap, atm + gap], [atm - gap, atm], [atm, atm + gap]][randomInt(rng, 0, 2)];
  }
  return [atm + offset];
}

/** Plausible wrong answers as [type, strikes] pairs: opposite side, call↔put, wrong strikes, missing/extra leg. */
function distractorCandidates(type, strikes, gap) {
  const shifted = (delta) => strikes.map((k) => k + delta);
  const [lo, hi] = strikes;
  if (SINGLE_TYPES.includes(type)) {
    return [[OPPOSITE_SIDE[type], strikes], [OTHER_TYPE[type], strikes], [OPPOSITE_SIDE[OTHER_TYPE[type]], strikes],
      [type, shifted(-gap)], [type, shifted(gap)]];
  }
  const byType = {
    bullCallSpread: [['bearCallSpread', strikes], ['bullPutSpread', strikes], ['bearPutSpread', strikes],
      ['bullCallSpread', shifted(-gap)], ['bullCallSpread', shifted(gap)], ['longCall', [lo]]],
    bearPutSpread: [['bullPutSpread', strikes], ['bearCallSpread', strikes], ['bullCallSpread', strikes],
      ['bearPutSpread', shifted(-gap)], ['bearPutSpread', shifted(gap)], ['longPut', [hi]]],
    longStraddle: [['shortStraddle', strikes], ['longStrangle', [lo - gap, lo + gap]], ['longStraddle', shifted(-gap)],
      ['longStraddle', shifted(gap)], ['longCall', strikes], ['longPut', strikes]],
    shortStraddle: [['longStraddle', strikes], ['shortStrangle', [lo - gap, lo + gap]],
      ['shortStraddle', shifted(-gap)], ['shortStraddle', shifted(gap)], ['shortCall', strikes], ['shortPut', strikes]],
    longStrangle: [['shortStrangle', strikes], ['longStraddle', [(lo + hi) / 2]], ['longStrangle', [lo - gap, hi + gap]],
      ['longPut', [lo]], ['longCall', [hi]]],
  };
  return byType[type];
}

function diagram(mode, legs, spots) {
  const valueAt = mode === 'payoff' ? payoffAt : profitAt;
  return spots.map((spot) => valueAt(legs, spot));
}

/**
 * Index levels (>= 0, ascending) where the profit at expiry is exactly 0. Profit is piecewise linear with kinks at
 * the strikes, so each segment (and the tail beyond the last strike) is solved as a straight line.
 */
function breakevens(legs) {
  const points = [0, ...new Set(legs.map((l) => l.strike).sort((a, b) => a - b))];
  const roots = [];
  points.forEach((start, i) => {
    const end = points[i + 1];
    const atStart = profitAt(legs, start);
    const slope = end === undefined ? profitAt(legs, start + 1) - atStart : (profitAt(legs, end) - atStart) / (end - start);
    if (slope === 0) return;
    const root = start - atStart / slope;
    const inside = root >= start && (end === undefined || root <= end);
    if (inside && !roots.some((r) => Math.abs(r - root) < 1e-9)) roots.push(root);
  });
  return roots;
}

/**
 * Chart x values: ATM ± 4 strike gaps in half-gap steps, widened by whole gaps until every breakeven lies at least
 * half a gap inside the chart.
 */
function chartSpots(spot, gap, levels) {
  const farthest = Math.max(0, ...levels.map((level) => Math.abs(level - spot)));
  const halfWidth = Math.max(CHART_HALF_WIDTH_GAPS, Math.ceil((farthest + gap / 2) / gap));
  return Array.from({ length: halfWidth * 4 + 1 }, (_, i) => spot - halfWidth * gap + (i * gap) / 2);
}

function looksDifferent(a, b) {
  return a.some((value, i) => Math.abs(value - b[i]) >= MIN_DIAGRAM_GAP);
}

/** Premium function for the round's market: Black-Scholes at the skewed vol for each strike. */
function roundPremiums(rng) {
  const spot = randomInt(rng, ...SPOT_HUNDREDS) * 100;
  const rate = randomInt(rng, ...MARKET_BANDS.rateBp) / BP_PER_UNIT;
  const divYield = randomInt(rng, ...MARKET_BANDS.divYieldBp) / BP_PER_UNIT;
  const atmVol = randomInt(rng, ...ATM_VOL_PCT) / 100;
  const skew = randomInt(rng, ...MARKET_BANDS.skewTenths) / 10;
  const premiums = (type, strike) => {
    const vol = skewVol({ atmVol, skew, spot, strike });
    return bsPrice({ type, strike, years: YEARS }, { spot, rate, divYield, vol });
  };
  return { spot, premiums };
}

function question(rng, seed, type, mode, { spot, premiums }) {
  return drawUntilValid('payoffPuzzle question', seed, () => {
    const gap = STRIKE_GAPS[randomInt(rng, 0, STRIKE_GAPS.length - 1)];
    const strikes = answerStrikes(rng, type, spot, gap);
    const answer = POSITIONS[type](strikes, premiums);
    const answerBreakevens = mode === 'profit' ? breakevens(answer.legs) : [];
    const spots = chartSpots(spot, gap, answerBreakevens);
    const chosen = [{ position: answer, values: diagram(mode, answer.legs, spots) }];
    for (const [candidateType, candidateStrikes] of shuffle(rng, distractorCandidates(type, strikes, gap))) {
      if (chosen.length === CHOICES) break;
      const position = POSITIONS[candidateType](candidateStrikes, premiums);
      const values = diagram(mode, position.legs, spots);
      if (chosen.every((choice) => looksDifferent(choice.values, values))) chosen.push({ position, values });
    }
    if (chosen.length < CHOICES) return null;
    const choices = shuffle(rng, chosen.map((choice) => choice.position));
    const allStrikes = choices.flatMap((choice) => choice.legs.map((l) => l.strike));
    const profitMode = mode === 'profit';
    return {
      mode,
      spots,
      values: chosen[0].values,
      strikes: [...new Set(allStrikes)].sort((a, b) => a - b),
      choices,
      answer: choices.indexOf(answer),
      breakevens: answerBreakevens,
      netPremium: profitMode ? answer.legs.reduce((sum, l) => sum + l.qty * l.premium, 0) : null,
    };
  });
}

/**
 * Builds a Payoff Puzzle round. Deterministic per seed.
 * @param {number} seed integer
 * @returns {object[]} PAYOFF_PUZZLE.questions questions: { mode: 'payoff' | 'profit', spots (index levels at
 *   expiry, ascending, every strike included), values (payoff or profit in index points per unit at each spot, from
 *   payoffAt / profitAt of the answer's legs), strikes (every strike used by the four choices, ascending),
 *   choices: [4 × { label, legs }] (labels with thousands separators; legs carry Black-Scholes premiums in points),
 *   answer: index of the right choice, breakevens (profit mode: index levels where the answer's profit is 0,
 *   ascending; payoff mode: []), netPremium (profit mode: Σ qty × premium in points, + paid, − received; payoff
 *   mode: null) }
 * @throws {TypeError} if seed is not an integer
 * @throws {Error} if no valid question is drawn within 10,000 attempts (names the seed; not reachable)
 */
export function createPayoffRound(seed) {
  const rng = createRng(seed);
  const market = roundPremiums(rng);
  // Every single type once, plus random repeats up to PAYOFF_PUZZLE.singles questions.
  const extraSingles = Array.from({ length: PAYOFF_PUZZLE.singles - SINGLE_TYPES.length },
    () => SINGLE_TYPES[randomInt(rng, 0, SINGLE_TYPES.length - 1)]);
  const types = [...shuffle(rng, [...SINGLE_TYPES, ...extraSingles]), ...shuffle(rng, MULTI_TYPES)];
  const modes = shuffle(rng, [...Array(MODES_PER_ROUND).fill('payoff'), ...Array(MODES_PER_ROUND).fill('profit')]);
  return types.map((type, i) => question(rng, seed, type, modes[i], market));
}

/**
 * @param {object} question  from createPayoffRound
 * @param {number|null} index  the player's pick; null = timed out (wrong)
 * @returns {{ correct: boolean, best: number }} best = index of the right choice
 */
export function checkPayoff(question, index) {
  return { correct: index === question.answer, best: question.answer };
}

/**
 * @param {Array<{ correct: boolean }>} results
 * @returns {{ correct: number, total: number, passed: boolean }} passed when correct >= PAYOFF_PUZZLE.passMark
 */
export function payoffResult(results) {
  const correct = results.filter((result) => result.correct === true).length;
  return { correct, total: results.length, passed: correct >= PAYOFF_PUZZLE.passMark };
}
