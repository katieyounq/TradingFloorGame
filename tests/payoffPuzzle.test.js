import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAYOFF_PUZZLE, createPayoffRound, checkPayoff, payoffResult } from '../src/game/payoffPuzzle.js';
import { payoffAt, profitAt, bsPrice } from '../src/engine/options.js';
import { assertClose } from './helpers.js';

const SEEDS = Array.from({ length: 400 }, (_, i) => i * 6007 + 11);
const rounds = SEEDS.map((seed) => createPayoffRound(seed));

/** Classifies legs independently of the module's labels: e.g. 'longCall', 'bullCallSpread', 'longStraddle'. */
function shapeOf(legs) {
  const key = legs.map((l) => `${l.qty > 0 ? '+' : '-'}${l.kind}`).sort().join(' ');
  const strikes = legs.map((l) => l.strike);
  const byKey = {
    '+call': 'longCall', '-call': 'shortCall', '+put': 'longPut', '-put': 'shortPut',
    '+call +put': strikes[0] === strikes[1] ? 'longStraddle' : 'longStrangle',
    '-call -put': strikes[0] === strikes[1] ? 'shortStraddle' : 'shortStrangle',
  };
  if (byKey[key]) return byKey[key];
  const longStrike = legs.find((l) => l.qty > 0).strike;
  const shortStrike = legs.find((l) => l.qty < 0).strike;
  if (key === '+call -call') return longStrike < shortStrike ? 'bullCallSpread' : 'bearCallSpread';
  if (key === '+put -put') return longStrike > shortStrike ? 'bearPutSpread' : 'bullPutSpread';
  return key;
}

function diagramOf(mode, legs, spots) {
  return spots.map((s) => (mode === 'payoff' ? payoffAt(legs, s) : profitAt(legs, s)));
}

test('PAYOFF_PUZZLE constants match the contract', () => {
  assert.deepEqual({ ...PAYOFF_PUZZLE }, { questions: 10, passMark: 8, secondsPerQuestion: 20, singles: 5 });
  assert.ok(Object.isFrozen(PAYOFF_PUZZLE));
});

test('deterministic per seed; different seeds differ; integer seed required', () => {
  assert.deepEqual(createPayoffRound(42), createPayoffRound(42));
  assert.notDeepEqual(createPayoffRound(1), createPayoffRound(2));
  assert.throws(() => createPayoffRound(1.5), TypeError);
});

test('question shape: mode, ascending spots including every strike, 4 labelled choices, valid answer', () => {
  for (const round of rounds) {
    assert.equal(round.length, PAYOFF_PUZZLE.questions);
    for (const q of round) {
      assert.deepEqual(Object.keys(q).sort(),
        ['answer', 'breakevens', 'choices', 'mode', 'netPremium', 'spots', 'strikes', 'values']);
      assert.ok(q.mode === 'payoff' || q.mode === 'profit');
      assert.equal(q.values.length, q.spots.length);
      assert.ok(q.spots.every((s, i) => i === 0 || s > q.spots[i - 1]), 'spots ascending');
      assert.ok(q.spots[0] > 0);
      assert.equal(q.choices.length, 4);
      assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4);
      assert.equal(new Set(q.choices.map((c) => c.label)).size, 4, 'labels distinct');
      const legStrikes = [...new Set(q.choices.flatMap((c) => c.legs.map((l) => l.strike)))].sort((a, b) => a - b);
      assert.deepEqual(q.strikes, legStrikes);
      for (const k of q.strikes) {
        assert.ok(q.spots.includes(k), `strike ${k} is a chart point`);
        assert.ok(k > q.spots[0] && k < q.spots[q.spots.length - 1], `strike ${k} inside the chart`);
      }
      for (const choice of q.choices) {
        assert.equal(typeof choice.label, 'string');
        for (const l of choice.legs) {
          assert.ok(l.kind === 'call' || l.kind === 'put');
          assert.ok(l.qty === 1 || l.qty === -1);
          assert.ok(l.premium > 0 && Number.isFinite(l.premium), 'premium positive');
        }
      }
    }
  }
});

test('the diagram really is payoffAt / profitAt of the answer legs', () => {
  for (const round of rounds) {
    for (const q of round) {
      assert.deepEqual(q.values, diagramOf(q.mode, q.choices[q.answer].legs, q.spots));
    }
  }
});

test('no distractor produces the same diagram (each differs from the answer by >= 25 points somewhere)', () => {
  for (const round of rounds) {
    for (const q of round) {
      q.choices.forEach((choice, i) => {
        if (i === q.answer) return;
        const values = diagramOf(q.mode, choice.legs, q.spots);
        const maxGap = Math.max(...values.map((v, j) => Math.abs(v - q.values[j])));
        assert.ok(maxGap >= 25, `${choice.label} vs ${q.choices[q.answer].label} (${q.mode}): ${maxGap}`);
      });
    }
  }
});

