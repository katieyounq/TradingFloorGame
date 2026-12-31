import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GREEK_GYM, createGreekGymRound, positionGreeks, bandCheck, greekGymResult } from '../src/game/greekGym.js';
import { bsGreeks } from '../src/engine/options.js';
import { assertClose } from './helpers.js';

const SEEDS = Array.from({ length: 300 }, (_, i) => i * 4099 + 17);
const rounds = SEEDS.map((seed) => createGreekGymRound(seed));

/** Per-option Greeks of an instrument at a step, straight from bsGreeks (independent of the module). */
function optionGreeksAt(round, instrument, step) {
  const option = { type: instrument.kind, strike: instrument.strike, years: (instrument.days - step) / 365 };
  return bsGreeks(option, { ...round.market, spot: round.path[step] });
}

/**
 * Constructs a whole-unit position whose Greeks at `step` sit on the targets: solve the 2×2 system for the two
 * options' gamma and vega, round, then zero the remaining delta with index units.
 */
function inBandPositionAt(round, step) {
  const [, short, long] = round.instruments;
  const s = optionGreeksAt(round, short, step);
  const l = optionGreeksAt(round, long, step);
  const [sv, lv] = [s.vega * 100, l.vega * 100];
  const { gamma, vega } = round.targets;
  const det = s.gamma * lv - l.gamma * sv;
  const shortQty = Math.round((gamma * lv - l.gamma * vega) / det);
  const longQty = Math.round((s.gamma * vega - gamma * sv) / det);
  return { index: Math.round(-shortQty * s.delta - longQty * l.delta), short: shortQty, long: longQty };
}

test('GREEK_GYM constants match the contract', () => {
  assert.deepEqual({ ...GREEK_GYM }, { steps: 12, passSteps: 10 });
  assert.ok(Object.isFrozen(GREEK_GYM));
});

test('deterministic per seed; different seeds differ; integer seed required', () => {
  assert.deepEqual(createGreekGymRound(3), createGreekGymRound(3));
  assert.notDeepEqual(createGreekGymRound(3), createGreekGymRound(4));
  assert.throws(() => createGreekGymRound(1.5), TypeError);
});

test('round shape: market, 13-point daily path, index + 21-day and 180-day ATM calls, targets and bands', () => {
  for (const round of rounds) {
    const { market, path, instruments, targets, bands, startPosition } = round;
    assert.ok(market.spot >= 4800 && market.spot <= 5200);
    assert.equal(market.rate, 0.04);
    assert.equal(market.divYield, 0.015);
    assert.ok(market.vol >= 0.15 && market.vol <= 0.25);
    assert.equal(path.length, 13);
    assert.equal(path[0], market.spot);
    assert.ok(path.every((level) => level > 0));
    assert.deepEqual(instruments.map((i) => [i.id, i.kind, i.days]), [['index', 'index', undefined],
      ['short', 'call', 21], ['long', 'call', 180]]);
    for (const option of instruments.slice(1)) {
      assert.ok(Math.abs(option.strike - market.spot) <= 25 && option.strike % 50 === 0, 'ATM strike');
      assert.equal(typeof option.label, 'string');
    }
    assert.equal(targets.delta, 0);
    assert.ok([-0.04, 0, 0.04].includes(targets.gamma));
    assert.ok([-8000, 0, 8000].includes(targets.vega));
    assert.deepEqual(bands, { delta: 6, gamma: 0.03, vega: 3000 });
    for (const qty of Object.values(startPosition)) assert.ok(Number.isInteger(qty));
  }
  const combos = new Set(rounds.map((r) => `${r.targets.gamma}/${r.targets.vega}`));
  assert.equal(combos.size, 9, 'every target combination occurs');
});

