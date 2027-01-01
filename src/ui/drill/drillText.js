/**
 * Every word of the mental math drill that the game module does not write: the 16 tricks, the family and tier
 * names, Mo's lines and the results wording (docs/spec/lobby-drills-and-quests.md, A.3, A.5 and A.6; the tricks
 * and Mo's lines are the spec's, word for word). Question prompts and answers come from src/game/drill.js.
 */
import { DRILL } from '../../contracts.js';
import { formatDollars, formatScore, plural, MINUS } from '../format.js';

/** The trick for each question family (spec A.3), shown with a missed question and in the notebook. */
export const TRICKS = Object.freeze({
  'add-sub': 'Round one number, then pay back the difference: 612 − 387 is 612 − 400 + 13.',
  multiply: 'Times 25 is times 100, divided by 4. Times 15 is times 10 plus half of that. Anything else, split it: '
    + '37 × 43 is 37 × 40 plus 37 × 3.',
  divide: 'Halve both sides until it is easy: 108 ÷ 16 = 54 ÷ 8 = 27 ÷ 4.',
  'fraction-decimal': 'Eighths by heart: 0.125, 0.375, 0.625, 0.875. A sixteenth is half an eighth, 0.0625. '
    + 'A seventh is 0.143, and the digits 142857 just go round.',
  'percent-of': '15% is 10% plus half of it. 12.5% is an eighth. And you may swap them: 4% of 75 is 75% of 4.',
  'percent-change': 'Always divide by where you started. And up p% then down p% loses p-squared over a hundred.',
  'expected-value': 'Chance times payoff for each branch, then add. A die averages three and a half.',
  estimate: 'Round one up and the other down so the errors cancel: 487 × 52 is near 500 × 50.',
  sequence: 'Write down the gaps first. Flat gaps: adding. Gaps with their own pattern: follow the gaps. Gaps that '
    + 'look like the numbers themselves: it\'s multiplying or summing.',
  'thirty-seconds': '8/32 is a quarter, 4/32 is an eighth, one 32nd is 0.03125. Build from quarters. One 32nd on '
    + 'a million is $312.50.',
  'bp-notional': 'One basis point of a million is $100. Multiply the bp by the millions and add two zeros.',
  'dv01-pnl': 'Sign first: long bonds lose when yields rise. Then DV01 times the basis points.',
  'price-pnl': 'A point on a million is $10,000, so a 32nd is $312.50. Count the 32nds, then scale.',
  breakeven: 'Call: strike plus premium. Put: strike minus premium. Profit is the payoff less what you paid.',
  'index-move': 'One percent of 5,000 is 50 points. Scale everything from one percent.',
  'vol-daily': 'There are about 252 trading days and the square root of 252 is about 16. So annual vol divided '
    + 'by 16 is one typical day: 16 vol is about 1% a day.',
});

/** A short display name for each question family. */
export const FAMILY_NAMES = Object.freeze({
  'add-sub': 'Adding and subtracting',
  multiply: 'Multiplying',
  divide: 'Dividing',
  'fraction-decimal': 'Fractions and decimals',
  'percent-of': 'Percent of a number',
  'percent-change': 'Percent change',
  'expected-value': 'Expected value',
  estimate: 'Estimating',
  sequence: 'Number sequences',
  'thirty-seconds': '32nds',
  'bp-notional': 'Basis points of a notional',
  'dv01-pnl': 'DV01 and P&L',
  'price-pnl': 'Price moves and P&L',
  breakeven: 'Option breakevens',
  'index-move': 'Index moves',
  'vol-daily': 'The rule of 16',
});

/** The three rounds, by tier. */
export const TIER_NAMES = Object.freeze({ 1: 'Warm-up', 2: 'Interview pace', 3: 'Trading-firm pace' });

