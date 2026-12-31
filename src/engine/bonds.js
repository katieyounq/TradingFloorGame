/**
 * Bond pricing. Pure functions, no DOM.
 * Conventions: prices per 100 face; yields are annual decimals compounded at the coupon frequency
 * (bond-equivalent yield for semi-annual coupons); time in years.
 */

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
