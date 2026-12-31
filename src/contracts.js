/**
 * Shared API for the game engine and interface.
 *
 * The UI imports engine and game functions ONLY from this file.
 *
 * Units used everywhere:
 *   - rates and yields: decimals (0.05 = 5%)
 *   - prices: per 100 face value
 *   - time: years
 *   - basis point (bp): 0.0001
 *
 * ---------------------------------------------------------------------------------------------------------------
 * Foundation
 * ---------------------------------------------------------------------------------------------------------------
 * src/sim/random.js
 *   createRng(seed: integer) -> { next(): number in [0, 1), normal(): standard normal number }
 *     Deterministic: the same seed always produces the same sequence. Used by every simulation so rounds and tests
 *     are repeatable. (Engine-internal: the UI does not need it yet.)
 *
 * ---------------------------------------------------------------------------------------------------------------
 * Level 1 "Price Check"
 * ---------------------------------------------------------------------------------------------------------------
 * src/engine/bonds.js
 *   bondPrice({ couponRate, yieldRate, years, frequency = 2 }) -> number
 *     Price per 100 face of a fixed-coupon bond on a coupon date (a whole number of coupon periods remaining, so no
 *     accrued interest: clean price = full price). frequency: 1 (annual) or 2 (semi-annual).
 *     yieldRate is an annual rate compounded `frequency` times a year (bond-equivalent yield for frequency 2).
 *     Throws RangeError if years * frequency is not a whole number (tolerance 1e-9), frequency is not 1 or 2,
 *     years <= 0, couponRate < 0 or yieldRate < 0.
 *     Examples: (0.05, 0.05, 10, 2) -> 100;  (0.05, 0.06, 10, 2) -> 92.5613;  (0.05, 0.06, 10, 1) -> 92.6399.
 *
 * src/game/priceCheck.js
 *   PRICE_CHECK: { questions: 10, passMark: 8, secondsPerQuestion: 8, face: 1000000, sizingQuestions: 3 }
 *   createPriceCheckRound(seed: integer) -> Question[]   (length PRICE_CHECK.questions)
 *     Every round contains each maturity (2, 5, 10, 30 years) at least twice, in shuffled order.
 *     Question = {
 *       bond: { couponRate, years, frequency },   // Treasury: frequency 2; years in {2, 5, 10, 30};
 *                                                 // couponRate in 1/8% steps (0.00125)
 *       face,                        // 1,000,000 (the player is long $1mm)
 *       oldYield, newYield,          // decimals, both within 0.005–0.06
 *       moveBp,                      // signed whole bp, newYield - oldYield; |moveBp| 1–30, mostly 1–15, never 0
 *       oldPrice, newPrice,          // from bondPrice
 *       answer: 'up' | 'down'        // direction of the PRICE move
 *     }
 *   checkAnswer(question: Question, choice: 'up' | 'down' | null)
 *     -> { correct: boolean, priceChange: number, pnl: number, dollarsPerBp: number }
 *     choice null = timed out (counts as wrong). priceChange = newPrice - oldPrice (points per 100 face);
 *     pnl = priceChange * face / 100 in dollars (e.g. +0.08 points on $1mm -> +$800);
 *     dollarsPerBp = |pnl| / |moveBp| (positive; how much the $1mm position moves per bp at this maturity).
 *   roundResult(results: Array<{ correct: boolean }>) -> { correct: number, total: number, passed: boolean }
 *
 * src/game/progress.js
 *   loadProgress(storage: Storage-like | null) -> { unlocked: number[], best: { [level: number]: number } }
 *     best scores are integers 0–9999 (each level defines its own score; Level 1 = number correct).
 *     Reads key 'tradingFloor.progress'. Treats stored data as untrusted: invalid, missing or unreadable storage ->
 *     default { unlocked: [1], best: {} }. Never throws.
 *   saveProgress(storage: Storage-like | null, progress) -> boolean   (false if storage is unavailable; never throws)
 *   recordResult(progress, level: number, { correct: number, passed: boolean }) -> new progress object
 *     best[level] = max(previous best, correct); if passed and level < 8, level + 1 is added to unlocked.
 *     Does not mutate its input.
 *   isDeskUnlocked(progress, deskId: 'bonds' | 'options') -> boolean
 *     'bonds' is always unlocked; 'options' unlocks once level 5 is in progress.unlocked (i.e. level 4 passed).
 *
 * ---------------------------------------------------------------------------------------------------------------
 * Bond desk (Levels 2–4)
 * ---------------------------------------------------------------------------------------------------------------
 * Bond shorthand: Bond = { couponRate, years, frequency = 2 }; all functions below use the same units.
 *
 * src/engine/bonds.js (additions)
 *   bondYield({ price, couponRate, years, frequency = 2 }) -> yieldRate
 *     Inverse of bondPrice (bond-equivalent yield). Solver with tolerance 1e-10 on price and at most 100
 *     iterations; RangeError if price <= 0 or no solution with yield in [0, 1].
 *   currentYield({ price, couponRate }) -> couponRate * 100 / price
 *   macaulayDuration({ couponRate, yieldRate, years, frequency = 2 }) -> years
 *   modifiedDuration({ ...same }) -> years  (= Macaulay / (1 + yieldRate / frequency))
 *   convexity({ ...same }) -> years²  (so ΔP/P ≈ −Dmod·Δy + ½·C·Δy²)
 *   dv01({ ...same }) -> points per 100 face for a 1 bp FALL in yield, positive for a long bond.
 *     Central difference: (P(y − 1bp) − P(y + 1bp)) / 2.
 *     Reference (4% coupon at 4%): 2y 0.0190, 5y 0.0449, 10y 0.0818, 30y 0.1738.
 *   shockPnl({ couponRate, yieldRate, years, frequency = 2, face, shiftBp })
 *     -> { durationEst, convexityEst, fullReprice }   // dollars on `face`; shiftBp signed (+ = yields up)
 *     Reference: 30y 4% par, +150 bp, face 100 -> durationEst −26.07, fullReprice −21.92 (points = $ per 100).
 *   toThirtySeconds(price) -> string   // Treasury quote, rounded to the nearest 1/64: "99-24+" = 99 + 24.5/32;
 *     "100-00", "99-03". Negative or non-finite -> RangeError.
 *
 * src/engine/curve.js
 *   TENORS = [0.25, 2, 5, 10, 30]
 *   Curve = { date?: 'YYYY-MM-DD', yields: { 0.25, 2, 5, 10, 30 } }   // decimals
 *   curveYield(curve, years) -> yield, linear interpolation between tenors (flat beyond the ends)
 *   spread2s10s(curve) -> bp (10y − 2y), rounded to 0.1 bp
 *   curveTradeLegs(curve, dv01Dollars) -> { face2, face10 }
 *     DV01-neutral: par 2y and 10y bonds at the curve's yields, each leg sized so its DV01 = dv01Dollars per bp.
 *     Faces are not rounded (the UI formats them).
 *   curveTradePnl({ direction: 'steepener' | 'flattener', curveNow, curveNext, dv01Dollars })
 *     -> { pnl, change2yBp, change10yBp, spreadChangeBp }
 *     Steepener = long 2y, short 10y (DV01-neutral): pnl = dv01Dollars * spreadChangeBp; flattener = the opposite.
 *     Carry and roll-down ignored.
 *
 * src/sim/yields.js
 *   randomCurve(rng) -> Curve   // realistic shape inside the realism band (0.5–6%, 30y >= 1%): one base level plus
 *                               // tenor spreads (normal, flat or inverted shapes all possible); yields whole bp
 *   dailyMoveBp(rng) -> signed whole bp, never 0; ~80% |1–15|, ~20% |16–30|
 *
 * data/treasury_curves.js   (re-exported: SOURCE as CURVE_DATA_SOURCE; public US Treasury yields from FRED: DGS3MO, DGS2, DGS5, DGS10, DGS30; ES module)
 *   export const SOURCE = 'FRED, Board of Governors of the Federal Reserve System (H.15)'   // re-exported below;
 *     the UI shows it as the data credit
 *   export const EPISODES = [ { id, date, nextDate, context, curveNow: Curve, curveNext: Curve } ]
 *     10–12 curated episodes 1990–2024, each date and nextDate ~1–3 months apart; context = one factual line of
 *     macro background known on `date` (no hindsight). Mix of steepening and flattening outcomes.
 *
 * src/game/priceCheck.js (Level 1)
 *   Each round uses one randomCurve; each question's oldYield = that curve at the question's maturity.
 *   The last PRICE_CHECK.sizingQuestions (3) questions carry
 *     sizing: { ranges: [{ label, min, max }] (3 ranges of |pnl| in $, ascending), answer: index }
 *   checkSizing(question, rangeIndex | null) -> boolean   // null = no range chosen = wrong (the pick has no timer)
 *   roundResult(results) -> { correct, total, passed, bonus }   // results may include { sizingCorrect: boolean }
 *   Question also has oldPrice32 / newPrice32 (toThirtySeconds strings).
 *
 * src/game/yieldHunter.js (Level 2)
 *   YIELD_HUNTER: { questions: 10, passMark: 7, secondsPerQuestion: 20 }
 *   createYieldHunterRound(seed) -> Question[]
 *     Question = {
 *       kind: 'sameIssuer' | 'credit',
 *       curve: { 2, 5, 10 } | null,      // Treasury yields (decimals) for 'credit' questions; null for 'sameIssuer'
 *       bonds: [3 × { label, rating: 'UST' | 'AA' | 'A' | 'BBB' | 'BB' | null, years, couponRate, price, ytm,
 *                     currentYield, spreadBp | null }],
 *       answer: index of highest ytm
 *     }
 *     Questions 1–5 ('sameIssuer'): labels "Bond A/B/C", rating null, spreadBp null; same maturity (2–10y) within a
 *       question; coupons 0.5–8% in 1/8% steps (prices ~85–115); adjacent YTM gaps 5–20 bp; highest coupon is not
 *       the answer in >= 3 of 5 questions and highest current yield not the answer in >= 2; the textbook
 *       approximation (C + (100 − P)/N) / ((100 + P)/2) must rank the answer first (redraw otherwise).
 *     Questions 6–10 ('credit'): maturities 2, 5 and 10 years (one each); one curve per round: 2y 1.50–5.00%,
 *       slope (10y − 2y) −50..+150 bp with |slope| >= 25 bp (needed so the widest spread can lose), 5y = 2y + 0.6 × slope, whole bp, all within 0.5–6%; ratings distinct per question with
 *       spreads (bp, whole): UST 0 (spreadBp null), AA 30–80, A 60–130, BBB 100–220, BB 180–350;
 *       ytm = curve yield at that maturity + spread; top ytm beats second by >= 10 bp. Per round: at most one UST per
 *       question, BB in at most 2 questions, widest-spread bond NOT the answer in >= 2 questions, answer not the
 *       10-year in >= 1 question (seeded redraw until met).
 *   checkYieldHunter(question, index | null) -> { correct, best: index }
 *   yieldHunterResult(results) -> { correct, total, passed }
 *
 * src/game/rateShock.js (Level 3)
 *   RATE_SHOCK: { budgetMm: 10, scenarioCount: 4, scenariosToPass: 3 }
 *   createRateShockRound(seed) -> Round = {
 *     curve,
 *     instruments: [{ id, label, years, couponRate, price, ytm, modDuration, convexity, dv01PerMm }]
 *                  // 'cash' (3-month bill, duration ~0) plus par 2y, 5y, 10y, 30y Treasuries at the curve
 *     yieldTarget,                // portfolio yield the player must reach (decimal)
 *     lossLimit,                  // max acceptable loss per scenario, dollars (positive number)
 *     dv01Limit,                  // risk limit for the meter, $ per bp
 *     scenarios: [shiftBp × 4]    // +25, +50, −50 and one stress of +100 to +150 bp
 *   }
 *   Calibrated so all-cash misses yieldTarget and at least one allocation passes (tested over many seeds).
 *   portfolioStats(round, allocation: { [id]: mm }) -> { valid, totalMm, yield, dv01, duration, meetsYieldTarget,
 *     withinDv01Limit }   // duration = modified duration (years); the two booleans use the same rules (and
 *     tolerance) as evaluateRateShock, so the builder never disagrees with the results; null when stats are null.
 *     Amounts are $mm of market value. valid = whole-mm amounts >= 0 summing to budgetMm; yield = market-value-
 *     weighted ytm. Whole amounts that don't sum to budgetMm -> valid false WITH live stats (for the risk meter while
 *     building); negative, fractional or unknown-id entries -> valid false and null stats.
 *     Cash is a 3-month bill priced as 100 / (1 + y/2)^0.5 inside rateShock.js (bondPrice needs whole periods).
 *   evaluateRateShock(round, allocation) -> (RangeError if allocation invalid) { stats, meetsYieldTarget, scenarios: [{ shiftBp, durationEst,
 *     convexityEst, fullReprice, withinLimit }], scenariosPassed, withinDv01Limit, score, passed }
 *     withinDv01Limit = stats.dv01 <= dv01Limit (a hard risk limit, as on a desk).
 *     passed = meetsYieldTarget && withinDv01Limit && scenariosPassed >= RATE_SHOCK.scenariosToPass
 *     (withinLimit uses fullReprice).
 *     score = meetsYieldTarget && withinDv01Limit ? scenariosPassed : 0   (what Level 3 stores as its best score).
 *     Calibration must leave at least one allocation that passes under all three conditions.
 *
 * src/game/curveTrader.js (Level 4)
 *   CURVE_TRADER: { dates: 5, dv01Dollars: 10000, passMark: 3 }
 *   createCurveTraderRound(seed) -> Episode[]   // 5 distinct EPISODES in date order
 *   resolveCurveTrade(episode, direction) -> { ...curveTradePnl result, spreadNowBp, spreadNextBp, legs, correct }
 *     correct = pnl > 0
 *   curveTraderResult(results) -> { correct, total, netPnl, passed }   // passed = correct >= passMark && netPnl > 0
 *
 * src/game/progress.js: unchanged. Scores: L1 correct (bonus not stored), L2 correct, L3 evaluateRateShock().score (0–4), L4 correct.
 *   Curve Trader and the Level 1 sizing pick have no timer (judgement calls).
 *
 * Seeded redraw loops (createYieldHunterRound, createRateShockRound, randomCurve) are capped at 10,000 attempts and
 * throw an Error naming the generator (and seed where known) if a rule cannot be met. Unreachable with current
 * settings; the UI shows a friendly error screen for it.
 *
 * The UI owns the countdown display and timers; it calls checkAnswer(question, null) when time runs out.
 */

export { bondPrice, bondYield, currentYield, macaulayDuration, modifiedDuration, convexity, dv01, shockPnl, toThirtySeconds }
  from './engine/bonds.js';
export { TENORS, curveYield, spread2s10s, curveTradeLegs, curveTradePnl } from './engine/curve.js';
export { PRICE_CHECK, createPriceCheckRound, checkAnswer, checkSizing, roundResult } from './game/priceCheck.js';
export { YIELD_HUNTER, createYieldHunterRound, checkYieldHunter, yieldHunterResult } from './game/yieldHunter.js';
export { RATE_SHOCK, createRateShockRound, portfolioStats, evaluateRateShock } from './game/rateShock.js';
export { CURVE_TRADER, createCurveTraderRound, resolveCurveTrade, curveTraderResult } from './game/curveTrader.js';
export { SOURCE as CURVE_DATA_SOURCE } from '../data/treasury_curves.js';
export { loadProgress, saveProgress, recordResult, isDeskUnlocked } from './game/progress.js';