test('positionGreeks units: delta in index units, gamma per point, vega and theta in $ (× 100 multiplier)', () => {
  const round = rounds[0];
  const short = round.instruments[1];
  const long = round.instruments[2];
  assert.deepEqual(positionGreeks(round, { index: 7 }, 0), { delta: 7, gamma: 0, vega: 0, theta: 0 });
  for (const step of [0, 5, 12]) {
    const g = positionGreeks(round, { index: 3, short: -10, long: 4 }, step);
    const s = optionGreeksAt(round, short, step);
    const l = optionGreeksAt(round, long, step);
    assertClose(g.delta, 3 - 10 * s.delta + 4 * l.delta, 1e-12);
    assertClose(g.gamma, -10 * s.gamma + 4 * l.gamma, 1e-15);
    assertClose(g.vega, (-10 * s.vega + 4 * l.vega) * 100, 1e-9);
    assertClose(g.theta, (-10 * s.theta + 4 * l.theta) * 100, 1e-9);
  }
  // Magnitudes a desk would expect at ~5,000 and 15-25% vol: 21-day ATM gamma ~0.0012-0.0024 per option (n(0) / (S σ √T)),
  // vega ~$350-650 per vol point; 180-day vega ~$1,100-1,500.
  for (const r of rounds.slice(0, 50)) {
    const s = positionGreeks(r, { short: 1 }, 0);
    const l = positionGreeks(r, { long: 1 }, 0);
    assert.ok(s.gamma > 0.0012 && s.gamma < 0.0024, `short gamma ${s.gamma}`);
    assert.ok(s.vega > 350 && s.vega < 650, `short vega ${s.vega}`);
    assert.ok(l.vega > 1100 && l.vega < 1500, `long vega ${l.vega}`);
    assert.ok(s.gamma > 2 * l.gamma, 'the short-dated option carries more gamma');
    assert.ok(s.theta < 0 && l.theta < 0, 'long options lose value each day');
  }
});

test('option days shrink with step', () => {
  const round = rounds[0];
  const atStep = (step) => positionGreeks(round, { short: 1 }, step);
  const expected = optionGreeksAt(round, round.instruments[1], 12);
  assertClose(atStep(12).delta, expected.delta, 1e-15);
  assert.equal(round.instruments[1].days - 12, 9, '9 days left on the 21-day option at the last step');
});

test('positionGreeks rejects unknown ids, fractional quantities and bad steps', () => {
  const round = rounds[0];
  assert.throws(() => positionGreeks(round, { swap: 1 }, 0), RangeError);
  assert.throws(() => positionGreeks(round, { index: 1.5 }, 0), RangeError);
  assert.throws(() => positionGreeks(round, {}, -1), RangeError);
  assert.throws(() => positionGreeks(round, {}, 13), RangeError);
  assert.throws(() => positionGreeks(round, {}, 0.5), RangeError);
});

test('bandCheck: |greek − target| <= band, inclusive', () => {
  const round = { targets: { delta: 0, gamma: 0.06, vega: -8000 }, bands: { delta: 6, gamma: 0.03, vega: 3000 } };
  assert.deepEqual(bandCheck(round, { delta: 6, gamma: 0.09, vega: -11000 }),
    { delta: true, gamma: true, vega: true, all: true });
  assert.deepEqual(bandCheck(round, { delta: -6.01, gamma: 0.06, vega: -8000 }),
    { delta: false, gamma: true, vega: true, all: false });
  assert.deepEqual(bandCheck(round, { delta: 0, gamma: 0.0299, vega: -4999 }),
    { delta: true, gamma: false, vega: false, all: false });
});

test('the start position is out of all three bands (at step 0 and after the first move)', () => {
  for (const round of rounds) {
    for (const step of [0, 1]) {
      const check = bandCheck(round, positionGreeks(round, round.startPosition, step));
      assert.deepEqual(check, { delta: false, gamma: false, vega: false, all: false });
    }
  }
});

test('doing nothing fails every round', () => {
  for (const round of rounds) {
    const result = greekGymResult(round, Array(12).fill(round.startPosition));
    assert.equal(result.passed, false);
    assert.ok(result.inBandSteps < 10);
  }
});

