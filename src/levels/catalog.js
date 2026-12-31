/**
 * Desk and level metadata for the menus. Display text only: no game rules or finance logic.
 *
 * Unlock state is currently fixed. The UI will derive it from loadProgress() (src/contracts.js) and the
 * `unlocked` flags below go away.
 */

export const DESKS = [
  {
    id: 'bonds',
    name: 'Bond desk',
    levelRange: 'Levels 1–4',
    description: 'Price bonds, hunt yield, survive rate shocks and trade the curve.',
    unlocked: true,
    lockedNote: '',
  },
  {
    id: 'options',
    name: 'Options desk',
    levelRange: 'Levels 5–8',
    description: 'Read payoffs, price options, manage the Greeks and delta hedge.',
    unlocked: false,
    lockedNote: 'Unlocks after the bond desk',
  },
];

export const LEVELS = [
  { number: 1, desk: 'bonds', name: 'Price Check', concept: 'Price vs yield', unlocked: true },
  { number: 2, desk: 'bonds', name: 'Yield Hunter', concept: 'Yield to maturity', unlocked: false },
  { number: 3, desk: 'bonds', name: 'Rate Shock', concept: 'Duration and DV01', unlocked: false },
  { number: 4, desk: 'bonds', name: 'Curve Trader', concept: 'The yield curve', unlocked: false },
];

export function levelsForDesk(deskId) {
  return LEVELS.filter((level) => level.desk === deskId);
}
