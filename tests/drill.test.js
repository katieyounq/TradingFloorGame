import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DRILL, createDrillRound, checkDrillAnswer, drillResult, drillTierOpen, payForDrill, newDrill,
} from '../src/game/drill.js';
import { newPlayer } from '../src/game/career.js';

const SEEDS = 2000; // spec F: every family and tier over 2,000 seeds
const TIERS = [1, 2, 3];
const MINUS = '\u2212';
const FAMILIES = [
  'add-sub', 'multiply', 'divide', 'fraction-decimal', 'percent-of', 'percent-change', 'expected-value',
  'estimate', 'sequence', 'thirty-seconds', 'bp-notional', 'dv01-pnl', 'price-pnl', 'breakeven', 'index-move',
  'vol-daily',
];

/** A number as printed in a prompt or an answer: commas removed, U+2212 read as minus. */
function num(text) {
  return Number(text.replace(/,/g, '').replace(MINUS, '-'));
}

function between(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function gcd(a, b) {
  return b === 0 ? a : gcd(b, a % b);
}

function near(actual, expected) {
  return Math.abs(actual - expected) < 1e-9;
}

const SUFFIX = {
  loss: ` (${MINUS} for a loss)`, fall: ` (${MINUS} for a fall)`, negative: ` (${MINUS} if negative)`,
};

/**
 * Independent checks, one per family: read the operands back out of the prompt, check them against the ranges in
 * spec A.3 for the tier, recompute the answer from them, and return a label for the form of question seen.
 * Each returns the form label, or fails the test.
 */
const VERIFY = {
  'add-sub': (q, tier) => {
    const [, left, sign, right] = q.prompt.match(/^([\d,]+) ([+\u2212]) ([\d,]+)$/);
    const a = num(left);
    const b = num(right);
    if (tier === 3) assert.ok(between(a, 1000, 9999) && between(b, 101, 999), q.prompt);
    else assert.ok(between(a, tier === 1 ? 12 : 101, tier === 1 ? 99 : 999) && between(b, tier === 1 ? 12 : 101, tier === 1 ? 99 : 999), q.prompt);
    if (sign === '+') assert.equal(q.answer, a + b);
    else {
      assert.ok(a >= b, 'the larger number comes first');
      assert.equal(q.answer, a - b);
    }
    return sign;
  },
  multiply: (q, tier) => {
    const [, left, right] = q.prompt.match(/^(\d+) × (\d+)$/);
    const a = num(left);
    const b = num(right);
    assert.ok(between(a, 12, 99), q.prompt);
    if (tier === 1) assert.ok(between(b, 3, 9), q.prompt);
    if (tier === 2) assert.ok([11, 12, 15, 25].includes(b), q.prompt);
    if (tier === 3) assert.ok(between(b, 12, 99) && a % 10 !== 0 && b % 10 !== 0, q.prompt);
    assert.equal(q.answer, a * b);
    return 'times';
  },
  divide: (q, tier) => {
    const [, left, right] = q.prompt.match(/^([\d,.]+) ÷ (\d+)$/);
    const dividend = num(left);
    const d = num(right);
    assert.ok(near(q.answer * d, dividend), q.prompt);
    if (tier === 1) assert.ok(between(d, 3, 9) && between(q.answer, 12, 60), q.prompt);
    if (tier === 2) assert.ok(between(d, 11, 25) && between(q.answer, 11, 40), q.prompt);
    if (tier === 3) {
      const quarters = q.answer * 4;
      assert.ok([4, 8, 12, 16, 20, 24, 40].includes(d) && between(quarters, 5, 99) && quarters % 4 !== 0, q.prompt);
      assert.ok(Number.isInteger(dividend), 'the dividend is a whole number');
    }
    return 'divide';
  },
  'fraction-decimal': (q, tier) => {
    const [, top, bottom, rest] = q.prompt.match(/^(\d+)\/(\d+) as a (decimal|percentage|decimal, to 3 places)\?$/);
    const n = num(top);
    const d = num(bottom);
    assert.ok(n >= 1 && n < d && gcd(n, d) === 1, q.prompt);
    assert.ok({ 1: [2, 4, 5, 8, 10], 2: [8, 16, 20, 25, 40], 3: [3, 6, 7, 9, 11, 12] }[tier].includes(d), q.prompt);
    if (tier === 1) {
      assert.equal(rest, 'decimal');
      assert.equal(q.input, 'choice');
      assert.ok(near(q.answer, n / d));
      for (const option of q.options) assert.ok(num(option) > 0 && num(option) < 1, `${q.prompt}: ${option}`);
    }
    if (tier === 2) {
      assert.ok(rest === 'decimal' || rest === 'percentage');
      assert.equal(q.input, 'keypad');
      assert.ok(near(q.answer, rest === 'decimal' ? n / d : (100 * n) / d), q.prompt);
    }
    if (tier === 3) {
      assert.equal(rest, 'decimal, to 3 places');
      assert.equal(q.answerText, (n / d).toFixed(3));
      for (const option of q.options) {
        assert.match(option, /^0\.\d{3}$/, 'every option is shown to 3 places and is below 1');
        assert.ok(num(option) > 0);
      }
    }
    return rest;
  },
  'percent-of': (q, tier) => {
    const [, percent, of] = q.prompt.match(/^([\d.]+)% of ([\d,]+)\?$/);
    const p = num(percent);
    const base = num(of);
    assert.ok(near(q.answer, (p * base) / 100), q.prompt);
    if (tier === 1) {
      assert.ok([10, 20, 25, 50, 75].includes(p) && base % 20 === 0 && between(base, 40, 800), q.prompt);
      assert.equal(q.input, 'choice');
      assert.ok(Number.isInteger(q.answer));
      for (const option of q.options) assert.ok(Number.isInteger(num(option)) && num(option) > 0, option);
    }
    if (tier === 2) {
      assert.ok([5, 12.5, 15, 30, 35, 40, 45, 60].includes(p) && base % 40 === 0 && between(base, 80, 2000), q.prompt);
      assert.ok(Number.isInteger(q.answer), 'a whole number');
    }
    if (tier === 3) {
      assert.ok(between(p, 1, 99) && p % 10 !== 0 && base % 50 === 0 && between(base, 150, 9950), q.prompt);
      assert.ok(Number.isInteger(q.answer * 2), 'ends in .0 or .5');
    }
    return 'percent-of';
  },
  'percent-change': (q, tier) => {
    const changes = [-50, -40, -30, -25, -20, -15, -10, -5, 5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 100, 150];
    const fromTo = q.prompt.match(/^From ([\d,]+) to ([\d,.]+): change in %\? \(\u2212 for a fall\)$/);
    if (fromTo) {
      const from = num(fromTo[1]);
      const to = num(fromTo[2]);
      assert.ok(from % 20 === 0 && between(from, 40, tier === 2 ? 800 : 4000), q.prompt);
      assert.ok(changes.includes(q.answer), q.prompt);
      assert.ok(near(to, (from * (100 + q.answer)) / 100), q.prompt);
      return 'from-to';
    }
    assert.equal(tier, 3, q.prompt);
    const upDown = q.prompt.match(/^Up (\d+)% then down (\d+)%: net change in %\? \(\u2212 for a fall\)$/);
    if (upDown) {
      const p = num(upDown[1]);
      assert.ok([10, 20, 30, 40, 50].includes(p) && upDown[2] === upDown[1], q.prompt);
      assert.ok(near(q.answer, (1 + p / 100) * (1 - p / 100) * 100 - 100), q.prompt);
      return 'up-down';
    }
    const [, fall] = q.prompt.match(/^A price falls (\d+)%\. What rise, in %, gets it back\?$/);
    const p = num(fall);
    assert.ok([20, 50, 60, 75, 80].includes(p), q.prompt);
    assert.ok(near((1 - p / 100) * (1 + q.answer / 100), 1), q.prompt);
    assert.ok([25, 100, 150, 300, 400].includes(q.answer));
    return 'get-back';
  },
  'expected-value': (q, tier) => {
    const bet = q.prompt.match(/^(\d+)% chance to win \$(\d+), otherwise you lose \$(\d+)\. Expected value in \$\? \(\u2212 if negative\)$/);
    if (bet) {
      const [p, win, lose] = bet.slice(1).map(num);
      assert.ok([10, 20, 25, 40, 50, 60, 75, 80].includes(p), q.prompt);
      assert.ok(win % 20 === 0 && between(win, 20, 500) && lose % 20 === 0 && between(lose, 20, 500), q.prompt);
      assert.ok(near(q.answer, (p / 100) * win - (1 - p / 100) * lose), q.prompt);
      assert.ok(Number.isInteger(q.answer), 'a whole number');
      return 'bet';
    }
    assert.equal(tier, 3, q.prompt);
    const [, perSpot] = q.prompt.match(/^A fair six-sided die pays \$(\d+) for each spot\. Expected payout in \$\?$/);
    const k = num(perSpot);
    assert.ok(k % 2 === 0 && between(k, 2, 100), q.prompt);
    assert.equal(q.answer, ((1 + 2 + 3 + 4 + 5 + 6) / 6) * k);
    return 'die';
  },
  estimate: (q, tier) => {
    const times = q.prompt.match(tier === 2 ? /^≈ (\d+) × (\d+)\?$/ : /^≈ (\d+) × (\d+)\? \(within 5%\)$/);
    if (times) {
      const [a, b] = times.slice(1).map(num);
      assert.ok(between(a, 103, 987) && between(b, 21, 89), q.prompt);
      if (tier === 2) {
        assert.equal(q.input, 'choice');
        assert.equal(q.answer, Number((a * b).toPrecision(2)), 'the product to 2 significant figures');
        const values = q.options.map(num);
        assert.ok(values.includes(q.answer * 10) && values.includes(q.answer / 10), 'a factor of ten each way');
        for (const value of values) assert.equal(value, Number(value.toPrecision(2)), '2 significant figures');
      } else {
        assert.deepEqual([q.input, q.check], ['keypad', 'within5']);
        assert.equal(q.answer, a * b);
      }
      return 'product';
    }
    assert.equal(tier, 3, q.prompt);
    const [, top, bottom] = q.prompt.match(/^≈ ([\d,]+) ÷ (\d+)\? \(within 5%\)$/);
    const a = num(top);
    const b = num(bottom);
    assert.ok(between(a, 2000, 90000) && between(b, 13, 97), q.prompt);
    assert.equal(q.check, 'within5');
    assert.ok(Math.abs(q.answer - a / b) <= 0.00005 + 1e-9, `${q.prompt}: the quotient to 4 places`);
    assert.equal(num(q.answerText), Number((a / b).toFixed(2)));
    return 'quotient';
  },
  sequence: (q) => {
    const [, list] = q.prompt.match(/^([\d, ]+)\. Next\?$/);
    const terms = [...list.split(', ').map(num), q.answer];
    const gaps = terms.slice(1).map((term, index) => term - terms[index]);
    const growth = gaps.slice(1).map((gap, index) => gap - gaps[index]);
    const same = (values) => values.every((value) => value === values[0]);
    const fits = [];
    if (terms.length === 6 && same(gaps) && between(gaps[0], 3, 19) && between(terms[0], 2, 50)) fits.push('add');
    const ratios = terms.slice(1).map((term, index) => term / terms[index]);
    if (terms.length === 6 && same(ratios) && [2, 3].includes(ratios[0]) && between(terms[0], 1, 6)) fits.push('multiply');
    if (terms.length === 6 && same(growth) && between(growth[0], 1, 4) && between(gaps[0], 1, 5) && between(terms[0], 1, 20)) {
      fits.push('growing');
    }
    const sums = terms.slice(2).every((term, index) => term === terms[index] + terms[index + 1]);
    if (terms.length === 7 && sums && between(terms[0], 1, 9) && between(terms[1], 1, 9)) fits.push('sum');
    assert.ok(fits.length >= 1, `${q.prompt} -> ${q.answer} follows one of the four rules`);
    return fits[0];
  },
  'thirty-seconds': (q, tier) => {
    const price = q.prompt.match(/^(\d+)-(\d\d) as a decimal\?$/);
    if (price) {
      const [handle, t] = price.slice(1).map(num);
      assert.ok(between(handle, 97, 103), q.prompt);
      if (tier === 1) assert.ok([8, 16, 24].includes(t) && q.input === 'choice', q.prompt);
      if (tier === 2) assert.ok(t % 4 === 0 && between(t, 4, 28), q.prompt);
      if (tier === 3) assert.ok(t % 2 === 0 && between(t, 2, 30), q.prompt);
      assert.equal(q.answer, handle + t / 32);
      return 'quote';
    }
    const point = q.prompt.match(/^How many 32nds is ([\d.]+) of a point\?$/);
    if (point) {
      assert.equal(tier, 2, q.prompt);
      const eighths = num(point[1]) * 8;
      assert.ok(between(eighths, 1, 7), q.prompt);
      assert.equal(q.answer, num(point[1]) * 32);
      return 'count';
    }
    assert.equal(tier, 3, q.prompt);
    const [, face] = q.prompt.match(/^One 32nd on \$(\d+)mm face, in \$\?$/);
    assert.ok([2, 4, 6, 8, 10, 20].includes(num(face)), q.prompt);
    assert.equal(q.answer, (num(face) * 1e6 * (1 / 32)) / 100, 'one 32nd of a point per 100 face');
    return 'dollars';
  },
  'bp-notional': (q, tier) => {
    const bps = tier === 2 ? [1, 2, 5, 10, 25, 50] : [3, 4, 7, 8, 15, 75, 125, 150];
    const notionals = tier === 2 ? [1, 2, 5, 10, 20, 50, 100] : [3, 15, 25, 40, 75, 250];
    const forward = q.prompt.match(/^(\d+) bp of \$(\d+)mm, in \$\?$/);
    if (forward) {
      const [bp, millions] = forward.slice(1).map(num);
      assert.ok(bps.includes(bp) && notionals.includes(millions), q.prompt);
      assert.equal(q.answer, millions * 1e6 * bp * 0.0001);
      return 'forward';
    }
    assert.equal(tier, 3, q.prompt);
    const [, dollars, millions] = q.prompt.match(/^\$([\d,]+) on \$(\d+)mm is how many bp\?$/);
    assert.ok(bps.includes(q.answer) && notionals.includes(num(millions)), q.prompt);
    assert.equal(num(dollars), num(millions) * 1e6 * q.answer * 0.0001);
    return 'reverse';
  },
  'dv01-pnl': (q, tier) => {
    const dv01s = [500, 800, 1000, 1500, 2500, 4000, 8000, 12000];
    const moves = [2, 3, 4, 5, 8, 10, 15, 25];
    const forward = q.prompt.match(/^You are (long|short) bonds with DV01 \$([\d,]+) per bp\. Yields (rise|fall) (\d+) bp\. P&L in \$, by DV01 alone\? \(\u2212 for a loss\)$/);
    if (forward) {
      const [, side, dv01, direction, bp] = forward;
      assert.ok(dv01s.includes(num(dv01)) && moves.includes(num(bp)), q.prompt);
      if (tier === 2) assert.equal(side, 'long');
      // Long bonds lose when yields rise; short flips the sign.
      const position = side === 'long' ? 1 : -1;
      const yieldMove = direction === 'rise' ? num(bp) : -num(bp);
      assert.equal(q.answer, -position * num(dv01) * yieldMove);
      return `${side}-${direction}`;
    }
    assert.equal(tier, 3, q.prompt);
    const [, dv01, lost] = q.prompt.match(/^Long bonds, DV01 \$([\d,]+) per bp\. You lost \$([\d,]+)\. How many bp did yields rise\?$/);
    assert.ok(dv01s.includes(num(dv01)) && moves.includes(q.answer), q.prompt);
    assert.equal(num(lost), num(dv01) * q.answer);
    return 'reverse';
  },
  'price-pnl': (q, tier) => {
    const [, side, face, h1, t1, h2, t2] = q.prompt.match(/^You are (long|short) \$(\d+)mm face\. The price goes from (\d+)-(\d\d) to (\d+)-(\d\d)\. P&L in \$\? \(\u2212 for a loss\)$/);
    assert.ok(between(num(h1), 97, 102) && num(t1) % 4 === 0 && between(num(t1), 0, 28), q.prompt);
    assert.ok(between(num(t2), 0, 31), 'the end price carries the handle');
    const move = num(h2) * 32 + num(t2) - (num(h1) * 32 + num(t1));
    if (tier === 2) {
      assert.equal(side, 'long');
      assert.ok([4, 8, 12, 16, 24, 32].includes(Math.abs(move)) && [1, 2, 4, 5, 10].includes(num(face)), q.prompt);
    } else {
      assert.ok(between(Math.abs(move), 1, 16) && [2, 4, 10, 20].includes(num(face)), q.prompt);
    }
    // P&L = face × price change in points ÷ 100.
    assert.equal(q.answer, ((side === 'long' ? 1 : -1) * num(face) * 1e6 * (move / 32)) / 100);
    assert.ok(Number.isInteger(q.answer), 'whole dollars');
    return `${side}-${move > 0 ? 'up' : 'down'}`;
  },
  breakeven: (q, tier) => {
    const strikeOk = (strike) => strike % 25 === 0 && between(strike, 4600, 5400);
    const premiumOk = (premium) => between(premium, 15, 180);
    const expiryOk = (expiry, strike) => (expiry - strike) % 25 === 0 && Math.abs(expiry - strike) <= 200;
    const buy = q.prompt.match(/^You buy a ([\d,]+) (call|put) for (\d+)\. Breakeven at expiry\?$/);
    if (buy) {
      const [strike, premium] = [num(buy[1]), num(buy[3])];
      assert.ok(strikeOk(strike) && premiumOk(premium), q.prompt);
      assert.equal(q.answer, buy[2] === 'call' ? strike + premium : strike - premium);
      assert.equal(q.input, tier === 1 ? 'choice' : 'keypad');
      if (tier === 1) {
        const others = q.options.map(num).filter((value) => value !== q.answer).sort((a, b) => a - b);
        const expected = buy[2] === 'call' ? [strike - premium, strike, strike + 2 * premium] : [strike - 2 * premium, strike, strike + premium];
        assert.deepEqual(others, expected, 'the three slips of spec A.3');
      }
      return `buy-${buy[2]}`;
    }
    assert.notEqual(tier, 1, q.prompt);
    const profit = q.prompt.match(/^You paid (\d+) for a ([\d,]+) (call|put)\. The index expires at ([\d,]+)\. Profit per option in points\? \(\u2212 for a loss\)$/);
    if (profit) {
      const [premium, strike, expiry] = [num(profit[1]), num(profit[2]), num(profit[4])];
      assert.ok(strikeOk(strike) && premiumOk(premium) && expiryOk(expiry, strike), q.prompt);
      const worth = profit[3] === 'call' ? Math.max(expiry - strike, 0) : Math.max(strike - expiry, 0);
      assert.equal(q.answer, worth - premium);
      return 'profit';
    }
    assert.equal(tier, 3, q.prompt);
    const straddle = q.prompt.match(/^You buy the ([\d,]+) straddle for (\d+) in total\. (Upper|Lower) breakeven\?$/);
    if (straddle) {
      const [strike, total] = [num(straddle[1]), num(straddle[2])];
      assert.ok(strikeOk(strike) && between(total, 60, 320), q.prompt);
      assert.equal(q.answer, straddle[3] === 'Upper' ? strike + total : strike - total);
      return `straddle-${straddle[3]}`;
    }
    const sold = q.prompt.match(/^You sold a ([\d,]+) put for (\d+)\. The index expires at ([\d,]+)\. Profit on 1 contract in \$\? \(multiplier \$100\) \(\u2212 for a loss\)$/);
    const [strike, premium, expiry] = sold.slice(1).map(num);
    assert.ok(strikeOk(strike) && premiumOk(premium) && expiryOk(expiry, strike), q.prompt);
    assert.equal(q.answer, (premium - Math.max(strike - expiry, 0)) * 100);
    return 'sold-put';
  },
  'index-move': (q) => {
    const moves = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5];
    const levelOk = (level) => level % 100 === 0 && between(level, 4000, 6000);
    const newLevel = q.prompt.match(/^The index is at ([\d,]+) and (falls|rises) ([\d.]+)%\. New level\?$/);
    if (newLevel) {
      const [level, move] = [num(newLevel[1]), num(newLevel[3])];
      assert.ok(levelOk(level) && moves.includes(move), q.prompt);
      assert.ok(near(q.answer, level * (1 + (newLevel[2] === 'rises' ? move : -move) / 100)), q.prompt);
      return 'new-level';
    }
    const fromTo = q.prompt.match(/^The index goes from ([\d,]+) to ([\d,.]+)\. Move in %\? \(\u2212 for a fall\)$/);
    if (fromTo) {
      const [from, to] = [num(fromTo[1]), num(fromTo[2])];
      assert.ok(levelOk(from) && moves.includes(Math.abs(q.answer)), q.prompt);
      assert.ok(near(q.answer, (to / from - 1) * 100), q.prompt);
      return 'percent';
    }
    const [, side, units, direction, points] = q.prompt.match(/^You are (long|short) (\d+) index units at \$100 a point\. The index (rises|falls) (\d+) points\. P&L in \$\? \(\u2212 for a loss\)$/);
    assert.ok(between(num(units), 2, 25) && num(points) % 5 === 0 && between(num(points), 5, 80), q.prompt);
    const signed = (side === 'long' ? 1 : -1) * (direction === 'rises' ? 1 : -1);
    assert.equal(q.answer, signed * num(units) * 100 * num(points));
    return 'pnl';
  },
  'vol-daily': (q) => {
    const vols = [8, 12, 16, 20, 24, 28, 32, 40, 48, 64];
    const daily = q.prompt.match(/^Implied vol is (\d+)%\. By the rule of 16, a typical daily move in %\?$/);
    if (daily) {
      assert.ok(vols.includes(num(daily[1])), q.prompt);
      assert.equal(q.answer, num(daily[1]) / 16);
      return 'daily';
    }
    const [, move] = q.prompt.match(/^The index moves about ([\d.]+)% a day\. By the rule of 16, annual vol in %\?$/);
    assert.ok(vols.includes(q.answer), q.prompt);
    assert.equal(num(move) * 16, q.answer);
    return 'annual';
  },
};