/** Mo's lines (spec A.5). first: the first talk, in order; tier: the line on each round's button. */
export const COACH = Object.freeze({
  first: Object.freeze([
    'I\'m Mo. Twenty years on the floor, and now I train the new ones.',
    'Before anyone here asks you about bonds, somebody will ask you what 17 times 23 is and count the seconds. '
      + 'It\'s 391. You want that in five.',
    'Three rounds. None of them counts toward your offer. All of them count in a real interview.',
  ]),
  firstHired: 'Intern! The maths doesn\'t stop, you know. The graduates do this every Monday.',
  later: 'Back for more? Good. Pick your round.',
  tier: Object.freeze({
    1: 'Warm-up. Ten questions, twenty seconds each, seven to pass. Accuracy first.',
    2: 'Interview pace. Fifteen questions, fifteen seconds each, eleven to pass. This is what a numerical test '
      + 'feels like.',
    3: 'Trading-firm pace. Two minutes, up to thirty questions, and a wrong answer costs you a point. Twelve net '
      + 'to pass. Skip what you can\'t see.',
  }),
  locked: 'Pass the round before it first. Speed comes after accuracy, never the other way round.',
  fail: 'Not today. Look at the ones you missed, learn the trick, come back. Everybody\'s first score is bad.',
  failGuessed: 'You guessed. On a desk, a wrong price costs more than no price. Skip next time.',
  passFirst: 'That\'s a pass. Now do it again tomorrow. This is a muscle, not a fact.',
  newBest: 'A new best. You\'re quicker than some people I\'ve hired.',
  passNoBest: 'Solid. No record, though. The clock always has more to give.',
});

/**
 * Mo's line for a finished round.
 * @param {object} round
 * @param {1|2|3} round.tier
 * @param {{ correct: number, wrong: number, passed: boolean }} round.result from drillResult
 * @param {{ reason: string }} round.pay from payForDrill
 * @returns {string} COACH.failGuessed (a tier 3 fail with more wrong than right), COACH.fail, COACH.passFirst
 *   (the tier's first pass), COACH.newBest (a pass above every earlier score, paid or not) or COACH.passNoBest
 */
export function coachVerdict({ tier, result, pay }) {
  if (pay.reason === 'fail') return tier === 3 && result.wrong > result.correct ? COACH.failGuessed : COACH.fail;
  if (pay.reason === 'first-pass') return COACH.passFirst;
  return pay.reason === 'repeat' ? COACH.passNoBest : COACH.newBest;
}

/** How each tier is named inside "first pass …" (spec A.6: "first pass of the warm-up"). */
const FIRST_PASS_OF = Object.freeze({
  1: 'first pass of the warm-up', 2: 'first pass at interview pace', 3: 'first pass at trading-firm pace',
});

/**
 * The results verdict: pass or fail, with the tier's rule in words.
 * @param {1|2|3} tier
 * @param {{ correct: number, wrong: number, net: number, passed: boolean }} result from drillResult
 * @returns {string} e.g. "Passed: 8 of 10, 7 needed."; tier 3 counts net = correct − wrong
 */
export function verdictText(tier, result) {
  const { questions, passMark, wrongPenalty } = DRILL.tiers[tier];
  if (wrongPenalty === 0) {
    const count = `${result.correct} of ${questions}`;
    return result.passed ? `Passed: ${count}, ${passMark} needed.` : `Not yet: ${count}, you need ${passMark} to pass.`;
  }
  const net = `net ${formatNet(result.net)} (${result.correct} correct − ${result.wrong} wrong)`;
  const rule = `Each wrong answer takes ${wrongPenalty} point${plural(wrongPenalty)} off; a skip costs nothing.`;
  return result.passed ? `Passed: ${net}, ${passMark} needed. ${rule}`
    : `Not yet: ${net}, you need a net of ${passMark} to pass. ${rule}`;
}

/** A net count with a true minus sign: -3 -> "−3". */
export function formatNet(net) {
  return net < 0 ? `${MINUS}${-net}` : String(net);
}

/**
 * The cash box of the results screen (spec A.6).
 * @param {object} round
 * @param {1|2|3} round.tier
 * @param {{ total: number, reason: 'first-pass'|'new-best'|'fail'|'repeat'|'cap' }} round.pay from payForDrill
 * @param {number} round.cash the player's cash after the round
 * @param {number} round.best the tier's best score after the round
 * @returns {{ headline: string, why: string }} why always ends "Your cash: $X."
 */
export function rewardText({ tier, pay, cash, best }) {
  const why = {
    'first-pass': `Mo pays up: ${FIRST_PASS_OF[tier]}.`,
    'new-best': 'Mo pays up: a new best.',
    cap: `A new best, but Mo has already paid for ${DRILL.newBestCap} new bests in this round, and that is his `
      + 'limit.',
    repeat: `A pass, but Mo only pays again when you beat your best score (${formatScore(best)}).`,
    fail: 'Mo pays for a pass, and this round was not one.',
  }[pay.reason];
  return { headline: `Cash earned: ${formatDollars(pay.total)}`, why: `${why} Your cash: ${formatDollars(cash)}.` };
}