test('Q1-5 are single long/short calls and puts (all four kinds each round); Q6-10 are the five multi-leg types', () => {
  const multi = ['bearPutSpread', 'bullCallSpread', 'longStraddle', 'longStrangle', 'shortStraddle'];
  for (const round of rounds) {
    const shapes = round.map((q) => shapeOf(q.choices[q.answer].legs));
    const singles = shapes.slice(0, 5);
    assert.ok(singles.every((s) => ['longCall', 'shortCall', 'longPut', 'shortPut'].includes(s)), singles.join());
    assert.equal(new Set(singles).size, 4, singles.join());
    assert.deepEqual(shapes.slice(5).sort(), multi);
  }
});

test('answer positions are well formed: spreads have lower/higher strikes, straddles one strike', () => {
  for (const round of rounds) {
    for (const q of round.slice(5)) {
      const legs = q.choices[q.answer].legs;
      assert.equal(legs.length, 2);
      const shape = shapeOf(legs);
      const [a, b] = legs.map((l) => l.strike);
      if (shape.includes('Straddle')) assert.equal(a, b);
      else assert.notEqual(a, b);
    }
  }
});

test('both modes appear in every round (5 each)', () => {
  for (const round of rounds) {
    assert.equal(round.filter((q) => q.mode === 'payoff').length, 5);
    assert.equal(round.filter((q) => q.mode === 'profit').length, 5);
  }
});

test('the answer sits in every position across rounds', () => {
  const counts = [0, 0, 0, 0];
  for (const round of rounds) for (const q of round) counts[q.answer] += 1;
  for (const count of counts) assert.ok(count > 700, counts.join());
});

test('distractors are plausible: opposite side, call/put swap and wrong strikes all occur', () => {
  let oppositeSide = 0;
  let otherType = 0;
  let wrongStrike = 0;
  for (const round of rounds) {
    for (const q of round.slice(0, 5)) {
      const [answerLeg] = q.choices[q.answer].legs;
      for (const choice of q.choices) {
        if (choice.legs.length !== 1 || choice === q.choices[q.answer]) continue;
        const [l] = choice.legs;
        if (l.kind === answerLeg.kind && l.strike === answerLeg.strike && l.qty === -answerLeg.qty) oppositeSide += 1;
        if (l.kind !== answerLeg.kind && l.strike === answerLeg.strike && l.qty === answerLeg.qty) otherType += 1;
        if (l.kind === answerLeg.kind && l.strike !== answerLeg.strike && l.qty === answerLeg.qty) wrongStrike += 1;
      }
    }
  }
  assert.ok(oppositeSide > 500 && otherType > 500 && wrongStrike > 500, `${oppositeSide} ${otherType} ${wrongStrike}`);
});

test('premiums are Black-Scholes values: realistic and consistent with put-call parity bounds', () => {
  for (const round of rounds) {
    const premiums = new Map();
    for (const q of round) {
      for (const choice of q.choices) {
        for (const l of choice.legs) {
          const key = `${l.kind}${l.strike}`;
          if (premiums.has(key)) assert.equal(premiums.get(key), l.premium, 'one price per option in a round');
          premiums.set(key, l.premium);
        }
      }
    }
    // Spot is the middle chart point. A 3-month option at 12-35% vol is worth less than its intrinsic value plus
    // 10% of spot, and call premiums fall as the strike rises.
    const spot = round[0].spots[(round[0].spots.length - 1) / 2];
    const calls = [...premiums].filter(([k]) => k.startsWith('call')).map(([k, v]) => [Number(k.slice(4)), v]);
    calls.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < calls.length; i += 1) assert.ok(calls[i][1] < calls[i - 1][1], 'call premium falls with strike');
    for (const [key, value] of premiums) {
      const strike = Number(key.replace(/^(call|put)/, ''));
      assert.ok(value < Math.abs(spot - strike) + 0.1 * spot, `${key} premium ${value}`);
    }
  }
  // Independent spot check of the ATM premium scale: 5,000 index, 20% vol, 3 months, r 3%, q 1.5% ~ 203 points.
  const atm = bsPrice({ type: 'call', strike: 5000, years: 0.25 }, { spot: 5000, rate: 0.03, divYield: 0.015, vol: 0.2 });
  assert.ok(atm > 190 && atm < 215, `${atm}`);
});

test('checkPayoff and payoffResult', () => {
  const q = rounds[0][0];
  assert.deepEqual(checkPayoff(q, q.answer), { correct: true, best: q.answer });
  assert.deepEqual(checkPayoff(q, (q.answer + 1) % 4), { correct: false, best: q.answer });
  assert.deepEqual(checkPayoff(q, null), { correct: false, best: q.answer });
  const results = (n) => Array.from({ length: 10 }, (_, i) => ({ correct: i < n }));
  assert.deepEqual(payoffResult(results(8)), { correct: 8, total: 10, passed: true });
  assert.deepEqual(payoffResult(results(7)), { correct: 7, total: 10, passed: false });
});

