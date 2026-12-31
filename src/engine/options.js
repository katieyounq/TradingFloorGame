/**
 * European options on the fictional "TFX 500" index.
 *
 * OptionSpec = { type: 'call' | 'put', strike, years }
 * Market     = { spot, rate, divYield, vol }   // rate, divYield, vol: decimals, continuously compounded / annual
 * Leg        = { kind: 'call' | 'put' | 'index', strike?, qty (signed: + long, − short), premium? (points per unit) }
 * Prices and payoffs are in index points per option (or per index unit).
 */

import { DAYS_PER_YEAR, VOL_POINT } from './units.js';

const MAX_CALL_SIDE_DROP = 0.04;   // call-side vol at most 4 vol points below ATM

/**
 * Standard normal cumulative distribution, accurate to about 1e-14 (Hart 1968, double-precision algorithm as
 * given in G. West, "Better approximations to cumulative normal functions", Wilmott Magazine 2005, figure 2).
 */
function normCdf(x) {
  const z = Math.abs(x);
  let tail = 0;
  if (z < 37) {
    const e = Math.exp(-z * z / 2);
    if (z < 7.07106781186547) {
      let n = 3.52624965998911e-2 * z + 0.700383064443688;
      n = n * z + 6.37396220353165;
      n = n * z + 33.912866078383;
      n = n * z + 112.079291497871;
      n = n * z + 221.213596169931;
      n = n * z + 220.206867912376;
      let d = 8.83883476483184e-2 * z + 1.75566716318264;
      d = d * z + 16.064177579207;
      d = d * z + 86.7807322029461;
      d = d * z + 296.564248779674;
      d = d * z + 637.333633378831;
      d = d * z + 793.826512519948;
      d = d * z + 440.413735824752;
      tail = (e * n) / d;
    } else {
      let d = z + 0.65;
      d = z + 4 / d;
      d = z + 3 / d;
      d = z + 2 / d;
      d = z + 1 / d;
      tail = e / d / 2.506628274631;
    }
  }
  return x > 0 ? 1 - tail : tail;
}

function normPdf(x) {
  return Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
}

function validate(option, market) {
  if (option.type !== 'call' && option.type !== 'put') throw new RangeError("option type must be 'call' or 'put'");
  if (!(market.spot > 0) || !Number.isFinite(market.spot)) throw new RangeError('spot must be a positive number');
  if (!(option.strike > 0) || !Number.isFinite(option.strike)) throw new RangeError('strike must be a positive number');
  if (!(option.years >= 0) || !Number.isFinite(option.years)) throw new RangeError('years must be >= 0');
  if (!Number.isFinite(market.rate) || !Number.isFinite(market.divYield)) {
    throw new RangeError('rate and divYield must be finite numbers');
  }
  if (option.years > 0 && (!(market.vol > 0) || !Number.isFinite(market.vol))) {
    throw new RangeError('vol must be a positive number');
  }
}

function intrinsic(type, spot, strike) {
  return type === 'call' ? Math.max(spot - strike, 0) : Math.max(strike - spot, 0);
}

/** The Black-Scholes-Merton terms shared by price and Greeks (years > 0). */
function terms({ strike, years }, { spot, rate, divYield, vol }) {
  const volRootT = vol * Math.sqrt(years);
  const d1 = (Math.log(spot / strike) + (rate - divYield + (vol * vol) / 2) * years) / volRootT;
  return {
    d1,
    d2: d1 - volRootT,
    spotDisc: spot * Math.exp(-divYield * years),      // S·e^(−qT)
    strikeDisc: strike * Math.exp(-rate * years),      // K·e^(−rT)
  };
}

/**
 * Black-Scholes(-Merton) price of a European option with a continuous dividend yield.
 * @param {{ type: 'call'|'put', strike: number, years: number }} option  strike in index points; years >= 0
 * @param {{ spot: number, rate: number, divYield: number, vol: number }} market  spot in index points; rate,
 *   divYield and vol as decimals per year
 * @returns {number} index points per option; intrinsic value when years = 0
 * @throws {RangeError} on unknown type, spot or strike <= 0, years < 0, vol <= 0 (when years > 0), non-finite inputs
 */
export function bsPrice(option, market) {
  validate(option, market);
  if (option.years === 0) return intrinsic(option.type, market.spot, option.strike);
  const { d1, d2, spotDisc, strikeDisc } = terms(option, market);
  return option.type === 'call'
    ? spotDisc * normCdf(d1) - strikeDisc * normCdf(d2)
    : strikeDisc * normCdf(-d2) - spotDisc * normCdf(-d1);
}

/**
 * Black-Scholes Greeks of one option.
 * @param {object} option  OptionSpec, as bsPrice
 * @param {object} market  Market, as bsPrice
 * @returns {{ delta: number, gamma: number, theta: number, vega: number }}
 *   delta: index units per option (∂V/∂S); gamma: change in delta per 1 index point (∂²V/∂S²);
 *   theta: index points per calendar day as one day passes (−∂V/∂T / 365; negative for a long option, usually);
 *   vega: index points per 1 vol point (∂V/∂σ / 100).
 *   At years = 0 these are the limits as expiry nears away from the strike: delta 1 / 0 (call) or −1 / 0 (put),
 *   ±0.5 exactly at the strike; gamma, theta and vega 0.
 * @throws {RangeError} as bsPrice
 */