/** How many different forms of question each family must show in each tier (spec A.3). */
const FORMS = {
  'add-sub': { 1: 2, 2: 2, 3: 2 },
  multiply: { 1: 1, 2: 1, 3: 1 },
  divide: { 1: 1, 2: 1, 3: 1 },
  'fraction-decimal': { 1: 1, 2: 2, 3: 1 },
  'percent-of': { 1: 1, 2: 1, 3: 1 },
  'percent-change': { 2: 1, 3: 3 },
  'expected-value': { 2: 1, 3: 2 },
  estimate: { 2: 1, 3: 2 },
  sequence: { 3: 4 },
  'thirty-seconds': { 1: 1, 2: 2, 3: 2 },
  'bp-notional': { 2: 1, 3: 2 },
  'dv01-pnl': { 2: 2, 3: 5 },
  'price-pnl': { 2: 2, 3: 4 },
  breakeven: { 1: 2, 2: 3, 3: 6 },
  'index-move': { 3: 3 },
  'vol-daily': { 3: 2 },
};

function decimals(value) {
  const [, fraction = ''] = String(value).split('.');
  return fraction.length;
}

test('every family and tier over 2,000 seeds: operands in range, answers right, options sound, no repeats', () => {
  const seen = {};
  for (let seed = 0; seed < SEEDS; seed += 1) {
    for (const tier of TIERS) {
      const round = createDrillRound(tier, seed);
      assert.equal(round.length, DRILL.tiers[tier].questions);
      assert.equal(new Set(round.map((q) => q.prompt)).size, round.length, `tier ${tier} seed ${seed}: no prompt repeats`);
      for (const q of round) {
        assert.deepEqual(Object.keys(q), ['tier', 'family', 'input', 'prompt', 'options', 'answer', 'check', 'answerText', 'answerIndex']);
        assert.equal(q.tier, tier);
        const form = VERIFY[q.family](q, tier);
        seen[`${q.family} ${tier}`] = (seen[`${q.family} ${tier}`] ?? new Set()).add(form);

        assert.ok(Number.isFinite(q.answer) && decimals(q.answer) <= 4, `${q.prompt}: at most 4 decimal places`);
        assert.ok(['exact', 'within5'].includes(q.check));
        if (q.answer < 0) assert.ok(Object.values(SUFFIX).some((suffix) => q.prompt.endsWith(suffix)), `${q.prompt}: signed`);
        if (q.input === 'choice') {
          assert.equal(q.options.length, 4);
          assert.equal(new Set(q.options).size, 4, `${q.prompt}: 4 distinct options`);
          assert.equal(new Set(q.options.map(num)).size, 4, `${q.prompt}: 4 distinct values`);
          const right = [0, 1, 2, 3].filter((index) => checkDrillAnswer(q, index).correct);
          assert.equal(right.length, 1, `${q.prompt}: exactly one correct option`);
          assert.equal(q.options[right[0]], q.answerText);
          assert.deepEqual(q.options.map((option, index) => (option === q.answerText ? index : null)).filter((index) => index !== null),
            [q.answerIndex], `${q.prompt}: exactly one option is the answer text, at answerIndex`);
          assert.equal(right[0], q.answerIndex);
          assert.equal(num(q.answerText), q.answer);
          assert.ok(q.answer > 0);
        } else {
          assert.equal(q.input, 'keypad');
          assert.equal(q.options, null);
          assert.equal(q.answerIndex, null);
          // The answer as shown is accepted when typed, with or without its commas.
          assert.ok(checkDrillAnswer(q, q.answerText).correct, `${q.prompt}: ${q.answerText}`);
          assert.ok(checkDrillAnswer(q, q.answerText.replace(/,/g, '')).correct, q.prompt);
        }
      }
    }
  }
  // Every family is used in exactly the tiers the spec lists, and every form of question turned up.
  for (const family of FAMILIES) {
    for (const tier of TIERS) {
      const forms = seen[`${family} ${tier}`];
      const expected = FORMS[family][tier];
      if (expected === undefined) assert.equal(forms, undefined, `${family} is not used in tier ${tier}`);
      else assert.equal(forms.size, expected, `${family} tier ${tier}: ${[...(forms ?? [])].join(', ')}`);
    }
  }
});