test('profit mode: breakevens are exactly where profitAt is 0, ascending; netPremium = Σ qty × premium', () => {
  const expectedCount = {
    longCall: 1, shortCall: 1, longPut: 1, shortPut: 1, bullCallSpread: 1, bearPutSpread: 1,
    longStraddle: 2, shortStraddle: 2, longStrangle: 2,
  };
  let profitQuestions = 0;
  for (const round of rounds) {
    for (const q of round) {
      const legs = q.choices[q.answer].legs;
      if (q.mode === 'payoff') {
        assert.deepEqual(q.breakevens, []);
        assert.equal(q.netPremium, null);
        continue;
      }
      profitQuestions += 1;
      assertClose(q.netPremium, legs.reduce((sum, l) => sum + l.qty * l.premium, 0), 1e-9);
      const shape = shapeOf(legs);
      assert.equal(q.breakevens.length, expectedCount[shape], `${shape} ${q.breakevens}`);
      q.breakevens.forEach((level, i) => {
        assert.ok(level >= 0 && (i === 0 || level > q.breakevens[i - 1]));
        assertClose(profitAt(legs, level), 0, 1e-9, `${shape} at ${level}`);
      });
      // Independent check: profit changes sign across every breakeven.
      for (const level of q.breakevens) {
        assert.ok(profitAt(legs, level - 1) * profitAt(legs, level + 1) < 0, `${shape} crosses zero at ${level}`);
      }
    }
  }
  assert.ok(profitQuestions === 5 * rounds.length);
});

test('breakeven worked examples: long call K + premium, long put K − premium, straddle K ± total premium', () => {
  for (const round of rounds.slice(0, 100)) {
    for (const q of round.filter((x) => x.mode === 'profit')) {
      const legs = q.choices[q.answer].legs;
      const shape = shapeOf(legs);
      if (shape === 'longCall') assertClose(q.breakevens[0], legs[0].strike + legs[0].premium, 1e-9);
      if (shape === 'longPut') assertClose(q.breakevens[0], legs[0].strike - legs[0].premium, 1e-9);
      if (shape === 'longStraddle') {
        const total = legs[0].premium + legs[1].premium;
        assertClose(q.breakevens[0], legs[0].strike - total, 1e-9);
        assertClose(q.breakevens[1], legs[0].strike + total, 1e-9);
        assert.ok(q.netPremium > 0, 'a long straddle is paid for');
      }
      if (shape === 'shortStraddle') assert.ok(q.netPremium < 0, 'a short straddle receives premium');
      if (shape === 'bullCallSpread') {
        const [lo] = legs.map((l) => l.strike).sort((a, b) => a - b);
        assertClose(q.breakevens[0], lo + q.netPremium, 1e-9, 'lower strike + net debit');
      }
    }
  }
});

test('labels use thousands separators', () => {
  for (const round of rounds) {
    for (const q of round) {
      for (const choice of q.choices) {
        assert.doesNotMatch(choice.label, /\d{4}/, choice.label);
        for (const l of choice.legs) {
          const formatted = `${Math.floor(l.strike / 1000)},${String(l.strike % 1000).padStart(3, '0')}`;
          assert.ok(choice.label.includes(formatted), `${choice.label} has ${formatted}`);
        }
      }
    }
  }
  const sample = rounds[0][5].choices.map((c) => c.label).join(' | ');
  assert.match(sample, /\d,\d{3}/);
});

test('every breakeven lies inside the chart, at least half a strike gap from either edge', () => {
  let widened = 0;
  for (const round of rounds) {
    for (const q of round) {
      const halfGap = q.spots[1] - q.spots[0];   // chart steps are half a strike gap
      for (const level of q.breakevens) {
        assert.ok(level >= q.spots[0] + halfGap - 1e-9 && level <= q.spots[q.spots.length - 1] - halfGap + 1e-9,
          `breakeven ${level} inside ${q.spots[0]}..${q.spots[q.spots.length - 1]}`);
      }
      if (q.spots.length > 17) widened += 1;
      if (q.mode === 'payoff') assert.equal(q.spots.length, 17, 'payoff charts keep ATM ± 4 gaps');
      // Symmetric around spot in half-gap steps.
      const middle = q.spots[(q.spots.length - 1) / 2];
      assertClose(middle - q.spots[0], q.spots[q.spots.length - 1] - middle, 1e-9);
    }
  }
  assert.ok(widened > 0, 'some straddle charts are widened to show both breakevens');
});
