/**
 * Level 6 "Price the Option": quote a two-way price (bid/ask) on European TFX 500 options.
 *
 * Each quote shows the player the model value (Black-Scholes at the model vol from skewVol) and its uncertainty
 * (±1 standard deviation of true − model, in points). The true vol is hidden: model vol + g vol points, with g
 * Normal(0, σgap) truncated at ±2.5 σgap. σgap runs from 1.0 vol point (ATM, 8 weeks) to 2.5 (strike 10% from the
 * money on either side, 2 weeks): the model is less sure of vols away from the money and at short expiries. An
 * in-the-money call shares its strike's vol with the out-of-the-money put, so both sides count.
 * One customer arrives per quote: informed with probability 0.25 (trades only if your quote is wrong against the
 * true value), otherwise uninformed, arriving with probability exp(−0.35 · (h / uncertainty)²), h = half-spread,
 * and buying or selling 50/50. Everything random about a quote comes from its own seed, so resolving it is
 * deterministic and independent of the price the player chose.
 * Calibration: pass rates by h / uncertainty: 0 -> ~28%, 0.5–0.75 -> ~75%, 1.0 -> ~59%, 1.5 -> ~14%.
 */
import { createRng, randomInt, drawUntilValid } from '../sim/random.js';
import { bsPrice, bsGreeks, skewVol } from '../engine/options.js';
import { INDEX, MARKET_BANDS } from '../sim/index.js';
import { BP_PER_UNIT, DAYS_PER_YEAR } from '../engine/units.js';

export const PRICE_OPTION = Object.freeze({ quotes: 8, contracts: 10, passTradedShare: 0.6, tick: 0.05 });

const ATM_VOL_PCT = [12, 35];
const WEEKS = [2, 8];
const MONEYNESS_STEPS = [-2, 2];           // strike = spot × (1 + 5% × step), rounded to 5 points; puts below
                                           // spot, calls above, either type at the money
const MONEYNESS_STEP = 0.05;
const STRIKE_ROUNDING = 5;
const SIGMA_GAP = { base: 1.0, perMoneynessStep: 0.375, perWeekShorter: 0.125 };   // vol points; 1.0–2.5
const TRUNCATION = 2.5;                    // g is truncated at ±2.5 σgap
const INFORMED_SHARE = 0.25;
const ARRIVAL_DECAY = 0.35;                // uninformed arrival = exp(−0.35 · (h / uncertainty)²)
const MIN_MODEL_VALUE = 5;                 // index points: so a two-way price on the tick makes sense
const TICK_TOLERANCE = 1e-9;
const DAYS_PER_WEEK = 7;

/**
 * Standard deviation of true − model vol, in vol points, from how far the strike is from spot and how short the
 * option is: 1.0 at the money with 8 weeks, up to 2.5 at 10% from the money with 2 weeks.
 */
function sigmaGap(moneynessSteps, weeks) {
  return SIGMA_GAP.base + SIGMA_GAP.perMoneynessStep * Math.abs(moneynessSteps)
    + SIGMA_GAP.perWeekShorter * (WEEKS[1] - weeks);
}

function roundMarket(rng) {
  return {
    spot: randomInt(rng, ...MARKET_BANDS.spot),
    rate: randomInt(rng, ...MARKET_BANDS.rateBp) / BP_PER_UNIT,
    divYield: randomInt(rng, ...MARKET_BANDS.divYieldBp) / BP_PER_UNIT,
    atmVol: randomInt(rng, ...ATM_VOL_PCT) / 100,
    skew: randomInt(rng, ...MARKET_BANDS.skewTenths) / 10,
  };
}

function makeQuote(rng, seed, base) {
  return drawUntilValid('priceOption quote', seed, () => {
    const weeks = randomInt(rng, ...WEEKS);
    const steps = randomInt(rng, ...MONEYNESS_STEPS);
    const atTheMoneyType = rng.next() < 0.5 ? 'call' : 'put';
    // Out-of-the-money or at-the-money only, as index desks quote: puts below spot, calls above.
    const type = steps < 0 ? 'put' : steps > 0 ? 'call' : atTheMoneyType;
    const quoteSeed = randomInt(rng, 0, 2 ** 31 - 1);
    const { spot, rate, divYield, atmVol, skew } = base;
    const strike = Math.round((spot * (1 + MONEYNESS_STEP * steps)) / STRIKE_ROUNDING) * STRIKE_ROUNDING;
    const option = { type, strike, years: (weeks * DAYS_PER_WEEK) / DAYS_PER_YEAR };
    const market = { spot, rate, divYield, vol: skewVol({ atmVol, skew, spot, strike }) };
    const modelValue = bsPrice(option, market);
    if (modelValue < MIN_MODEL_VALUE) return null;
    const gap = sigmaGap(steps, weeks);
    const uncertainty = bsGreeks(option, market).vega * gap;
    return { option, market, modelValue, uncertainty, sigmaGap: gap, uncertaintyVolPoints: gap, seed: quoteSeed };
  });
}