test('the options of a choice question land in every position (shuffled by the seed)', () => {
  const positions = new Set();
  for (let seed = 0; seed < 200; seed += 1) {
    for (const q of createDrillRound(1, seed).filter((question) => question.input === 'choice')) {
      positions.add(q.options.indexOf(q.answerText));
    }
  }
  assert.deepEqual([...positions].sort(), [0, 1, 2, 3]);
});

test('tier mix matches spec A.4 exactly, in a seeded order', () => {
  const mix = (round) => {
    const counts = {};
    for (const q of round) counts[q.family] = (counts[q.family] ?? 0) + 1;
    return counts;
  };
  const tierOne = { 'add-sub': 2, multiply: 2, divide: 1, 'fraction-decimal': 1, 'percent-of': 2, 'thirty-seconds': 1, breakeven: 1 };
  const tierTwo = {
    'add-sub': 1, multiply: 2, divide: 1, 'fraction-decimal': 1, 'percent-of': 2, 'percent-change': 1, 'expected-value': 1,
    estimate: 1, 'thirty-seconds': 1, 'bp-notional': 1, 'dv01-pnl': 1, 'price-pnl': 1, breakeven: 1,
  };
  const orders = new Set();
  for (let seed = 0; seed < 300; seed += 1) {
    assert.deepEqual(mix(createDrillRound(1, seed)), tierOne);
    assert.deepEqual(mix(createDrillRound(2, seed)), tierTwo);
    // Tier 3: all 16 in a shuffled order, then a fresh shuffle for the last 14 (so no family more than twice).
    const three = createDrillRound(3, seed).map((q) => q.family);
    assert.deepEqual([...three.slice(0, 16)].sort(), [...FAMILIES].sort());
    assert.equal(new Set(three.slice(16)).size, 14);
    orders.add(createDrillRound(1, seed).map((q) => q.family).join());
  }
  assert.ok(orders.size > 100, 'the order changes with the seed');
  assert.deepEqual(Object.keys(DRILL.tiers[3].families).sort(), [...FAMILIES].sort());
});

