/**
 * The lobby's mental math drill (rules and ranges in docs/spec/lobby-drills-and-quests.md, section A).
 * Three tiers of timed questions from 16 families, all drawn from one seed so a round can be repeated.
 * Optional: nothing here reads or changes a level score, the exam or the offer rule. No function mutates its
 * inputs. Scores are whole numbers 0–9,000; cash is the player's own, in whole dollars; times are milliseconds.
 */

import { createRng, randomInt, shuffle, drawUntilValid } from '../sim/random.js';
import { addCash } from './cash.js';
import { isPlainObject } from './untrusted.js';

const ALL_FAMILIES = Object.freeze([
  'add-sub', 'multiply', 'divide', 'fraction-decimal', 'percent-of', 'percent-change', 'expected-value',
  'estimate', 'sequence', 'thirty-seconds', 'bp-notional', 'dv01-pnl', 'price-pnl', 'breakeven', 'index-move',
  'vol-daily',
]);

function once(families) {
  return Object.freeze(Object.fromEntries(families.map((family) => [family, 1])));
}

/**
 * The drill's settings (spec A.4 and A.6).
 * maxScore: the highest score of any tier. newBestPay: dollars for a passing run that beats every earlier score
 * for its tier; newBestCap: how many times per tier that is paid.
 * tiers[1|2|3]: questions (most questions in a round); msPerQuestion (tiers 1–2: each question's clock) or
 * msPerRound (tier 3: one clock for the round), the other is null; passMark (tiers 1–2: correct answers; tier 3:
 * correct minus wrong); wrongPenalty (points off the net count per wrong answer); basePoints and speedPoints
 * (tiers 1–2: score per correct answer = basePoints + round(speedPoints × msLeft ÷ msPerQuestion)) or
 * pointsPerNet (tier 3: score = pointsPerNet × max(0, net)); firstPass (dollars for the first pass); families
 * (how many questions of each family; tier 3 asks all 16 in a shuffled order, then shuffles again for the rest).
 */
export const DRILL = Object.freeze({
  maxScore: 9000,
  newBestPay: 5,
  newBestCap: 3,
  tiers: Object.freeze({
    1: Object.freeze({
      questions: 10, msPerQuestion: 20000, msPerRound: null, passMark: 7, wrongPenalty: 0,
      basePoints: 600, speedPoints: 300, pointsPerNet: null, firstPass: 20,
      families: Object.freeze({
        'add-sub': 2, multiply: 2, divide: 1, 'fraction-decimal': 1, 'percent-of': 2, 'thirty-seconds': 1, breakeven: 1,
      }),
    }),
    2: Object.freeze({
      questions: 15, msPerQuestion: 15000, msPerRound: null, passMark: 11, wrongPenalty: 0,
      basePoints: 400, speedPoints: 200, pointsPerNet: null, firstPass: 30,
      families: Object.freeze({
        'add-sub': 1, multiply: 2, divide: 1, 'fraction-decimal': 1, 'percent-of': 2, 'percent-change': 1,
        'expected-value': 1, estimate: 1, 'thirty-seconds': 1, 'bp-notional': 1, 'dv01-pnl': 1, 'price-pnl': 1,
        breakeven: 1,
      }),
    }),
    3: Object.freeze({
      questions: 30, msPerQuestion: null, msPerRound: 120000, passMark: 12, wrongPenalty: 1,
      basePoints: null, speedPoints: null, pointsPerNet: 300, firstPass: 50,
      families: once(ALL_FAMILIES),
    }),
  }),
});

const TIERS = Object.freeze([1, 2, 3]);
const MINUS = '\u2212';
const DOLLARS_PER_32ND_PER_MM = 312.5; // one 32nd of a point on $1mm face
const DOLLARS_PER_BP_PER_MM = 100;     // one basis point of $1mm
const INDEX_MULTIPLIER = 100;          // dollars per index point
const RULE_OF_16 = 16;                 // annual vol ÷ 16 ≈ one typical day's move
/** Extra wrong options when a family's own slips run out: the answer times each of these (spec A.2). */
const FILLERS = Object.freeze([1.1, 0.9, 1.2, 0.8]);

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

