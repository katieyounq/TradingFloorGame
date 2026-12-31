/**
 * Bond pricing. Pure functions, no DOM.
 * Conventions: prices per 100 face; yields are annual decimals compounded at the coupon frequency
 * (bond-equivalent yield for semi-annual coupons); time in years.
 */

import { BP } from './units.js';

const PERIODS_TOLERANCE = 1e-9;

/**
 * Price per 100 face of a fixed-coupon bond on a coupon date (whole periods remaining, so clean = full price).
 *
 * @param {object} bond
 * @param {number} bond.couponRate  annual coupon rate, decimal (0.05 = 5%), >= 0
 * @param {number} bond.yieldRate   annual yield, decimal, compounded `frequency` times a year, >= 0
 * @param {number} bond.years       time to maturity in years, > 0; years * frequency must be a whole number
 * @param {number} [bond.frequency] coupons per year: 1 (annual) or 2 (semi-annual, default)
 * @returns {number} price per 100 face
 * @throws {RangeError} on a non-whole number of periods (tolerance 1e-9), frequency not 1 or 2, years <= 0,
 *   a negative rate, or a non-finite input
 * Example: couponRate 0.05, yieldRate 0.06, years 10, frequency 2 -> 92.5613.
 */
export function bondPrice({ couponRate, yieldRate, years, frequency = 2 }) {
  if (frequency !== 1 && frequency !== 2) throw new RangeError('bondPrice: frequency must be 1 or 2');
  if (!Number.isFinite(years) || years <= 0) throw new RangeError('bondPrice: years must be > 0');
  if (!Number.isFinite(couponRate) || couponRate < 0) throw new RangeError('bondPrice: couponRate must be >= 0');
  if (!Number.isFinite(yieldRate) || yieldRate < 0) throw new RangeError('bondPrice: yieldRate must be >= 0');

  const exactPeriods = years * frequency;
  const periods = Math.round(exactPeriods);
  if (Math.abs(exactPeriods - periods) > PERIODS_TOLERANCE) {
    throw new RangeError('bondPrice: years * frequency must be a whole number');
  }

  const coupon = (100 * couponRate) / frequency;
  const periodYield = yieldRate / frequency;
  if (periodYield === 0) return coupon * periods + 100;

  const discount = (1 + periodYield) ** -periods;
  return (coupon * (1 - discount)) / periodYield + 100 * discount;
}

const SOLVER_TOLERANCE = 1e-10;
const SOLVER_MAX_ITERATIONS = 100;
const MAX_SOLVER_YIELD = 1;

/**
 * Yield to maturity: the inverse of bondPrice (bond-equivalent yield for frequency 2).
 * Bisection on [0, 1]: the price falls strictly as the yield rises, so it always converges; stops when the price
 * is within 1e-10 or after 100 halvings (the interval is then far below double precision).
 *
 * @param {object} bond
 * @param {number} bond.price       price per 100 face, > 0
 * @param {number} bond.couponRate  annual coupon rate, decimal
 * @param {number} bond.years       years to maturity (whole coupon periods, as in bondPrice)
 * @param {number} [bond.frequency] 1 or 2 (default 2)
 * @returns {number} annual yield, decimal, compounded `frequency` times a year
 * @throws {RangeError} if price <= 0 or non-finite, if no yield in [0, 1] gives this price, or on bondPrice's
 *   input errors
 * Example: price 92.5613..., couponRate 0.05, years 10 -> 0.06.
 */
export function bondYield({ price, couponRate, years, frequency = 2 }) {
  if (!Number.isFinite(price) || price <= 0) throw new RangeError('bondYield: price must be > 0');
  const priceAt = (yieldRate) => bondPrice({ couponRate, yieldRate, years, frequency });

  let low = 0;
  let high = MAX_SOLVER_YIELD;
  if (price > priceAt(low) + SOLVER_TOLERANCE || price < priceAt(high) - SOLVER_TOLERANCE) {
    throw new RangeError('bondYield: no yield in [0, 1] gives this price');
  }

  let mid = (low + high) / 2;
  for (let i = 0; i < SOLVER_MAX_ITERATIONS; i += 1) {
    mid = (low + high) / 2;
    const error = priceAt(mid) - price;
    if (Math.abs(error) <= SOLVER_TOLERANCE) return mid;
    if (error > 0) low = mid;
    else high = mid;
  }
  return mid;
}

/**
 * Current yield: annual coupon divided by price.
 * @param {object} bond
 * @param {number} bond.price       price per 100 face, > 0
 * @param {number} bond.couponRate  annual coupon rate, decimal, >= 0
 * @returns {number} decimal (couponRate * 100 / price)
 * @throws {RangeError} if price <= 0 or couponRate < 0 (or either is non-finite)
 * Example: 5% coupon at 92.5613 -> 0.054018.
 */
export function currentYield({ price, couponRate }) {
  if (!Number.isFinite(price) || price <= 0) throw new RangeError('currentYield: price must be > 0');
  if (!Number.isFinite(couponRate) || couponRate < 0) throw new RangeError('currentYield: couponRate must be >= 0');
  return (couponRate * 100) / price;
}

/**
 * Present values of each cash flow, with its period number k (1..n). Inputs are validated by bondPrice first.
 * @returns {{ price: number, flows: Array<{ k: number, pv: number }>, periodYield: number }}
 */
function discountedFlows({ couponRate, yieldRate, years, frequency }) {
  const price = bondPrice({ couponRate, yieldRate, years, frequency });
  const periods = Math.round(years * frequency);
  const coupon = (100 * couponRate) / frequency;
  const periodYield = yieldRate / frequency;
  const flows = [];
  for (let k = 1; k <= periods; k += 1) {
    const cashFlow = k === periods ? coupon + 100 : coupon;
    flows.push({ k, pv: cashFlow * (1 + periodYield) ** -k });
  }
  return { price, flows, periodYield };
}

