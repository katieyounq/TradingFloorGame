/**
 * Level 8 "Hedge or Die": short 10 short-dated TFX 500 options, delta-hedge with index units over 5 simulated days
 * (6 decisions a day), paying a bid/ask cost on every unit traded.
 *
 * The index follows a GBM path at a hidden realised vol = implied + U(−3, +3) vol points, so whether the hedged
 * short option makes or loses money mostly depends on realised vs implied vol, not on hedging skill. Implied vol
 * is constant except, in a quarter of rounds, one shift of 1–2 vol points mid-round, announced by a headline
 * (vega P&L). The option is marked at
 * implied vol at every step.
 * Accounting per step t -> t + 1 (dollars; multiplier $100 per point): P&L = hedge units × ΔS × 100
 *   − contracts × (V(t+1) − V(t)) × 100 − trading costs of the decision at step t (|units traded| × costPerUnit
 *   × 100). Interest on cash and dividends on the hedge are ignored over these few days; the hedge is not unwound at
 *   the end (no closing cost). Attribution uses the option's Greeks at the start of each step; residual closes the
 *   identity, so delta + gamma + theta + vega + costs + residual = pnl.
 * Pass: no risk-limit breach and costs within 1.5 × the costs of the benchmark (delta-hedged once at the start of
 * each day, to the nearest whole unit) on the same path.
 */
import { createRng, randomInt } from '../sim/random.js';
import { bsPrice, bsGreeks } from '../engine/options.js';
import { INDEX, MARKET_BANDS, gbmPath } from '../sim/index.js';
import { BP_PER_UNIT, DAYS_PER_YEAR, VOL_POINT } from '../engine/units.js';

export const HEDGE_OR_DIE = Object.freeze({
  days: 5, stepsPerDay: 6, contracts: 10, multiplier: INDEX.multiplier, costBudgetMultiple: 1.5,
});

const STEPS = HEDGE_OR_DIE.days * HEDGE_OR_DIE.stepsPerDay;
const STRIKE_ROUNDING = 25;
const EXPIRY_DAYS = [7, 14];
const IMPLIED_VOL_PCT = [15, 25];
const REALISED_GAP_POINTS = 3;           // realised = implied + U(−3, +3) vol points
const SHIFT_SHARE = 0.25;                // rounds with one implied-vol shift
const SHIFT_POINTS = [1, 2];
const SHIFT_STEPS = [12, 18];            // mid-round (days 3–4)
const COST_PER_UNIT = 0.5;               // index points per unit traded
const RISK_LIMIT = 11000;                // dollars

/**
 * The news line that announces an implied-vol shift of `points` (signed whole vol points). It says nothing about
 * why or which way the index moved, so it never contradicts the chart.
 */
function shiftHeadline(points) {
  const size = Math.abs(points);
  const unit = size === 1 ? 'point' : 'points';
  return `Implied vol ${points > 0 ? 'rises' : 'falls'} ${size} ${unit}`;
}

function optionAt(round, step) {
  const daysLeft = round.option.days - step / HEDGE_OR_DIE.stepsPerDay;
  const option = { type: round.option.type, strike: round.option.strike, years: daysLeft / DAYS_PER_YEAR };
  const market = { ...round.market, spot: round.path[step], vol: round.impliedVol[step] };
  return { daysLeft, option, market };
}

/**
 * What the hedging screen shows at a step.
 * @param {object} round  from createHedgeRound
 * @param {number} step  0..days × stepsPerDay
 * @returns {{ daysLeft: number, optionValue: number, optionDelta: number, suggestedHedge: number,
 *   breakEvenMove: number|null }}
 *   daysLeft: calendar days to expiry; optionValue: index points per option at implied vol; optionDelta: per option;
 *   suggestedHedge: whole index units that make the total delta zero (contracts × optionDelta, since the player is
 *   short the options); breakEvenMove: index points per day at which the short options' gamma loss ½·Γ·move²
 *   equals their theta income, √(2·|theta| / |gamma|) with theta per calendar day and gamma per point (the ratio is
 *   the same per option or for the whole position); null at expiry or when gamma is 0
 * @throws {RangeError} on a step outside 0..days × stepsPerDay
 */
export function hedgeStep(round, step) {
  if (!Number.isInteger(step) || step < 0 || step > STEPS) throw new RangeError(`hedgeStep: step must be 0..${STEPS}`);
  const { daysLeft, option, market } = optionAt(round, step);
  const { delta: optionDelta, gamma, theta } = bsGreeks(option, market);
  return {
    daysLeft,
    optionValue: bsPrice(option, market),
    optionDelta,
    suggestedHedge: Math.round(HEDGE_OR_DIE.contracts * optionDelta),
    breakEvenMove: daysLeft > 0 && gamma !== 0 ? Math.sqrt((2 * Math.abs(theta)) / Math.abs(gamma)) : null,
  };
}