/** A number as the game shows it: thousands commas, U+2212 for minus, up to 4 decimals or exactly `places`. */
function show(value, places = null) {
  const size = Math.abs(value);
  const [whole, fraction] = (places === null ? String(round4(size)) : size.toFixed(places)).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  return `${value < 0 ? MINUS : ''}${grouped}${fraction === undefined ? '' : `.${fraction}`}`;
}

/** A Treasury price in points and 32nds from a whole number of 32nds: 3184 -> "99-16". */
function quote(thirtySeconds) {
  return `${Math.floor(thirtySeconds / 32)}-${String(thirtySeconds % 32).padStart(2, '0')}`;
}

function greatestCommonFactor(a, b) {
  return b === 0 ? a : greatestCommonFactor(b, a % b);
}

/** Rounds a positive number to 2 significant figures. */
function twoFigures(value) {
  const unit = 10 ** (Math.floor(Math.log10(value)) - 1);
  return Math.round(value / unit) * unit;
}

function keypad(prompt, answer, { check = 'exact', answerText = null } = {}) {
  const exact = round4(answer);
  return { input: 'keypad', prompt, answer: exact, check, answerText: answerText ?? show(exact), choice: null };
}

/**
 * A multiple-choice draft. slips: the family's wrong answers, in order. round: the display precision.
 * places: fixed decimals to show, or null. below: wrong options must be under this (1 for a proper fraction).
 */
function choice(prompt, answer, slips, { round = round4, places = null, below = Infinity } = {}) {
  const right = round(answer);
  return {
    input: 'choice', prompt, answer: right, check: 'exact', answerText: show(right, places),
    choice: { slips, round, places, below },
  };
}

/** The four options of a choice question, shuffled (spec A.2). */
function buildOptions(dice, draft) {
  const { slips, round, places, below } = draft.choice;
  const options = [draft.answerText];
  for (const value of [...slips, ...FILLERS.map((factor) => draft.answer * factor)]) {
    const wrong = round(value);
    const text = show(wrong, places);
    if (options.length < 4 && wrong > 0 && wrong < below && !options.includes(text)) options.push(text);
  }
  return dice.shuffle(options);
}

function addSub(dice, first, second) {
  const a = dice.int(...first);
  const b = dice.int(...second);
  if (dice.coin()) return keypad(`${show(a)} + ${show(b)}`, a + b);
  return keypad(`${show(Math.max(a, b))} ${MINUS} ${show(Math.min(a, b))}`, Math.abs(a - b));
}

function multiply(a, b) {
  return keypad(`${a} × ${b}`, a * b);
}

function notMultipleOfTen(dice) {
  return dice.until(() => {
    const value = dice.int(12, 99);
    return value % 10 === 0 ? null : value;
  });
}

function divide(dividend, divisor) {
  return keypad(`${show(dividend)} ÷ ${divisor}`, dividend / divisor);
}

/** A numerator with no common factor with the denominator, 1 <= n < d. */
function numerator(dice, denominator) {
  return dice.until(() => {
    const n = dice.int(1, denominator - 1);
    return greatestCommonFactor(n, denominator) === 1 ? n : null;
  });
}

function percentOf(p, base) {
  return { prompt: `${p}% of ${show(base)}?`, answer: (p * base) / 100 };
}

function percentChange(dice, baseMultiples) {
  const from = 20 * dice.int(2, baseMultiples);
  const change = dice.pick([-50, -40, -30, -25, -20, -15, -10, -5, 5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 150]);
  const to = (from * (100 + change)) / 100;
  return keypad(`From ${show(from)} to ${show(to)}: change in %? (${MINUS} for a fall)`, change);
}

function expectedValue(dice) {
  const chance = dice.pick([10, 20, 25, 40, 50, 60, 75, 80]);
  const win = 20 * dice.int(1, 25);
  const lose = 20 * dice.int(1, 25);
  return keypad(
    `${chance}% chance to win $${win}, otherwise you lose $${lose}. Expected value in $? (${MINUS} if negative)`,
    (chance * win - (100 - chance) * lose) / 100,
  );
}

function product(dice) {
  return { a: dice.int(103, 987), b: dice.int(21, 89) };
}

