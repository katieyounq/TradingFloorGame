import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HEDGE_OR_DIE, createHedgeRound, hedgeStep, hedgeOutcome, benchmarkHedges, hedgeResult,
} from '../src/game/hedgeOrDie.js';
import { bsPrice, bsGreeks } from '../src/engine/options.js';
import { assertClose } from './helpers.js';

const STEPS = 30;
const SEEDS = Array.from({ length: 300 }, (_, i) => i * 3571 + 9);
const rounds = SEEDS.map((seed) => createHedgeRound(seed));

/** Option value and delta per option at a step, straight from the engine (independent of the module). */
function optionAt(round, step) {
  const option = { type: round.option.type, strike: round.option.strike, years: (round.option.days - step / 6) / 365 };
  const market = { ...round.market, spot: round.path[step], vol: round.impliedVol[step] };
  return { value: bsPrice(option, market), greeks: bsGreeks(option, market) };
}

const exactDelta = (round, step) => 10 * optionAt(round, step).greeks.delta;

const strategies = {
  /** Re-hedge to the whole-unit delta whenever the delta error reaches 1 unit. */
  threshold: (round) => {
    const hedges = [];
    let held = 0;
    for (let step = 0; step < STEPS; step += 1) {
      if (step === 0 || Math.abs(exactDelta(round, step) - held) >= 1) held = Math.round(exactDelta(round, step));
      hedges.push(held);
    }
    return hedges;
  },
  daily: (round) => benchmarkHedges(round),
  once: (round) => Array(STEPS).fill(Math.round(exactDelta(round, 0))),
  everyStep: (round) => Array.from({ length: STEPS }, (_, step) => exactDelta(round, step)),
  none: () => Array(STEPS).fill(0),
};

test('HEDGE_OR_DIE constants match the contract', () => {
  assert.deepEqual({ ...HEDGE_OR_DIE }, { days: 5, stepsPerDay: 6, contracts: 10, multiplier: 100, costBudgetMultiple: 1.5 });
  assert.ok(Object.isFrozen(HEDGE_OR_DIE));
});

test('deterministic per seed; different seeds differ; integer seed required', () => {
  assert.deepEqual(createHedgeRound(8), createHedgeRound(8));
  assert.notDeepEqual(createHedgeRound(8), createHedgeRound(9));
  assert.throws(() => createHedgeRound('a'), TypeError);
});

test('round shape: ATM-ish 7-14 day option, implied 15-25%, 31-point path, cost 0.5, limit $11,000', () => {
  for (const round of rounds) {
    const { option, market, path, impliedVol } = round;
    assert.ok(option.type === 'call' || option.type === 'put');
    assert.ok(Number.isInteger(option.days) && option.days >= 7 && option.days <= 14);
    assert.ok(Math.abs(option.strike - market.spot) <= 12.5 && option.strike % 25 === 0);
    assert.ok(market.spot >= 4800 && market.spot <= 5200);
    assert.ok(market.vol >= 0.15 && market.vol <= 0.25);
    assert.equal(path.length, STEPS + 1);
    assert.equal(path[0], market.spot);
    assert.ok(path.every((level) => level > 0));
    assert.equal(impliedVol.length, STEPS + 1);
    assert.equal(impliedVol[0], market.vol);
    assert.equal(round.costPerUnit, 0.5);
    assert.equal(round.riskLimit, 11000);
    const levels = [...new Set(impliedVol)];
    assert.ok(levels.length <= 2, 'at most one shift');
    if (levels.length === 2) {
      const points = Math.round((levels[1] - levels[0]) * 100);
      assertClose(Math.abs(levels[1] - levels[0]) * 100, Math.abs(points), 1e-9);
      assert.ok(Math.abs(points) === 1 || Math.abs(points) === 2, `shift ${points}`);
      const from = impliedVol.indexOf(levels[1]);
      assert.equal(round.shiftStep, from);
      assert.ok(from >= 12 && from <= 18, 'mid-round');
      assert.ok(impliedVol.slice(from).every((v) => v === levels[1]), 'the shift persists');
      const unit = Math.abs(points) === 1 ? 'point' : 'points';
      // Direction-neutral: no claim about why or which way the index moved.
      assert.equal(round.headline, `Implied vol ${points > 0 ? 'rises' : 'falls'} ${Math.abs(points)} ${unit}`);
      assert.doesNotMatch(round.headline, /stock|sell|calm|rally/i);
    } else {
      assert.equal(round.headline, null);
      assert.equal(round.shiftStep, null);
    }
  }
  const shifted = rounds.filter((r) => new Set(r.impliedVol).size === 2);
  const share = shifted.length / rounds.length;
  assert.ok(share > 0.18 && share < 0.32, `share of rounds with a vol shift ${share}`);
  for (const sign of [1, -1]) {
    assert.ok(shifted.some((r) => Math.sign(r.impliedVol[STEPS] - r.impliedVol[0]) === sign), 'up and down shifts');
  }
});

