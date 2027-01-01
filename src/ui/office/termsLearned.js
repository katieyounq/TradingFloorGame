/**
 * Which glossary terms each level teaches, and which of them the player has met so far. A term is learned once
 * a level whose screens explain it has been played (progress.best has that level), and the exam's terms once a
 * trading day has been played. Nothing is stored for this: it is read from saved progress every time.
 */
import { OFFICE } from '../../contracts.js';
import { LEVELS } from '../../levels/catalog.js';
import { CAST } from './cast.js';
import { floorLine } from './story.js';

const EXAM = 9;
const EXAM_NAME = 'The Trading Day';

/**
 * The glossary ids each level's screens pass to the "?" help (its lesson card, rounds, explanations and results),
 * by level number; 9 is the exam, including every term its engine-written text can name (examTerms.js) and the
 * book dashboard's. Keep in step with the levels: a term a level starts to explain belongs in its list.
 */
export const LEVEL_TERMS = Object.freeze({
  1: ['treasury', 'price-per-100', 'face', 'point', 'thirty-seconds', 'basis-point', 'dv01', 'pnl', 'yield',
    'price-yield', 'bond', 'coupon', 'maturity', 'mm', 'long-short'],
  2: ['coupon', 'face', 'current-yield', 'ytm', 'par', 'discount-premium', 'corporate-bond', 'credit-spread',
    'default', 'basis-point', 'yield-curve', 'rating', 'break-even-default-rate', 'loss-given-default',
    'price-per-100'],
  3: ['duration', 'modified-duration', 'dv01', 'basis-point', 'convexity', 'carry', 'cash-bill',
    'parallel-shift', 'bear-bull-steepener', 'dv01-by-bucket', 'yield-curve', 'inverted-curve', 'yield-target',
    'risk-limit', 'loss-limit', 'stress-scenario', 'ytm', 'duration-estimate'],
  4: ['yield-curve', 'two-s-ten-s', 'inverted-curve', 'steepener', 'long-short', 'flattener', 'dv01-neutral',
    'carry', 'roll-down', 'fed', 'pnl', 'dv01'],
  5: ['option', 'call', 'put', 'strike', 'index', 'european-option', 'expiry', 'payoff', 'long-short',
    'premium', 'profit', 'breakeven', 'index-point', 'contract-multiplier', 'bull-call-spread', 'straddle',
    'bear-put-spread', 'strangle'],
  6: ['black-scholes', 'european-option', 'strike', 'volatility', 'call', 'put', 'expiry', 'market-making',
    'bid-ask', 'informed-flow', 'adverse-selection', 'model-true-vol', 'uncertainty', 'standard-deviation',
    'index-point', 'vol-point', 'half-spread', 'contract-multiplier', 'pnl', 'moneyness', 'index',
    'rate-dividend', 'skew', 'edge', 'mid', 'tick'],
  7: ['delta', 'gamma', 'vega', 'greeks', 'index-unit', 'index-point', 'moneyness', 'vol-point', 'implied-vol',
    'theta', 'target-band'],
  8: ['long-short', 'delta-hedging', 'index-unit', 'delta', 'gamma', 'theta', 'break-even-move',
    'gamma-vs-theta', 'moneyness', 'bid-ask', 'trading-cost', 'risk-limit', 'benchmark', 'realised-vol',
    'implied-vol', 'cost-budget', 'index', 'call', 'put', 'expiry', 'index-point', 'pnl', 'pnl-attribution'],
  9: ['basis-point', 'credit-spread', 'cdx', 'moneyness', 'vol-point', 'treasury', 'yield-curve', 'index',
    'implied-vol', 'corporate-bond', 'index-unit', 'book', 'risk-report', 'decision-grade', 'scheduled-event',
    'limit-breach', 'trading-cost', 'client-edge', 'stress-loss', 'headroom', 'delta', 'gamma', 'theta',
    'vega', 'pnl', 'bid-ask', 'risk-limit', 'dv01', 'cs01', 'single-name-limit', 'investment-grade',
    'stop-loss', 'flatten', 'cpi', 'payrolls', 'fomc', 'fed', 'consensus', 'hawkish-dovish', 'front-end',
    'off-the-run', 'mid', 'thirty-seconds', 'rating', 'downgrade', 'fallen-angel', 'flight-to-quality',
    'short-squeeze', 'call', 'duration', 'coupon', 'dv01-neutral', 'curve-flat', 'greeks', 'break-even-move',
    'residual', 'delta-hedging'],
});

/**
 * How many terms can be learned: the distinct glossary ids across LEVEL_TERMS (the levels and the exam). A
 * glossary entry that no level or the exam teaches (it is still readable in the glossary) is not counted, so a
 * player who has played everything reaches the total.
 */
export const TERMS_TOTAL = new Set(Object.values(LEVEL_TERMS).flat()).size;

/** Where a level is played: its floor and the person who gives it. */
function sourceOf(level) {
  for (const floor of OFFICE.floors) {
    const thing = floor.things.find((candidate) => (level === EXAM ? candidate.role === 'head'
      : candidate.role === 'mentor' && candidate.level === level));
    if (thing) return { floor, who: CAST[thing.id].name };
  }
  throw new RangeError(`termsLearned: nobody gives level ${level}`);
}

/**
 * The levels played so far, in story order, each with the terms it was the first to teach.
 * @param {{ best: object }} progress saved progress
 * @returns {Array<{ level: number, heading: string, learnedOn: string, ids: string[] }>} heading: "2 · Bond
 *   desk: Level 1 · Price Check"; learnedOn: "Level 1 · Price Check, with Priya"; ids in the order the level
 *   introduces them. Levels that taught nothing new are left out.
 */
export function learnedByLevel(progress) {
  const seen = new Set();
  const groups = [];
  for (const level of Object.keys(LEVEL_TERMS).map(Number)) {
    if (progress.best[level] === undefined) continue;
    const ids = LEVEL_TERMS[level].filter((id) => !seen.has(id));
    ids.forEach((id) => seen.add(id));
    if (ids.length === 0) continue;
    const { floor, who } = sourceOf(level);
    const name = level === EXAM ? EXAM_NAME
      : `Level ${level} · ${LEVELS.find((entry) => entry.number === level).name}`;
    groups.push({ level, heading: `${floorLine(floor)}: ${name}`, learnedOn: `${name}, with ${who}`, ids });
  }
  return groups;
}