function sequence(dice) {
  const rules = [
    () => {
      const start = dice.int(2, 50);
      const gap = dice.int(3, 19);
      return [0, 1, 2, 3, 4, 5].map((index) => start + index * gap);
    },
    () => {
      const start = dice.int(1, 6);
      const ratio = dice.pick([2, 3]);
      return [0, 1, 2, 3, 4, 5].map((index) => start * ratio ** index);
    },
    () => {
      const terms = [dice.int(1, 20)];
      const firstGap = dice.int(1, 5);
      const growth = dice.int(1, 4);
      for (let index = 0; index < 5; index += 1) terms.push(terms[index] + firstGap + index * growth);
      return terms;
    },
    () => {
      const terms = [dice.int(1, 9), dice.int(1, 9)];
      for (let index = 2; index < 7; index += 1) terms.push(terms[index - 1] + terms[index - 2]);
      return terms;
    },
  ];
  const terms = dice.pick(rules)();
  return keypad(`${terms.slice(0, -1).join(', ')}. Next?`, terms[terms.length - 1]);
}

function quoteAsDecimal(handle, thirtySeconds) {
  return keypad(`${quote(handle * 32 + thirtySeconds)} as a decimal?`, handle + thirtySeconds / 32);
}

function bpOfNotional(dice, bps, notionals) {
  const bp = dice.pick(bps);
  const millions = dice.pick(notionals);
  return { bp, millions, dollars: bp * millions * DOLLARS_PER_BP_PER_MM };
}

function dv01Terms(dice) {
  return {
    dv01: dice.pick([500, 800, 1000, 1500, 2500, 4000, 8000, 12000]),
    bp: dice.pick([2, 3, 4, 5, 8, 10, 15, 25]),
  };
}

function dv01Pnl(dice, sides) {
  const { dv01, bp } = dv01Terms(dice);
  const side = dice.pick(sides);
  const rise = dice.coin();
  const gain = (side === 'long') !== rise;
  return keypad(
    `You are ${side} bonds with DV01 $${show(dv01)} per bp. Yields ${rise ? 'rise' : 'fall'} ${bp} bp. `
    + `P&L in $, by DV01 alone? (${MINUS} for a loss)`,
    (gain ? 1 : -1) * dv01 * bp,
  );
}

function pricePnl(dice, sides, moves, faces) {
  const start = dice.int(97, 102) * 32 + 4 * dice.int(0, 7);
  const move = dice.pick(moves);
  const millions = dice.pick(faces);
  const side = dice.pick(sides);
  const up = dice.coin();
  const gain = (side === 'long') === up;
  return keypad(
    `You are ${side} $${millions}mm face. The price goes from ${quote(start)} to ${quote(start + (up ? move : -move))}. `
    + `P&L in $? (${MINUS} for a loss)`,
    (gain ? 1 : -1) * move * DOLLARS_PER_32ND_PER_MM * millions,
  );
}

function optionTerms(dice) {
  return { strike: 25 * dice.int(184, 216), premium: dice.int(15, 180), isCall: dice.coin() };
}

function breakevenOf({ strike, premium, isCall }) {
  return {
    prompt: `You buy a ${show(strike)} ${isCall ? 'call' : 'put'} for ${premium}. Breakeven at expiry?`,
    answer: isCall ? strike + premium : strike - premium,
  };
}

function expiryNear(dice, strike) {
  return strike + 25 * dice.int(-8, 8);
}

function payoff(isCall, strike, expiry) {
  return Math.max(isCall ? expiry - strike : strike - expiry, 0);
}

function optionProfit(dice) {
  const { strike, premium, isCall } = optionTerms(dice);
  const expiry = expiryNear(dice, strike);
  return keypad(
    `You paid ${premium} for a ${show(strike)} ${isCall ? 'call' : 'put'}. The index expires at ${show(expiry)}. `
    + `Profit per option in points? (${MINUS} for a loss)`,
    payoff(isCall, strike, expiry) - premium,
  );
}

function straddleBreakeven(dice) {
  const { strike } = optionTerms(dice);
  const total = dice.int(60, 320);
  const upper = dice.coin();
  return keypad(
    `You buy the ${show(strike)} straddle for ${total} in total. ${upper ? 'Upper' : 'Lower'} breakeven?`,
    upper ? strike + total : strike - total,
  );
}

function soldPutProfit(dice) {
  const { strike, premium } = optionTerms(dice);
  const expiry = expiryNear(dice, strike);
  return keypad(
    `You sold a ${show(strike)} put for ${premium}. The index expires at ${show(expiry)}. `
    + `Profit on 1 contract in $? (multiplier $${INDEX_MULTIPLIER}) (${MINUS} for a loss)`,
    (premium - payoff(false, strike, expiry)) * INDEX_MULTIPLIER,
  );
}