test('createDrillRound is repeatable for a seed and rejects a bad tier or seed', () => {
  for (const tier of TIERS) {
    assert.deepEqual(createDrillRound(tier, 42), createDrillRound(tier, 42));
    assert.notDeepEqual(createDrillRound(tier, 42), createDrillRound(tier, 43));
  }
  for (const tier of [0, 4, 1.5, '1', null, undefined]) assert.throws(() => createDrillRound(tier, 1), RangeError);
  for (const seed of [1.5, '7', null, undefined, NaN]) assert.throws(() => createDrillRound(1, seed), TypeError);
});

test('DRILL holds the numbers of spec A.4 and A.6', () => {
  assert.deepEqual([DRILL.maxScore, DRILL.newBestPay, DRILL.newBestCap], [9000, 5, 3]);
  const pick = ({ questions, msPerQuestion, msPerRound, passMark, wrongPenalty, firstPass }) => (
    [questions, msPerQuestion, msPerRound, passMark, wrongPenalty, firstPass]);
  assert.deepEqual(pick(DRILL.tiers[1]), [10, 20000, null, 7, 0, 20]);
  assert.deepEqual(pick(DRILL.tiers[2]), [15, 15000, null, 11, 0, 30]);
  assert.deepEqual(pick(DRILL.tiers[3]), [30, null, 120000, 12, 1, 50]);
  // Most the drill can ever pay (spec A.6): the three first passes and three new bests per tier = $145.
  const firstPasses = TIERS.reduce((total, tier) => total + DRILL.tiers[tier].firstPass, 0);
  assert.equal(firstPasses + 3 * DRILL.newBestCap * DRILL.newBestPay, 145);
});