test('realised vol per round = implied + U(−3, +3) vol points: the spread of realised − implied shows the gap', () => {
  // Per round, estimate realised vol from the 30 log returns: σ̂ = sqrt(Σ r² / T), T = 5/365. Then d = σ̂ − implied in
  // vol points has variance ≈ sampling variance + Var(gap). Sampling variance of σ̂ with n = 30 returns ≈ σ²/(2n),
  // using implied σ for σ. Var(U(−3, 3)) = 6²/12 = 3 vol points². So mean(d²) − mean(σ²/(2n)) ≈ 3 (plus mean(d)² ≈ 0).
  // Over 3,000 rounds the standard error of mean(d²) is about sqrt(2 · 9.5² / 3,000) ≈ 0.25, so 3 ± 1 is about 4
  // standard errors; no gap would give ~0 and a ±6 gap ~12.
  const seeds = Array.from({ length: 3000 }, (_, i) => i + 90000);
  let sumD = 0;
  let sumD2 = 0;
  let sumSampling = 0;
  for (const seed of seeds) {
    const round = createHedgeRound(seed);
    const returns = round.path.slice(1).map((level, i) => Math.log(level / round.path[i]));
    const realised = Math.sqrt(returns.reduce((a, r) => a + r * r, 0) / (5 / 365));
    const d = (realised - round.market.vol) * 100;
    sumD += d;
    sumD2 += d * d;
    sumSampling += (round.market.vol * 100) ** 2 / (2 * returns.length);
  }
  const n = seeds.length;
  const gapVariance = sumD2 / n - sumSampling / n;
  assert.ok(gapVariance > 2 && gapVariance < 4, `excess variance ${gapVariance} (expected ~3 for U(−3, 3))`);
  assert.ok(Math.abs(sumD / n) < 0.3, `mean realised − implied ${sumD / n} vol points (no bias)`);
});

test('hedgeStep: days left, option value and delta per option, suggested hedge = round(contracts × delta)', () => {
  for (const round of rounds.slice(0, 50)) {
    for (const step of [0, 7, 30]) {
      const info = hedgeStep(round, step);
      const { value, greeks } = optionAt(round, step);
      assertClose(info.daysLeft, round.option.days - step / 6, 1e-12);
      assert.equal(info.optionValue, value);
      assert.equal(info.optionDelta, greeks.delta);
      assert.equal(info.suggestedHedge, Math.round(10 * greeks.delta));
      // Short 10 options plus the suggested hedge leaves at most half a unit of delta.
      assert.ok(Math.abs(info.suggestedHedge - 10 * info.optionDelta) <= 0.5);
    }
    const call = round.option.type === 'call';
    assert.ok(call ? hedgeStep(round, 0).suggestedHedge >= 0 : hedgeStep(round, 0).suggestedHedge <= 0,
      'long index to hedge a short call, short index to hedge a short put');
  }
  assert.throws(() => hedgeStep(rounds[0], -1), RangeError);
  assert.throws(() => hedgeStep(rounds[0], 31), RangeError);
  assert.throws(() => hedgeStep(rounds[0], 2.5), RangeError);
});

test('hedgeOutcome P&L = hedge P&L − option mark-to-market change − costs (independent recomputation)', () => {
  for (const round of rounds.slice(0, 60)) {
    for (const hedges of [strategies.threshold(round), strategies.everyStep(round), strategies.none()]) {
      let pnl = 0;
      let held = 0;
      let worst = 0;
      for (let step = 0; step < STEPS; step += 1) {
        const move = round.path[step + 1] - round.path[step];
        pnl += hedges[step] * move * 100;
        pnl -= 10 * 100 * (optionAt(round, step + 1).value - optionAt(round, step).value);
        pnl -= Math.abs(hedges[step] - held) * 0.5 * 100;
        held = hedges[step];
        worst = Math.min(worst, pnl);
      }
      const outcome = hedgeOutcome(round, hedges);
      assertClose(outcome.pnl, pnl, 1e-6);
      assertClose(outcome.worstPnl, worst, 1e-6);
      assert.equal(outcome.breached, worst < -11000);
      assert.equal(outcome.optionValue, optionAt(round, STEPS).value);
    }
  }
});