function breakevenKeypad(dice) {
  const { prompt, answer } = breakevenOf(optionTerms(dice));
  return keypad(prompt, answer);
}

function indexMove(dice) {
  const level = 100 * dice.int(40, 60);
  const move = dice.pick([0.5, 1, 1.5, 2, 2.5, 3, 4, 5]) * (dice.coin() ? 1 : -1);
  const moved = round4((level * (100 + move)) / 100);
  const forms = [
    () => keypad(`The index is at ${show(level)} and ${move < 0 ? 'falls' : 'rises'} ${Math.abs(move)}%. New level?`, moved),
    () => keypad(`The index goes from ${show(level)} to ${show(moved)}. Move in %? (${MINUS} for a fall)`, move),
    () => {
      const units = dice.int(2, 25);
      const side = dice.pick(['long', 'short']);
      const points = 5 * dice.int(1, 16);
      const up = dice.coin();
      const gain = (side === 'long') === up;
      return keypad(
        `You are ${side} ${units} index units at $${INDEX_MULTIPLIER} a point. The index ${up ? 'rises' : 'falls'} `
        + `${points} points. P&L in $? (${MINUS} for a loss)`,
        (gain ? 1 : -1) * units * INDEX_MULTIPLIER * points,
      );
    },
  ];
  return dice.pick(forms)();
}

function volDaily(dice) {
  const vol = dice.pick([8, 12, 16, 20, 24, 28, 32, 40, 48, 64]);
  if (dice.coin()) return keypad(`Implied vol is ${vol}%. By the rule of 16, a typical daily move in %?`, vol / RULE_OF_16);
  return keypad(`The index moves about ${vol / RULE_OF_16}% a day. By the rule of 16, annual vol in %?`, vol);
}

/**
 * One generator per family and tier (spec A.3): (dice) -> a question draft. A family with no generator for a
 * tier is not used there.
 */