/**
 * Realised vol of a round's index path: √(Σ r² / T) over the log returns r = ln(S(t+1) / S(t)), T = days / 365
 * years (each step is 1/stepsPerDay calendar day, the step length gbmPath used). Zero-mean estimator: the GBM drift
 * term −½σ²·dt is negligible over a step.
 * @param {number[]} path  index levels (> 0), days × stepsPerDay + 1 values
 * @returns {number} decimal per year
 */
function pathRealisedVol(path) {
  let sumSquares = 0;
  for (let step = 1; step < path.length; step += 1) sumSquares += Math.log(path[step] / path[step - 1]) ** 2;
  return Math.sqrt(sumSquares / (HEDGE_OR_DIE.days / DAYS_PER_YEAR));
}

/**
 * P&L of a hedging strategy, attributed step by step.
 * @param {object} round  from createHedgeRound
 * @param {number[]} hedges  hedges[i] = index units held after the decision at step i (finite numbers; step i's
 *   holding earns the move from i to i + 1). May be a partial list while the round is played: at least uptoStep
 *   entries are needed; later entries are ignored.
 * @param {number} [uptoStep]  0..days × stepsPerDay; default the last step
 * @returns {{ pnl: number, attribution: { delta, gamma, theta, vega, costs, residual }, worstPnl: number,
 *   breached: boolean, withinBudget: boolean, optionValue: number, pnlSeries: number[] }}
 *   Dollars, for the whole short position plus hedge. costs <= 0. worstPnl = lowest cumulative P&L at any step up to
 *   uptoStep (0 at the start); breached = worstPnl < −riskLimit; withinBudget = |costs| <= round.costBudget.
 *   optionValue = points per option at uptoStep. pnlSeries = cumulative P&L after each step 0..uptoStep
 *   (uptoStep + 1 values, starting at 0).
 * @throws {RangeError} on a bad uptoStep or too few / non-finite hedges
 */
export function hedgeOutcome(round, hedges, uptoStep = STEPS) {
  if (!Number.isInteger(uptoStep) || uptoStep < 0 || uptoStep > STEPS) {
    throw new RangeError(`hedgeOutcome: uptoStep must be 0..${STEPS}`);
  }
  if (!Array.isArray(hedges) || hedges.length < uptoStep || !hedges.slice(0, uptoStep).every(Number.isFinite)) {
    throw new RangeError('hedgeOutcome: need a finite hedge for every step before uptoStep');
  }
  const { contracts, multiplier } = HEDGE_OR_DIE;
  const short = -contracts * multiplier;   // dollars per point of option value
  const attribution = { delta: 0, gamma: 0, theta: 0, vega: 0, costs: 0, residual: 0 };
  let pnl = 0;
  let worstPnl = 0;
  const pnlSeries = [0];
  let held = 0;
  let start = optionAt(round, 0);
  let startValue = bsPrice(start.option, start.market);
  for (let step = 0; step < uptoStep; step += 1) {
    const next = optionAt(round, step + 1);
    const nextValue = bsPrice(next.option, next.market);
    const greeks = bsGreeks(start.option, start.market);
    const move = round.path[step + 1] - round.path[step];
    const volChangePoints = (round.impliedVol[step + 1] - round.impliedVol[step]) * VOL_POINT;
    const hedge = hedges[step];
    const parts = {
      delta: (hedge * multiplier + short * greeks.delta) * move,
      gamma: short * 0.5 * greeks.gamma * move ** 2,
      theta: short * greeks.theta * (start.daysLeft - next.daysLeft),
      vega: short * greeks.vega * volChangePoints,
      costs: -Math.abs(hedge - held) * round.costPerUnit * multiplier,
    };
    const stepPnl = hedge * multiplier * move + short * (nextValue - startValue) + parts.costs;
    const explained = parts.delta + parts.gamma + parts.theta + parts.vega + parts.costs;
    for (const key of Object.keys(parts)) attribution[key] += parts[key];
    attribution.residual += stepPnl - explained;
    pnl += stepPnl;
    pnlSeries.push(pnl);
    worstPnl = Math.min(worstPnl, pnl);
    held = hedge;
    start = next;
    startValue = nextValue;
  }
  return {
    pnl,
    attribution,
    worstPnl,
    breached: worstPnl < -round.riskLimit,
    withinBudget: Math.abs(attribution.costs) <= round.costBudget,
    optionValue: startValue,
    pnlSeries,
  };
}

/**
 * The benchmark strategy: delta-hedge to the nearest whole unit at the start of each day, hold until the next.
 * @param {object} round  from createHedgeRound (only option, market, path and impliedVol are used)
 * @returns {number[]} days × stepsPerDay hedges (index units held after each step's decision)
 */