/** A keypad question with a known answer, for the worked examples. */
function asked(answer, { check = 'exact', tier = 2 } = {}) {
  return {
    tier, family: 'example', input: 'keypad', prompt: '', options: null, answer, check, answerText: String(answer),
    answerIndex: null,
  };
}

test('every worked example of spec A.3 is accepted as typed, with and without commas', () => {
  // [answer, typed as the spec prints it]
  const examples = [
    [85, '85'], [225, '225'], [3327, '3,327'],                          // add-sub
    [448, '448'], [1200, '1,200'], [1591, '1,591'],                     // multiply
    [48, '48'], [23, '23'], [6.75, '6.75'],                             // divide
    [0.375, '0.375'], [0.4375, '0.4375'], [87.5, '87.5'],               // fraction-decimal (keypad forms)
    [72, '72'], [80, '80'], [166.5, '166.5'],                           // percent-of
    [-20, `${MINUS}20`], [25, '25'], [-4, `${MINUS}4`], [100, '100'],   // percent-change
    [20, '20'], [-4, `${MINUS}4`], [70, '70'],                          // expected-value
    [101.375, '101.375'], [20, '20'], [98.1875, '98.1875'], [1250, '1,250'], // thirty-seconds
    [100, '100'], [10000, '10,000'], [125000, '125,000'], [7, '7'],     // bp-notional
    [-20000, `${MINUS}20,000`], [20000, '20,000'], [3, '3'],            // dv01-pnl
    [5000, '5,000'], [-25000, `${MINUS}25,000`], [-3750, `${MINUS}3,750`], // price-pnl
    [5085, '5,085'], [4840, '4,840'], [65, '65'], [-35, `${MINUS}35`], [5210, '5,210'], [4790, '4,790'],
    [-3000, `${MINUS}3,000`],                                           // breakeven
    [4900, '4,900'], [2, '2'], [-21000, `${MINUS}21,000`],              // index-move
    [1.5, '1.5'], [1, '1'], [40, '40'],                                 // vol-daily
    [67, '67'], [96, '96'], [34, '34'], [50, '50'],                     // sequence
  ];
  for (const [answer, typed] of examples) {
    assert.deepEqual(checkDrillAnswer(asked(answer), typed), { correct: true, skipped: false }, typed);
    assert.equal(checkDrillAnswer(asked(answer), typed.replace(/,/g, '')).correct, true, `${typed} without commas`);
    assert.equal(checkDrillAnswer(asked(answer), typed.replace(MINUS, '-')).correct, true, `${typed} with a hyphen`);
    assert.equal(checkDrillAnswer(asked(answer), String(answer + 1)).correct, false, `${typed} is not ${answer + 1}`);
  }
  // The arithmetic behind the examples, recomputed: each is what its family's rule gives.
  assert.equal(612 - 387, 225);
  assert.equal(37 * 43, 1591);
  assert.equal(108 / 16, 6.75);
  assert.equal((37 * 450) / 100, 166.5);
  assert.equal(0.25 * 200 - 0.75 * 40, 20);
  assert.equal(0.6 * 100 - 0.4 * 160, -4);
  assert.equal(101 + 12 / 32, 101.375);
  assert.equal(98 + 6 / 32, 98.1875);
  assert.equal((4e6 / 100) / 32, 1250);
  assert.equal(28000 / (40e6 * 0.0001), 7);
  assert.equal((10e6 * ((99 + 28 / 32) - (100 + 4 / 32))) / 100, -25000);
  assert.equal((-4e6 * (3 / 32)) / 100, -3750);
  assert.equal((70 - (5000 - 4900)) * 100, -3000);
  assert.equal(4800 * 1.02, 4896);
});

