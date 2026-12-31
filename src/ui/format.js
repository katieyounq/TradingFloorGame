/**
 * Display formatting only. These functions turn engine values into text; they never compute finance values.
 * Negative numbers use the Unicode minus sign (−) so signs read clearly.
 */

const MINUS = '−';
const wholeDollars = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

const WORD_JOINER = '\u2060'; // keeps the sign on the same line as the number when text wraps

function sign(value) {
  return `${value < 0 ? MINUS : '+'}${WORD_JOINER}`;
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

/** Face or market value in dollars, as $mm: 1000000 -> "$1mm", 52345678 -> "$52.3mm" (whole mm: no decimals). */
export function formatFace(dollars) {
  const mm = dollars / 1000000;
  return Number.isInteger(mm) ? `$${mm}mm` : `$${mm.toFixed(1)}mm`;
}

/** Plural suffix: 1 -> "", anything else -> "s". */
export function plural(count) {
  return count === 1 ? '' : 's';
}

/** Signed bp with one decimal (for curve spreads): 12.34 -> "+12.3 bp", -0.04 -> "0.0 bp". */
export function formatBpTenth(bp) {
  const text = Math.abs(bp).toFixed(1);
  if (text === '0.0') return '0.0 bp';
  return `${sign(bp)}${text} bp`;
}

/** Whole bp without a sign (spreads over Treasuries): 125 -> "125 bp". */
export function formatSpread(bp) {
  return `${Math.round(bp)} bp`;
}

/** Duration in years, 2 dp: 4.5678 -> "4.57 yrs". */
export function formatYears(years) {
  return `${years.toFixed(2)} yrs`;
}

/** Tenor label: 0.25 -> "3m", 10 -> "10y". */
export function formatTenor(years) {
  return years < 1 ? `${Math.round(years * 12)}m` : `${years}y`;
}

const dateFormat = new Intl.DateTimeFormat('en-US', {
  year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC',
});

/** ISO date: "2004-06-30" -> "Jun 30, 2004". */
export function formatDate(iso) {
  return dateFormat.format(new Date(`${iso}T00:00:00Z`));
}

const indexLevel = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

/** Index level or strike, thousands separated, up to 2 dp: 4000 -> "4,000", 4012.5 -> "4,012.5". */
export function formatIndexLevel(level) {
  return indexLevel.format(level);
}

/** Signed option value in index points, 2 dp: -12.5 -> "−12.50 pts", 0 -> "0.00 pts". */
export function formatIndexPoints(points) {
  const text = Math.abs(points).toFixed(2);
  if (Number(text) === 0) return '0.00 pts';
  return `${sign(points)}${text} pts`;
}

/** Rate with one decimal: 0.025 -> "2.5%". */
export function formatPercentTenth(rate) {
  return `${(rate * 100).toFixed(1)}%`;
}

/** Unsigned option premium in index points, 2 dp: 52.3 -> "52.30 pts". */
export function formatPremium(points) {
  return `${Math.abs(points).toFixed(2)} pts`;
}
