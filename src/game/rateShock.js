/**
 * Level 3 "Rate Shock": invest a $10mm budget across cash and par Treasuries to reach a yield (carry) target, then
 * face four yield scenarios: a bear steepener (Feb–Mar 2021 shape), +50 bp and −50 bp parallel, and a parallel
 * stress of +100..+150 bp. Each instrument is shocked by the scenario's shift at its own tenor. Each scenario's P&L is shown three ways: duration estimate, duration + convexity
 * estimate and full reprice.
 *
 * Calibration (limits and target set per round):
 *   - dv01Limit is drawn per round from $3,500–6,000 per bp on the $10mm (whole $100), so the best bullet maturity
 *     changes from round to round, and lossLimit = 40 × dv01Limit. A portfolio near its DV01 limit then loses more
 *     than lossLimit at +50 bp, so the loss limit, not only the DV01 limit, decides some rounds. The −50 bp scenario
 *     is a gain, so a portfolio passes 3 of 4 scenarios only if both its +50 bp and its steepener losses are within
 *     the limit (or it also survives the stress). The steepener (10y +65, 30y +60) hurts long-end portfolios more
 *     than +50 bp parallel, so equal DV01 can carry different curve risk.
 *   - The DV01 limit is also a hard pass condition (as on a desk). All 1,001 whole-mm allocations are checked;
 *     yieldTarget = cash yield + 75% of the way to the best yield among allocations inside the DV01 limit that pass
 *     the scenarios, in whole bp. So all-cash always misses the target and at least one allocation always passes.
 *     At 75% (rather than 60%) no fixed allocation passes more than ~55% of rounds (300 seeds), so there is no
 *     single answer to learn.
 *   - The curve is redrawn unless yields rise strictly with maturity (the lesson says the level uses upward-sloping
 *     curves) and that best yield is at least 20 bp above cash.
 *   - All-30y ($13k–$20k per bp) is far over the DV01 limit, loses $1.2mm or more in the 100–150 bp stress and
 *     fails the +50 bp and steepener scenarios: the "obvious" highest-yield portfolio fails.
 */
import { createRng, randomInt, drawUntilValid } from '../sim/random.js';
import { randomCurve } from '../sim/yields.js';
import { bondPrice, modifiedDuration, convexity, dv01, shockPnl } from '../engine/bonds.js';
import { TENORS } from '../engine/curve.js';
import { BP, BP_PER_UNIT } from '../engine/units.js';

export const RATE_SHOCK = Object.freeze({
  budgetMm: 10, scenarioCount: 4, scenariosToPass: 3, dv01Buckets: Object.freeze(['cash', 2, 5, 10, 30]),
});

const MM = 1000000;
const FREQUENCY = 2;
const DV01_LIMIT_HUNDREDS = [35, 60];   // $3,500–6,000 per bp, whole $100
const LOSS_LIMIT_MULTIPLE = 40;
const TARGET_SHARE = 0.75;
const MIN_CARRY_GAP_BP = 20;
const STRESS_BP = [100, 150];
// Bear steepener modelled on Feb–Mar 2021 (FRED): bills anchored, 2y +5, 5y +50, 10y +65, 30y +60 bp.
const BEAR_STEEPENER_BP = { 0.25: 0, 2: 5, 5: 50, 10: 65, 30: 60 };
const BILL_YEARS = 0.25;
const BOND_YEARS = [2, 5, 10, 30];
// Whole-bp tolerance: the weighted yield of whole-bp ytms can carry floating-point noise just below the target.
const YIELD_TOLERANCE = 1e-12;

/**
 * 3-month bill: zero coupon, 0.5 semi-annual periods, priced at its bond-equivalent yield:
 * P = 100 / (1 + y/2)^0.5. (bondPrice needs whole periods, so the bill is priced here.)
 */
function billPrice(yieldRate) {
  return 100 * (1 + yieldRate / FREQUENCY) ** -(BILL_YEARS * FREQUENCY);
}