/**
 * Macaulay duration: the present-value-weighted average time to each cash flow.
 * @param {object} bond  { couponRate, yieldRate, years, frequency = 2 }, same units and checks as bondPrice
 * @returns {number} years
 * Example: zero-coupon 5y -> 5; 4% 2y at 4% -> 1.9420.
 */
export function macaulayDuration({ couponRate, yieldRate, years, frequency = 2 }) {
  const { price, flows } = discountedFlows({ couponRate, yieldRate, years, frequency });
  return flows.reduce((sum, { k, pv }) => sum + (k / frequency) * pv, 0) / price;
}

/**
 * Modified duration = Macaulay / (1 + yieldRate / frequency): ΔP/P ≈ −Dmod·Δy.
 * @param {object} bond  { couponRate, yieldRate, years, frequency = 2 }, same units and checks as bondPrice
 * @returns {number} years
 */
export function modifiedDuration({ couponRate, yieldRate, years, frequency = 2 }) {
  return macaulayDuration({ couponRate, yieldRate, years, frequency }) / (1 + yieldRate / frequency);
}

/**
 * Convexity, so that ΔP/P ≈ −Dmod·Δy + ½·C·Δy².
 * C = Σ PV_k · k(k+1) / (f² · (1 + y/f)²) / P, the second derivative of price with respect to the annual yield,
 * divided by price.
 * @param {object} bond  { couponRate, yieldRate, years, frequency = 2 }, same units and checks as bondPrice
 * @returns {number} years²
 * Example: zero-coupon 5y at 4% semi-annual -> 10 · 11 / (4 · 1.02²) = 26.4321.
 */
export function convexity({ couponRate, yieldRate, years, frequency = 2 }) {
  const { price, flows, periodYield } = discountedFlows({ couponRate, yieldRate, years, frequency });
  const weighted = flows.reduce((sum, { k, pv }) => sum + pv * k * (k + 1), 0);
  return weighted / (frequency ** 2 * (1 + periodYield) ** 2 * price);
}

/**
 * DV01: price change for a 1 bp FALL in yield, by central difference (P(y − 1bp) − P(y + 1bp)) / 2.
 * Positive for a long bond. Multiply by 10,000 for $ per $1mm face.
 * @param {object} bond  { couponRate, yieldRate, years, frequency = 2 }, same units and checks as bondPrice;
 *   yieldRate must be >= 1 bp (bondPrice rejects the negative yield otherwise)
 * @returns {number} points per 100 face per bp
 * Reference (4% coupon at 4%): 2y 0.0190, 5y 0.0449, 10y 0.0818, 30y 0.1738.
 */
export function dv01({ couponRate, yieldRate, years, frequency = 2 }) {
  const down = bondPrice({ couponRate, yieldRate: yieldRate - BP, years, frequency });
  const up = bondPrice({ couponRate, yieldRate: yieldRate + BP, years, frequency });
  return (down - up) / 2;
}

/**
 * P&L of a long position after a parallel yield shift, three ways.
 * @param {object} position
 * @param {number} position.couponRate, position.yieldRate, position.years, [position.frequency]  as bondPrice
 * @param {number} position.face     face amount in dollars, > 0
 * @param {number} position.shiftBp  signed yield change in bp (+ = yields up); yieldRate + shift must be >= 0
 * @returns {{ durationEst: number, convexityEst: number, fullReprice: number }} dollars on `face`:
 *   durationEst = −Dmod·Δy·P, convexityEst = (−Dmod·Δy + ½·C·Δy²)·P, fullReprice = P(y + Δy) − P(y),
 *   each × face / 100
 * @throws {RangeError} if face <= 0 or shiftBp is non-finite, or on bondPrice's input errors
 * Reference: 30y 4% par, +150 bp, face 100 -> durationEst −26.07, fullReprice −21.92.
 */
export function shockPnl({ couponRate, yieldRate, years, frequency = 2, face, shiftBp }) {
  if (!Number.isFinite(face) || face <= 0) throw new RangeError('shockPnl: face must be > 0');
  if (!Number.isFinite(shiftBp)) throw new RangeError('shockPnl: shiftBp must be a finite number');
  const bond = { couponRate, yieldRate, years, frequency };
  const shift = shiftBp * BP;
  const price = bondPrice(bond);
  const durationTerm = -modifiedDuration(bond) * shift;
  const convexityTerm = 0.5 * convexity(bond) * shift ** 2;
  const scale = face / 100;
  return {
    durationEst: durationTerm * price * scale,
    convexityEst: (durationTerm + convexityTerm) * price * scale,
    fullReprice: (bondPrice({ ...bond, yieldRate: yieldRate + shift }) - price) * scale,
  };
}

/**
 * Treasury price quote in 32nds, rounded to the nearest 1/64 ("+" marks the extra half 32nd).
 * @param {number} price  per 100 face, >= 0
 * @returns {string} e.g. 99.765625 -> "99-24+", 100 -> "100-00", 99.09375 -> "99-03"
 * @throws {RangeError} if price is negative or non-finite
 */
export function toThirtySeconds(price) {
  if (!Number.isFinite(price) || price < 0) throw new RangeError('toThirtySeconds: price must be finite and >= 0');
  const sixtyFourths = Math.round(price * 64);
  const handle = Math.floor(sixtyFourths / 64);
  const remainder = sixtyFourths - handle * 64;
  const thirtySeconds = Math.floor(remainder / 2);
  return `${handle}-${String(thirtySeconds).padStart(2, '0')}${remainder % 2 === 1 ? '+' : ''}`;
}
