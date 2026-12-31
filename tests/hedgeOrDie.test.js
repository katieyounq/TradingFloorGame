import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HEDGE_OR_DIE, createHedgeRound, hedgeStep, hedgeOutcome, benchmarkHedges, hedgeResult,
} from '../src/game/hedgeOrDie.js';
import { bsPrice, bsGreeks } from '../src/engine/options.js';
import { createRng } from '../src/sim/random.js';
import { gbmPath } from '../src/sim/index.js';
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

/** A hand-built round on a flat path at constant implied vol (only the fields hedgeStep uses). */
function flatRound({ type = 'call', strike = 5000, days = 10, spot = 5000, rate = 0, divYield = 0, vol = 0.2 } = {}) {
  return {
    option: { type, strike, days },
    market: { spot, rate, divYield, vol },
    path: Array(STEPS + 1).fill(spot),
    impliedVol: Array(STEPS + 1).fill(vol),
  };
}

test('hedgeStep.breakEvenMove = √(2·|theta| / |gamma|) from bsGreeks (theta per day, gamma per point)', () => {
  for (const round of rounds.slice(0, 50)) {
    for (const step of [0, 13, 30]) {
      const { greeks } = optionAt(round, step);
      // Same ratio for the short position: contracts × multiplier cancels.
      const position = { theta: -10 * 100 * greeks.theta, gamma: -10 * 100 * greeks.gamma };
      const expected = Math.sqrt((2 * Math.abs(position.theta)) / Math.abs(position.gamma));
      assertClose(hedgeStep(round, step).breakEvenMove, expected, 1e-9);
    }
  }
  // Hand calculation: spot 5,000, strike 5,000, 10 days, vol 20%, r = 3%, q = 1.5%, call.
  // T = 10/365, σ√T = 0.033104, d1 = ((0.03 − 0.015 + 0.02) × T) / 0.033104 = 0.028966, N'(d1) = 0.398775,
  // e^(−qT) = 0.999589, e^(−rT) = 0.999178, N(d1) = 0.511554, N(d2) = 0.498351.
  // gamma = e^(−qT) N'(d1) / (S σ √T) = 0.0024085 per point;
  // annual theta = −S e^(−qT) N'(d1) σ / (2√T) − r K e^(−rT) N(d2) + q S e^(−qT) N(d1) = −1204.37 − 74.69 + 38.34
  //   = −1240.72; per day −3.39924. Break-even = √(2 × 3.39924 / 0.0024085) = 53.13 points a day.
  const hand = flatRound({ rate: 0.03, divYield: 0.015 });
  assertClose(hedgeStep(hand, 0).breakEvenMove, 53.13, 0.02);
});

test('breakEvenMove is the one-day standard deviation S·σ/√365 when r = q = 0, so it rises with vol', () => {
  // With r = q = 0: |theta| = S N'(d1) σ / (2√T) / 365 and gamma = N'(d1) / (S σ √T), so 2|theta| / gamma = S²σ²/365
  // for any strike and expiry (Hull, Options, Futures and Other Derivatives, theta-gamma relation for a
  // delta-neutral book: Θ + ½σ²S²Γ = rΠ = 0).
  for (const vol of [0.12, 0.2, 0.35]) {
    for (const strike of [4900, 5000, 5100]) {
      for (const step of [0, 15, 29]) {
        const move = hedgeStep(flatRound({ vol, strike }), step).breakEvenMove;
        assertClose(move, (5000 * vol) / Math.sqrt(365), 1e-6, `vol ${vol} strike ${strike} step ${step}`);
      }
    }
  }
  const low = hedgeStep(flatRound({ vol: 0.15 }), 0).breakEvenMove;
  const high = hedgeStep(flatRound({ vol: 0.25 }), 0).breakEvenMove;
  assertClose(high / low, 0.25 / 0.15, 1e-9, 'proportional to vol');
});

test('breakEvenMove through time for ATM options: near-constant; with r > q it falls toward expiry for calls only', () => {
  // With rates, 2|theta|/gamma = S²σ²/365 × (1 + carry / decay), carry/decay ∝ √T (the decay term grows as 1/√T).
  // For a call the carry −rK e^(−rT) N(d2) + q S e^(−qT) N(d1) adds to the decay (r > q), so break-even falls
  // toward expiry; for a put it subtracts, so break-even rises toward expiry. Either way it stays within ~5% of
  // S·σ/√365 at these rates and expiries: break-even is roughly a one-day standard deviation, not a function of time.
  const oneDay = (5000 * 0.2) / Math.sqrt(365);
  for (const type of ['call', 'put']) {
    const round = flatRound({ type, rate: 0.05, divYield: 0.01, days: 14 });
    const moves = Array.from({ length: STEPS + 1 }, (_, step) => hedgeStep(round, step).breakEvenMove);
    for (let step = 1; step <= STEPS; step += 1) {
      if (type === 'call') assert.ok(moves[step] < moves[step - 1], `call falls toward expiry at step ${step}`);
      else assert.ok(moves[step] > moves[step - 1], `put rises toward expiry at step ${step}`);
    }
    for (const move of moves) assert.ok(Math.abs(move / oneDay - 1) < 0.05, `${type} ${move} vs ${oneDay}`);
  }
});

