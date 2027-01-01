/**
 * Shared API for the game engine and interface.
 *
 * The UI imports engine and game functions ONLY from this file. Engine functions documented here but not
 * re-exported at the bottom (e.g. bondPrice, dv01, bsPrice, bsGreeks) are engine-internal: game modules and
 * tests import them directly; the UI never needs them.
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
 *   isDeskUnlocked(progress, deskId: 'bonds' | 'options' | 'exam') -> boolean
 *     'bonds' is always unlocked; 'options' unlocks once level 5 is in progress.unlocked (i.e. level 4 passed);
 *     'exam' unlocks once best[8] >= 1 (Hedge or Die passed).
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
 * data/treasury_curves.js   (re-exported: SOURCE as CURVE_DATA_SOURCE; public US Treasury yields from FRED: DGS3MO,
 *     DGS2, DGS5, DGS10, DGS30; ES module)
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
 *   YIELD_HUNTER: { questions: 10, passMark: 7, secondsPerQuestion: 20, lossGivenDefault: 0.6 }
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
 *       slope (10y − 2y) −50..+150 bp with |slope| >= 25 bp (needed so the widest spread can lose), 5y = 2y + 0.6 ×
 *         slope, whole bp, all within 0.5–6%; ratings distinct per question with
 *       spreads (bp, whole): UST 0 (spreadBp null), AA 30–80, A 60–130, BBB 100–220, BB 180–350;
 *       ytm = curve yield at that maturity + spread; top ytm beats second by >= 10 bp. Per round: at most one UST per
 *       question, BB in at most 2 questions, widest-spread bond NOT the answer in >= 2 questions, answer not the
 *       10-year in >= 1 question (seeded redraw until met).
 *   checkYieldHunter(question, index | null) -> { correct, best: index }
 *   yieldHunterResult(results) -> { correct, total, passed }
 *
 * src/game/rateShock.js (Level 3)
 *   RATE_SHOCK: { budgetMm: 10, scenarioCount: 4, scenariosToPass: 3, dv01Buckets: ['cash', 2, 5, 10, 30] }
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
 *   evaluateRateShock(round, allocation) -> (RangeError if allocation invalid) { stats, meetsYieldTarget, scenarios: [{
 *     shiftBp, durationEst,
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
 * src/game/progress.js: unchanged. Scores: L1 correct (bonus not stored), L2 correct, L3 evaluateRateShock().score
 *     (0–4), L4 correct.
 *   Curve Trader and the Level 1 sizing pick have no timer (judgement calls).
 *
 * ---------------------------------------------------------------------------------------------------------------
 * Options desk (Levels 5–8)
 * ---------------------------------------------------------------------------------------------------------------
 * Bond desk details:
 *   Rate Shock scenarios become shapes: scenarios: [{ id, label, shiftsBp: { 0.25, 2, 5, 10, 30 } }] —
 *     'bearSteepener' (3m 0, 2y +5, 5y +50, 10y +65, 30y +60 — modelled on Feb–Mar 2021), parallel +50, parallel −50,
 *     stress parallel +100..+150. Each instrument is shocked by the shift at its own tenor. evaluateRateShock scenario
 *     rows carry
 *     { id, label, shiftsBp, durationEst, convexityEst, fullReprice, withinLimit }.
 *     portfolioStats also returns dv01ByTenor: { cash, 2, 5, 10, 30 } ($ per bp).
 *     Calibration (limits: dv01Limit $3,500–6,000, lossLimit 40×, target share 0.75), tested over 300 seeds:
 *     no fixed allocation passes in > 60% of rounds; in >= 25% of rounds some allocation meeting the target and DV01
 *     limit passes +50 but fails the steepener; all-cash never passes; every round has >= 1 passing allocation.
 *   EPISODES gain outcome: one factual line on what happened next (shown only after the trade).
 *   Yield Hunter 'credit' bonds gain breakEvenDefaultRate = spread / 0.6 (decimal per year; null for UST and
 *     'sameIssuer' bonds): the annual default rate at which a 60% loss-given-default wipes out the spread.
 *   randomCurve: low-rate inversion threshold 2y < 2.5% (LOW_RATE_2Y_BP 250).
 *
 * Index and options: a fictional equity index "TFX 500" with European-style options (lesson must say so).
 *   OptionSpec = { type: 'call' | 'put', strike, years };  Market = { spot, rate, divYield, vol }   (decimals)
 *
 * src/engine/options.js
 *   bsPrice(option, market) -> index points per option (Black-Scholes with continuous dividend yield).
 *     years = 0 -> intrinsic value. RangeError on spot/strike <= 0, years < 0, vol <= 0 (when years > 0).
 *     bsGreeks at years = 0 returns limit values: call delta 1 / 0 (put −1 / 0), ±0.5 exactly at the strike;
 *     gamma, theta and vega 0.
 *   bsGreeks(option, market) -> { delta, gamma, theta, vega }
 *     delta per option (∂V/∂S), gamma per 1 index point, theta per calendar day (annual / 365),
 *     vega per 1 vol point (∂V/∂σ / 100). Tests: put-call parity C − P = S·e^(−qT) − K·e^(−rT); every Greek vs
 *     finite differences; reference values: Hull S 42, K 40, r 10%, σ 20%, T 0.5 -> call 4.7594, put 0.8086;
 *     Hull S 49, K 50, r 5%, σ 20%, T 0.3846 -> delta 0.5216, gamma 0.06555, vega 0.1211, theta −0.0118/day;
 *     S 100, K 100, r 5%, q 2%, σ 20%, T 1 -> call 9.2270, put 6.3301, delta 0.5869, gamma 0.018951, vega 0.3790,
 *     theta −0.0139/day.
 *   Leg = { kind: 'call' | 'put' | 'index', strike?, qty (signed: + long, − short), premium? (points per unit) }
 *   payoffAt(legs, spotAtExpiry) -> points (ignores premiums);  profitAt(legs, spotAtExpiry) -> payoff − Σ qty·premium
 *     (RangeError if any leg lacks a finite premium)
 *   skewVol({ atmVol, skew, spot, strike }) -> max(atmVol − 0.04, atmVol − skew · ln(strike / spot))
 *     // put skew; realistic skew 0.3–0.8 (vol points per 1% moneyness); RangeError if atmVol <= 0.04
 *
 * src/sim/index.js
 *   INDEX = { name: 'TFX 500', multiplier: 100 }   // $ per index point per option or index unit
 *   Index level for all option levels: 4,000–6,000.
 *   gbmPath(rng, { spot, vol, years, steps, drift = 0 }) -> number[] (length steps + 1), lognormal:
 *     S(t+dt) = S(t) · exp((drift − ½σ²)dt + σ√dt·Z). Realism: index vol 12–35%.
 *
 * src/game/payoffPuzzle.js (Level 5)
 *   PAYOFF_PUZZLE: { questions: 10, passMark: 8, secondsPerQuestion: 20, singles: 5 }   // Q1–singles are single
 *     options
 *   createPayoffRound(seed) -> Question[] = { mode: 'payoff' | 'profit', spots: number[], values: number[],
 *     strikes: number[], choices: [4 × { label, legs }], answer: index }
 *     Labels are worded by the engine with thousands separators (e.g. "Bull call spread: long 4,400 call, short
 *     4,600 call"); premiums are unrounded — the UI rounds them for display. Profit-mode questions also carry
 *     breakevens: number[] (index levels where the answer's profit is 0, ascending) and netPremium (points; + paid,
 *     − received); payoff-mode questions have breakevens [] and netPremium null. The chart marks all strikes used by
 *     the four choices (so markers don't reveal the answer).
 *     spots/values: the diagram (x = index at expiry, y = payoff or profit in points; the range always includes every
 *     breakeven), computed with payoffAt or
 *     profitAt for the answer's legs (profit-mode premiums from bsPrice, so they are realistic). Q1–5 single long/short
 *     calls and puts; Q6–10 bull call spread, bear put
 *     spread, long/short straddle, long strangle. Both modes appear in every round; distractors are plausible
 *     (opposite side, call↔put, wrong strikes).
 *   checkPayoff(question, index | null) -> { correct, best }; payoffResult(results) -> { correct, total, passed }
 *
 * src/game/priceOption.js (Level 6, market making)
 *   PRICE_OPTION: { quotes: 8, contracts: 10, passTradedShare: 0.6, tick: 0.05 }
 *   createQuoteRound(seed) -> Quote[] = { option, market, modelValue, uncertainty, sigmaGap (vol points), seed }
 *     (quote.seed fixes the hidden true vol and the customer, so the outcome doesn't depend on the order of quotes;
 *     quotes worth under 5 points are redrawn)
 *     Options: 2–8 weeks, out-of-the-money or at-the-money only (puts at 90–100% of spot, calls at 100–110%, 5% steps), spot ~5,000, ATM vol 12–35% with skewVol (skew 0.3–0.8).
 *     market.vol = model vol; true vol (hidden) = model vol + g, g ~ Normal(0, σgap) truncated at ±2.5σgap, σgap
 *     1.0–2.5
 *     vol points (higher the further the strike is from the money, either side, and the shorter the expiry).
 *     uncertainty = vega (points per vol point) × σgap,
 *     shown as "±1 s.d.".
 *   resolveQuote(quote, bid, ask) -> { customer: 'informed' | 'uninformed' | null, side: 'buys' | 'sells' | null,
 *     price, trueValue, edge, pnl, halfSpread, spreadToUncertainty }   // halfSpread = (ask − bid)/2 points;
 *                                                                     // spreadToUncertainty = halfSpread/uncertainty
 *     bid < ask, both > 0 and on the tick within 1e-9 (RangeError otherwise). One customer per quote: informed with
 *     probability
 *     0.25 (trades only if trueValue > ask -> buys, or trueValue < bid -> sells); otherwise uninformed, arriving with
 *     probability exp(−0.35 · (h / uncertainty)²) where h = half-spread, buying or selling 50/50.
 *     edge = points per option in the player's favour vs trueValue; pnl = edge × contracts × multiplier.
 *     Deterministic per quote. Expected pass rates (simulation): h/u 0 -> ~28%, 0.5–0.75 -> ~75%,
 *     1.0 -> ~59%, 1.5 -> ~14%: the sensible half-spread is about ½–¾ of the uncertainty.
 *   quoteResult(results) -> { pnl, traded, total, tradedShare, profitable, tradedEnough, passed, score }
 *     profitable = pnl > 0; tradedEnough = tradedShare >= passTradedShare; passed = both; score = passed ? traded : 0.
 *     Accepts a partial results list (for live display).
 *
 * src/game/greekGym.js (Level 7)
 *   GREEK_GYM: { steps: 12, passSteps: 10 }
 *   createGreekGymRound(seed) -> Round = { market, path: number[] (spot per step, length steps + 1),
 *     instruments: [{ id, label, kind: 'index' | 'call' | 'put', strike?, days? }]   // index units (delta 1),
 *                  a 21-day ATM option (gamma), a 180-day ATM option (vega)
 *     startPosition: { [id]: qty }, targets: { delta: 0, gamma, vega }, bands: { delta: 6, gamma: 0.03, vega: 3000 } }
 *     Spot ~5,000, vol 15–25%, r 4%, q 1.5%; each step = 1 calendar day; realised vol = implied. gamma target one
 *     of −0.04 / 0 / +0.04 (a player setting the exact targets daily passes >= 90%; set-once <= 40%), vega
 *     target one of −8,000 / 0 / +8,000 ($ per vol point). Start position out of all
 *     three bands (15–25 index units, 0.07–0.10 gamma and $7,000–10,000 vega away from target). Both options are
 *     calls, strikes rounded to 50, no drift. Whole-unit quantities (RangeError otherwise).
 *   positionGreeks(round, position, step) -> { delta (index units), gamma (index units per point),
 *     vega ($ per vol point), theta ($ per day) }   // option days shrink with step
 *   bandCheck(round, greeks) -> { delta, gamma, vega, all }   // |greek − target| <= band
 *   greekGymResult(round, positionsByStep: position[]) -> { inBandSteps, total, perStep: boolean[], passed, score }
 *     score = inBandSteps; accepts a partial list (perStep has one entry per step played) for live display.
 *     The check for step i uses the position held through the move from step i to i + 1, with Greeks after the move
 *     (so a static hedge drifts out). passed = inBandSteps >= passSteps. Calibrated: doing nothing fails; every step
 *     has a reachable in-band position.
 *
 * src/game/hedgeOrDie.js (Level 8)
 *   HEDGE_OR_DIE: { days: 5, stepsPerDay: 6, contracts: 10, multiplier: 100, costBudgetMultiple: 1.5 }
 *   createHedgeRound(seed) -> Round = { option (ATM-ish, 7–14 calendar days to expiry), market (implied vol 15–25%),
 *     path: number[] (length days·stepsPerDay + 1), impliedVol: number[] (per step; constant except an optional
 *     single ±1–2 vol point shift mid-round in 25% of rounds, announced by a direction-neutral headline, e.g.
 *     "Implied vol rises 2 points" — no claim about why the market moved), headline: string | null,
 *     shiftStep: number | null, costPerUnit: 0.5 (index points per unit traded), riskLimit: 11000 (the
 *     only limit meeting all targets over 5,000 rounds; $12,000 missed three narrowly),
 *     costBudget ($ = costBudgetMultiple × the benchmark's costs on this path; known from the start) }
 *   hedgeStep(round, step) -> { daysLeft, optionValue (points per option), optionDelta (per option),
 *     suggestedHedge (index units that make the total position delta zero: contracts × optionDelta for the short
 *     option position, rounded to whole units) }
 *     The player is short `contracts` options; realised vol = implied + U(−3, +3) vol points (hidden). Option is
 *     marked at implied vol at the end. Accounting: a step is 1/6 calendar day; the cost of the decision at step t is
 *     booked in the step t -> t+1; no closing cost; interest on cash and dividends on the hedge ignored; player
 *     hedges may be fractional, the benchmark uses whole units; breaches checked at every step from 0; strike
 *     rounded to 25; r 2–5%, q 1–2%.
 *   hedgeOutcome(round, hedges: number[], uptoStep = last) -> { pnl, attribution: { delta, gamma, theta, vega,
 *     costs, residual }, worstPnl, breached, withinBudget, optionValue (points per option at uptoStep),
 *     pnlSeries: number[] (P&L after each step 0..uptoStep) }
 *     hedges may be a partial list while the round is being played (at least uptoStep entries; a missing decision
 *     at uptoStep is treated as no trade). withinBudget =
 *     |costs| <= round.costBudget.
 *     hedges[i] = index units held after the decision at step i. Attribution per step from Greeks at the start of
 *     the step; residual closes the identity exactly (sum = pnl). breached = worstPnl < −riskLimit.
 *   benchmarkHedges(round) -> number[]   // delta-hedge once at the start of each day, hold until the next
 *   hedgeResult(round, hedges) -> { outcome, benchmark, costBudget, passed, score }   // costBudget = round.costBudget;
 *     score = passed ? 1 : 0 (stored best);
 *     passed = !breached && outcome.withinBudget. Benchmark P&L is shown for information only.
 *     Targets over 5,000 rounds: threshold rehedge (|Δ error| >= 1) >= 75% and >= daily + 4 points;
 *     daily 65–75%; hedge once <= 55%; every step <= 25%; no hedge <= 30%. Measured at $11,000: 77.1 / 72.2 / 53.5 /
 *     15.5 / 28.4.
 *
 * ---------------------------------------------------------------------------------------------------------------
 * Final exam
 * ---------------------------------------------------------------------------------------------------------------
 * Options desk details:
 *   hedgeStep adds breakEvenMove: index points per day at which the short option's gamma loss equals its theta,
 *     √(2·|theta| / |gamma|) with theta per day and gamma per point (null at expiry or when gamma is 0). For an ATM
 *     option it stays close to one day's 1 s.d. move S·σ/√365 throughout (exactly that when r = q = 0); it does NOT
 *     generally shrink toward expiry.
 *   hedgeResult adds realisedVol (zero-mean estimator √(Σ r² / T) on the path's log returns, T in calendar years),
 *     impliedVol (the round's starting implied vol) and impliedVolEnd (after any shift).
 *   Quote adds uncertaintyVolPoints (= sigmaGap); resolveQuote adds trueVol (decimal).
 *
 * src/game/finalExam.js — one simulated trading day. Numbers, moves, choices, grading, score and quiz rules are
 *   specified in docs/spec/final-exam.md; that file is part of this contract.
 *   FINAL_EXAM: { events: 8, quizQuestions: 3, stopLoss: 350000, gradeCutoffs: { A: 8500, B: 7000, C: 5500, D: 4000 } }
 *   createExamDay(seed) -> Day = { template: 'fomc' | 'payrolls', market, book, limits, morningNote }
 *     Hidden draws (u, d, x per event) and realised moves are kept private to the module (e.g. a WeakMap keyed by
 *     the Day) so the UI cannot read future moves.
 *   startExam(day) -> State
 *   currentEvent(state) -> EventView | null (null after the close) =
 *     { index, time, kind, phase: 'pre' | 'post', headline, outcomes: [{ id, name, prob, rangeText, pnlAtExtreme }] |
 *       null,
 *       choices: [{ id, label }] }
 *     Scheduled events are shown 'pre' (move not yet applied; outcomes listed with the book's P&L at u = 1);
 *     unscheduled events are shown 'post' (move already applied; outcomes null).
 *   decide(state, choiceId) -> { state, feedback, move, markAfterMove }
 *     markAfterMove = markBook right after this event's move (and the trade), BEFORE the next event's move is applied,
 *     so the UI can show the P&L the number caused without revealing the next headline.
 *     Applies the trade at decision time (grading via spec section 8), then for scheduled events applies the move;
 *     move = { yieldsBp, spreadBp, cdxBp, indexPct, volPts, outcome?, outcomeLabel? } of the move applied in this call
 *     (scheduled)
 *     or of the move that preceded the decision (unscheduled). Applies the stop-loss when breached.
 *     feedback = { quality: 'best' | 'ok' | 'poor', reason, cost, stressBefore, stressAfter, headroom, breachesAfter }
 *     reason must explain the grade in plain words, naming the dominant term (a breach, the cost or forgone client
 *     edge, or the stress change) and, for non-best choices, what the best choice did better.
 *   markBook(state) -> { pnl, dv01, cs01, delta, gamma, vega, theta, singleName, stressLoss, headroom,
 *     breaches: { dv01, cs01, delta, vega, singleName }, limitsInForce: { dv01, cs01, delta, vega, singleName,
 *     stopLoss }, stoppedOut }   // singleName drops to $2mm once Northwind is BB+
 *   buildQuiz(state) -> [{ question, choices: [4 strings], answer: index, explanation }]   // after the close only
 *   examResult(state, quizAnswers: index[]) -> { pnl, decisionPoints, breachedDecisions, stoppedOut, components:
 *     { D, R, P, Q }, score (0–9999), grade, pnlByDesk: { rates, credit, options }, peakLimitUse: { dv01, cs01,
 *     delta, vega }, optionPnlByGreek: { delta, gamma, theta, vega, other }, costs, quizCorrect, maxDecisionPoints }
 *     pnlByDesk sums to pnl; peakLimitUse = max |exposure| / limit over the day's marks; optionPnlByGreek sums to
 *     the options desk P&L before bid/ask; costs = total bid/ask paid (positive; client edge excluded). There is no
 *     pass/fail: the grade is the result.
 *   All functions are pure (return new state objects); deterministic per seed and player choices.
 *
 * src/game/progress.js (addition)
 *   recordExam(progress, score) -> new progress with best[9] = max and examScores: top 5 scores (numbers only,
 *     no names or dates); loadProgress validates examScores (array of <= 5 integers 0–9999).
 *
 * Seeded redraw loops (createYieldHunterRound, createRateShockRound, randomCurve, createPayoffRound, createQuoteRound,
 * createGreekGymRound, resolveQuote) are capped at 10,000 attempts and
 * throw an Error naming the generator (and seed where known) if a rule cannot be met. Unreachable with current
 * settings; the UI shows a friendly error screen if it ever happens.
 *
 * ---------------------------------------------------------------------------------------------------------------
 * Office navigation and player state. All functions pure unless
 * they take `storage`; none mutates its inputs.
 * ---------------------------------------------------------------------------------------------------------------
 * src/game/office.js — the building as data, and the rules for moving in it
 *   Coordinates: tile units, x right, y down, (0, 0) top-left. Directions: 'up' | 'down' | 'left' | 'right'.
 *   OFFICE: { width: 20, height: 14, floors: Floor[], entrance: { floorId: 'lobby', x, y } }
 *     every floor is 20 × 14 tiles; floors in order 1–4. entrance = the walkable tile just inside the street doors,
 *     where a new character first stands (tested: walkable, accepted by moveTo).
 *   Floor = {
 *     id: 'lobby' | 'bonds' | 'options' | 'executive', number: 1–4, name,
 *     rows: string[14],            // each 20 characters, from TILES below; the outer ring is wall or window
 *     spawn: { x, y },             // where a player first appears on this floor (walkable, next to the elevator)
 *     things: Thing[],             // everything you can talk to or use
 *     pickups: Pickup[]            // hidden cash
 *   }
 *   TILES: { [char]: { name, walkable: boolean } } with exactly these characters:
 *     '#' wall   'w' window (wall with glass)   '.' floor   ',' carpet (walkable, a room's floor)
 *     'd' desk (with screens)   'c' chair (walkable)   'p' plant   't' table   's' sofa
 *     'k' kitchen counter   'f' filing cabinet or printer   'b' bookshelf   'r' reception counter
 *     'e' elevator door (not walkable; the elevator Thing stands on it)
 *     Only '.', ',' and 'c' are walkable. Pickups sit on walkable tiles, tucked beside or behind furniture.
 *   Thing = {
 *     id,                          // unique in the building, e.g. 'recruiter', 'mentor-1', 'elevator-bonds'
 *     kind: 'person' | 'elevator' | 'shop' | 'mirror',
 *     x, y,                        // its tile; people and objects block movement (you interact from a neighbour)
 *     role,                        // 'recruiter' | 'security' | 'mentor' | 'head' | 'colleague' | 'shopkeeper' | null
 *     level                        // 1–8 for a mentor (the level they give), 9 for the head of trading (the
 *                                  // exam), otherwise null
 *   }
 *     Required: lobby: recruiter, security, shop (with shopkeeper role), mirror, 1+ colleague, elevator;
 *     bonds: mentors for levels 1–4, 2+ colleagues, elevator; options: mentors for levels 5–8, 2+ colleagues,
 *     elevator; executive: head (level 9), 1+ colleague, elevator. Names and what people say are UI text, keyed
 *     by Thing id (the UI owns the words).
 *   Pickup = { id, x, y, amount }  // amount in whole dollars; 3–5 per floor
 *   getFloor(floorId) -> Floor     throws RangeError for an unknown id
 *   isWalkable(floor, x, y) -> boolean   false outside the grid, on a non-walkable tile or on a Thing's tile
 *   step(floor, { x, y }, direction) -> { x, y }   the neighbouring tile, or the same position if it is not walkable
 *   findPath(floor, from, to) -> Array<{ x, y }> | null
 *     Shortest 4-direction path, excluding `from`, including the last tile. If `to` is not walkable (a person, a
 *     desk), the path ends on the nearest walkable neighbour of `to`. [] if already there; null if unreachable.
 *   thingNear(floor, { x, y }, facing) -> Thing | null
 *     The Thing on the tile the player faces; otherwise any Thing on one of the four neighbouring tiles (fixed
 *     order up, right, down, left); otherwise null.
 *   pickupAt(floor, { x, y }, player) -> Pickup | null     an uncollected pickup on this tile
 *   pickupNearby(floor, { x, y }, player) -> boolean       an uncollected pickup within 2 tiles (|dx| + |dy| <= 2)
 *   floorAccess(progress, player) -> { lobby: true, bonds: boolean, options: boolean, executive: boolean }
 *     bonds: player has the flag 'badge'; options: bonds && isDeskUnlocked(progress, 'options');
 *     executive: bonds && isDeskUnlocked(progress, 'exam').
 *   levelOpen(progress, player, level) -> boolean
 *     1–8: player has 'badge' and progress.unlocked includes the level; 9: floorAccess(...).executive.
 *
 * src/game/career.js — the player: avatar, cash, items, story
 *   Player = {
 *     created: boolean,            // false until the character creator is finished
 *     avatar: { skin, hair, hairColor, outfit, accessory },   // option ids from AVATAR
 *     cash: integer >= 0,          // whole dollars
 *     owned: string[],             // shop item ids bought
 *     collected: string[],         // pickup ids found
 *     paid: { [level]: integer },  // best score already paid for, levels 1–8
 *     flags: string[],             // story flags, from FLAGS only
 *     hired: boolean,              // true once the offer is made
 *     at: { floorId, x, y } | null // where the player stands (null = lobby spawn)
 *   }
 *   FLAGS: ['badge', 'offer-seen', ...]   'badge' = the recruiter has handed over the visitor badge.
 *     Only known story flags are accepted.
 *   AVATAR: { skin: Option[], hair: Option[], hairColor: Option[], outfit: Option[], accessory: Option[] }
 *     Option = { id, price }  price 0 = free from the start; price > 0 = a shop item (the id is the item id).
 *     At least: 5 skin tones (all free), 6 hair styles (3+ free), 6 hair colours (4+ free), 8 outfits (3 free),
 *     8 accessories including 'none' (free) (e.g. glasses, headset, lanyard, tie, coffee, cap, scarf). Display
 *     names and drawing are UI.
 *   newPlayer() -> Player          not created, default free avatar, cash 0, nothing owned or found
 *   loadPlayer(storage) -> Player  key 'tradingFloor.player'; untrusted: invalid parts dropped or
 *     defaulted (unknown ids, non-integer or negative cash, avatar options not free and not owned, an `at` that is
 *     not a walkable tile of a known floor); cash capped at CASH_MAX. Never throws.
 *   savePlayer(storage, player) -> boolean   never throws
 *   resetGame(storage) -> boolean  removes the player key and the progress key; never throws
 *   createCharacter(player, avatar) -> Player   created: true; throws RangeError unless every option is free
 *   wear(player, slot, optionId) -> Player      throws RangeError unless the option exists and is free or owned
 *   canBuy(player, itemId) -> { ok: boolean, reason: null | 'owned' | 'cash' | 'unknown' }
 *   buy(player, itemId) -> Player  cash down by the price, item added to owned; throws RangeError unless canBuy ok
 *   collect(player, pickup) -> Player   cash up by pickup.amount, id added; unchanged if already collected
 *   setFlag(player, flag) -> Player     throws RangeError for a flag not in FLAGS
 *   moveTo(player, { floorId, x, y }) -> Player
 *   PAY: { firstPass, newBest, offer }   whole dollars.  CASH_MAX: 99999 (the most cash a player can hold)
 *   payForLevel(player, level, { correct, passed }) -> { player, pay: { firstPass, newBest, total } }
 *     firstPass: PAY.firstPass the first time this level is passed (no entry in paid), else 0. newBest:
 *     PAY.newBest when passed and correct beats the score already paid for, else 0. Never both: the first pass pays
 *     firstPass only. A fail pays nothing. paid[level] is set to correct only when something is paid. Repeating the
 *     same score pays 0.
 *   examOffer(examResult) -> boolean    !stoppedOut && score >= OFFER_SCORE (5500, the C cut-off)
 *   acceptOffer(player) -> { player, pay }   hired: true and PAY.offer added, once; a hired player is unchanged
 *     with pay 0
 *   careerStage(progress, player) -> 'applicant' | 'candidate' | 'finalist' | 'intern'
 *     intern: hired; finalist: floorAccess(...).executive; candidate: has 'badge'; else applicant.
 *   nextGoal(progress, player) -> { kind: 'create' | 'recruiter' | 'level' | 'exam' | 'done', level: number | null,
 *     floorId }   what the story wants next: make a character; see the recruiter; the lowest unlocked level not
 *     yet played (no best score, or best < 1) with its floor; the exam; or done once hired. The UI turns it into words.
 *   loadPlayer cross-field rules: hired is kept only with 'badge'; 'offer-seen' only with
 *     hired; while created is false the avatar keeps only free options (others fall back to the default).
 *   OFFER_SCORE equals FINAL_EXAM.gradeCutoffs.C (tested).
 * src/game/progress.js
 *   levelPassed(progress, level) -> boolean   1–7: progress.unlocked includes level + 1; 8: best[8] >= 1 (the
 *     exam gate's rule); anything else false. LAST_LEVEL: 8. nextGoal and the UI use it; the UI must not infer passes itself.
 *   Economy (tested): sum of every pickup + 8 × PAY.firstPass + PAY.offer >= sum of every shop price, and no
 *     single item costs more than a player can hold after floor 2.
 *
 *   Tile placement: people and the shop stand on walkable tiles (mentors and security on
 *     chairs) and block them; the mirror hangs on an outer wall tile and is used from the tile beside it; the
 *     elevator is at (9, 0) and the spawn at (9, 1) on every floor; there are no 'sign' Things; the 'shop' Thing is
 *     the seller. findPath returns null when `to` is outside the grid. moveTo throws RangeError unless the target is
 *     a walkable tile of a known floor. payForLevel throws RangeError unless level is an integer 1–8 and correct an
 *     integer 0–9999. collect, payForLevel and acceptOffer hold cash at CASH_MAX. nextGoal returns level 9 for the
 *     exam, floorId 'lobby' for create and recruiter and 'executive' for done; if every unlocked level has a best
 *     >= 1 but the next is still locked, it returns the lowest unlocked level not passed (levelPassed). Item ids are unique across slots.
 *     FLAGS: 'badge', 'offer-seen', 'visited-bonds', 'visited-options', 'visited-executive'.
 *     Offer timing: the UI calls acceptOffer on the exam score screen when examOffer is true, so
 *     an earned offer survives closing the tab; the offer scene plays while hired is set and 'offer-seen' is not.
 *
 * ---------------------------------------------------------------------------------------------------------------
 * Lobby activities and hidden rooms. See docs/spec/lobby-drills-and-quests.md for the scenarios.
 * Rosa runs The Spare Button. Prompts and
 * answer text of drill questions come from the game module (like the exam's); every other word (tricks, dialogue,
 * narration, rumours, notebook pages, display names) is UI text keyed by the ids below.
 * ---------------------------------------------------------------------------------------------------------------
 * src/game/office.js (changes)
 *   Two more floors after the four: { id: 'basement', number: 0, label: 'B', hidden: true } (mail room and
 *     archive) and { id: 'roof', number: 5, label: 'R', hidden: true } (roof terrace; new walkable tile 'o' =
 *     outdoor paving, new furniture tiles 'n' bench and 'g' planter, both not walkable). Floors 1–4 get
 *     label '1'–'4', hidden: false. Elevator at (9, 0) and spawn at (9, 1) on every floor, as before.
 *   New Things (spec B.1, D): lobby 'coach' (role 'coach'), 'barber', 'accessories', 'merch' (kind 'shop', like
 *     'shop'); basement 'mailroom'; roof 'analyst-roof'; executive boardroom 'compliance' (all kind 'person',
 *     role 'colleague' unless stated). A 'shop' Thing has stall: 'tailor' | 'barber' | 'accessories' | 'merch'
 *     ('shop' itself is the tailor).
 *   Hidden cash moves into furniture. Floor.pickups is replaced by Floor.spots:
 *     Spot = { id, x, y, furniture, room, amount, special }   (x, y) is a non-walkable furniture tile;
 *       furniture = the TILES name of that tile; room = a short id for the part of the floor (spec C table);
 *       amount = whole dollars (0 for a special spot with no cash); special: null | 'printer' (quest 1) |
 *       'roof-door' (the right-hand bookshelf on floor 3). The original 16 pickup IDs keep their amounts so older saves retain credit.
 *   searchTarget(floor, { x, y }, facing) -> { x, y, furniture, spot: Spot | null } | null
 *     The furniture tile the player faces (any non-walkable tile that is not wall, window or elevator and has no
 *     Thing on it); null otherwise. Any furniture can be searched; only tiles with a Spot hold anything.
 *   pickupAt and pickupNearby are removed. spotNearby(floor, { x, y }, player) -> boolean: an unsearched cash
 *     spot within 2 tiles (for the screen-reader hint).
 *   floorAccess also returns basement and roof (player flags 'basement-open', 'roof-open').
 *   elevatorFloors(progress, player) -> Array<{ floorId, label, open: boolean, reason: null | 'badge' | 'bonds' |
 *     'options' }> in panel order (roof, 4, 3, 2, 1, basement); hidden floors are left out until open.
 *
 * src/game/career.js (changes)
 *   AVATAR gains a slot `body` with three free options 'woman', 'man', 'nonbinary' (changeable at the mirror; no
 *     other option depends on it). PRESETS: { woman, man, nonbinary } -> a complete avatar of free options, the
 *     default look the creator starts from. Every priced Option gains stall: 'tailor' | 'barber' | 'accessories'
 *     | 'merch'. The seven merch items (spec D) are added with their ids, slots and prices.
 *   AVATAR also gains a slot `headwear` ('none' free; priced, stall 'accessories': 'bow' 20, 'ribbon-band' 15,
 *     'flower-clip' 15, 'top-hat' 40, 'beanie' 20, 'earmuffs' 20, 'headphones' 30), and the accessory 'speaker' 30
 *     (a portable speaker, stall 'accessories'). The existing 'cap' and the merch 'tw-cap' move from accessory to
 *     headwear (a save wearing or owning them keeps them). Every priced Option also has suits: Array<'woman' |
 *     'man' | 'nonbinary'> (all three for most; bow, ribbon-band and flower-clip ['woman', 'nonbinary']; top-hat
 *     ['man', 'nonbinary']): a display order hint only, never a restriction. The extra items cost $190 in total.
 *     Guaranteed rewards cover the entire shop.
 *   Player gains: searched: string[] (spot ids; replaces collected, and a stored `collected` is read as searched);
 *     drill: { best: { [tier]: score }, passed: tier[], paid: { [tier]: score }, bestPays: { [tier]: 0–3 } };
 *     quests: { [questId]: { step: integer, choice: 'A' | 'B' | 'C' | null, done: boolean } };
 *     pages: string[] (notebook page ids: quest ids and 'mental-math'); shuffle: integer (fixed per save, drawn
 *     by the caller and passed to newPlayer(seed), used to order quest choices).
 *     loadPlayer validates all of it (same untrusted rules; cross-field: a done quest has a choice; 'roof-open'
 *     and 'basement-open' only with the quest steps that grant them).
 *   FLAGS gain 'basement-open', 'roof-open', 'coach-met', 'roof-told'.
 *   search(player, spot) -> { player, amount }   first search of a cash spot pays its amount; later ones 0.
 *   collect is removed. canBuy / buy / wear unchanged (an item is bought at any stall that sells it; the UI
 *     lists a stall's items by Option.stall).
 *   Economy test: sum of shop prices <= guaranteed cash as defined in spec E, computed from data.
 *
 * src/game/drill.js — the mental math drill (spec A)
 *   DRILL: { tiers: { 1: {...}, 2: {...}, 3: {...} } } with questions, msPerQuestion or msPerRound, passMark,
 *     families (and counts), firstPass pay, newBest pay and cap: named constants, spec A.4 and A.6.
 *   createDrillRound(tier, seed) -> Question[]   10, 15 or 30 questions (tier 3 may end early on the clock)
 *     Question = { family, input: 'keypad' | 'choice', prompt, options: string[4] | null, answer: number,
 *       check: 'exact' | 'within5', answerText }   options are display strings; answerText is the correct answer
 *       as shown after the question.
 *   checkDrillAnswer(question, given) -> { correct: boolean, skipped: boolean }
 *     given: the typed string (keypad), the chosen option index 0–3 (choice), or null (time ran out, or Skip in
 *     tier 3: skipped true). Typed answers are normalised and checked as spec A.1.
 *   drillResult(tier, answers: Array<{ correct, skipped, msLeft }>) -> { correct, wrong, skipped, net, score,
 *     passed }   score an integer 0–9000 (spec A.4).
 *   drillTierOpen(player, tier) -> boolean   1: always; 2: tier 1 passed; 3: tier 2 passed.
 *   payForDrill(player, tier, result) -> { player, pay: { firstPass, newBest, total } }   spec A.6; also records
 *     best and passed.
 *
 * src/game/quests.js — the six side quests, hidden places and rumours (spec B, C)
 *   QUESTS: Array<{ id, opens, steps: Step[], choices: Array<{ key: 'A' | 'B' | 'C', grade: 'strong' | 'weak' |
 *     'breach' }>, pay: { strong: 40, weak: 15, breach: 0 } }>   ids and order as spec B.9.
 *     Step = { kind: 'talk' | 'search' | 'decide', thingId | spotId, floorId }  what finishes the step.
 *   questState(progress, player, questId) -> { status: 'locked' | 'open' | 'active' | 'done', step: integer | null,
 *     choice }   open = its condition holds but step 1 is not done; active = between step 1 and the end.
 *   questsAt(progress, player, { thingId } | { spotId }) -> Array<{ questId, step: integer, kind }>
 *     The quest steps that interacting with this person or searching this spot would play now (usually 0 or 1).
 *     Includes the extra "ask about your desk" step on Tomasz and Kwame while quest 6 step 2 is active.
 *   advanceQuest(progress, player, questId, step) -> Player   marks a talk or search step done, sets any flags
 *     it grants ('basement-open', 'roof-told', 'roof-open') and the next step; throws RangeError if that step is
 *     not the one questsAt would return.
 *   choiceOrder(player, questId) -> Array<'A' | 'B' | 'C'>   the on-screen order, fixed per save by player.shuffle.
 *   chooseQuest(progress, player, questId, key) -> { player, pay: number, grade }   the decide step: records the
 *     choice, pays once, grants the notebook page; later steps (quests 1 and 3 continue after the choice) still
 *     follow through advanceQuest.
 *   questVariant(progress, 'bonds-or-options') -> 'bonds' | 'options'   spec B.8 (sum of best scores).
 *   sideGoal(progress, player) -> { questId, step, kind, thingId | spotId, floorId } | null   the active quest
 *     step to show as the second objective line (the most recently started active quest).
 *   rumourFor(progress, player, thingId) -> rumourId | null   the first rumour in spec C table order whose
 *     condition holds for this speaker and whose target is not yet found or started. RUMOURS lists the ids with
 *     speaker and target, so the UI can key its lines and tests can check every cash rumour has a matching spot.
 *   meetCoach(player) -> Player   sets 'coach-met' and grants the 'mental-math' page.
 *
 *   Storage and API details:
 *     Quest record stored as { steps: number[] (finished step numbers), choice }; done is derived.
 *     Step = { kind: 'talk' | 'ask' | 'search' | 'decide', thingId, spotId (exactly one set), floorId, needs:
 *       number[], grants: flag | null }. 'ask' = the extra question on Tomasz and Kwame in quest 6. Quests 4 and 6
 *       have four steps.
 *     advanceQuest(progress, player, questId, step) -> { player, pay, done }; chooseQuest(progress, player, questId,
 *       key) -> { player, pay, grade, done }. Both throw RangeError when that step is not playable now. Cash is paid
 *       when the LAST step finishes (quest 1: Walt; quest 3: Ines); the notebook page is granted at the choice.
 *     UI loop: questsAt(progress, player, { thingId } | { spotId }) -> [{ questId, step, kind }]; play the scene;
 *       chooseQuest for 'decide', advanceQuest otherwise. questState.step = the lowest playable step or null.
 *       questVariant returns null for quests other than 6. RUMOURS has 15 rows (a quest's own first line is offered
 *       by questsAt, not as a rumour).
 *     The roof bookshelf: searchTarget returns its spot (special 'roof-door') at any time; questsAt returns a step
 *       for it only after Pilar's line, so before that the UI shows the flavour line.
 *     Drill Question also has tier. payForDrill throws RangeError for a closed tier or a bad score.
 *     Drill Question also has answerIndex (0–3 for choice, null for keypad); a choice is correct when the given
 *       index equals it. checkDrillAnswer(question, null): tiers 1–2 wrong (not skipped), tier 3 skipped.
 *       payForDrill pay = { firstPass, newBest, total, reason: 'first-pass' | 'new-best' | 'fail' | 'repeat' |
 *       'cap' }; a new best pays only on a passing run that beats every earlier score for the tier (failed runs
 *       included), after the first pass was paid, at most 3 times per tier.
 *     setFlag rejects 'basement-open', 'roof-told', 'roof-open' (only quests grant them; on load they and pages are
 *       derived from finished quest steps and 'coach-met'). newPlayer(seed = 0): the UI passes a random integer once,
 *       at character creation. New players and legacy saves have body 'nonbinary' until they choose. 'none' exists in
 *       both the accessory and headwear slots. Every Thing has stall (null unless kind 'shop').
 *     The floor 2 printer is the spot with special 'printer' on a filing-cabinet tile (draw it as a printer).
 *     Economy: PAY.firstPass 60; found cash $470 (four extra spots on the hidden floors); shop $1,240 over
 *       32 items; guaranteed cash $1,280.
 * The UI owns the countdown display and timers; it calls checkAnswer(question, null) when time runs out.
 */

