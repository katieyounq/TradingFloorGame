import { test } from 'node:test';
import assert from 'node:assert/strict';
import { YIELD_HUNTER, createYieldHunterRound, checkYieldHunter, yieldHunterResult } from '../src/game/yieldHunter.js';
import { bondPrice, bondYield } from '../src/engine/bonds.js';
import { isWholeBp, assertClose } from './helpers.js';

const SEEDS = Array.from({ length: 400 }, (_, i) => i * 7919 + 5);
const rounds = SEEDS.map((seed) => createYieldHunterRound(seed));
const SPREAD_BANDS = { AA: [30, 80], A: [60, 130], BBB: [100, 220], BB: [180, 350] };

function indexOfMax(values) {
  return values.indexOf(Math.max(...values));
}

function bp(rate) {
  return Math.round(rate * 10000);
}

// Textbook approximation, written independently of the module: (C + (100 - P) / N) / ((100 + P) / 2).
function approximateYield(bond) {
  return (bond.couponRate * 100 + (100 - bond.price) / bond.years) / ((100 + bond.price) / 2);
}

test('YIELD_HUNTER constants match the contract', () => {
  assert.deepEqual({ ...YIELD_HUNTER }, { questions: 10, passMark: 7, secondsPerQuestion: 20, lossGivenDefault: 0.6 });
});

test('deterministic per seed; different seeds differ; integer seed required', () => {
  assert.deepEqual(createYieldHunterRound(9), createYieldHunterRound(9));
  assert.notDeepEqual(createYieldHunterRound(1), createYieldHunterRound(2));
  assert.throws(() => createYieldHunterRound(0.5), TypeError);
});

test('round shape: 5 sameIssuer then 5 credit questions; answer = highest ytm; prices from bondPrice', () => {
  for (const round of rounds) {
    assert.equal(round.length, YIELD_HUNTER.questions);
    assert.deepEqual(round.map((q) => q.kind), [...Array(5).fill('sameIssuer'), ...Array(5).fill('credit')]);
    for (const q of round) {
      assert.equal(q.bonds.length, 3);
      assert.equal(q.answer, indexOfMax(q.bonds.map((b) => b.ytm)));
      for (const b of q.bonds) {
        assert.deepEqual(Object.keys(b).sort(),
          ['breakEvenDefaultRate', 'couponRate', 'currentYield', 'label', 'price', 'rating', 'spreadBp', 'years', 'ytm']);
        assert.equal(b.price, bondPrice({ couponRate: b.couponRate, yieldRate: b.ytm, years: b.years }));
        assert.ok(Math.abs(bondYield({ price: b.price, couponRate: b.couponRate, years: b.years }) - b.ytm) < 1e-9);
        assert.equal(b.currentYield, (b.couponRate * 100) / b.price);
        assert.ok(isWholeBp(b.ytm), `ytm ${b.ytm}`);
        const eighths = b.couponRate / 0.00125;
        assert.ok(Math.abs(eighths - Math.round(eighths)) < 1e-9, `coupon ${b.couponRate} in 1/8% steps`);
      }
    }
  }
});

test('sameIssuer: Bond A/B/C, no rating or spread, one 2-10y maturity, coupons 0.5-8%, prices 85-115', () => {
  for (const round of rounds) {
    for (const q of round.slice(0, 5)) {
      assert.equal(q.curve, null);
      assert.deepEqual(q.bonds.map((b) => b.label), ['Bond A', 'Bond B', 'Bond C']);
      assert.ok(q.bonds.every((b) => b.rating === null && b.spreadBp === null));
      assert.equal(new Set(q.bonds.map((b) => b.years)).size, 1);
      assert.ok(q.bonds[0].years >= 2 && q.bonds[0].years <= 10);
      assert.equal(new Set(q.bonds.map((b) => b.couponRate)).size, 3, 'different coupons');
      for (const b of q.bonds) {
        assert.ok(b.couponRate >= 0.005 - 1e-12 && b.couponRate <= 0.08 + 1e-12, `coupon ${b.couponRate}`);
        assert.ok(b.price >= 85 && b.price <= 115, `price ${b.price}`);
      }
    }
  }
});

test('sameIssuer: adjacent YTM gaps are 5-20 bp', () => {
  for (const round of rounds) {
    for (const q of round.slice(0, 5)) {
      const sorted = q.bonds.map((b) => bp(b.ytm)).sort((a, b) => a - b);
      for (const gap of [sorted[1] - sorted[0], sorted[2] - sorted[1]]) assert.ok(gap >= 5 && gap <= 20, `gap ${gap}`);
    }
  }
});

test('sameIssuer per round: highest coupon not the answer in >= 3, highest current yield not the answer in >= 2', () => {
  let couponWins = 0;
  for (const round of rounds) {
    const sameIssuer = round.slice(0, 5);
    const couponTraps = sameIssuer.filter((q) => indexOfMax(q.bonds.map((b) => b.couponRate)) !== q.answer).length;
    const yieldTraps = sameIssuer.filter((q) => indexOfMax(q.bonds.map((b) => b.currentYield)) !== q.answer).length;
    assert.ok(couponTraps >= 3, `coupon traps ${couponTraps}`);
    assert.ok(yieldTraps >= 2, `current-yield traps ${yieldTraps}`);
    couponWins += 5 - couponTraps;
  }
  assert.ok(couponWins > 0, 'the highest coupon is sometimes the answer, so "never pick it" is no rule either');
});

test('sameIssuer: the textbook approximation ranks the answer first in every question', () => {
  for (const round of rounds) {
    for (const q of round.slice(0, 5)) {
      const approx = q.bonds.map(approximateYield);
      const best = approx[q.answer];
      assert.ok(approx.every((value, i) => i === q.answer || value < best));
    }
  }
});