/** Bill analytics in closed form for n = 0.5 periods: Dmod = t / (1 + y/2), C = n(n + 1) / (f² (1 + y/f)²). */
function billInstrument(yieldRate) {
  const periods = BILL_YEARS * FREQUENCY;
  const growth = 1 + yieldRate / FREQUENCY;
  return {
    id: 'cash',
    label: 'Cash (3-month bill)',
    years: BILL_YEARS,
    couponRate: 0,
    price: billPrice(yieldRate),
    ytm: yieldRate,
    modDuration: BILL_YEARS / growth,
    convexity: (periods * (periods + 1)) / (FREQUENCY ** 2 * growth ** 2),
    dv01PerMm: ((billPrice(yieldRate - BP) - billPrice(yieldRate + BP)) / 2) * BP_PER_UNIT,
  };
}

function parBondInstrument(years, yieldRate) {
  const bond = { couponRate: yieldRate, yieldRate, years, frequency: FREQUENCY };
  return {
    id: `${years}y`,
    label: `${years}-year Treasury`,
    years,
    couponRate: yieldRate,
    price: bondPrice(bond),
    ytm: yieldRate,
    modDuration: modifiedDuration(bond),
    convexity: convexity(bond),
    dv01PerMm: dv01(bond) * BP_PER_UNIT,
  };
}

function buildInstruments(curve) {
  const bonds = BOND_YEARS.map((years) => parBondInstrument(years, curve.yields[years]));
  return [billInstrument(curve.yields[0.25]), ...bonds];
}

/**
 * Three-way P&L in dollars of $1mm market value of one instrument for a parallel shift. Bonds use shockPnl; the bill
 * uses the same three formulas with its closed-form analytics.
 */
function pnlPerMm(instrument, shiftBp) {
  const face = (MM * 100) / instrument.price;
  if (instrument.id !== 'cash') {
    const { couponRate, ytm, years } = instrument;
    return shockPnl({ couponRate, yieldRate: ytm, years, face, shiftBp });
  }
  const shift = shiftBp * BP;
  const durationTerm = -instrument.modDuration * shift;
  const convexityTerm = 0.5 * instrument.convexity * shift ** 2;
  return {
    durationEst: durationTerm * MM,
    convexityEst: (durationTerm + convexityTerm) * MM,
    fullReprice: ((billPrice(instrument.ytm + shift) - instrument.price) * face) / 100,
  };
}

/** Same shift at every tenor, in bp. */
function parallelShifts(shiftBp) {
  return Object.fromEntries(TENORS.map((tenor) => [tenor, shiftBp]));
}

/** The round's four scenarios: { id, label, shiftsBp: { 0.25, 2, 5, 10, 30 } } (signed bp; + = yields up). */
function buildScenarios(stressBp) {
  return [
    { id: 'bearSteepener', label: 'Bear steepener', shiftsBp: { ...BEAR_STEEPENER_BP } },
    { id: 'up50', label: '+50 bp parallel', shiftsBp: parallelShifts(50) },
    { id: 'down50', label: '−50 bp parallel', shiftsBp: parallelShifts(-50) },
    { id: 'stress', label: `Stress +${stressBp} bp parallel`, shiftsBp: parallelShifts(stressBp) },
  ];
}

/**
 * For each scenario, each instrument's three-way P&L per $1mm market value, shocked at the instrument's own tenor
 * (P&L is linear in the amount held).
 */
function scenarioTable(instruments, scenarios) {
  return scenarios.map(({ shiftsBp }) => instruments.map((instrument) => pnlPerMm(instrument, shiftsBp[instrument.years])));
}

/** Every allocation of whole $mm amounts across `count` instruments summing to `total`. */
function allAllocations(count, total) {
  if (count === 1) return [[total]];
  const result = [];
  for (let first = 0; first <= total; first += 1) {
    for (const rest of allAllocations(count - 1, total - first)) result.push([first, ...rest]);
  }
  return result;
}

function weightedYield(instruments, amounts) {
  return amounts.reduce((sum, mm, i) => sum + mm * instruments[i].ytm, 0) / RATE_SHOCK.budgetMm;
}

