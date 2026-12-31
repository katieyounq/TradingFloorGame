/**
 * Level 7 "Greek Gym": keep a portfolio's delta, gamma and vega inside target bands as the TFX 500 moves.
 *
 * Instruments: index units (delta 1, nothing else), a 21-day ATM call (mostly gamma) and a 180-day ATM call (mostly
 * vega). Each step is one calendar day; the index follows a GBM path at the implied vol, so realised = implied.
 * The check for step i uses the position held through the move from step i to i + 1, with Greeks after the move:
 * a static hedge drifts out of band as gamma turns the move into delta, so the player must keep re-hedging.
 * Desk units: delta in index units, gamma in index units per index point, vega and theta in dollars (× multiplier).
 * Each option is on one index unit, so delta, gamma per option and the index share the same units.
 */
import { createRng, randomInt, drawUntilValid } from '../sim/random.js';
import { bsGreeks } from '../engine/options.js';
import { INDEX, MARKET_BANDS, gbmPath, formatLevel } from '../sim/index.js';
import { DAYS_PER_YEAR } from '../engine/units.js';

export const GREEK_GYM = Object.freeze({ steps: 12, passSteps: 10 });

const STRIKE_ROUNDING = 50;
const VOL_PCT = [15, 25];
const RATE = 0.04;
const DIV_YIELD = 0.015;
const SHORT_DAYS = 21;
const LONG_DAYS = 180;
const BANDS = Object.freeze({ delta: 6, gamma: 0.03, vega: 3000 });
const GAMMA_TARGETS = [-0.04, 0, 0.04];   // exact daily re-hedging passes >= 90%
const VEGA_TARGETS = [-8000, 0, 8000];
// The start position sits this far from each target (in either direction), well outside every band. The ranges
// hold after rounding to whole units: a draw whose rounded position falls outside them is redrawn.
const START_OFFSET = { delta: [15, 25], gammaThousandths: [70, 100], vegaHundreds: [70, 100] };
const START_RANGE = { delta: [15, 25], gamma: [0.07, 0.1], vega: [7000, 10000] };
const GREEKS = ['delta', 'gamma', 'vega'];

function optionGreeks(instrument, spot, market, step) {
  const days = instrument.days - step;
  const option = { type: instrument.kind, strike: instrument.strike, years: days / DAYS_PER_YEAR };
  return bsGreeks(option, { ...market, spot });
}

function validatePosition(round, position) {
  const ids = round.instruments.map((instrument) => instrument.id);
  for (const [id, qty] of Object.entries(position)) {
    if (!ids.includes(id)) throw new RangeError(`greekGym: unknown instrument '${id}'`);
    if (!Number.isInteger(qty)) throw new RangeError('greekGym: quantities must be whole units');
  }
}

/**
 * Portfolio Greeks at a step.
 * @param {object} round  from createGreekGymRound
 * @param {Object<string, number>} position  whole units per instrument id (+ long, − short); missing ids count as 0
 * @param {number} step  0..GREEK_GYM.steps: the index is path[step] and each option has (days − step) days left
 * @returns {{ delta: number, gamma: number, vega: number, theta: number }} delta in index units; gamma in index
 *   units per index point; vega in $ per vol point; theta in $ per calendar day
 * @throws {RangeError} on an unknown id, a fractional quantity or a step outside 0..steps
 */
export function positionGreeks(round, position, step) {
  if (!Number.isInteger(step) || step < 0 || step > GREEK_GYM.steps) {
    throw new RangeError(`greekGym: step must be a whole number 0..${GREEK_GYM.steps}`);
  }
  validatePosition(round, position);
  const spot = round.path[step];
  const totals = { delta: 0, gamma: 0, vega: 0, theta: 0 };
  for (const instrument of round.instruments) {
    const qty = position[instrument.id] ?? 0;
    if (instrument.kind === 'index') {
      totals.delta += qty;
    } else {
      const greeks = optionGreeks(instrument, spot, round.market, step);
      totals.delta += qty * greeks.delta;
      totals.gamma += qty * greeks.gamma;
      totals.vega += qty * greeks.vega * INDEX.multiplier;
      totals.theta += qty * greeks.theta * INDEX.multiplier;
    }
  }
  return totals;
}

/**
 * @param {object} round  from createGreekGymRound
 * @param {{ delta: number, gamma: number, vega: number }} greeks  from positionGreeks
 * @returns {{ delta: boolean, gamma: boolean, vega: boolean, all: boolean }} each true when |greek − target| <= band
 */
export function bandCheck(round, greeks) {
  const result = {};
  for (const greek of GREEKS) result[greek] = Math.abs(greeks[greek] - round.targets[greek]) <= round.bands[greek];
  return { ...result, all: GREEKS.every((greek) => result[greek]) };
}

/**
 * Whole-unit position whose Greeks at `step` hit the given gamma and vega (two options, two equations) and then
 * the given delta with index units. Used to build the out-of-band start position.
 */
function positionFor(round, step, { delta, gamma, vega }) {
  const [, short, long] = round.instruments;
  const spot = round.path[step];
  const s = optionGreeks(short, spot, round.market, step);
  const l = optionGreeks(long, spot, round.market, step);
  const sv = s.vega * INDEX.multiplier;
  const lv = l.vega * INDEX.multiplier;
  const det = s.gamma * lv - l.gamma * sv;
  const shortQty = Math.round((gamma * lv - l.gamma * vega) / det);
  const longQty = Math.round((s.gamma * vega - gamma * sv) / det);
  const indexQty = Math.round(delta - shortQty * s.delta - longQty * l.delta);
  return { index: indexQty, [short.id]: shortQty, [long.id]: longQty };
}