export function bsGreeks(option, market) {
  validate(option, market);
  const { type, strike, years } = option;
  const { spot, rate, divYield, vol } = market;
  const sign = type === 'call' ? 1 : -1;
  if (years === 0) {
    const callDelta = spot > strike ? 1 : spot < strike ? 0 : 0.5;
    return { delta: type === 'call' ? callDelta : callDelta - 1, gamma: 0, theta: 0, vega: 0 };
  }
  const { d1, d2, spotDisc, strikeDisc } = terms(option, market);
  const rootT = Math.sqrt(years);
  const density = normPdf(d1);
  const decay = -(spotDisc * density * vol) / (2 * rootT);
  const annualTheta = decay
    - sign * rate * strikeDisc * normCdf(sign * d2)
    + sign * divYield * spotDisc * normCdf(sign * d1);
  return {
    delta: sign * Math.exp(-divYield * years) * normCdf(sign * d1),
    gamma: (Math.exp(-divYield * years) * density) / (spot * vol * rootT),
    theta: annualTheta / DAYS_PER_YEAR,
    vega: (spotDisc * density * rootT) / VOL_POINT,
  };
}

function validateLegs(legs) {
  if (!Array.isArray(legs)) throw new RangeError('legs must be an array');
  for (const leg of legs) {
    if (!['call', 'put', 'index'].includes(leg.kind)) throw new RangeError("leg kind must be 'call', 'put' or 'index'");
    if (!Number.isFinite(leg.qty)) throw new RangeError('leg qty must be a finite number');
    if (leg.kind !== 'index' && (!(leg.strike > 0) || !Number.isFinite(leg.strike))) {
      throw new RangeError('option leg strike must be a positive number');
    }
  }
}

function validateSpot(spotAtExpiry) {
  if (!(spotAtExpiry >= 0) || !Number.isFinite(spotAtExpiry)) {
    throw new RangeError('spotAtExpiry must be a number >= 0');
  }
}

/**
 * Value at expiry of a set of legs, ignoring premiums.
 * @param {object[]} legs  Leg[]; call/put legs need a strike; qty signed (+ long, − short)
 * @param {number} spotAtExpiry  index level at expiry, >= 0
 * @returns {number} index points: Σ qty × (max(S − K, 0) for a call, max(K − S, 0) for a put, S for the index)
 * @throws {RangeError} on an unknown kind, a missing or non-positive strike, a non-finite qty or a bad spot
 */
export function payoffAt(legs, spotAtExpiry) {
  validateLegs(legs);
  validateSpot(spotAtExpiry);
  return legs.reduce((sum, leg) => {
    const unitPayoff = leg.kind === 'index' ? spotAtExpiry : intrinsic(leg.kind, spotAtExpiry, leg.strike);
    return sum + leg.qty * unitPayoff;
  }, 0);
}

/**
 * Profit at expiry including premiums: payoffAt − Σ qty × premium (a long leg pays its premium, a short leg
 * receives it; for an index leg the premium is the price paid for it).
 * @param {object[]} legs  Leg[]; every leg needs a finite premium (points per unit)
 * @param {number} spotAtExpiry  index level at expiry, >= 0
 * @returns {number} index points
 * @throws {RangeError} as payoffAt, or if a leg has no finite premium
 */
export function profitAt(legs, spotAtExpiry) {
  const payoff = payoffAt(legs, spotAtExpiry);
  if (!legs.every((leg) => Number.isFinite(leg.premium))) throw new RangeError('every leg needs a finite premium');
  return payoff - legs.reduce((sum, leg) => sum + leg.qty * leg.premium, 0);
}

/**
 * Implied vol with a put skew: lower strikes get higher vol; above the spot the smile flattens, at most 4 vol
 * points below ATM.
 * @param {{ atmVol: number, skew: number, spot: number, strike: number }} input  atmVol decimal (> 0.04, so the
 *   result stays positive); skew: vol per unit of log-moneyness, realistic 0.3–0.8 (= vol points per 1% moneyness);
 *   spot and strike in index points
 * @returns {number} decimal vol = max(atmVol − 0.04, atmVol − skew · ln(strike / spot))
 * @throws {RangeError} if spot or strike <= 0, atmVol <= 0.04, or skew is not finite
 */
export function skewVol({ atmVol, skew, spot, strike }) {
  if (!(spot > 0) || !(strike > 0) || !Number.isFinite(spot) || !Number.isFinite(strike)) {
    throw new RangeError('spot and strike must be positive numbers');
  }
  if (!(atmVol > MAX_CALL_SIDE_DROP) || !Number.isFinite(atmVol)) throw new RangeError('atmVol must be above 0.04');
  if (!Number.isFinite(skew)) throw new RangeError('skew must be a finite number');
  return Math.max(atmVol - MAX_CALL_SIDE_DROP, atmVol - skew * Math.log(strike / spot));
}