function scenarioResults(table, scenarios, amounts, lossLimit) {
  return table.map((row, s) => {
    const total = (key) => row.reduce((sum, pnl, i) => sum + amounts[i] * pnl[key], 0);
    const fullReprice = total('fullReprice');
    const { id, label, shiftsBp } = scenarios[s];
    return {
      id,
      label,
      shiftsBp,
      durationEst: total('durationEst'),
      convexityEst: total('convexityEst'),
      fullReprice,
      withinLimit: fullReprice >= -lossLimit,
    };
  });
}

/** DV01 in $ per bp of each holding: $mm market value converted to face, times DV01 per $1mm face. */
function holdingDv01s(instruments, amounts) {
  return amounts.map((mm, i) => mm * (100 / instruments[i].price) * instruments[i].dv01PerMm);
}

function portfolioDv01(instruments, amounts) {
  return holdingDv01s(instruments, amounts).reduce((sum, value) => sum + value, 0);
}

/** Best portfolio yield, in bp, among allocations inside the DV01 limit that pass enough scenarios. */
function bestPassingYieldBp(instruments, scenarios, { dv01Limit, lossLimit }) {
  const table = scenarioTable(instruments, scenarios);
  let best = -Infinity;
  for (const amounts of allAllocations(instruments.length, RATE_SHOCK.budgetMm)) {
    if (portfolioDv01(instruments, amounts) > dv01Limit) continue;
    const passedCount = scenarioResults(table, scenarios, amounts, lossLimit).filter((s) => s.withinLimit).length;
    if (passedCount >= RATE_SHOCK.scenariosToPass) {
      best = Math.max(best, weightedYield(instruments, amounts) * BP_PER_UNIT);
    }
  }
  return best;
}

/** True if yields rise strictly with maturity: 3m < 2y < 5y < 10y < 30y. */
function risesWithMaturity(curve) {
  return TENORS.every((tenor, i) => i === 0 || curve.yields[tenor] > curve.yields[TENORS[i - 1]]);
}

/**
 * Builds a Rate Shock round. Deterministic per seed. See the calibration note at the top of this file.
 * @param {number} seed integer
 * @returns {object} Round = { curve, instruments, yieldTarget (decimal, whole bp), lossLimit ($, positive,
 *   40 × dv01Limit), dv01Limit ($ per bp, 3,500–6,000 in whole $100), scenarios: [4 × { id, label,
 *   shiftsBp: { 0.25, 2, 5, 10, 30 } }] — 'bearSteepener', 'up50', 'down50', 'stress' (+100..+150) }. Each
 *   instrument:
 *   { id, label, years, couponRate, price (per 100), ytm (decimal), modDuration (years), convexity (years²),
 *   dv01PerMm ($ per bp per $1mm face) }
 * @throws {TypeError} if seed is not an integer
 * @throws {Error} if no upward-sloping curve with enough carry is found within 10,000 draws (names the seed)
 */
export function createRateShockRound(seed) {
  const rng = createRng(seed);
  const scenarios = buildScenarios(randomInt(rng, ...STRESS_BP));
  const dv01Limit = randomInt(rng, ...DV01_LIMIT_HUNDREDS) * 100;
  const limits = { lossLimit: LOSS_LIMIT_MULTIPLE * dv01Limit, dv01Limit };
  return drawUntilValid('rateShock curve', seed, () => {
    const curve = randomCurve(rng);
    const instruments = buildInstruments(curve);
    const cashBp = Math.round(curve.yields[0.25] * BP_PER_UNIT);
    if (!risesWithMaturity(curve)) return null;
    const gapBp = bestPassingYieldBp(instruments, scenarios, limits) - cashBp;
    if (gapBp < MIN_CARRY_GAP_BP) return null;
    const yieldTarget = (cashBp + Math.round(TARGET_SHARE * gapBp)) / BP_PER_UNIT;
    return { curve, instruments, yieldTarget, ...limits, scenarios };
  });
}

function isWholeNonNegative(value) {
  return Number.isInteger(value) && value >= 0;
}