const FAMILIES = Object.freeze({
  'add-sub': {
    1: (dice) => addSub(dice, [12, 99], [12, 99]),
    2: (dice) => addSub(dice, [101, 999], [101, 999]),
    3: (dice) => addSub(dice, [1000, 9999], [101, 999]),
  },
  multiply: {
    1: (dice) => multiply(dice.int(12, 99), dice.int(3, 9)),
    2: (dice) => multiply(dice.int(12, 99), dice.pick([11, 12, 15, 25])),
    3: (dice) => multiply(notMultipleOfTen(dice), notMultipleOfTen(dice)),
  },
  divide: {
    1: (dice) => {
      const divisor = dice.int(3, 9);
      return divide(divisor * dice.int(12, 60), divisor);
    },
    2: (dice) => {
      const divisor = dice.int(11, 25);
      return divide(divisor * dice.int(11, 40), divisor);
    },
    3: (dice) => {
      const divisor = dice.pick([4, 8, 12, 16, 20, 24, 40]);
      const quarters = dice.until(() => {
        const value = dice.int(5, 99);
        return value % 4 === 0 ? null : value;
      });
      return divide((divisor * quarters) / 4, divisor);
    },
  },
  'fraction-decimal': {
    1: (dice) => {
      const d = dice.pick([2, 4, 5, 8, 10]);
      const n = numerator(dice, d);
      const slips = [(n + 1) / d, (n - 1) / d, 1 - n / d, n / (2 * d), n / d + 0.1, n / d - 0.1, n / d + 0.2];
      return choice(`${n}/${d} as a decimal?`, n / d, slips, { below: 1 });
    },
    2: (dice) => {
      const d = dice.pick([8, 16, 20, 25, 40]);
      const n = numerator(dice, d);
      return dice.coin() ? keypad(`${n}/${d} as a decimal?`, n / d) : keypad(`${n}/${d} as a percentage?`, (100 * n) / d);
    },
    3: (dice) => {
      const d = dice.pick([3, 6, 7, 9, 11, 12]);
      const n = numerator(dice, d);
      const slips = [n / (d + 1), n / (d - 1), (n + 1) / d, (n - 1) / d];
      const toThreePlaces = (value) => Math.round(value * 1000) / 1000;
      return choice(`${n}/${d} as a decimal, to 3 places?`, n / d, slips, { round: toThreePlaces, places: 3, below: 1 });
    },
  },
  'percent-of': {
    1: (dice) => {
      const p = dice.pick([10, 20, 25, 50, 75]);
      const base = 20 * dice.int(2, 40);
      const { prompt, answer } = percentOf(p, base);
      const slips = [(base * (100 - p)) / 100, answer * 2, answer / 2, answer + 10, answer - 10];
      return choice(prompt, answer, slips, { round: Math.round });
    },
    2: (dice) => {
      const { prompt, answer } = percentOf(dice.pick([5, 12.5, 15, 30, 35, 40, 45, 60]), 40 * dice.int(2, 50));
      return keypad(prompt, answer);
    },
    3: (dice) => {
      const p = dice.until(() => {
        const value = dice.int(1, 99);
        return value % 10 === 0 ? null : value;
      });
      const { prompt, answer } = percentOf(p, 50 * dice.int(3, 199));
      return keypad(prompt, answer);
    },
  },
  'percent-change': {
    2: (dice) => percentChange(dice, 40),
    3: (dice) => dice.pick([
      () => percentChange(dice, 200),
      () => {
        const p = dice.pick([10, 20, 30, 40, 50]);
        return keypad(`Up ${p}% then down ${p}%: net change in %? (${MINUS} for a fall)`, -(p * p) / 100);
      },
      () => {
        const p = dice.pick([20, 50, 60, 75, 80]);
        return keypad(`A price falls ${p}%. What rise, in %, gets it back?`, (100 * p) / (100 - p));
      },
    ])(),
  },
  'expected-value': {
    2: expectedValue,
    3: (dice) => {
      if (dice.coin()) return expectedValue(dice);
      const perSpot = 2 * dice.int(1, 50);
      return keypad(`A fair six-sided die pays $${perSpot} for each spot. Expected payout in $?`, 3.5 * perSpot);
    },
  },
  estimate: {
    2: (dice) => {
      const { a, b } = product(dice);
      const right = twoFigures(a * b);
      const slips = [right * 10, right / 10, right * dice.pick([1.3, 0.7])];
      return choice(`≈ ${a} × ${b}?`, right, slips, { round: twoFigures });
    },
    3: (dice) => {
      if (dice.coin()) {
        const { a, b } = product(dice);
        return keypad(`≈ ${a} × ${b}? (within 5%)`, a * b, { check: 'within5' });
      }
      const a = dice.int(2000, 90000);
      const b = dice.int(13, 97);
      return keypad(`≈ ${show(a)} ÷ ${b}? (within 5%)`, a / b, { check: 'within5', answerText: show(a / b, 2) });
    },
  },
  sequence: { 3: sequence },
  'thirty-seconds': {
    1: (dice) => {
      const handle = dice.int(97, 103);
      const t = dice.pick([8, 16, 24]);
      const answer = handle + t / 32;
      const slips = [handle + t / 100, handle + t / 64, answer + 0.125, answer - 0.125];
      return choice(`${quote(handle * 32 + t)} as a decimal?`, answer, slips);
    },
    2: (dice) => {
      if (dice.coin()) return quoteAsDecimal(dice.int(97, 103), 4 * dice.int(1, 7));
      const eighths = dice.int(1, 7);
      return keypad(`How many 32nds is ${eighths / 8} of a point?`, 4 * eighths);
    },
    3: (dice) => {
      if (dice.coin()) return quoteAsDecimal(dice.int(97, 103), 2 * dice.int(1, 15));
      const millions = dice.pick([2, 4, 6, 8, 10, 20]);
      return keypad(`One 32nd on $${millions}mm face, in $?`, DOLLARS_PER_32ND_PER_MM * millions);
    },
  },
  'bp-notional': {
    2: (dice) => {
      const { bp, millions, dollars } = bpOfNotional(dice, [1, 2, 5, 10, 25, 50], [1, 2, 5, 10, 20, 50, 100]);
      return keypad(`${bp} bp of $${millions}mm, in $?`, dollars);
    },
    3: (dice) => {
      const { bp, millions, dollars } = bpOfNotional(dice, [3, 4, 7, 8, 15, 75, 125, 150], [3, 15, 25, 40, 75, 250]);
      if (dice.coin()) return keypad(`${bp} bp of $${millions}mm, in $?`, dollars);
      return keypad(`$${show(dollars)} on $${millions}mm is how many bp?`, bp);
    },
  },
  'dv01-pnl': {
    2: (dice) => dv01Pnl(dice, ['long']),
    3: (dice) => {
      if (dice.coin()) return dv01Pnl(dice, ['long', 'short']);
      const { dv01, bp } = dv01Terms(dice);
      return keypad(
        `Long bonds, DV01 $${show(dv01)} per bp. You lost $${show(dv01 * bp)}. How many bp did yields rise?`, bp,
      );
    },
  },
  'price-pnl': {
    2: (dice) => pricePnl(dice, ['long'], [4, 8, 12, 16, 24, 32], [1, 2, 4, 5, 10]),
    3: (dice) => pricePnl(dice, ['long', 'short'], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16], [2, 4, 10, 20]),
  },
  breakeven: {
    1: (dice) => {
      const terms = optionTerms(dice);
      const { prompt, answer } = breakevenOf(terms);
      const { strike, premium, isCall } = terms;
      const slips = [isCall ? strike - premium : strike + premium, strike, isCall ? strike + 2 * premium : strike - 2 * premium];
      return choice(prompt, answer, slips, { round: Math.round });
    },
    2: (dice) => dice.pick([breakevenKeypad, optionProfit])(dice),
    3: (dice) => dice.pick([breakevenKeypad, optionProfit, straddleBreakeven, soldPutProfit])(dice),
  },
  'index-move': { 3: indexMove },
  'vol-daily': { 3: volDaily },
});