test('attribution sums to P&L exactly, at every uptoStep', () => {
  for (const round of rounds) {
    const hedges = strategies.threshold(round);
    for (const upto of [0, 1, 13, STEPS]) {
      const { pnl, attribution } = hedgeOutcome(round, hedges, upto);
      const total = Object.values(attribution).reduce((a, b) => a + b, 0);
      assertClose(total, pnl, 1e-8 * Math.max(1, Math.abs(pnl)) + 1e-8, `seed round upto ${upto}`);
      assert.deepEqual(Object.keys(attribution), ['delta', 'gamma', 'theta', 'vega', 'costs', 'residual']);
    }
  }
});

test('costs = units traded × costPerUnit × multiplier, charged from a flat start', () => {
  const round = rounds[0];
  const hedges = [3, 3, 5, 2, ...Array(STEPS - 4).fill(2)];
  // Trades: 3 + 0 + 2 + 3 = 8 units × 0.5 points × $100 = $400.
  assertClose(hedgeOutcome(round, hedges).attribution.costs, -400, 1e-9);
  assertClose(hedgeOutcome(round, hedges, 3).attribution.costs, -250, 1e-9, 'only decisions before step 3');
  assert.equal(hedgeOutcome(round, strategies.none()).attribution.costs, 0);
  for (const r of rounds.slice(0, 50)) {
    const h = strategies.everyStep(r);
    const traded = h.reduce((sum, units, i) => sum + Math.abs(units - (i === 0 ? 0 : h[i - 1])), 0);
    assertClose(hedgeOutcome(r, h).attribution.costs, -traded * 50, 1e-6);
  }
});

test('attribution makes sense: the delta-hedged short option earns theta and loses gamma; residual small', () => {
  for (const round of rounds) {
    const { attribution, pnl } = hedgeOutcome(round, strategies.everyStep(round));
    assert.ok(attribution.theta > 0, 'short options collect theta');
    assert.ok(attribution.gamma < 0, 'short options lose on moves (gamma)');
    assert.ok(Math.abs(attribution.delta) < Math.abs(attribution.gamma) + 2000, 'hedged every step: little delta P&L');
    const scale = Math.abs(attribution.theta) + Math.abs(attribution.gamma) + Math.abs(attribution.vega);
    assert.ok(Math.abs(attribution.residual) < 0.15 * scale, `residual ${attribution.residual} vs ${scale}`);
    if (new Set(round.impliedVol).size === 1) assert.equal(attribution.vega, 0);
    assert.ok(Number.isFinite(pnl));
  }
  // A vol rise hurts the short option (negative vega P&L), a fall helps.
  for (const round of rounds.filter((r) => new Set(r.impliedVol).size === 2)) {
    const { vega } = hedgeOutcome(round, strategies.everyStep(round)).attribution;
    const up = round.impliedVol[STEPS] > round.impliedVol[0];
    assert.ok(up ? vega < 0 : vega > 0);
  }
});

test('hedgeOutcome validates uptoStep and hedges; uptoStep 0 is flat', () => {
  const round = rounds[0];
  assert.deepEqual(hedgeOutcome(round, [], 0), {
    pnl: 0, attribution: { delta: 0, gamma: 0, theta: 0, vega: 0, costs: 0, residual: 0 }, worstPnl: 0, breached: false,
    withinBudget: true, optionValue: optionAt(round, 0).value, pnlSeries: [0],
  });
  assert.throws(() => hedgeOutcome(round, Array(29).fill(0)), RangeError);
  assert.throws(() => hedgeOutcome(round, [NaN, ...Array(29).fill(0)]), RangeError);
  assert.throws(() => hedgeOutcome(round, Array(30).fill(0), 31), RangeError);
  assert.throws(() => hedgeOutcome(round, Array(30).fill(0), -1), RangeError);
  assert.doesNotThrow(() => hedgeOutcome(round, [1, 2], 2), 'a partial hedge list for a live round');
});

test('benchmarkHedges: whole-unit delta hedge at the start of each day, held until the next', () => {
  for (const round of rounds.slice(0, 100)) {
    const hedges = benchmarkHedges(round);
    assert.equal(hedges.length, STEPS);
    hedges.forEach((units, step) => {
      const dayStart = step - (step % 6);
      assert.equal(units, Math.round(exactDelta(round, dayStart)), `step ${step}`);
    });
  }
});

