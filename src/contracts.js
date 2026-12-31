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
 *   PRICE_CHECK: { questions: 10, passMark: 8, secondsPerQuestion: 8, face: 1000000 }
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
 * The UI owns the countdown display and timers; it calls checkAnswer(question, null) when time runs out.
 */

export { bondPrice } from './engine/bonds.js';
export { PRICE_CHECK, createPriceCheckRound, checkAnswer, roundResult } from './game/priceCheck.js';
export { loadProgress, saveProgress, recordResult, isDeskUnlocked } from './game/progress.js';
