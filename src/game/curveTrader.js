/**
 * Level 4 "Curve Trader": on five historical dates, put on a DV01-neutral 2s10s steepener or flattener and score it
 * on the change in yields to the next date (carry and roll-down ignored).
 */
import { createRng } from '../sim/random.js';
import { spread2s10s, curveTradeLegs, curveTradePnl } from '../engine/curve.js';
import { EPISODES } from '../../data/treasury_curves.js';

export const CURVE_TRADER = Object.freeze({ dates: 5, dv01Dollars: 10000, passMark: 3 });

/**
 * Picks CURVE_TRADER.dates distinct episodes at random and returns them in date order. Deterministic per seed.
 * @param {number} seed integer
 * @returns {object[]} episodes from data/treasury_curves.js (deep-frozen, so shared safely):
 *   { id, date, nextDate, context, curveNow, curveNext }
 * @throws {TypeError} if seed is not an integer
 */
export function createCurveTraderRound(seed) {
  const rng = createRng(seed);
  const pool = [...EPISODES];
  const picked = [];
  while (picked.length < CURVE_TRADER.dates) {
    picked.push(pool.splice(Math.floor(rng.next() * pool.length), 1)[0]);
  }
  return picked.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Result of the player's trade on one episode, with CURVE_TRADER.dv01Dollars per leg.
 * @param {object} episode  from createCurveTraderRound
 * @param {'steepener'|'flattener'} direction
 * @returns {{ pnl: number, change2yBp: number, change10yBp: number, spreadChangeBp: number, spreadNowBp: number,
 *   spreadNextBp: number, legs: { face2: number, face10: number }, correct: boolean }}
 *   pnl in dollars; changes and spreads in bp; legs = face in dollars of each leg; correct = pnl > 0
 * @throws {RangeError} on an unknown direction
 */
export function resolveCurveTrade(episode, direction) {
  const { curveNow, curveNext } = episode;
  const { dv01Dollars } = CURVE_TRADER;
  const result = curveTradePnl({ direction, curveNow, curveNext, dv01Dollars });
  return {
    ...result,
    spreadNowBp: spread2s10s(curveNow),
    spreadNextBp: spread2s10s(curveNext),
    legs: curveTradeLegs(curveNow, dv01Dollars),
    correct: result.pnl > 0,
  };
}

/**
 * @param {Array<{ correct: boolean, pnl: number }>} results  from resolveCurveTrade
 * @returns {{ correct: number, total: number, netPnl: number, passed: boolean }}
 *   netPnl in dollars; passed = correct >= CURVE_TRADER.passMark && netPnl > 0
 */
export function curveTraderResult(results) {
  const correct = results.filter((result) => result.correct === true).length;
  const netPnl = results.reduce((sum, result) => sum + result.pnl, 0);
  return { correct, total: results.length, netPnl, passed: correct >= CURVE_TRADER.passMark && netPnl > 0 };
}