test('the multiple-choice examples of spec A.3 (3/8, 25% of 360, 99-16, 3/7, 487 x 52) come out of the generator right', () => {
  // The generator cannot be asked for given operands, so find each example's prompt among seeded rounds.
  const wanted = {
    '3/8 as a decimal?': '0.375', '25% of 360?': '90', '99-16 as a decimal?': '99.5',
    '3/7 as a decimal, to 3 places?': '0.429',
  };
  const found = {};
  for (let seed = 0; seed < 20000 && Object.keys(found).length < Object.keys(wanted).length; seed += 1) {
    for (const q of [...createDrillRound(1, seed), ...createDrillRound(3, seed)]) {
      if (wanted[q.prompt] !== undefined) found[q.prompt] = q;
    }
  }
  for (const prompt of Object.keys(wanted)) {
    const q = found[prompt];
    assert.ok(q, `found "${prompt}"`);
    assert.equal(q.answerText, wanted[prompt]);
    assert.ok(checkDrillAnswer(q, q.options.indexOf(wanted[prompt])).correct);
  }
  // Slips in spec order for 3/8: 4/8, 2/8, 5/8 survive first.
  assert.deepEqual([...found['3/8 as a decimal?'].options].sort(), ['0.25', '0.375', '0.5', '0.625']);
  // 99-16: reading the 32nds as cents, as 64ths, and an eighth above.
  assert.deepEqual([...found['99-16 as a decimal?'].options].sort(), ['99.16', '99.25', '99.5', '99.625']);
  // 25% of 360: the other 75%, double and half.
  assert.deepEqual(found['25% of 360?'].options.map(num).sort((a, b) => a - b), [45, 90, 180, 270]);
  // 3/7 to 3 places: 3/8, 3/6 and 4/7.
  assert.deepEqual([...found['3/7 as a decimal, to 3 places?'].options].sort(), ['0.375', '0.429', '0.500', '0.571']);
});

test('normalisation (spec A.1): spaces, commas, $ and % are ignored; U+2212 is a minus; nothing else passes', () => {
  const correct = (answer, typed) => checkDrillAnswer(asked(answer), typed).correct;
  for (const typed of ['1,250', '1250', '$1,250', '1250.0', ' 1 250 ', '1250.0000', '$1250', '1,250%']) {
    assert.equal(correct(1250, typed), true, typed);
  }
  assert.equal(correct(-20, `${MINUS}20`), true);
  assert.equal(correct(-20, '-20'), true);
  assert.equal(correct(-20, '20'), false, 'a loss typed without its sign');
  assert.equal(correct(20, '-20'), false);
  assert.equal(correct(87.5, '0.875'), false, 'a percentage is typed as the number, not the fraction');
  assert.equal(correct(87.5, '87.5'), true);
  assert.equal(correct(87.5, '87.5%'), true);
  assert.equal(correct(99.5, '99.50'), true);
  assert.equal(correct(99.5, '99.5000'), true);
  assert.equal(correct(0.5, '.5'), true);
  assert.equal(correct(0.4375, '0.4375'), true);
  assert.equal(correct(0.4375, '0.438'), false, 'exact means exact to 4 places');
  assert.equal(correct(0.4375, '0.4376'), false);
  assert.equal(correct(0.4375, '0.43751'), true, 'the rule compares at 4 places: round(typed × 10000)');
  for (const typed of ['', ' ', 'abc', '12a', '1.2.3', '--5', '5-', '1e3', '0x10', 'Infinity', 'NaN', '.', '-', '5.', '+5', '1/2']) {
    assert.deepEqual(checkDrillAnswer(asked(5), typed), { correct: false, skipped: false }, JSON.stringify(typed));
  }
  for (const given of [undefined, 5, {}, [], true]) {
    assert.equal(checkDrillAnswer(asked(5), given).correct, false, 'only typed text can be right');
  }
});

test('no answer (the clock ran out, Skip, or an empty Enter): wrong in tiers 1-2, a skip in tier 3', () => {
  // Spec A.4: in tiers 1-2 the question's clock running out counts as wrong.
  assert.deepEqual(checkDrillAnswer(asked(5, { tier: 1 }), null), { correct: false, skipped: false });
  assert.deepEqual(checkDrillAnswer(asked(5, { tier: 2 }), null), { correct: false, skipped: false });
  assert.deepEqual(checkDrillAnswer(asked(5, { tier: 3 }), null), { correct: false, skipped: true });
  assert.deepEqual(checkDrillAnswer(asked(5, { tier: 1 }), ''), { correct: false, skipped: false });
  assert.deepEqual(checkDrillAnswer(asked(5, { tier: 2 }), '  '), { correct: false, skipped: false });
  assert.deepEqual(checkDrillAnswer(asked(5, { tier: 3 }), ''), { correct: false, skipped: true });
  assert.deepEqual(checkDrillAnswer(asked(5, { tier: 3 }), ' , '), { correct: false, skipped: true });
  assert.deepEqual(checkDrillAnswer(asked(5, { tier: 3 }), 'x'), { correct: false, skipped: false }, 'a wrong answer, not a skip');

  const [choice] = createDrillRound(1, 1).filter((q) => q.input === 'choice');
  assert.deepEqual(checkDrillAnswer(choice, null), { correct: false, skipped: false }, 'a tier 1 timeout is wrong');
  assert.deepEqual(checkDrillAnswer({ ...choice, tier: 3 }, null), { correct: false, skipped: true });
  // A round of timeouts, counted by drillResult: all wrong in tiers 1-2, all skipped in tier 3.
  for (const tier of TIERS) {
    const timedOut = createDrillRound(tier, 8).map((q) => ({ ...checkDrillAnswer(q, null), msLeft: 0 }));
    const { wrong, skipped, net, score } = drillResult(tier, timedOut);
    const all = DRILL.tiers[tier].questions;
    assert.deepEqual([wrong, skipped, net, score], tier === 3 ? [0, all, 0, 0] : [all, 0, 0, 0], `tier ${tier}`);
  }
  for (const given of [-1, 4, 1.5, NaN, 'x']) {
    assert.deepEqual(checkDrillAnswer(choice, given), { correct: false, skipped: false }, String(given));
  }
});

test('within5 (spec A.1): within 5% of the exact answer, ends included', () => {
  const product = asked(25324, { check: 'within5', tier: 3 });
  // 5% of 25,324 is 1,266.2, so whole answers from 24,058 to 26,590 pass.
  for (const typed of ['24058', '26590', '25,324', '25000', '24,500.5']) {
    assert.equal(checkDrillAnswer(product, typed).correct, true, typed);
  }
  for (const typed of ['24057', '26591', '2500', '250000', '-25324', '24057.7', '26590.3']) {
    assert.equal(checkDrillAnswer(product, typed).correct, false, typed);
  }
  // 38,200 ÷ 47 = 812.77: 772.2 to 853.4 passes, so 800 does.
  const quotient = asked(Math.round((38200 / 47) * 10000) / 10000, { check: 'within5', tier: 3 });
  for (const typed of ['800', '772.2', '853.4', '812.77']) assert.equal(checkDrillAnswer(quotient, typed).correct, true, typed);
  for (const typed of ['772.1', '853.5', '900']) assert.equal(checkDrillAnswer(quotient, typed).correct, false, typed);
  // An exact question gives no such room.
  assert.equal(checkDrillAnswer(asked(25324), '25000').correct, false);
});

const RIGHT = { correct: true, skipped: false };
const WRONG = { correct: false, skipped: false };
const SKIP = { correct: false, skipped: true };

function answers(...groups) {
  return groups.flatMap(([count, kind, msLeft = 0]) => Array(count).fill({ ...kind, msLeft }));
}