/** The seeded draws the generators use. */
function createDice(seed) {
  const rng = createRng(seed);
  return {
    int: (min, max) => randomInt(rng, min, max),
    pick: (items) => items[randomInt(rng, 0, items.length - 1)],
    coin: () => randomInt(rng, 0, 1) === 1,
    shuffle: (items) => shuffle(rng, items),
    until: (draw) => drawUntilValid('createDrillRound', seed, draw),
  };
}

/** The families of a round, one entry per question, in the order asked. */
function familyOrder(dice, tier) {
  const { families, questions } = DRILL.tiers[tier];
  const names = Object.keys(families).flatMap((family) => Array(families[family]).fill(family));
  const order = dice.shuffle(names);
  return order.length >= questions ? order : [...order, ...dice.shuffle(names).slice(0, questions - order.length)];
}

function assertTier(name, tier) {
  if (!TIERS.includes(tier)) throw new RangeError(`${name}: tier must be 1, 2 or 3`);
}

/**
 * @param {1|2|3} tier
 * @param {number} seed integer; the same tier and seed always give the same round
 * @returns {Array<{ tier: number, family: string, input: 'keypad'|'choice', prompt: string,
 *   options: string[]|null, answer: number, check: 'exact'|'within5', answerText: string,
 *   answerIndex: number|null }>} 10, 15 or 30
 *   questions in the order asked (tier 3 may end early on the clock); no prompt repeats within a round.
 *   options: the four display strings of a 'choice' question (exactly one equals answerText), else null.
 *   answer: the exact answer, at most 4 decimal places. answerText: the answer as shown after the question.
 *   answerIndex: the index 0–3 of the correct option in options; null for a keypad question.
 * @throws {RangeError} unless tier is 1, 2 or 3
 * @throws {TypeError} unless seed is an integer
 */
export function createDrillRound(tier, seed) {
  assertTier('createDrillRound', tier);
  const dice = createDice(seed);
  const prompts = [];
  return familyOrder(dice, tier).map((family) => {
    const draft = dice.until(() => {
      const candidate = FAMILIES[family][tier](dice);
      return prompts.includes(candidate.prompt) ? null : candidate;
    });
    prompts.push(draft.prompt);
    const { input, prompt, answer, check, answerText } = draft;
    const options = input === 'choice' ? buildOptions(dice, draft) : null;
    const answerIndex = options === null ? null : options.indexOf(answerText);
    return { tier, family, input, prompt, options, answer, check, answerText, answerIndex };
  });
}

/** The number a typed answer stands for (spec A.1, rule 1), or null if it is not a plain number. */
function typedNumber(text) {
  return /^-?(\d+(\.\d+)?|\.\d+)$/.test(text) ? Number(text) : null;
}

function normalise(given) {
  return given.replace(/[\s,$%]/g, '').replace(/\u2212/g, '-');
}