test('breakEvenMove is null at expiry and when gamma is 0', () => {
  // A 5-day option expires at the last step (daysLeft 0).
  assert.equal(hedgeStep(flatRound({ days: 5 }), STEPS).breakEvenMove, null);
  assert.ok(hedgeStep(flatRound({ days: 5 }), STEPS - 1).breakEvenMove > 0);
  // Far out of the money at a tiny vol with a day left, the normal density underflows: gamma is exactly 0.
  const dead = flatRound({ strike: 10000, vol: 0.01, days: 5 });
  assert.equal(optionAt(dead, 24).greeks.gamma, 0);
  assert.equal(hedgeStep(dead, 24).breakEvenMove, null);
  for (const round of rounds) assert.ok(hedgeStep(round, STEPS).breakEvenMove > 0, 'game rounds never reach expiry');
});

test('hedgeResult: realisedVol = √(Σ r² / T) over the path log returns (T = 5/365); impliedVol = starting implied', () => {
  // Known answer: alternating log returns ±0.005 over 30 steps of 1/6 day: √(30 × 0.005² / (5/365)) = 0.005 × √2190
  // = 0.233987.
  const base = rounds[0];
  const path = [5000];
  for (let step = 0; step < STEPS; step += 1) path.push(path[step] * Math.exp(step % 2 === 0 ? 0.005 : -0.005));
  assertClose(hedgeResult({ ...base, path }, strategies.none()).realisedVol, 0.233987, 1e-6);
  for (const round of rounds) {
    const result = hedgeResult(round, strategies.daily(round));
    const returns = round.path.slice(1).map((level, i) => Math.log(level / round.path[i]));
    assertClose(result.realisedVol, Math.sqrt(returns.reduce((a, r) => a + r * r, 0) / (5 / 365)), 1e-12);
    assert.equal(result.impliedVol, round.market.vol);
    assert.equal(result.impliedVol, round.impliedVol[0], 'the starting implied vol, before any shift');
  }
});

test('realisedVol matches the vol the path was generated at (same step length as gbmPath)', () => {
  // 2,000 GBM paths at σ = 20% with the round's timing (5 days, 30 steps). E[Σr²/T] = σ² + (σ²/2)²·dt ≈ σ²;
  // s.d. of one estimate of σ² ≈ σ²·√(2/30) = 0.0103, so the mean over 2,000 has s.e. 0.00023: tolerance 0.001.
  const rng = createRng(4242);
  const base = rounds[0];
  let sumSquares = 0;
  const n = 2000;
  for (let i = 0; i < n; i += 1) {
    const path = gbmPath(rng, { spot: 5000, vol: 0.2, years: 5 / 365, steps: STEPS });
    sumSquares += hedgeResult({ ...base, path }, strategies.none()).realisedVol ** 2;
  }
  assertClose(sumSquares / n, 0.04, 0.001);
});

test('over many rounds realisedVol averages implied + the generated gap (U(−3, +3), mean 0)', () => {
  // E[realised − implied] = E[gap] + estimator bias = 0 − σ/(4n) per round (E[σ̂] ≈ σ(1 − 1/(4n)), n = 30 returns),
  // about −0.17 vol points at 20%. Per-round s.d. of realised − implied ≈ √(3 + (σ/√60 in points)²) ≈ 3.1 vol points,
  // so over 3,000 rounds the s.e. is ~0.06: tolerance 0.25 vol points.
  let sumGap = 0;
  let sumBias = 0;
  const n = 3000;
  for (let seed = 50000; seed < 50000 + n; seed += 1) {
    const round = createHedgeRound(seed);
    const { realisedVol, impliedVol } = hedgeResult(round, strategies.none());
    sumGap += (realisedVol - impliedVol) * 100;
    sumBias -= (impliedVol * 100) / (4 * STEPS);
  }
  assertClose(sumGap / n, sumBias / n, 0.25, 'mean realised − implied, vol points');
});

test('hedgeResult.impliedVolEnd is the implied vol after any shift', () => {
  let shifted = 0;
  for (const round of rounds) {
    const result = hedgeResult(round, strategies.none());
    assert.equal(result.impliedVolEnd, round.impliedVol[STEPS]);
    if (round.shiftStep === null) assert.equal(result.impliedVolEnd, result.impliedVol);
    else {
      shifted += 1;
      const points = Math.round((result.impliedVolEnd - result.impliedVol) * 100);
      assert.ok([1, 2].includes(Math.abs(points)), `shift ${points}`);
    }
  }
  assert.ok(shifted > 30);
});
