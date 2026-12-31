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
 *     Clean price per 100 face of a fixed-coupon bond with a whole number of coupon periods remaining
 *     (years * frequency must be a whole number). frequency: 1 (annual) or 2 (semi-annual).
 *     Example: couponRate 0.05, yieldRate 0.05, years 10, frequency 2 -> 100.
 *
 * src/game/priceCheck.js
 *   PRICE_CHECK: { questions: 10, passMark: 8, secondsPerQuestion: 8 }
 *   createPriceCheckRound(seed: integer) -> Question[]   (length PRICE_CHECK.questions)
 *     Question = {
 *       bond: { couponRate, years, frequency },
 *       oldYield, newYield,          // decimals; |newYield - oldYield| between 5 and 75 bp, never 0
 *       oldPrice, newPrice,          // from bondPrice
 *       answer: 'up' | 'down'        // direction of the PRICE move
 *     }
 *   checkAnswer(question: Question, choice: 'up' | 'down' | null) -> { correct: boolean, priceChange: number }
 *     choice null = timed out (counts as wrong). priceChange = newPrice - oldPrice.
 *   roundResult(results: Array<{ correct: boolean }>) -> { correct: number, total: number, passed: boolean }
 *
 * src/game/progress.js
 *   loadProgress(storage: Storage-like) -> { unlocked: number[], best: { [level: number]: number } }
 *     Reads key 'tradingFloor.progress'. Treats stored data as untrusted: invalid or missing -> default
 *     { unlocked: [1], best: {} }. Never throws.
 *   saveProgress(storage: Storage-like, progress) -> void
 *   completeLevel(progress, level: number, score: number) -> new progress object (unlocks level + 1, keeps best score)
 *
 * The UI owns the countdown display and timers; it calls checkAnswer(question, null) when time runs out.
 */

export {};
