/**
 * Menu screens and the screen registry. Each screen is a function (nav, params) -> HTMLElement;
 * `nav.go(name, params)` changes screen. Unlock state and best scores come from loadProgress / isDeskUnlocked.
 */
import { loadProgress, isDeskUnlocked } from '../contracts.js';
import { el, button, backButton, heading } from './dom.js';
import { getStorage } from './storage.js';
import { glossaryScreen } from './glossaryScreen.js';
import { DESKS, EXAM, LEVELS, levelsForDesk } from '../levels/catalog.js';
import { PRICE_CHECK_LEVEL } from '../levels/priceCheck.js';
import { YIELD_HUNTER_LEVEL } from '../levels/yieldHunter.js';
import { RATE_SHOCK_LEVEL } from '../levels/rateShock.js';
import { CURVE_TRADER_LEVEL } from '../levels/curveTrader.js';
import { PAYOFF_PUZZLE_LEVEL } from '../levels/payoffPuzzle.js';
import { PRICE_OPTION_LEVEL } from '../levels/priceOption.js';
import { GREEK_GYM_LEVEL } from '../levels/greekGym.js';
import { HEDGE_OR_DIE_LEVEL } from '../levels/hedgeOrDie.js';
import { FINAL_EXAM_SCREENS, examStatusText } from '../levels/finalExam.js';

/** Every catalog level's screens, by level number. */
const PLAYABLE_LEVELS = [
  PRICE_CHECK_LEVEL, YIELD_HUNTER_LEVEL, RATE_SHOCK_LEVEL, CURVE_TRADER_LEVEL, PAYOFF_PUZZLE_LEVEL,
  PRICE_OPTION_LEVEL, GREEK_GYM_LEVEL, HEDGE_OR_DIE_LEVEL,
];
const PLAYABLE = Object.fromEntries(PLAYABLE_LEVELS.map((level) => [level.number, level]));

/**
 * A desk or level choice. Returns a <button> when onClick is given, otherwise a non-interactive locked card.
 * status: { text, open } shown under the body; omitted when null.
 */
function choiceCard({ meta, title, body, status = null, onClick = null }) {
  const children = [
    el('span', { className: 'card__meta', text: meta }),
    el('span', { className: 'card__title', text: title }),
    el('span', { className: 'card__body', text: body }),
  ];
  if (status) {
    const statusClass = status.open ? 'card__status card__status--open' : 'card__status';
    children.push(el('span', { className: statusClass, text: status.text }));
  }
  if (!onClick) return el('div', { className: 'card card--locked' }, children);
  return el('button', { className: 'card', attrs: { type: 'button' }, onClick }, children);
}

function startScreen(nav) {
  return el('section', { className: 'screen screen--start' }, [
    // Yield up, price down: the Level 1 idea. Yields are coloured neutrally; only the price move is a loss.
    el('p', { className: 'ticker', attrs: { 'aria-hidden': 'true' } }, [
      el('span', { className: 'ticker__neutral', text: 'UST10Y yield ▲' }),
      el('span', { className: 'ticker__down', text: 'UST10Y price ▼' }),
    ]),
    heading(1, 'Trading Floor: Rookie Year'),
    el('p', { className: 'lead', text: 'Learn the bond and options desks by trading them.' }),
    el('div', { className: 'actions actions--center' }, [
      button('Start', () => nav.go('desks')),
      button('Glossary', () => nav.go('glossary', { from: 'start' }), 'btn btn--ghost'),
    ]),
  ]);
}

function deskSelectScreen(nav) {
  const progress = loadProgress(getStorage());
  const card = (desk) => {
    const unlocked = isDeskUnlocked(progress, desk.id);
    return choiceCard({
      meta: desk.levelRange,
      title: desk.name,
      body: desk.description,
      status: unlocked ? null : { text: `Locked: ${desk.lockedNote}`, open: false },
      onClick: unlocked ? () => nav.go('levels', { deskId: desk.id }) : null,
    });
  };
  return el('section', { className: 'screen' }, [
    backButton(() => nav.go('start')),
    el('header', { className: 'screen__header' }, [
      el('p', { className: 'eyebrow', text: 'Choose your desk' }),
      heading(1, 'Desk select'),
    ]),
    el('ul', { className: 'card-list card-list--two' }, DESKS.map((desk) => el('li', {}, [card(desk)]))),
    examCard(nav, progress),
    button('Glossary: every term explained', () => nav.go('glossary', { from: 'desks' }), 'btn btn--ghost'),
  ]);
}

/** The final exam card under the desks: locked until the contract opens it; best score and top 5 when played. */
function examCard(nav, progress) {
  const unlocked = isDeskUnlocked(progress, 'exam');
  return el('div', { className: 'exam-card' }, [choiceCard({
    meta: EXAM.meta,
    title: EXAM.name,
    body: EXAM.description,
    status: unlocked ? { text: examStatusText(progress), open: true }
      : { text: `Locked: ${EXAM.lockedNote}`, open: false },
    onClick: unlocked ? () => nav.go('exam.brief') : null,
  })]);
}

function levelStatus(level, progress) {
  if (!progress.unlocked.includes(level.number)) return { text: 'Locked', open: false };
  const best = progress.best[level.number];
  if (best !== undefined) return { text: PLAYABLE[level.number].bestLabel(best), open: true };
  return { text: 'Open', open: true };
}

function levelListScreen(nav, { deskId }) {
  const desk = DESKS.find((d) => d.id === deskId);
  const progress = loadProgress(getStorage());
  const card = (level) => {
    const unlocked = progress.unlocked.includes(level.number);
    return choiceCard({
      meta: `Level ${level.number}`,
      title: level.name,
      body: level.concept,
      status: levelStatus(level, progress),
      onClick: unlocked ? () => nav.go('level', { levelNumber: level.number }) : null,
    });
  };
  return el('section', { className: 'screen' }, [
    backButton(() => nav.go('desks')),
    el('header', { className: 'screen__header' }, [
      el('p', { className: 'eyebrow', text: desk.levelRange }),
      heading(1, desk.name),
    ]),
    el('ul', { className: 'card-list' }, levelsForDesk(deskId).map((level) => el('li', {}, [card(level)]))),
  ]);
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
 * back: { name, params, label } }. A level retries its round with a fresh seed (or its lesson) and goes back to its
 * desk's levels; the exam starts a new day and goes back to the desks; menus retry themselves.
 */
export function recoveryFor(name, params) {
  const level = name === 'level' ? PLAYABLE[params.levelNumber] : LEVEL_BY_SCREEN[name];
  if (level) {
    const { desk } = LEVELS.find((entry) => entry.number === level.number);
    return {
      retry: name === 'level' ? { name, params } : { name: level.retryScreen, params: {} },
      back: { name: 'levels', params: { deskId: desk }, label: 'Back to levels' },
    };
  }
  if (name in FINAL_EXAM_SCREENS) {
    return {
      retry: { name: 'exam.brief', params: {} },
      back: { name: 'desks', params: {}, label: 'Back to desks' },
    };
  }
  return { retry: { name, params }, back: { name: 'start', params: {}, label: 'Back to start' } };
}

export const SCREENS = {
  start: startScreen,
  desks: deskSelectScreen,
  levels: levelListScreen,
  level: levelScreen,
  glossary: glossaryScreen,
  ...Object.assign({}, ...PLAYABLE_LEVELS.map((level) => level.screens)),
  ...FINAL_EXAM_SCREENS,
};