/**
 * Portfolio summary, usable while the player is still building (valid only when fully invested).
 * @param {object} round  from createRateShockRound
 * @param {Object<string, number>} allocation  $mm market value per instrument id; missing ids count as 0
 * @returns {{ valid: boolean, totalMm: number|null, yield: number|null, dv01: number|null, duration: number|null,
 *   meetsYieldTarget: boolean|null, withinDv01Limit: boolean|null, dv01ByTenor: object|null }}
 *   valid = whole-mm amounts >= 0 on known ids summing to budgetMm. yield = market-value-weighted ytm (decimal);
 *   dv01 in $ per bp (market value converted to face, × DV01 per $1mm face); duration = market-value-weighted
 *   modified duration (years). yield and duration are 0 when nothing is invested. meetsYieldTarget and
 *   withinDv01Limit use the same rules as evaluateRateShock. dv01ByTenor = { cash, 2, 5, 10, 30 }: each holding's
 *   DV01 in $ per bp (they sum to dv01). If any amount is not a whole number >= 0 or an id is
 *   unknown, every stat is null.
 */
export function portfolioStats(round, allocation) {
  const ids = round.instruments.map((instrument) => instrument.id);
  const entries = Object.entries(allocation);
  if (entries.some(([id, mm]) => !ids.includes(id) || !isWholeNonNegative(mm))) {
    return {
      valid: false,
      totalMm: null,
      yield: null,
      dv01: null,
      duration: null,
      meetsYieldTarget: null,
      withinDv01Limit: null,
      dv01ByTenor: null,
    };
  }
  const amounts = ids.map((id) => allocation[id] ?? 0);
  const totalMm = amounts.reduce((sum, mm) => sum + mm, 0);
  const weighted = (key) => (totalMm === 0
    ? 0
    : amounts.reduce((sum, mm, i) => sum + mm * round.instruments[i][key], 0) / totalMm);
  const yieldValue = weighted('ytm');
  const holdings = holdingDv01s(round.instruments, amounts);
  const dv01Value = holdings.reduce((sum, value) => sum + value, 0);
  return {
    valid: totalMm === RATE_SHOCK.budgetMm,
    totalMm,
    yield: yieldValue,
    dv01: dv01Value,
    duration: weighted('modDuration'),
    meetsYieldTarget: yieldValue >= round.yieldTarget - YIELD_TOLERANCE,
    withinDv01Limit: dv01Value <= round.dv01Limit,
    // Instruments are in bucket order: cash, 2y, 5y, 10y, 30y.
    dv01ByTenor: Object.fromEntries(RATE_SHOCK.dv01Buckets.map((bucket, i) => [bucket, holdings[i]])),
  };
}

/**
 * Runs the four scenarios on a fully invested portfolio.
 * @param {object} round  from createRateShockRound
 * @param {Object<string, number>} allocation  $mm market value per instrument id
 * @returns {{ stats, meetsYieldTarget: boolean, scenarios: Array<{ id, label, shiftsBp, durationEst, convexityEst,
 *   fullReprice, withinLimit }>, scenariosPassed: number, withinDv01Limit: boolean, score: number, passed: boolean }}
 *   P&L in dollars on the portfolio; withinLimit = fullReprice >= −lossLimit; withinDv01Limit = stats.dv01 <=
 *   dv01Limit; score = scenariosPassed (0–4) if the target is met inside the DV01 limit, else 0;
 *   passed = meetsYieldTarget && withinDv01Limit && scenariosPassed >= RATE_SHOCK.scenariosToPass
 * @throws {RangeError} if the allocation is not valid (see portfolioStats)
 */
export function evaluateRateShock(round, allocation) {
  const stats = portfolioStats(round, allocation);
  if (!stats.valid) throw new RangeError('evaluateRateShock: allocation must be whole $mm summing to the budget');
  const amounts = round.instruments.map((instrument) => allocation[instrument.id] ?? 0);
  const table = scenarioTable(round.instruments, round.scenarios);
  const scenarios = scenarioResults(table, round.scenarios, amounts, round.lossLimit);
  const scenariosPassed = scenarios.filter((scenario) => scenario.withinLimit).length;
  const { meetsYieldTarget, withinDv01Limit } = stats;
  const eligible = meetsYieldTarget && withinDv01Limit;
  const score = eligible ? scenariosPassed : 0;
  const passed = eligible && scenariosPassed >= RATE_SHOCK.scenariosToPass;
  return { stats, meetsYieldTarget, scenarios, scenariosPassed, withinDv01Limit, score, passed };
}
