/**
 * The title screen and the screen registry. Each screen is a function (nav, params) -> HTMLElement;
 * `nav.go(name, params)` changes screen. From the title the game is the office (src/ui/office): levels and the
 * exam are reached by talking to people there, and their screens return to it.
 */
import { resetGame } from '../contracts.js';
import { el, button, heading } from './dom.js';
import { formatDollars } from './format.js';
import { glossaryScreen } from './glossaryScreen.js';
import { officeScreen } from './office/officeScreen.js';
import { creatorScreen } from './office/creator.js';
import { endingScreen } from './office/ending.js';
import { spriteCanvas } from './office/sprites.js';
import { isPersistent, NOT_SAVED_NOTE } from './storage.js';
import { loadGame, hasProgress, shownCareer } from './office/state.js';
import { FIRM, STAGE_NAMES } from './office/story.js';
import { PRICE_CHECK_LEVEL } from '../levels/priceCheck.js';
import { YIELD_HUNTER_LEVEL } from '../levels/yieldHunter.js';
import { RATE_SHOCK_LEVEL } from '../levels/rateShock.js';
import { CURVE_TRADER_LEVEL } from '../levels/curveTrader.js';
import { PAYOFF_PUZZLE_LEVEL } from '../levels/payoffPuzzle.js';
import { PRICE_OPTION_LEVEL } from '../levels/priceOption.js';
import { GREEK_GYM_LEVEL } from '../levels/greekGym.js';
import { HEDGE_OR_DIE_LEVEL } from '../levels/hedgeOrDie.js';
import { FINAL_EXAM_SCREENS } from '../levels/finalExam.js';
import { DRILL_SCREENS } from './drill/drillScreen.js';

/** Every level's screens, by level number. */
const PLAYABLE_LEVELS = [
  PRICE_CHECK_LEVEL, YIELD_HUNTER_LEVEL, RATE_SHOCK_LEVEL, CURVE_TRADER_LEVEL, PAYOFF_PUZZLE_LEVEL,
  PRICE_OPTION_LEVEL, GREEK_GYM_LEVEL, HEDGE_OR_DIE_LEVEL,
];
const PLAYABLE = Object.fromEntries(PLAYABLE_LEVELS.map((level) => [level.number, level]));

function startScreen(nav) {
  const { storage, progress, player } = loadGame();
  const saved = player.created || hasProgress(progress);
  const actions = el('div', { className: 'actions actions--center' });
  const confirm = el('div', { className: 'confirm', attrs: { role: 'group', 'aria-label': 'Start a new game?' } });
  confirm.hidden = true;

  const newGame = () => {
    resetGame(storage);
    nav.go('office');
  };
  const askFirst = () => {
    actions.hidden = true;
    confirm.hidden = false;
    confirm.querySelector('button').focus();
  };
  confirm.append(
    el('p', { text: 'Start over? This erases your character, your cash and every level you have passed.' }),
    el('div', { className: 'actions actions--center' }, [
      button('Keep my game', () => {
        confirm.hidden = true;
        actions.hidden = false;
        actions.querySelector('button').focus();
      }),
      button('Erase and start over', newGame, 'btn btn--ghost'),
    ]),
  );
  const glossary = button('Glossary', () => nav.go('glossary', { from: 'start' }), 'btn btn--ghost');
  if (saved) {
    const again = button('New game', askFirst, 'btn btn--ghost');
    actions.append(button('Continue', () => nav.go('office')), again, glossary);
  } else actions.append(button('New game', newGame), glossary);

  const shown = shownCareer(progress, player);
  const status = player.created
    ? `${STAGE_NAMES[shown.stage]} at ${FIRM} · ${formatDollars(shown.cash)} of your own cash`
    : 'Your earlier progress is kept: make a character to carry on.';
  return el('section', { className: 'screen screen--start' }, [
    // Yield up, price down: the Level 1 idea. Yields are coloured neutrally; only the price move is a loss.
    el('p', { className: 'ticker', attrs: { 'aria-hidden': 'true' } }, [
      el('span', { className: 'ticker__neutral', text: 'UST10Y yield ▲' }),
      el('span', { className: 'ticker__down', text: 'UST10Y price ▼' }),
    ]),
    heading(1, 'Trading Floor: Rookie Year'),
    el('p', { className: 'lead', text: `You want a job at ${FIRM}. Walk in, learn the bond and options desks from `
      + 'the people who trade them, and leave as an intern.' }),
    player.created ? spriteCanvas(player.avatar, { scale: 5 }).node : null,
    saved ? el('p', { className: 'muted', text: status }) : null,
    actions,
    confirm,
    isPersistent() ? null : el('p', { className: 'muted', text: NOT_SAVED_NOTE }),
  ]);
}

/** The office, or the character creator until a character exists (a new game, or a save from before character creation was added). */
function officeOrCreator(nav, params) {
  if (!loadGame().player.created) return creatorScreen(nav);
  return officeScreen(nav, params, { bestLabel: (level, best) => PLAYABLE[level].bestLabel(best) });
}

/** Opens a level's first screen (its lesson card). */
function levelScreen(nav, { levelNumber }) {
  return PLAYABLE[levelNumber].start(nav);
}

/** Level entry by screen name, for every level's own screens (round and results). */
const LEVEL_BY_SCREEN = Object.fromEntries(PLAYABLE_LEVELS.flatMap(
  (level) => Object.keys(level.screens).map((name) => [name, level]),
));

/**
 * Where the error screen's buttons lead when building or playing `name` failed: { retry: { name, params },
 * back: { name, params, label } }. A level retries its round with a fresh seed (or its lesson) and the exam starts
 * a new day; both go back to the office. The office retries itself and goes back to the title, as do the rest.
 */
export function recoveryFor(name, params) {
  const office = { name: 'office', params: {}, label: 'Back to the office' };
  const level = name === 'level' ? PLAYABLE[params.levelNumber] : LEVEL_BY_SCREEN[name];
  if (level) {
    return { retry: name === 'level' ? { name, params } : { name: level.retryScreen, params: {} }, back: office };
  }
  if (name in FINAL_EXAM_SCREENS) return { retry: { name: 'exam.brief', params: {} }, back: office };
  // A drill retries as a fresh round of the same tier (never the same results: a round is paid for once).
  if (name in DRILL_SCREENS) return { retry: { name: 'drill', params: { tier: params.tier } }, back: office };
  // The office is retried without its one-off scene (the intro, or the day just finished).
  return {
    retry: { name, params: name === 'office' ? {} : params },
    back: { name: 'start', params: {}, label: 'Back to the title' },
  };
}

export const SCREENS = {
  start: startScreen,
  office: officeOrCreator,
  ending: endingScreen,
  level: levelScreen,
  glossary: glossaryScreen,
  ...Object.assign({}, ...PLAYABLE_LEVELS.map((level) => level.screens)),
  ...FINAL_EXAM_SCREENS,
  ...DRILL_SCREENS,
};