export { toThirtySeconds } from './engine/bonds.js';
export { TENORS, spread2s10s } from './engine/curve.js';
export { PRICE_CHECK, createPriceCheckRound, checkAnswer, checkSizing, roundResult } from './game/priceCheck.js';
export { YIELD_HUNTER, createYieldHunterRound, checkYieldHunter, yieldHunterResult } from './game/yieldHunter.js';
export { RATE_SHOCK, createRateShockRound, portfolioStats, evaluateRateShock } from './game/rateShock.js';
export { CURVE_TRADER, createCurveTraderRound, resolveCurveTrade, curveTraderResult } from './game/curveTrader.js';
export { SOURCE as CURVE_DATA_SOURCE } from '../data/treasury_curves.js';
export { loadProgress, saveProgress, recordResult, isDeskUnlocked, recordExam, levelPassed, LAST_LEVEL }
  from './game/progress.js';
export { INDEX } from './sim/index.js';
export { PAYOFF_PUZZLE, createPayoffRound, checkPayoff, payoffResult } from './game/payoffPuzzle.js';
export { PRICE_OPTION, createQuoteRound, resolveQuote, quoteResult } from './game/priceOption.js';
export { GREEK_GYM, createGreekGymRound, positionGreeks, bandCheck, greekGymResult } from './game/greekGym.js';
export { HEDGE_OR_DIE, createHedgeRound, hedgeStep, hedgeOutcome, hedgeResult } from './game/hedgeOrDie.js';
export { FINAL_EXAM, createExamDay, startExam, currentEvent, decide, markBook, buildQuiz, examResult }
  from './game/finalExam.js';
export {
  TILES, OFFICE, getFloor, isWalkable, step, findPath, thingNear, searchTarget, spotNearby, floorAccess,
  elevatorFloors, levelOpen,
} from './game/office.js';
export {
  CASH_MAX, FLAGS, AVATAR, PRESETS, PAY, OFFER_SCORE, newPlayer, loadPlayer, savePlayer, resetGame, createCharacter,
  wear, canBuy, buy, search, setFlag, moveTo, payForLevel, examOffer, acceptOffer, careerStage, nextGoal,
} from './game/career.js';
export { DRILL, createDrillRound, checkDrillAnswer, drillResult, drillTierOpen, payForDrill } from './game/drill.js';
export {
  QUESTS, RUMOURS, questState, questsAt, advanceQuest, choiceOrder, chooseQuest, questVariant, sideGoal, rumourFor,
  meetCoach,
} from './game/quests.js';
