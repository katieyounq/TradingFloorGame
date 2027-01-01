/**
 * Glossary terms named in the final exam's engine-written text (headlines, outcomes, choices, grade reasons and
 * quiz questions, choices and explanations). The exam shows a labelled "?" row for the ids found, so terms inside
 * answer buttons and engine sentences are still explained. Pure: no DOM, so a node test can run it.
 */

/** [pattern, glossary id, ignore?], in display order; `ignore` matches text removed before testing `pattern`. */
const TEXT_TERMS = [
  [/\bCPI\b|\bm\/m\b/, 'cpi'],
  [/payrolls|jobs report/i, 'payrolls'],
  [/\bFOMC\b/, 'fomc'],
  [/\bFed\b/, 'fed'],
  [/consensus/i, 'consensus'],
  [/hawkish|dovish/i, 'hawkish-dovish'],
  [/front end|long end/i, 'front-end'],
  [/off-the-run/i, 'off-the-run'],
  [/\bmid\b/i, 'mid'],
  [/1\/32/, 'thirty-seconds'],
  [/bid\/ask/i, 'bid-ask'],
  [/client/i, 'client-edge'],
  [/\bbp\b/, 'basis-point'],
  // A bid/ask spread or half-spread is not a credit spread: those phrases are removed before this test.
  [/\bspreads?\b/i, 'credit-spread', /bid\/ask spreads?|half-spreads?/gi],
  [/\bBB[B+−-]?(?![A-Za-z])|\brating/i, 'rating'],
  [/downgrade|notch/i, 'downgrade'],
  [/fallen angel/i, 'fallen-angel'],
  [/investment grade|high yield|\bIG\b|\bHY\b/, 'investment-grade'],
  [/\bCDX\b/, 'cdx'],
  [/single-name/i, 'single-name-limit'],
  [/flight to quality|risk-o(?:ff|n)\b|sell-off/i, 'flight-to-quality'],
  [/short squeeze/i, 'short-squeeze'],
  [/\bTFX\b/, 'index'],
  [/\bcalls?\b/i, 'call'],
  [/\bATM\b|at the money/i, 'moneyness'],
  [/\bvol\b/i, 'implied-vol'],
  [/vol points?/i, 'vol-point'],
  [/\bduration\b/i, 'duration'],
  [/\bcoupon\b/i, 'coupon'],
  [/\bDV01\b/, 'dv01'],
  [/DV01-matched/, 'dv01-neutral'],
  [/curve-flat/, 'curve-flat'],
  [/\bCS01\b/, 'cs01'],
  [/\bGreeks?\b/, 'greeks'],
  [/\bdelta\b/i, 'delta'],
  [/\bgamma\b/i, 'gamma'],
  [/\bvega\b/i, 'vega'],
  [/\btheta\b|time decay/i, 'theta'],
  [/break-even move/i, 'break-even-move'],
  [/higher-order|residual/i, 'residual'],
  [/index units?/i, 'index-unit'],
  [/re-hedge|delta-hedg|delta hedg|hedge them|index hedge/i, 'delta-hedging'],
  [/worst case|stress/i, 'stress-loss'],
  [/headroom/i, 'headroom'],
  [/\bstop\b|stopped out/i, 'stop-loss'],
  [/over its .*limit|limit breach|breach/i, 'limit-breach'],
  [/flatten everything|book (?:was|is) flattened|flatten(?:s|ed)? (?:your|the) book/i, 'flatten'],
];

/** Glossary ids named in `text`, each once, in display order ([] for empty text). */
export function termsIn(text) {
  const source = typeof text === 'string' ? text : '';
  return TEXT_TERMS
    .filter(([pattern, , ignore]) => pattern.test(ignore ? source.replace(ignore, ' ') : source))
    .map(([, id]) => id);
}