function matches(question, typed) {
  if (question.check === 'within5') return Math.abs(typed - question.answer) * 20 <= Math.abs(question.answer);
  return Math.round(typed * 10000) === Math.round(question.answer * 10000);
}

/**
 * @param {object} question a Question from createDrillRound
 * @param {string|number|null} given the typed text (keypad), the index 0–3 of the chosen option (choice), or
 *   null when the question's clock ran out (tiers 1–2) or Skip was pressed (tier 3)
 * @returns {{ correct: boolean, skipped: boolean }} skipped: tier 3 only, when no answer was given (null or an
 *   empty Enter); in tiers 1–2 no answer is a wrong answer (spec A.4). Typed text is normalised (spaces, commas, $ and % removed; U+2212 read as a minus sign) and must
 *   then be a plain number; 'exact' answers must agree to 4 decimal places, 'within5' answers within ±5%.
 */
export function checkDrillAnswer(question, given) {
  if (given === null) return { correct: false, skipped: question.tier === 3 };
  if (question.input === 'choice') {
    return { correct: given === question.answerIndex, skipped: false };
  }
  const text = typeof given === 'string' ? normalise(given) : '';
  if (text === '' && question.tier === 3) return { correct: false, skipped: true };
  const typed = typedNumber(text);
  return { correct: typed !== null && matches(question, typed), skipped: false };
}

/** Points for one correct answer in tiers 1–2: the base plus a share of the speed bonus for the time left. */
function pointsFor({ basePoints, speedPoints, msPerQuestion }, msLeft) {
  const left = Math.min(Math.max(msLeft, 0), msPerQuestion);
  return basePoints + Math.round((speedPoints * left) / msPerQuestion);
}

/**
 * @param {1|2|3} tier
 * @param {Array<{ correct: boolean, skipped: boolean, msLeft: number }>} answers one per question answered or
 *   timed out, in order (a question still on screen when tier 3's clock ran out is left out). msLeft: whole
 *   milliseconds left on that question's clock (tiers 1–2, where it must be a finite number; ignored in tier 3).
 * @returns {{ correct: number, wrong: number, skipped: number, net: number, score: number, passed: boolean }}
 *   counts of answers; net = correct − wrongPenalty × wrong (it can be negative in tier 3); score: a whole
 *   number 0–9,000 (spec A.4); passed: correct >= passMark in tiers 1–2, net >= passMark in tier 3
 * @throws {RangeError} unless tier is 1, 2 or 3, there are no more answers than the tier has questions and, in
 *   tiers 1–2, every msLeft is a finite number
 */
export function drillResult(tier, answers) {
  assertTier('drillResult', tier);
  const settings = DRILL.tiers[tier];
  if (answers.length > settings.questions) throw new RangeError('drillResult: more answers than questions');
  if (settings.pointsPerNet === null && !answers.every((answer) => Number.isFinite(answer.msLeft))) {
    throw new RangeError('drillResult: msLeft must be a finite number of milliseconds');
  }
  const right = answers.filter((answer) => answer.correct);
  const skipped = answers.filter((answer) => !answer.correct && answer.skipped).length;
  const wrong = answers.length - right.length - skipped;
  const net = right.length - settings.wrongPenalty * wrong;
  const score = settings.pointsPerNet === null
    ? right.reduce((total, answer) => total + pointsFor(settings, answer.msLeft), 0)
    : settings.pointsPerNet * Math.max(0, net);
  const counted = settings.pointsPerNet === null ? right.length : net;
  return { correct: right.length, wrong, skipped, net, score, passed: counted >= settings.passMark };
}

/**
 * @param {{ drill: { passed: number[] } }} player a Player
 * @param {number} tier
 * @returns {boolean} tier 1: always; tier 2: tier 1 has been passed; tier 3: tier 2 has been passed; false for
 *   anything else
 */
export function drillTierOpen(player, tier) {
  return tier === 1 || (TIERS.includes(tier) && player.drill.passed.includes(tier - 1));
}

function isDrillScore(value) {
  return Number.isInteger(value) && value >= 0 && value <= DRILL.maxScore;
}

/** Why a finished round pays what it does: see payForDrill. */
function payReason(passed, first, beatsBest, paysSoFar) {
  if (!passed) return 'fail';
  if (first) return 'first-pass';
  if (!beatsBest) return 'repeat';
  return paysSoFar < DRILL.newBestCap ? 'new-best' : 'cap';
}

