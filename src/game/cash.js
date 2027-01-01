/**
 * The player's own cash (whole dollars): the one place that adds to it, so every payment respects the cap.
 */

/** The most cash a player can hold, in whole dollars. */
export const CASH_MAX = 99999;

/**
 * @param {{ cash: number }} player a Player
 * @param {number} dollars whole dollars to add (0 or more)
 * @returns {object} the Player with that much more cash, held at CASH_MAX; the input is not changed
 */
export function addCash(player, dollars) {
  return { ...player, cash: Math.min(player.cash + dollars, CASH_MAX) };
}