function signedOffset(rng, [low, high], scale) {
  const size = randomInt(rng, low, high) * scale;
  return rng.next() < 0.5 ? size : -size;
}

/**
 * Builds a Greek Gym round. Deterministic per seed.
 * @param {number} seed integer
 * @returns {object} Round = { market: { spot (index points, 4,800–5,200), rate 0.04, divYield 0.015, vol 0.15–0.25 },
 *   path: index levels per step (length steps + 1, one calendar day per step, realised vol = implied),
 *   instruments: [{ id: 'index', label, kind: 'index' }, { id: 'short', label, kind: 'call', strike, days: 21 },
 *   { id: 'long', label, kind: 'call', strike, days: 180 }] (ATM strikes, rounded to 50),
 *   startPosition: whole units per id, 15–25 index units, 0.07–0.10 gamma and $7,000–10,000 vega from the targets
 *   at step 0 (after rounding), so out of all three bands at step 0 and after the first move,
 *   targets: { delta: 0, gamma: −0.04 | 0 | 0.04, vega: −8,000 | 0 | 8,000 },
 *   bands: { delta: 6, gamma: 0.03, vega: 3,000 } }
 * @throws {TypeError} if seed is not an integer
 * @throws {Error} if no start position meets the rules within 10,000 draws (names the seed; not reachable)
 */
export function createGreekGymRound(seed) {
  const rng = createRng(seed);
  const spot = randomInt(rng, ...MARKET_BANDS.spot);
  const market = { spot, rate: RATE, divYield: DIV_YIELD, vol: randomInt(rng, ...VOL_PCT) / 100 };
  const strike = Math.round(spot / STRIKE_ROUNDING) * STRIKE_ROUNDING;
  const strikeLabel = formatLevel(strike);
  const instruments = [
    { id: 'index', label: `${INDEX.name} index`, kind: 'index' },
    { id: 'short', label: `${SHORT_DAYS}-day ${strikeLabel} call`, kind: 'call', strike, days: SHORT_DAYS },
    { id: 'long', label: `${LONG_DAYS}-day ${strikeLabel} call`, kind: 'call', strike, days: LONG_DAYS },
  ];
  const targets = {
    delta: 0,
    gamma: GAMMA_TARGETS[randomInt(rng, 0, GAMMA_TARGETS.length - 1)],
    vega: VEGA_TARGETS[randomInt(rng, 0, VEGA_TARGETS.length - 1)],
  };
  const path = gbmPath(rng, { spot, vol: market.vol, years: GREEK_GYM.steps / DAYS_PER_YEAR, steps: GREEK_GYM.steps });
  const round = { market, path, instruments, targets, bands: { ...BANDS } };
  const startPosition = drawUntilValid('greekGym startPosition', seed, () => {
    const position = positionFor(round, 0, {
      delta: targets.delta + signedOffset(rng, START_OFFSET.delta, 1),
      gamma: targets.gamma + signedOffset(rng, START_OFFSET.gammaThousandths, 0.001),
      vega: targets.vega + signedOffset(rng, START_OFFSET.vegaHundreds, 100),
    });
    const outOfAll = [0, 1].every((step) => {
      const check = bandCheck(round, positionGreeks(round, position, step));
      return !check.delta && !check.gamma && !check.vega;
    });
    const start = positionGreeks(round, position, 0);
    const inRanges = GREEKS.every((greek) => {
      const offset = Math.abs(start[greek] - targets[greek]);
      return offset >= START_RANGE[greek][0] && offset <= START_RANGE[greek][1];
    });
    return outOfAll && inRanges ? position : null;
  });
  return { ...round, startPosition };
}

/**
 * Scores a round.
 * @param {object} round  from createGreekGymRound
 * @param {Array<Object<string, number>>} positionsByStep  up to GREEK_GYM.steps positions (a partial list while the
 *   round is played); positionsByStep[i] is held through the move from step i to i + 1 and checked with Greeks at
 *   step i + 1
 * @returns {{ inBandSteps: number, total: number, perStep: boolean[], passed: boolean, score: number }}
 *   total = GREEK_GYM.steps; perStep[i] = all three Greeks in band for step i (one entry per position given);
 *   passed = inBandSteps >= passSteps; score = inBandSteps (Level 7's stored best score)
 * @throws {RangeError} on more than GREEK_GYM.steps positions or an invalid position
 */
export function greekGymResult(round, positionsByStep) {
  if (!Array.isArray(positionsByStep) || positionsByStep.length > GREEK_GYM.steps) {
    throw new RangeError(`greekGym: need at most ${GREEK_GYM.steps} positions`);
  }
  const perStep = positionsByStep.map((position, i) => bandCheck(round, positionGreeks(round, position, i + 1)).all);
  const inBandSteps = perStep.filter(Boolean).length;
  return {
    inBandSteps, total: GREEK_GYM.steps, perStep, passed: inBandSteps >= GREEK_GYM.passSteps, score: inBandSteps,
  };
}
