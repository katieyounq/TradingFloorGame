/**
 * Display formatting only. These functions turn engine values into text; they never compute finance values.
 * Negative numbers use the Unicode minus sign (−) so signs read clearly.
 */

/** The true minus sign, shared by every screen that writes a negative number. */
export const MINUS = '\u2212';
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

/** Time to expiry in calendar days from years: 28 / 365 -> "28 days" (display conversion only). */
export function formatDays(years) {
  const days = Math.round(years * 365);
  return `${days} day${days === 1 ? '' : 's'}`;
}

/** Whole percent: 0.625 -> "63%". */
export function formatPercent(share) {
  return `${Math.round(share * 100)}%`;
}

/** Signed number with a fixed number of decimals and the Unicode minus: (-8.24, 1) -> "−8.2", (0, 1) -> "0.0". */
export function formatSigned(value, decimals) {
  const text = Math.abs(value).toFixed(decimals);
  if (Number(text) === 0) return text;
  return `${sign(value)}${text}`;
}

/** Option price in index points, 2 dp, no sign or unit: 104.8 -> "104.80". */
export function formatOptionPrice(points) {
  return points.toFixed(2);
}

const indexQuote = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Index level as quoted, 2 dp with thousands separators: 5279.6 -> "5,279.60". */
export function formatIndexQuote(level) {
  return indexQuote.format(level);
}

/** Axis tick: thousands separators and the Unicode minus: -400 -> "−400", 4500 -> "4,500". */
export function formatTick(value) {
  return `${value < 0 ? MINUS : ''}${indexLevel.format(Math.abs(value))}`;
}

/** Compact dollars for axis ticks: -5000 -> "−$5k", 2500 -> "$2.5k", 400 -> "$400". */
export function formatCompactDollars(dollars) {
  const abs = Math.abs(dollars);
  return `${dollars < 0 ? MINUS : ''}$${abs >= 1000 ? `${abs / 1000}k` : abs}`;
}

/** Signed whole quantity: 3 -> "+3", -2 -> "−2", 0 -> "0". */
export function formatQuantity(qty) {
  return `${qty > 0 ? '+' : ''}${qty < 0 ? MINUS : ''}${Math.abs(qty)}`;
}

/** Signed whole index units: 3 -> "+3 units", -1 -> "−1 unit", 0 -> "0 units". */
export function formatUnits(units) {
  return `${formatQuantity(units)} unit${plural(Math.abs(units))}`;
}

/** Days to expiry, 2 dp: 10.5 -> "10.50 days". */
export function formatDaysLeft(days) {
  return `${days.toFixed(2)} days`;
}

/** Vol points, 1 dp, unsigned (a vol point is 1% of volatility): 1.74 -> "1.7 vol pts". */
export function formatVolPoints(points) {
  return `${Math.abs(points).toFixed(1)} vol pts`;
}

/** A ± move in index points, 1 dp: 42.36 -> "±42.4 index points". */
export function formatMoveBand(points) {
  return `±${Math.abs(points).toFixed(1)} index points`;
}

/** Signed dollars per basis point (DV01, CS01): -11520 -> "−$11,520/bp". */
export function formatPerBp(dollars) {
  return `${formatSignedDollars(dollars)}/bp`;
}

/** Signed dollars per vol point (vega): -12000 -> "−$12,000/vol pt". */
export function formatPerVolPoint(dollars) {
  return `${formatSignedDollars(dollars)}/vol pt`;
}

/** Signed index units, 1 dp (a book's delta can be fractional): -2.34 -> "−2.3 units", 0 -> "0.0 units". */
export function formatIndexUnits(units) {
  return `${formatSigned(units, 1)} units`;
}

/** Yield given in basis points, as a percent with 2 dp (display conversion only): 472 -> "4.72%". */
export function formatYieldBp(bp) {
  return `${(bp / 100).toFixed(2)}%`;
}

/** Face in $ millions (the exam's sizes): 12 -> "$12mm", 2.5 -> "$2.5mm". */
export function formatMm(mm) {
  return `$${Number.isInteger(mm) ? mm : mm.toFixed(1)}mm`;
}

/** Signed dollars per calendar day (theta): 3812 -> "+$3,812/day". */
export function formatPerDay(dollars) {
  return `${formatSignedDollars(dollars)}/day`;
}

/** Whole score with thousands separators: 8123 -> "8,123". */
export function formatScore(score) {
  return wholeDollars.format(score);
}