test('credit: one round curve in band (2y 1.50-5.00%, slope -50..+150 bp, 5y = 2y + 0.6 x slope)', () => {
  for (const round of rounds) {
    const credit = round.slice(5);
    const { curve } = credit[0];
    assert.ok(credit.every((q) => q.curve === curve || JSON.stringify(q.curve) === JSON.stringify(curve)));
    assert.deepEqual(Object.keys(curve).sort(), ['10', '2', '5']);
    const [two, five, ten] = [bp(curve[2]), bp(curve[5]), bp(curve[10])];
    for (const value of [curve[2], curve[5], curve[10]]) {
      assert.ok(isWholeBp(value) && value >= 0.005 && value <= 0.06, `curve ${value}`);
    }
    assert.ok(two >= 150 && two <= 500);
    assert.ok(ten - two >= -50 && ten - two <= 150);
    assert.ok(Math.abs(ten - two) >= 25, `|slope| ${ten - two} >= 25 bp`);
    assert.equal(five, two + Math.round(0.6 * (ten - two)));
  }
});

test('credit: 2, 5 and 10y once each; distinct ratings; spreads in band; ytm = curve + spread; top gap >= 10 bp', () => {
  for (const round of rounds) {
    for (const q of round.slice(5)) {
      assert.deepEqual(q.bonds.map((b) => b.years).sort((a, b) => a - b), [2, 5, 10]);
      assert.equal(new Set(q.bonds.map((b) => b.rating)).size, 3, 'distinct ratings');
      for (const b of q.bonds) {
        const curveBp = bp(q.curve[b.years]);
        if (b.rating === 'UST') {
          assert.equal(b.spreadBp, null);
          assert.equal(bp(b.ytm), curveBp);
        } else {
          const [min, max] = SPREAD_BANDS[b.rating];
          assert.ok(Number.isInteger(b.spreadBp) && b.spreadBp >= min && b.spreadBp <= max, `${b.rating} ${b.spreadBp}`);
          assert.equal(bp(b.ytm), curveBp + b.spreadBp);
        }
        assert.ok(b.label.includes(`${b.years}y`));
      }
      const sorted = q.bonds.map((b) => bp(b.ytm)).sort((a, b) => b - a);
      assert.ok(sorted[0] - sorted[1] >= 10, `top gap ${sorted[0] - sorted[1]}`);
    }
  }
});

test('credit per round: <= 1 UST per question, BB in <= 2 questions, widest spread loses >= 2, answer not 10y >= 1', () => {
  const ratingsSeen = new Set();
  for (const round of rounds) {
    const credit = round.slice(5);
    const spreadOf = (b) => b.spreadBp ?? 0;
    assert.ok(credit.every((q) => q.bonds.filter((b) => b.rating === 'UST').length <= 1));
    assert.ok(credit.filter((q) => q.bonds.some((b) => b.rating === 'BB')).length <= 2);
    const widestLoses = credit.filter((q) => spreadOf(q.bonds[q.answer]) < Math.max(...q.bonds.map(spreadOf))).length;
    assert.ok(widestLoses >= 2, `widest spread loses in ${widestLoses}`);
    assert.ok(credit.filter((q) => q.bonds[q.answer].years !== 10).length >= 1);
    credit.forEach((q) => q.bonds.forEach((b) => ratingsSeen.add(b.rating)));
  }
  assert.deepEqual([...ratingsSeen].sort(), ['A', 'AA', 'BB', 'BBB', 'UST']);
});

test('checkYieldHunter: correct pick, wrong pick and timeout', () => {
  const q = rounds[0][0];
  assert.deepEqual(checkYieldHunter(q, q.answer), { correct: true, best: q.answer });
  assert.deepEqual(checkYieldHunter(q, (q.answer + 1) % 3), { correct: false, best: q.answer });
  assert.deepEqual(checkYieldHunter(q, null), { correct: false, best: q.answer });
});

test('yieldHunterResult: 7 of 10 passes, 6 fails', () => {
  const results = (correct) => Array.from({ length: 10 }, (_, i) => ({ correct: i < correct }));
  assert.deepEqual(yieldHunterResult(results(7)), { correct: 7, total: 10, passed: true });
  assert.deepEqual(yieldHunterResult(results(6)), { correct: 6, total: 10, passed: false });
});

test('a broad seed range builds without hitting the redraw cap', () => {
  const seeds = [...Array.from({ length: 3000 }, (_, i) => i), 2 ** 31 - 1, 2 ** 32 - 1, -1, -123456789, 987654321];
  for (const seed of seeds) assert.equal(createYieldHunterRound(seed).length, 10, `seed ${seed}`);
});

test('breakEvenDefaultRate = spread / 60% loss given default; null for Treasuries and sameIssuer bonds', () => {
  for (const round of rounds) {
    for (const q of round) {
      for (const b of q.bonds) {
        if (b.spreadBp === null) assert.equal(b.breakEvenDefaultRate, null, b.label);
        else assertClose(b.breakEvenDefaultRate, b.spreadBp / 10000 / 0.6, 1e-15, b.label);
      }
    }
    assert.ok(round.slice(0, 5).every((q) => q.bonds.every((b) => b.breakEvenDefaultRate === null)));
  }
  // Example: +150 bp ≈ 2.5% a year (0.015 / 0.6 = 0.025).
  const credit = rounds.flatMap((round) => round.slice(5)).flatMap((q) => q.bonds);
  const bond150 = credit.find((b) => b.spreadBp === 150);
  assertClose(bond150.breakEvenDefaultRate, 0.025, 1e-15);
  assert.ok(credit.some((b) => b.rating === 'UST' && b.breakEvenDefaultRate === null));
});
