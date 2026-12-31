/**
 * Display formatting only. These functions turn engine values into text; they never compute finance values.
 * Negative numbers use the Unicode minus sign (−) so signs read clearly.
 */

const MINUS = '−';
const wholeDollars = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

function sign(value) {
  return value < 0 ? MINUS : '+';
}

/** Yield, 2 dp: 0.0425 -> "4.25%". */
export function formatYield(rate) {
  return `${(rate * 100).toFixed(2)}%`;
}

/** Coupon, 3 dp (quoted in 1/8% steps): 0.0425 -> "4.250%". */
export function formatCoupon(rate) {
  return `${(rate * 100).toFixed(3)}%`;
}

/** Signed bp move: 12 -> "+12 bp", -3 -> "−3 bp". */
export function formatBp(moveBp) {
  return `${sign(moveBp)}${Math.abs(moveBp)} bp`;
}

/** Price per 100 face, 3 dp: 98.12345 -> "98.123". */
export function formatPrice(price) {
  return price.toFixed(3);
}

/** Signed price change in points: -0.6667 -> "−0.667 pts". */
export function formatPoints(points) {
  return `${sign(points)}${Math.abs(points).toFixed(3)} pts`;
}

/** Signed whole dollars: -6670.4 -> "−$6,670". */
export function formatSignedDollars(dollars) {
  return `${sign(dollars)}$${wholeDollars.format(Math.abs(dollars))}`;
}

/** Unsigned whole dollars: 556.2 -> "$556". */
export function formatDollars(dollars) {
  return `$${wholeDollars.format(dollars)}`;
}

/** Face amount: 1000000 -> "$1mm"; other amounts as whole dollars. */
export function formatFace(face) {
  return face % 1000000 === 0 ? `$${face / 1000000}mm` : formatDollars(face);
}

/** Plural suffix: 1 -> "", anything else -> "s". */
export function plural(count) {
  return count === 1 ? '' : 's';
}