export function benchmarkHedges(round) {
  const hedges = [];
  for (let step = 0; step < STEPS; step += 1) {
    hedges.push(step % HEDGE_OR_DIE.stepsPerDay === 0 ? hedgeStep(round, step).suggestedHedge : hedges[step - 1]);
  }
  return hedges;
}

/**
 * Builds a Hedge or Die round. Deterministic per seed.
 * @param {number} seed integer
 * @returns {object} Round = { option: { type, strike (ATM, rounded to 25), days (7–14 calendar days to expiry at
 *   step 0) }, market: { spot (4,800–5,200), rate, divYield, vol (implied at step 0, 0.15–0.25) },
 *   path: index levels (length days × stepsPerDay + 1; a step is 1/6 calendar day), impliedVol: decimal per step
 *   (same length; constant except, in about a quarter of rounds, one ±1–2 vol point shift from a step in 12–18),
 *   headline (direction-neutral string announcing the shift, e.g. "Implied vol rises 2 points"; null without one),
 *   shiftStep (first step at the new implied vol, 12–18; null without a shift),
 *   costPerUnit: 0.5 (index points per unit traded), riskLimit: 11,000 ($), costBudget ($: costBudgetMultiple ×
 *   the benchmark's costs on this path) }
 * @throws {TypeError} if seed is not an integer
 */
export function createHedgeRound(seed) {
  const rng = createRng(seed);
  const spot = randomInt(rng, ...MARKET_BANDS.spot);
  const vol = randomInt(rng, ...IMPLIED_VOL_PCT) / 100;
  const market = {
    spot,
    rate: randomInt(rng, ...MARKET_BANDS.rateBp) / BP_PER_UNIT,
    divYield: randomInt(rng, ...MARKET_BANDS.divYieldBp) / BP_PER_UNIT,
    vol,
  };
  const option = {
    type: rng.next() < 0.5 ? 'call' : 'put',
    strike: Math.round(spot / STRIKE_ROUNDING) * STRIKE_ROUNDING,
    days: randomInt(rng, ...EXPIRY_DAYS),
  };
  const realisedVol = vol + ((rng.next() * 2 - 1) * REALISED_GAP_POINTS) / VOL_POINT;
  const path = gbmPath(rng, { spot, vol: realisedVol, years: HEDGE_OR_DIE.days / DAYS_PER_YEAR, steps: STEPS });
  const impliedVol = Array(STEPS + 1).fill(vol);
  let headline = null;
  let shiftStep = null;
  if (rng.next() < SHIFT_SHARE) {
    const size = randomInt(rng, ...SHIFT_POINTS);
    const points = rng.next() < 0.5 ? size : -size;
    shiftStep = randomInt(rng, ...SHIFT_STEPS);
    headline = shiftHeadline(points);
    for (let step = shiftStep; step <= STEPS; step += 1) impliedVol[step] = vol + points / VOL_POINT;
  }
  const round = {
    option, market, path, impliedVol, headline, shiftStep, costPerUnit: COST_PER_UNIT, riskLimit: RISK_LIMIT,
  };
  const benchmarkCosts = -hedgeOutcome(round, benchmarkHedges(round)).attribution.costs;
  return { ...round, costBudget: HEDGE_OR_DIE.costBudgetMultiple * benchmarkCosts };
}

/**
 * Scores a strategy against the benchmark on the same path.
 * @param {object} round  from createHedgeRound
 * @param {number[]} hedges  days × stepsPerDay hedges (see hedgeOutcome)
 * @returns {{ outcome, benchmark, costBudget: number, passed: boolean, score: number, realisedVol: number,
 *   impliedVol: number, impliedVolEnd: number }}  outcome and benchmark from hedgeOutcome
 *   over the full round; costBudget = round.costBudget ($); passed = !outcome.breached && outcome.withinBudget; score = passed ? 1 : 0 (what Level 8 stores as its best score).
 *   The benchmark's P&L is for information only. realisedVol: decimal per year, annualised from the path's log
 *   returns (√(Σ r² / T), T = days / 365); impliedVol: decimal, the round's starting implied vol (market.vol);
 *   impliedVolEnd: decimal, the implied vol at the last step, after any shift (= impliedVol without one).
 */
export function hedgeResult(round, hedges) {
  const outcome = hedgeOutcome(round, hedges);
  const benchmark = hedgeOutcome(round, benchmarkHedges(round));
  const passed = !outcome.breached && outcome.withinBudget;
  return {
    outcome,
    benchmark,
    costBudget: round.costBudget,
    passed,
    score: passed ? 1 : 0,
    realisedVol: pathRealisedVol(round.path),
    impliedVol: round.market.vol,
    impliedVolEnd: round.impliedVol[STEPS],
  };
}
