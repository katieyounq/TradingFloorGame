import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRICE_CHECK, createPriceCheckRound, checkAnswer, checkSizing, roundResult } from '../src/game/priceCheck.js';
import { bondPrice, toThirtySeconds } from '../src/engine/bonds.js';
import { createRng } from '../src/sim/random.js';
import { randomCurve } from '../src/sim/yields.js';
import { isWholeBp } from './helpers.js';

const SEEDS = Array.from({ length: 300 }, (_, i) => i * 7919 + 1);
const allQuestions = SEEDS.flatMap((seed) => createPriceCheckRound(seed));

function questionAt(years, yieldRate, moveBp) {
  const bond = { couponRate: 0.04, years, frequency: 2 };
  const newYield = yieldRate + moveBp / 10000;
  const oldPrice = bondPrice({ ...bond, yieldRate });
  const newPrice = bondPrice({ ...bond, yieldRate: newYield });
  return { bond, face: 1000000, oldYield: yieldRate, newYield, moveBp, oldPrice, newPrice, answer: newPrice > oldPrice ? 'up' : 'down' };
}

test('PRICE_CHECK constants match the contract', () => {
  assert.deepEqual({ ...PRICE_CHECK }, { questions: 10, passMark: 8, secondsPerQuestion: 8, face: 1000000, sizingQuestions: 3 });
});

test('same seed gives the same round; different seeds differ', () => {
  assert.deepEqual(createPriceCheckRound(42), createPriceCheckRound(42));
  assert.notDeepEqual(createPriceCheckRound(1), createPriceCheckRound(2));
});

test('a non-integer seed throws TypeError', () => {
  assert.throws(() => createPriceCheckRound(1.5), TypeError);
});

test('each round has 10 questions with every maturity at least twice', () => {
  for (const seed of SEEDS) {
    const round = createPriceCheckRound(seed);
    assert.equal(round.length, PRICE_CHECK.questions);
    for (const years of [2, 5, 10, 30]) {
      assert.ok(round.filter((q) => q.bond.years === years).length >= 2, `seed ${seed}, ${years}y`);
    }
    assert.ok(round.every((q) => [2, 5, 10, 30].includes(q.bond.years)));
  }
});

test('maturity order is shuffled, not fixed', () => {
  const orders = new Set(SEEDS.slice(0, 20).map((seed) => createPriceCheckRound(seed).map((q) => q.bond.years).join(',')));
  assert.ok(orders.size > 1);
});

test('every question is a Treasury within the realism bounds', () => {
  for (const q of allQuestions) {
    assert.equal(q.bond.frequency, 2);
    assert.equal(q.face, 1000000);
    assert.ok(q.oldYield >= 0.005 && q.oldYield <= 0.06, `oldYield ${q.oldYield}`);
    assert.ok(q.newYield >= 0.005 && q.newYield <= 0.06, `newYield ${q.newYield}`);
    assert.ok(isWholeBp(q.oldYield) && isWholeBp(q.newYield), `yields ${q.oldYield} ${q.newYield}`);
    assert.ok(Number.isInteger(q.moveBp) && Math.abs(q.moveBp) >= 1 && Math.abs(q.moveBp) <= 30, `move ${q.moveBp}`);
    assert.equal(Math.round(q.oldYield * 10000) + q.moveBp, Math.round(q.newYield * 10000));
  }
});

test('coupons are 1/8% steps at or just below the starting yield (recent auction)', () => {
  for (const q of allQuestions) {
    const eighths = q.bond.couponRate / 0.00125;
    assert.ok(Math.abs(eighths - Math.round(eighths)) < 1e-9, `coupon ${q.bond.couponRate}`);
    assert.equal(q.bond.couponRate, Math.round(eighths) * 125 / 100000, 'coupon has no floating noise');
    assert.ok(q.bond.couponRate <= q.oldYield + 1e-12 && q.oldYield - q.bond.couponRate < 0.00125, `coupon ${q.bond.couponRate} yield ${q.oldYield}`);
  }
});

test('moves are mostly 1-15 bp (about 80%) and go both ways', () => {
  const normal = allQuestions.filter((q) => Math.abs(q.moveBp) <= 15).length / allQuestions.length;
  assert.ok(normal > 0.75 && normal < 0.85, `share of 1-15 bp moves ${normal}`);
  const rises = allQuestions.filter((q) => q.moveBp > 0).length / allQuestions.length;
  assert.ok(rises > 0.4 && rises < 0.6, `share of rising yields ${rises}`);
});

test('prices come from bondPrice and the answer is the direction of the price move', () => {
  for (const q of allQuestions) {
    assert.equal(q.oldPrice, bondPrice({ ...q.bond, yieldRate: q.oldYield }));
    assert.equal(q.newPrice, bondPrice({ ...q.bond, yieldRate: q.newYield }));
    assert.equal(q.answer, q.newPrice > q.oldPrice ? 'up' : 'down');
    assert.equal(q.answer, q.moveBp < 0 ? 'up' : 'down', 'price moves opposite to yield');
  }
});

test('checkAnswer: correct choice, wrong choice and timeout', () => {
  const q = createPriceCheckRound(7)[0];
  const wrong = q.answer === 'up' ? 'down' : 'up';
  assert.equal(checkAnswer(q, q.answer).correct, true);
  assert.equal(checkAnswer(q, wrong).correct, false);
  assert.equal(checkAnswer(q, null).correct, false);
});