test('drillResult tiers 1 and 2: points for speed, no penalty, pass on correct answers', () => {
  // Tier 1: 600 + round(300 × msLeft ÷ 20000) per correct answer.
  assert.deepEqual(drillResult(1, answers([10, RIGHT, 20000])),
    { correct: 10, wrong: 0, skipped: 0, net: 10, score: 9000, passed: true });
  assert.deepEqual(drillResult(1, answers([10, RIGHT, 0])),
    { correct: 10, wrong: 0, skipped: 0, net: 10, score: 6000, passed: true });
  assert.equal(drillResult(1, answers([1, RIGHT, 12345])).score, 600 + 185, '300 × 12345 ÷ 20000 = 185.175');
  assert.equal(drillResult(1, answers([1, RIGHT, 10000])).score, 750);
  assert.deepEqual(drillResult(1, answers([7, RIGHT, 5000], [2, WRONG, 19000], [1, SKIP])),
    { correct: 7, wrong: 2, skipped: 1, net: 7, score: 7 * 675, passed: true });
  assert.equal(drillResult(1, answers([6, RIGHT, 20000], [4, WRONG])).passed, false, '6 of 10 is not a pass');
  assert.equal(drillResult(1, answers([6, RIGHT, 20000], [4, WRONG])).score, 5400);
  // msLeft outside the clock is held to it; a wrong answer's time earns nothing.
  assert.equal(drillResult(1, answers([1, RIGHT, 99999])).score, 900);
  assert.equal(drillResult(1, answers([1, RIGHT, -50])).score, 600);
  assert.equal(drillResult(1, answers([3, WRONG, 20000])).score, 0);

  // Tier 2: 400 + round(200 × msLeft ÷ 15000); pass at 11.
  assert.deepEqual(drillResult(2, answers([15, RIGHT, 15000])),
    { correct: 15, wrong: 0, skipped: 0, net: 15, score: 9000, passed: true });
  assert.equal(drillResult(2, answers([1, RIGHT, 7500])).score, 500);
  assert.equal(drillResult(2, answers([11, RIGHT, 0], [4, WRONG])).passed, true);
  assert.equal(drillResult(2, answers([10, RIGHT, 15000], [5, SKIP])).passed, false);
  assert.equal(drillResult(2, answers([10, RIGHT, 15000], [5, SKIP])).score, 6000);
  // A round left early is scored on what was answered.
  assert.deepEqual(drillResult(1, []), { correct: 0, wrong: 0, skipped: 0, net: 0, score: 0, passed: false });
});

test('drillResult tier 3: a point off per wrong answer, 300 a net point, pass at net 12', () => {
  assert.deepEqual(drillResult(3, answers([30, RIGHT])),
    { correct: 30, wrong: 0, skipped: 0, net: 30, score: 9000, passed: true });
  assert.deepEqual(drillResult(3, answers([15, RIGHT], [3, WRONG], [4, SKIP])),
    { correct: 15, wrong: 3, skipped: 4, net: 12, score: 3600, passed: true });
  assert.deepEqual(drillResult(3, answers([12, RIGHT], [1, WRONG])),
    { correct: 12, wrong: 1, skipped: 0, net: 11, score: 3300, passed: false });
  assert.equal(drillResult(3, answers([12, RIGHT], [18, SKIP])).passed, true, 'skips cost nothing');
  // Net can go negative; the score stays 0.
  assert.deepEqual(drillResult(3, answers([2, RIGHT], [5, WRONG])),
    { correct: 2, wrong: 5, skipped: 0, net: -3, score: 0, passed: false });
  assert.equal(drillResult(3, answers([30, WRONG])).score, 0);
  // msLeft plays no part in tier 3.
  assert.equal(drillResult(3, answers([10, RIGHT, 120000])).score, 3000);
});

test('drillResult: scores are whole numbers 0-9,000 for any answers, and bad input is rejected', () => {
  let state = 12345;
  const random = () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
  for (let trial = 0; trial < 3000; trial += 1) {
    const tier = 1 + Math.floor(random() * 3);
    const count = Math.floor(random() * (DRILL.tiers[tier].questions + 1));
    const given = Array.from({ length: count }, () => ({
      ...[RIGHT, WRONG, SKIP][Math.floor(random() * 3)], msLeft: Math.floor(random() * 25000) - 2000,
    }));
    const result = drillResult(tier, given);
    assert.ok(Number.isInteger(result.score) && result.score >= 0 && result.score <= 9000, JSON.stringify(result));
    assert.equal(result.correct + result.wrong + result.skipped, count);
  }
  for (const tier of [0, 4, '1', null]) assert.throws(() => drillResult(tier, []), RangeError);
  assert.throws(() => drillResult(1, answers([11, RIGHT])), RangeError, 'more answers than questions');
  assert.throws(() => drillResult(3, answers([31, RIGHT])), RangeError);
  // Tiers 1–2 score the time left, so it must be a finite number of milliseconds; tier 3 ignores it.
  for (const msLeft of [undefined, null, NaN, Infinity, '5000']) {
    for (const kind of [RIGHT, WRONG, SKIP]) {
      assert.throws(() => drillResult(1, [{ ...kind, msLeft }]), RangeError, String(msLeft));
      assert.throws(() => drillResult(2, [{ ...RIGHT, msLeft: 1000 }, { ...kind, msLeft }]), RangeError);
    }
    assert.equal(drillResult(3, [{ ...RIGHT, msLeft }]).score, 300);
  }
});

test('a whole round scored end to end: answering every question as shown is a perfect score', () => {
  for (const tier of TIERS) {
    const round = createDrillRound(tier, 99);
    const given = round.map((q) => {
      const typed = q.input === 'choice' ? q.options.indexOf(q.answerText) : q.answerText;
      return { ...checkDrillAnswer(q, typed), msLeft: DRILL.tiers[tier].msPerQuestion ?? 0 };
    });
    assert.deepEqual(drillResult(tier, given), {
      correct: round.length, wrong: 0, skipped: 0, net: round.length, score: 9000, passed: true,
    });
  }
});

function pass(score) {
  return { score, passed: true };
}

function fail(score) {
  return { score, passed: false };
}

test('drillTierOpen: tier 1 always, tier 2 after tier 1 is passed, tier 3 after tier 2', () => {
  let player = newPlayer();
  assert.deepEqual([1, 2, 3].map((tier) => drillTierOpen(player, tier)), [true, false, false]);
  ({ player } = payForDrill(player, 1, fail(5400)));
  assert.equal(drillTierOpen(player, 2), false, 'a failed round opens nothing');
  ({ player } = payForDrill(player, 1, pass(6300)));
  assert.deepEqual([1, 2, 3].map((tier) => drillTierOpen(player, tier)), [true, true, false]);
  ({ player } = payForDrill(player, 2, pass(5000)));
  assert.deepEqual([1, 2, 3].map((tier) => drillTierOpen(player, tier)), [true, true, true]);
  // A tier stays passed whatever a replay scores.
  ({ player } = payForDrill(player, 1, fail(0)));
  assert.equal(drillTierOpen(player, 2), true);
  for (const tier of [0, 4, 1.5, '2', null]) assert.equal(drillTierOpen(player, tier), false, String(tier));
});

