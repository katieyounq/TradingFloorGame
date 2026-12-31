/**
 * The fictional equity index "TFX 500" and its simulated price paths.
 * Paths are geometric Brownian motion (lognormal), the process Black-Scholes assumes.
 */

/** name shown in the UI; multiplier = $ per index point per option or index unit. */
export const INDEX = Object.freeze({ name: 'TFX 500', multiplier: 100 });

/**
 * Realism bands shared by the option levels (engine-internal), drawn as whole numbers:
 * spot ~5,000 in index points, rate 2–5% and dividend yield 1–2% in bp, put skew 0.3–0.8 in tenths.
 */
export const MARKET_BANDS = Object.freeze({
  spot: Object.freeze([4800, 5200]),
  rateBp: Object.freeze([200, 500]),
  divYieldBp: Object.freeze([100, 200]),
  skewTenths: Object.freeze([3, 8]),
});

/**
 * An index level or strike written with thousands separators, independent of locale (engine-worded labels).
 * @param {number} level  whole index points
 * @returns {string} e.g. 4400 -> "4,400"
 */
export function formatLevel(level) {
  return String(level).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * A lognormal (GBM) index path: S(t+dt) = S(t) · exp((drift − ½σ²)·dt + σ·√dt·Z), Z standard normal.
 * Realism: index vol 12–35%; the caller chooses it.
 * @param {{ normal(): number }} rng  from createRng
 * @param {{ spot: number, vol: number, years: number, steps: number, drift?: number }} params
 *   spot: starting level in index points (> 0); vol: realised vol, decimal per year (>= 0); years: path length (> 0);
 *   steps: number of equal time steps (positive integer); drift: decimal per year, default 0
 * @returns {number[]} steps + 1 index levels, starting with spot; all positive
 * @throws {RangeError} on spot <= 0, vol < 0, years <= 0, a non-integer or non-positive steps, or non-finite inputs
 */
export function gbmPath(rng, { spot, vol, years, steps, drift = 0 }) {
  if (!(spot > 0) || !Number.isFinite(spot)) throw new RangeError('gbmPath: spot must be a positive number');
  if (!(vol >= 0) || !Number.isFinite(vol)) throw new RangeError('gbmPath: vol must be >= 0');
  if (!(years > 0) || !Number.isFinite(years)) throw new RangeError('gbmPath: years must be > 0');
  if (!Number.isInteger(steps) || steps < 1) throw new RangeError('gbmPath: steps must be a positive integer');
  if (!Number.isFinite(drift)) throw new RangeError('gbmPath: drift must be a finite number');
  const dt = years / steps;
  const meanStep = (drift - (vol * vol) / 2) * dt;
  const volStep = vol * Math.sqrt(dt);
  const path = [spot];
  for (let i = 0; i < steps; i += 1) {
    path.push(path[i] * Math.exp(meanStep + volStep * rng.normal()));
  }
  return path;
}