test('every step has a reachable in-band whole-unit position (constructed at the post-move Greeks)', () => {
  for (const round of rounds) {
    const positions = Array.from({ length: 12 }, (_, i) => inBandPositionAt(round, i + 1));
    positions.forEach((position, i) => {
      for (const qty of Object.values(position)) assert.ok(Number.isInteger(qty));
      assert.ok(bandCheck(round, positionGreeks(round, position, i + 1)).all, `step ${i}`);
    });
    assert.deepEqual(greekGymResult(round, positions),
      { inBandSteps: 12, total: 12, perStep: Array(12).fill(true), passed: true, score: 12 });
  }
});

test('the check uses Greeks after the move: a hedge set at step i can drift out by step i + 1', () => {
  let drifted = 0;
  let passed = 0;
  for (const round of rounds) {
    // A sensible player: re-hedge to the targets at each step using that step's Greeks (before the move).
    const positions = Array.from({ length: 12 }, (_, i) => inBandPositionAt(round, i));
    const result = greekGymResult(round, positions);
    drifted += 12 - result.inBandSteps;
    if (result.passed) passed += 1;
  }
  assert.ok(drifted > 0, 'moves push some hedges out of band');
  assert.ok(passed < rounds.length, 'the check is after the move, so even exact re-hedging can miss a step');
});

test('setting the exact targets daily passes >= 90% (>= 85% in every target pair); set-once <= 40%', () => {
  const seeds = Array.from({ length: 2000 }, (_, i) => i + 7000);
  const byCombo = {};
  let daily = 0;
  let once = 0;
  for (const seed of seeds) {
    const round = createGreekGymRound(seed);
    const combo = `${round.targets.gamma}/${round.targets.vega}`;
    byCombo[combo] ??= { rounds: 0, passed: 0 };
    byCombo[combo].rounds += 1;
    const dailyPositions = Array.from({ length: 12 }, (_, i) => inBandPositionAt(round, i));
    if (greekGymResult(round, dailyPositions).passed) {
      daily += 1;
      byCombo[combo].passed += 1;
    }
    if (greekGymResult(round, Array(12).fill(inBandPositionAt(round, 0))).passed) once += 1;
  }
  const label = JSON.stringify({ daily: daily / seeds.length, once: once / seeds.length, byCombo });
  assert.ok(daily / seeds.length >= 0.9, label);
  assert.ok(once / seeds.length <= 0.4, label);
  for (const { rounds: n, passed } of Object.values(byCombo)) assert.ok(passed / n >= 0.85, label);
});

test('start offsets meet the contract ranges after whole-unit rounding', () => {
  for (const round of rounds) {
    const start = positionGreeks(round, round.startPosition, 0);
    const offset = (greek) => Math.abs(start[greek] - round.targets[greek]);
    assert.ok(offset('delta') >= 15 && offset('delta') <= 25, `delta offset ${offset('delta')}`);
    assert.ok(offset('gamma') >= 0.07 && offset('gamma') <= 0.1, `gamma offset ${offset('gamma')}`);
    assert.ok(offset('vega') >= 7000 && offset('vega') <= 10000, `vega offset ${offset('vega')}`);
  }
});

test('greekGymResult: at most 12 positions, partial lists for live display, perStep per position', () => {
  const round = rounds[0];
  assert.throws(() => greekGymResult(round, Array(13).fill({})), RangeError);
  assert.throws(() => greekGymResult(round, null), RangeError);
  assert.deepEqual(greekGymResult(round, []), { inBandSteps: 0, total: 12, perStep: [], passed: false, score: 0 });
  assert.deepEqual(Object.keys(greekGymResult(round, Array(12).fill({}))).sort(),
    ['inBandSteps', 'passed', 'perStep', 'score', 'total']);
  const partial = Array.from({ length: 5 }, (_, i) => inBandPositionAt(round, i + 1));
  const live = greekGymResult(round, [...partial.slice(0, 4), round.startPosition]);
  assert.deepEqual(live.perStep, [true, true, true, true, false]);
  assert.equal(live.inBandSteps, 4);
  assert.equal(live.total, 12);
  for (const r of rounds.slice(0, 50)) {
    const result = greekGymResult(r, Array(12).fill(r.startPosition));
    assert.equal(result.score, result.inBandSteps, 'score = in-band steps, even when failed');
  }
});