/**
 * Builds a Price the Option round. Deterministic per seed.
 * @param {number} seed integer
 * @returns {object[]} PRICE_OPTION.quotes quotes: { option: { type, strike (index points, rounded to 5; puts at
 *   90–100% of spot, calls at 100–110%, in 5% steps: out-of-the-money or at-the-money only), years (2–8 weeks) }, market: { spot (~5,000), rate, divYield, vol (model vol, from
 *   skewVol) }, modelValue (index points, bsPrice at the model vol, >= 5), uncertainty (index points: vega per vol
 *   point × sigmaGap, shown as ±1 s.d.), sigmaGap (vol points, 1.0–2.5), uncertaintyVolPoints (= sigmaGap: the same
 *   ±1 s.d. in vol points, for display), seed (integer: drives the hidden true vol
 *   and the customer in resolveQuote) }
 * @throws {TypeError} if seed is not an integer
 * @throws {Error} if no quote worth >= 5 points is drawn within 10,000 attempts (names the seed; not reachable)
 */
export function createQuoteRound(seed) {
  const rng = createRng(seed);
  const base = roundMarket(rng);
  return Array.from({ length: PRICE_OPTION.quotes }, () => makeQuote(rng, seed, base));
}

function onTick(price) {
  const ticks = price / PRICE_OPTION.tick;
  return Math.abs(ticks - Math.round(ticks)) < TICK_TOLERANCE;
}

/** The quote's hidden draws: true-vol gap (in σgap units, truncated) and three uniforms for the customer. */
function quoteDraws(quote) {
  const rng = createRng(quote.seed);
  const z = drawUntilValid('priceOption trueVol', quote.seed, () => {
    const value = rng.normal();
    return Math.abs(value) <= TRUNCATION ? value : null;
  });
  return { z, informed: rng.next(), arrival: rng.next(), side: rng.next() };
}

/**
 * Resolves the player's two-way price against one customer.
 * @param {object} quote  from createQuoteRound
 * @param {number} bid  index points, > 0, on the 0.05 tick
 * @param {number} ask  index points, > bid, on the 0.05 tick
 * @returns {{ customer: 'informed'|'uninformed'|null, side: 'buys'|'sells'|null, price: number|null,
 *   trueValue: number, trueVol: number, edge: number, pnl: number, halfSpread: number, spreadToUncertainty: number }}
 *   side is the customer's: 'buys' at your ask (you sell), 'sells' at your bid (you buy). customer, side and price are
 *   null when nobody trades. trueVol = the hidden true vol (decimal), revealed after the quote; trueValue = bsPrice
 *   at trueVol (index points). edge = points per option in your favour vs trueValue (ask − trueValue or
 *   trueValue − bid; 0 with no trade). pnl = edge × contracts × multiplier, in dollars. halfSpread = (ask − bid) / 2 in points; spreadToUncertainty = halfSpread / uncertainty.
 * @throws {RangeError} unless 0 < bid < ask and both are on the tick
 * @throws {Error} if the truncated normal finds no draw within ±2.5 s.d. in 10,000 attempts (names the quote seed;
 *   not reachable: each draw succeeds with probability 0.988)
 */
export function resolveQuote(quote, bid, ask) {
  if (!Number.isFinite(bid) || !Number.isFinite(ask) || !(bid > 0) || !(ask > bid)) {
    throw new RangeError('resolveQuote: need 0 < bid < ask');
  }
  if (!onTick(bid) || !onTick(ask)) throw new RangeError('resolveQuote: bid and ask must be on the 0.05 tick');
  const draws = quoteDraws(quote);
  const trueVol = quote.market.vol + (draws.z * quote.sigmaGap) / 100;
  const trueValue = bsPrice(quote.option, { ...quote.market, vol: trueVol });
  const halfSpread = (ask - bid) / 2;
  let customer = null;
  let side = null;
  if (draws.informed < INFORMED_SHARE) {
    if (trueValue > ask) side = 'buys';
    else if (trueValue < bid) side = 'sells';
    if (side) customer = 'informed';
  } else if (draws.arrival < Math.exp(-ARRIVAL_DECAY * (halfSpread / quote.uncertainty) ** 2)) {
    customer = 'uninformed';
    side = draws.side < 0.5 ? 'buys' : 'sells';
  }
  const price = side === 'buys' ? ask : side === 'sells' ? bid : null;
  const edge = side === 'buys' ? ask - trueValue : side === 'sells' ? trueValue - bid : 0;
  return {
    customer,
    side,
    price,
    trueValue,
    trueVol,
    edge,
    pnl: edge * PRICE_OPTION.contracts * INDEX.multiplier,
    halfSpread,
    spreadToUncertainty: halfSpread / quote.uncertainty,
  };
}

/**
 * @param {Array<{ customer: string|null, pnl: number }>} results  from resolveQuote; may be a partial list (live display)
 * @returns {{ pnl: number, traded: number, total: number, tradedShare: number, profitable: boolean,
 *   tradedEnough: boolean, passed: boolean, score: number }}
 *   pnl in dollars; traded = quotes where a customer traded; total = results given; profitable = pnl > 0;
 *   tradedEnough = tradedShare >= 0.6; passed = both; score = passed ? traded : 0 (Level 6's stored best score)
 */
export function quoteResult(results) {
  const pnl = results.reduce((sum, result) => sum + result.pnl, 0);
  const traded = results.filter((result) => result.customer !== null).length;
  const total = results.length;
  const tradedShare = total === 0 ? 0 : traded / total;
  const profitable = pnl > 0;
  const tradedEnough = tradedShare >= PRICE_OPTION.passTradedShare;
  const passed = profitable && tradedEnough;
  return { pnl, traded, total, tradedShare, profitable, tradedEnough, passed, score: passed ? traded : 0 };
}