test('payForDrill: the first pass pays once per tier ($20, $30, $50) and a fail pays nothing', () => {
  const start = newPlayer();
  const failed = payForDrill(start, 1, fail(5400));
  assert.deepEqual(failed.pay, { firstPass: 0, newBest: 0, total: 0, reason: 'fail' });
  assert.equal(failed.player.cash, 0);
  assert.deepEqual(failed.player.drill, { best: { 1: 5400 }, passed: [], paid: {}, bestPays: {} }, 'the best score is still kept');
  assert.deepEqual(start, newPlayer(), 'input not mutated');

  const first = payForDrill(failed.player, 1, pass(6300));
  assert.deepEqual(first.pay, { firstPass: 20, newBest: 0, total: 20, reason: 'first-pass' });
  assert.deepEqual(first.player.drill, { best: { 1: 6300 }, passed: [1], paid: { 1: 6300 }, bestPays: {} });

  const second = payForDrill(first.player, 2, pass(4400));
  assert.deepEqual(second.pay, { firstPass: 30, newBest: 0, total: 30, reason: 'first-pass' });
  const third = payForDrill(second.player, 3, pass(3600));
  assert.deepEqual(third.pay, { firstPass: 50, newBest: 0, total: 50, reason: 'first-pass' });
  assert.equal(third.player.cash, 100);
  assert.deepEqual(third.player.drill.passed, [1, 2, 3]);

  // The same scores again pay nothing.
  let player = third.player;
  for (const [tier, score] of [[1, 6300], [2, 4400], [3, 3600]]) {
    const again = payForDrill(player, tier, pass(score));
    assert.deepEqual(again.pay, { firstPass: 0, newBest: 0, total: 0, reason: 'repeat' });
    ({ player } = again);
  }
  assert.equal(player.cash, 100);
});

test('payForDrill cannot be farmed: a new best pays $5 at most 3 times per tier, $145 in all', () => {
  let { player } = payForDrill(newPlayer(), 1, pass(6000));
  assert.equal(player.cash, 20);

  // A fail with a higher score, and a lower or equal pass, pay nothing.
  for (const [result, reason] of [[fail(8000), 'fail'], [pass(6000), 'repeat'], [pass(5900), 'repeat'], [pass(0), 'repeat']]) {
    const again = payForDrill(player, 1, result);
    assert.deepEqual(again.pay, { firstPass: 0, newBest: 0, total: 0, reason }, JSON.stringify(result));
    ({ player } = again);
  }
  assert.equal(player.drill.best[1], 8000, 'best is the best score of any run');
  // A pass above the paid 6,000 but not above the best score shown (8,000) is not a new best.
  for (const score of [6001, 7999, 8000]) {
    const again = payForDrill(player, 1, pass(score));
    assert.equal(again.pay.reason, 'repeat', String(score));
    ({ player } = again);
  }
  assert.equal(player.cash, 20);

  // Creeping up one point at a time above the best: three payments, then never again.
  const pays = [];
  const reasons = [];
  for (let score = 8001; score <= 8100; score += 1) {
    const result = payForDrill(player, 1, pass(score));
    pays.push(result.pay.newBest);
    reasons.push(result.pay.reason);
    ({ player } = result);
  }
  assert.deepEqual(pays.slice(0, 4), [5, 5, 5, 0]);
  assert.deepEqual(reasons.slice(0, 4), ['new-best', 'new-best', 'new-best', 'cap']);
  assert.ok(reasons.slice(3).every((reason) => reason === 'cap'));
  assert.equal(pays.reduce((total, pay) => total + pay, 0), 15);
  assert.equal(player.drill.bestPays[1], 3);
  assert.deepEqual(payForDrill(player, 1, pass(9000)).pay, { firstPass: 0, newBest: 0, total: 0, reason: 'cap' }, 'even a perfect score');
  assert.equal(payForDrill(player, 1, pass(8100)).pay.reason, 'repeat', 'not above the best: a repeat, not the cap');
  assert.equal(payForDrill(player, 1, fail(9000)).pay.reason, 'fail');
  assert.equal(player.cash, 20 + 15);

  // The same on the other two tiers: the drill pays $145 at most, whatever is played afterwards.
  for (const tier of [2, 3]) {
    for (let score = 5000; score <= 9000; score += 500) ({ player } = payForDrill(player, tier, pass(score)));
  }
  for (let repeat = 0; repeat < 50; repeat += 1) {
    for (const tier of TIERS) ({ player } = payForDrill(player, tier, pass(9000 - repeat)));
  }
  assert.equal(player.cash, 145);
  assert.deepEqual(player.drill.bestPays, { 1: 3, 2: 3, 3: 3 });
});

test('payForDrill: a new best is paid only above the best score shown, failed runs included', () => {
  // A fail with a high score, then a pass with a lower one: the first pass only.
  let result = payForDrill(newPlayer(), 1, fail(5400));
  assert.deepEqual(result.pay, { firstPass: 0, newBest: 0, total: 0, reason: 'fail' });
  result = payForDrill(result.player, 1, pass(4900));
  assert.deepEqual(result.pay, { firstPass: 20, newBest: 0, total: 20, reason: 'first-pass' });
  assert.equal(result.player.drill.best[1], 5400);
  // A better pass that is still below the earlier failing score pays nothing.
  result = payForDrill(result.player, 1, pass(5300));
  assert.deepEqual(result.pay, { firstPass: 0, newBest: 0, total: 0, reason: 'repeat' });
  result = payForDrill(result.player, 1, pass(5400));
  assert.equal(result.pay.reason, 'repeat', 'equal to the best is not above it');
  // Beating it pays the new best.
  result = payForDrill(result.player, 1, pass(5401));
  assert.deepEqual(result.pay, { firstPass: 0, newBest: 5, total: 5, reason: 'new-best' });
  assert.deepEqual(result.player.drill, { best: { 1: 5401 }, passed: [1], paid: { 1: 5401 }, bestPays: { 1: 1 } });
  assert.equal(result.player.cash, 25);
  // A first pass that is itself the highest score pays the first pass only, never both.
  result = payForDrill(result.player, 2, pass(9000));
  assert.deepEqual(result.pay, { firstPass: 30, newBest: 0, total: 30, reason: 'first-pass' });
});

test('payForDrill rejects a closed tier and a score that is not a whole number 0-9,000', () => {
  const start = newPlayer();
  assert.throws(() => payForDrill(start, 2, pass(5000)), RangeError, 'tier 2 before tier 1');
  assert.throws(() => payForDrill(start, 3, pass(5000)), RangeError);
  for (const tier of [0, 4, '1', null]) assert.throws(() => payForDrill(start, tier, pass(5000)), RangeError);
  for (const score of [-1, 9001, 10.5, '6000', NaN, undefined]) {
    assert.throws(() => payForDrill(start, 1, pass(score)), RangeError, String(score));
  }
  assert.deepEqual(newDrill(), { best: {}, passed: [], paid: {}, bestPays: {} });
});
