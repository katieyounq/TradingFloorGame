/**
 * Desk and level metadata for the menus. Display text only: unlock state and scores come from the contract
 * (loadProgress, isDeskUnlocked), not from here. `lockedNote` is shown when a desk is locked.
 */

export const DESKS = [
  {
    id: 'bonds',
    name: 'Bond desk',
    levelRange: 'Levels 1–4',
    description: 'Price bonds, hunt yield, survive rate shocks and trade the curve.',
  },
  {
    id: 'options',
    name: 'Options desk',
    levelRange: 'Levels 5–8',
    description: 'Read payoffs, price options, manage the Greeks and delta hedge.',
    lockedNote: 'Unlocks after the bond desk',
  },
];

/** The final exam: one simulated trading day after both desks (unlock rule: isDeskUnlocked(progress, 'exam')). */
export const EXAM = {
  meta: 'Final exam',
  name: 'Final exam: The Trading Day',
  description: 'One day on a real desk: Treasuries, a corporate bond and an option book, eight headlines, your limits.',
  lockedNote: 'Unlocks after you pass Hedge or Die',
};

export const LEVELS = [
  { number: 1, desk: 'bonds', name: 'Price Check', concept: 'Price vs yield' },
  { number: 2, desk: 'bonds', name: 'Yield Hunter', concept: 'Yield to maturity and credit spread' },
  { number: 3, desk: 'bonds', name: 'Rate Shock', concept: 'Duration, DV01 and convexity' },
  { number: 4, desk: 'bonds', name: 'Curve Trader', concept: 'The yield curve' },
  { number: 5, desk: 'options', name: 'Payoff Puzzle', concept: 'Calls, puts and payoffs' },
  { number: 6, desk: 'options', name: 'Price the Option', concept: 'Black-Scholes and market making' },
  { number: 7, desk: 'options', name: 'Greek Gym', concept: 'Delta, gamma, theta and vega' },
  { number: 8, desk: 'options', name: 'Hedge or Die', concept: 'Delta hedging' },
];

/** Levels of one desk, in order. */
export function levelsForDesk(deskId) {
  return LEVELS.filter((level) => level.desk === deskId);
}