/**
 * Records a finished round and pays for it. A tier pays once for its first pass. After that a passing run pays
 * a new best when its score is higher than every earlier score for the tier (failed runs included, so the pay
 * agrees with the best score shown), at most DRILL.newBestCap times; a fail pays nothing (spec A.6).
 * @param {object} player a Player
 * @param {1|2|3} tier
 * @param {{ score: number, passed: boolean }} result from drillResult
 * @returns {{ player: object, pay: { firstPass: number, newBest: number, total: number,
 *   reason: 'first-pass'|'new-best'|'fail'|'repeat'|'cap' } }} whole dollars; reason says why: 'fail' (not
 *   passed), 'repeat' (passed, not above the best score so far), 'cap' (a new best, but DRILL.newBestCap are
 *   already paid). The Player has the best score for the tier, the tier marked passed on a pass, and the cash
 * @throws {RangeError} unless the tier is open to the player and score is a whole number 0–9,000
 */
export function payForDrill(player, tier, { score, passed }) {
  assertTier('payForDrill', tier);
  if (!drillTierOpen(player, tier)) throw new RangeError(`payForDrill: tier ${tier} is not open yet`);
  if (!isDrillScore(score)) throw new RangeError('payForDrill: score must be a whole number 0–9,000');
  const { drill } = player;
  const first = !drill.passed.includes(tier);
  const paysSoFar = drill.bestPays[tier] ?? 0;
  const reason = payReason(passed, first, score > (drill.best[tier] ?? 0), paysSoFar);
  const firstPass = reason === 'first-pass' ? DRILL.tiers[tier].firstPass : 0;
  const newBest = reason === 'new-best' ? DRILL.newBestPay : 0;
  const total = firstPass + newBest;
  const updated = {
    best: { ...drill.best, [tier]: Math.max(drill.best[tier] ?? 0, score) },
    passed: passed && first ? [...drill.passed, tier].sort((a, b) => a - b) : drill.passed,
    paid: total > 0 ? { ...drill.paid, [tier]: score } : drill.paid,
    bestPays: newBest > 0 ? { ...drill.bestPays, [tier]: paysSoFar + 1 } : drill.bestPays,
  };
  return { player: { ...addCash(player, total), drill: updated }, pay: { firstPass, newBest, total, reason } };
}

/** @returns {{ best: object, passed: number[], paid: object, bestPays: object }} the drill record of a new player */
export function newDrill() {
  return { best: {}, passed: [], paid: {}, bestPays: {} };
}

/** The entries of a stored { [tier]: value } object whose tier is in `tiers` and whose value passes `isValid`. */
function cleanByTier(value, tiers, isValid) {
  const clean = {};
  if (!isPlainObject(value)) return clean;
  for (const tier of tiers) {
    if (isValid(value[tier])) clean[tier] = value[tier];
  }
  return clean;
}

/**
 * Cleans a stored drill record (untrusted data). Used by loadPlayer.
 * @param {*} value what was stored as player.drill
 * @returns {{ best: { [tier]: number }, passed: number[], paid: { [tier]: number }, bestPays: { [tier]: number } }}
 *   best: whole scores 0–9,000 for tiers 1–3. passed: tiers in order, each only if the tier before it is passed
 *   and it has a paid score. paid and bestPays (0 to DRILL.newBestCap): passed tiers only. best is never below
 *   the paid score.
 */
export function cleanDrill(value) {
  if (!isPlainObject(value)) return newDrill();
  const storedPaid = cleanByTier(value.paid, TIERS, isDrillScore);
  const passed = [];
  for (const tier of TIERS) {
    const claimed = Array.isArray(value.passed) && value.passed.includes(tier);
    if (claimed && passed.length === tier - 1 && storedPaid[tier] !== undefined) passed.push(tier);
  }
  const paid = cleanByTier(storedPaid, passed, isDrillScore);
  const best = cleanByTier(value.best, TIERS, isDrillScore);
  for (const tier of passed) best[tier] = Math.max(best[tier] ?? 0, paid[tier]);
  const isPayCount = (count) => Number.isInteger(count) && count >= 0 && count <= DRILL.newBestCap;
  return { best, passed, paid, bestPays: cleanByTier(value.bestPays, passed, isPayCount) };
}
