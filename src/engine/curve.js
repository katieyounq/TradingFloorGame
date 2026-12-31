/**
 * Treasury yield curve tools and DV01-neutral 2s10s curve trades. Pure functions, no DOM.
 * Curve = { date?: 'YYYY-MM-DD', yields: { 0.25, 2, 5, 10, 30 } } with yields as decimals (bond-equivalent).
 */
import { dv01 } from './bonds.js';
import { BP_PER_UNIT } from './units.js';

export const TENORS = Object.freeze([0.25, 2, 5, 10, 30]);

const DIRECTIONS = ['steepener', 'flattener'];

/** Rounds to 0.1 bp, which removes floating-point noise from differences of whole-bp yields. */
function roundTenthBp(bp) {
  return Math.round(bp * 10) / 10;
}

/**
 * Yield at any maturity: linear interpolation between tenors, flat beyond the first and last tenor.
 * @param {object} curve  Curve
 * @param {number} years  maturity in years, >= 0
 * @returns {number} decimal yield
 * @throws {RangeError} if years is negative or non-finite
 * Example: 2y 4%, 5y 4.6% -> 3y = 4.2%.
 */
export function curveYield(curve, years) {
  if (!Number.isFinite(years) || years < 0) throw new RangeError('curveYield: years must be >= 0');
  const first = TENORS[0];
  const last = TENORS[TENORS.length - 1];
  if (years <= first) return curve.yields[first];
  if (years >= last) return curve.yields[last];
  const upper = TENORS.findIndex((tenor) => tenor >= years);
  const t0 = TENORS[upper - 1];
  const t1 = TENORS[upper];
  const weight = (years - t0) / (t1 - t0);
  return curve.yields[t0] + weight * (curve.yields[t1] - curve.yields[t0]);
}

/**
 * 2s10s spread: 10y yield minus 2y yield.
 * @param {object} curve  Curve
 * @returns {number} bp, rounded to 0.1 bp (positive = upward-sloping, negative = inverted)
 */
export function spread2s10s(curve) {
  return roundTenthBp((curve.yields[10] - curve.yields[2]) * BP_PER_UNIT);
}

/**
 * Face amounts of a DV01-neutral 2s10s trade: par 2y and 10y Treasuries at the curve's yields, each leg sized so
 * its DV01 equals dv01Dollars.
 * @param {object} curve        Curve (2y and 10y yields >= 1 bp)
 * @param {number} dv01Dollars  target DV01 of each leg, $ per bp, > 0
 * @returns {{ face2: number, face10: number }} face in dollars (face = dv01Dollars / DV01 per 100 × 100)
 * @throws {RangeError} if dv01Dollars <= 0 or non-finite
 * Example: 4% curve, $10,000 per bp -> 2y ≈ $52.5mm, 10y ≈ $12.2mm (DV01 0.0190 and 0.0818 per 100).
 */
export function curveTradeLegs(curve, dv01Dollars) {
  if (!Number.isFinite(dv01Dollars) || dv01Dollars <= 0) {
    throw new RangeError('curveTradeLegs: dv01Dollars must be > 0');
  }
  const faceFor = (years) => {
    const yieldRate = curve.yields[years];
    return (dv01Dollars / dv01({ couponRate: yieldRate, yieldRate, years })) * 100;
  };
  return { face2: faceFor(2), face10: faceFor(10) };
}

/**
 * P&L of a DV01-neutral 2s10s trade between two curves. Steepener = long 2y, short 10y; flattener = the opposite.
 * Uses the DV01 approximation: pnl = ±dv01Dollars × change in the 2s10s spread. Carry and roll-down ignored.
 * @param {object} trade
 * @param {'steepener'|'flattener'} trade.direction
 * @param {object} trade.curveNow, trade.curveNext  Curves on the trade date and the next date
 * @param {number} trade.dv01Dollars  DV01 of each leg, $ per bp, > 0
 * @returns {{ pnl: number, change2yBp: number, change10yBp: number, spreadChangeBp: number }}
 *   pnl in dollars; changes in bp (rounded to 0.1 bp), next minus now
 * @throws {RangeError} on an unknown direction or dv01Dollars <= 0
 * Example: steepener, $10,000 per bp, spread 26 -> 75 bp: pnl = +$490,000.
 */
export function curveTradePnl({ direction, curveNow, curveNext, dv01Dollars }) {
  if (!DIRECTIONS.includes(direction)) throw new RangeError('curveTradePnl: direction must be steepener or flattener');
  if (!Number.isFinite(dv01Dollars) || dv01Dollars <= 0) throw new RangeError('curveTradePnl: dv01Dollars must be > 0');
  const change2yBp = roundTenthBp((curveNext.yields[2] - curveNow.yields[2]) * BP_PER_UNIT);
  const change10yBp = roundTenthBp((curveNext.yields[10] - curveNow.yields[10]) * BP_PER_UNIT);
  const spreadChangeBp = roundTenthBp(spread2s10s(curveNext) - spread2s10s(curveNow));
  const sign = direction === 'steepener' ? 1 : -1;
  return { pnl: sign * dv01Dollars * spreadChangeBp, change2yBp, change10yBp, spreadChangeBp };
}
