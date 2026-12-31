import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/sim/random.js';
import { randomCurve, dailyMoveBp } from '../src/sim/yields.js';
import { TENORS, spread2s10s } from '../src/engine/curve.js';
import { isWholeBp } from './helpers.js';

const SEEDS = Array.from({ length: 2000 }, (_, i) => i * 104729 + 3);
const curves = SEEDS.map((seed) => randomCurve(createRng(seed)));

test('randomCurve is deterministic per rng seed', () => {
  assert.deepEqual(randomCurve(createRng(5)), randomCurve(createRng(5)));
  assert.notDeepEqual(randomCurve(createRng(5)), randomCurve(createRng(6)));
});

test('every tenor is present, in whole bp, inside 0.5-6%; the 30y is at least 1%', () => {
  for (const curve of curves) {
    assert.deepEqual(Object.keys(curve.yields).map(Number).sort((a, b) => a - b), [...TENORS]);
    for (const tenor of TENORS) {
      const value = curve.yields[tenor];
      assert.ok(value >= 0.005 && value <= 0.06, `${tenor}y ${value}`);
      assert.ok(isWholeBp(value), `${tenor}y ${value}`);
    }
    assert.ok(curve.yields[30] >= 0.01, `30y ${curve.yields[30]}`);
  }
});

test('shapes vary: normal, flat and inverted curves all occur', () => {
  const spreads = curves.map(spread2s10s);
  const share = (predicate) => spreads.filter(predicate).length / spreads.length;
  assert.ok(share((s) => s > 50) > 0.4, 'normal (2s10s > 50 bp)');
  assert.ok(share((s) => Math.abs(s) <= 20) > 0.05, 'flat (|2s10s| <= 20 bp)');
  assert.ok(share((s) => s < -20) > 0.1, 'inverted (2s10s < -20 bp)');
  assert.ok(Math.min(...spreads) >= -100 && Math.max(...spreads) <= 250);
});

test('levels vary across the band', () => {
  const tens = curves.map((curve) => curve.yields[10]);
  assert.ok(Math.min(...tens) < 0.02 && Math.max(...tens) > 0.05);
});

test('dailyMoveBp: signed whole bp, never 0, at most 30', () => {
  const rng = createRng(11);
  for (let i = 0; i < 20000; i += 1) {
    const move = dailyMoveBp(rng);
    assert.ok(Number.isInteger(move) && move !== 0 && Math.abs(move) <= 30, `move ${move}`);
  }
});

test('dailyMoveBp: about 80% normal days (1-15 bp), 20% big days (16-30 bp), up and down equally', () => {
  const rng = createRng(12);
  const moves = Array.from({ length: 20000 }, () => dailyMoveBp(rng));
  const normal = moves.filter((m) => Math.abs(m) <= 15).length / moves.length;
  const up = moves.filter((m) => m > 0).length / moves.length;
  assert.ok(normal > 0.78 && normal < 0.82, `normal share ${normal}`);
  assert.ok(up > 0.48 && up < 0.52, `up share ${up}`);
  for (const size of [1, 15, 16, 30]) assert.ok(moves.some((m) => Math.abs(m) === size), `size ${size} occurs`);
});

test('no inversion deeper than 25 bp while the 2y is below 2.5% (LOW_RATE_2Y_BP 250); 30y >= 10y - 25 bp', () => {
  let lowRateCurves = 0;
  for (const curve of curves) {
    if (curve.yields[2] < 0.025) {
      lowRateCurves += 1;
      assert.ok(spread2s10s(curve) >= -25, JSON.stringify(curve.yields));
    }
    assert.ok(curve.yields[30] >= curve.yields[10] - 0.0025 - 1e-12, JSON.stringify(curve.yields));
  }
  assert.ok(lowRateCurves > 100, 'low-rate curves are still drawn');
  assert.ok(curves.some((c) => c.yields[2] >= 0.025 && spread2s10s(c) < -50), 'deep inversions at higher rates remain');
  assert.ok(curves.some((c) => c.yields[2] >= 0.025 && c.yields[2] < 0.03 && spread2s10s(c) < -25),
    'the rule stops at 2.5%: deeper inversions just above it still occur');
});