test('checkAnswer: priceChange in points, pnl = priceChange * 10,000 on $1mm, sign matches answer', () => {
  for (const q of allQuestions.slice(0, 200)) {
    const { priceChange, pnl, dollarsPerBp } = checkAnswer(q, null);
    assert.equal(priceChange, q.newPrice - q.oldPrice);
    assert.ok(Math.abs(pnl - priceChange * 10000) < 1e-6);
    assert.equal(pnl > 0, q.answer === 'up');
    assert.ok(dollarsPerBp > 0);
    assert.ok(Math.abs(dollarsPerBp - Math.abs(pnl) / Math.abs(q.moveBp)) < 1e-9);
  }
});

test('checkAnswer: +0.08 points on $1mm is +$800 (contract example)', () => {
  const q = { face: 1000000, oldPrice: 100, newPrice: 100.08, moveBp: -1, answer: 'up' };
  assert.ok(Math.abs(checkAnswer(q, 'up').pnl - 800) < 1e-6);
});

test('dollarsPerBp matches DV01 references and grows with maturity', () => {
  // DV01 of a 4% coupon bond at 4%, $ per $1mm: 2y 190, 5y 449, 10y 818,
  // 30y 1,738 (rounded). The average of a 1 bp fall and a 1 bp rise is the symmetric DV01.
  const expected = { 2: 190, 5: 449, 10: 818, 30: 1738 };
  for (const [years, dv01] of Object.entries(expected)) {
    const down = checkAnswer(questionAt(Number(years), 0.04, -1), null).dollarsPerBp;
    const up = checkAnswer(questionAt(Number(years), 0.04, 1), null).dollarsPerBp;
    assert.ok(Math.abs((down + up) / 2 - dv01) <= 1, `${years}y: ${(down + up) / 2}`);
  }
  const short = checkAnswer(questionAt(2, 0.04, 10), null).dollarsPerBp;
  const long = checkAnswer(questionAt(30, 0.04, 10), null).dollarsPerBp;
  assert.ok(long > short);
});

test('roundResult: 8 of 10 passes, 7 of 10 fails', () => {
  const results = (correct) => Array.from({ length: 10 }, (_, i) => ({ correct: i < correct }));
  assert.deepEqual(roundResult(results(8)), { correct: 8, total: 10, passed: true, bonus: 0 });
  assert.deepEqual(roundResult(results(7)), { correct: 7, total: 10, passed: false, bonus: 0 });
  assert.deepEqual(roundResult(results(10)), { correct: 10, total: 10, passed: true, bonus: 0 });
});

test('roundResult: bonus counts correct sizing calls and does not affect passing', () => {
  const results = Array.from({ length: 10 }, (_, i) => ({ correct: i < 7, ...(i >= 7 ? { sizingCorrect: i !== 8 } : {}) }));
  assert.deepEqual(roundResult(results), { correct: 7, total: 10, passed: false, bonus: 2 });
});

test('one curve per round: each oldYield is the round curve at that maturity, 30y >= 1%', () => {
  for (const seed of SEEDS) {
    const curve = randomCurve(createRng(seed));
    for (const q of createPriceCheckRound(seed)) {
      assert.equal(q.oldYield, curve.yields[q.bond.years], `seed ${seed} ${q.bond.years}y`);
      if (q.bond.years === 30) assert.ok(q.oldYield >= 0.01);
    }
  }
});

test('prices are also given in 32nds', () => {
  for (const q of allQuestions.slice(0, 500)) {
    assert.equal(q.oldPrice32, toThirtySeconds(q.oldPrice));
    assert.equal(q.newPrice32, toThirtySeconds(q.newPrice));
  }
});

test('only the last 3 questions carry sizing, with 3 ascending ranges and the range holding |pnl|', () => {
  for (const seed of SEEDS) {
    const round = createPriceCheckRound(seed);
    round.forEach((q, i) => assert.equal(q.sizing !== undefined, i >= 7, `seed ${seed} question ${i}`));
    for (const q of round.slice(7)) {
      const { ranges, answer } = q.sizing;
      assert.equal(ranges.length, 3);
      ranges.forEach((range, i) => {
        assert.equal(typeof range.label, 'string');
        assert.ok(range.min < range.max);
        if (i > 0) assert.equal(range.min, ranges[i - 1].max, 'ranges are contiguous and ascending');
      });
      const size = Math.abs(checkAnswer(q, null).pnl);
      assert.ok(size >= ranges[answer].min && size < ranges[answer].max, `|pnl| ${size} in range ${answer}`);
    }
  }
});

test('sizing ranges match the plan: under $5k / $5k-20k / over $20k; every answer occurs', () => {
  const sized = allQuestions.filter((q) => q.sizing);
  assert.deepEqual(sized[0].sizing.ranges.map(({ min, max }) => [min, max]), [[0, 5000], [5000, 20000], [20000, Infinity]]);
  for (const answer of [0, 1, 2]) {
    assert.ok(sized.filter((q) => q.sizing.answer === answer).length > sized.length * 0.05, `answer ${answer}`);
  }
});

test('checkSizing: right range, wrong range, timeout and a question without sizing', () => {
  const round = createPriceCheckRound(3);
  const q = round[9];
  assert.equal(checkSizing(q, q.sizing.answer), true);
  assert.equal(checkSizing(q, (q.sizing.answer + 1) % 3), false);
  assert.equal(checkSizing(q, null), false);
  assert.equal(checkSizing(round[0], 0), false);
});