test('costBudget = 1.5 × the benchmark costs on the same path, known from the start; hedgeResult uses it', () => {
  for (const round of rounds) {
    const benchmarkCosts = -hedgeOutcome(round, benchmarkHedges(round)).attribution.costs;
    assertClose(round.costBudget, 1.5 * benchmarkCosts, 1e-9);
    assert.ok(round.costBudget > 0);
    const result = hedgeResult(round, strategies.threshold(round));
    assert.equal(result.costBudget, round.costBudget);
    assert.deepEqual(result.benchmark, hedgeOutcome(round, benchmarkHedges(round)));
    assert.equal(result.passed, !result.outcome.breached && Math.abs(result.outcome.attribution.costs) <= round.costBudget);
    assert.equal(result.score, result.passed ? 1 : 0);
    assert.equal(hedgeResult(round, strategies.none()).score, hedgeResult(round, strategies.none()).passed ? 1 : 0);
  }
});

test("calibration (5,000 rounds): Level 8 targets", () => {
  const seeds = Array.from({ length: 5000 }, (_, i) => i);
  const passed = Object.fromEntries(Object.keys(strategies).map((name) => [name, 0]));
  let dailyOverBudget = 0;
  let everyStepOverBudget = 0;
  for (const seed of seeds) {
    const round = createHedgeRound(seed);
    for (const [name, strategy] of Object.entries(strategies)) {
      const result = hedgeResult(round, strategy(round));
      if (result.passed) passed[name] += 1;
      const over = Math.abs(result.outcome.attribution.costs) > result.costBudget;
      if (name === 'daily' && over) dailyOverBudget += 1;
      if (name === 'everyStep' && over) everyStepOverBudget += 1;
    }
  }
  const rate = Object.fromEntries(Object.entries(passed).map(([name, n]) => [name, n / seeds.length]));
  const label = JSON.stringify(rate);
  // threshold >= 75% and >= daily + 4 points; daily 65-75%; once <= 55%; every step <= 25%;
  // no hedge <= 30%.
  assert.ok(rate.threshold >= 0.75, label);
  assert.ok(rate.everyStep <= 0.25, label);
  assert.ok(rate.none <= 0.30, label);
  assert.ok(rate.daily >= 0.65 && rate.daily <= 0.75, label);
  assert.ok(rate.once <= 0.55, label);
  assert.ok(rate.threshold >= rate.daily + 0.04, label);
  assert.equal(dailyOverBudget, 0, 'the benchmark itself is always within budget');
  assert.ok(everyStepOverBudget / seeds.length > 0.75, 'hedging every step blows the cost budget');
});

test('pnlSeries: cumulative P&L after each step 0..uptoStep; worstPnl is its minimum; partial hedges for live play', () => {
  for (const round of rounds.slice(0, 100)) {
    const hedges = strategies.threshold(round);
    const full = hedgeOutcome(round, hedges);
    assert.equal(full.pnlSeries.length, STEPS + 1);
    assert.equal(full.pnlSeries[0], 0);
    assert.equal(full.pnlSeries[STEPS], full.pnl);
    assert.equal(full.worstPnl, Math.min(...full.pnlSeries));
    for (const upto of [1, 9, 20]) {
      // Live: decisions up to step `upto` are known (uptoStep + 1 entries); the series matches the full run so far.
      const live = hedgeOutcome(round, hedges.slice(0, upto + 1), upto);
      assert.deepEqual(live.pnlSeries, full.pnlSeries.slice(0, upto + 1));
      assert.equal(live.pnl, full.pnlSeries[upto]);
    }
  }
});

test('withinBudget = |costs| <= costBudget, and hedgeResult.passed = !breached && withinBudget', () => {
  for (const round of rounds) {
    for (const strategy of [strategies.threshold, strategies.everyStep, strategies.once]) {
      const result = hedgeResult(round, strategy(round));
      const { outcome } = result;
      assert.equal(outcome.withinBudget, Math.abs(outcome.attribution.costs) <= round.costBudget);
      assert.equal(result.passed, !outcome.breached && outcome.withinBudget);
    }
    assert.equal(hedgeOutcome(round, benchmarkHedges(round)).withinBudget, true, 'the benchmark is within budget');
  }
});
