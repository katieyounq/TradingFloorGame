/**
 * Menu screens. Each screen is a function (nav, params) -> HTMLElement; `nav.go(name, params)` changes screen.
 */
import { el, button, backButton, heading } from './dom.js';
import { DESKS, LEVELS, levelsForDesk } from '../levels/catalog.js';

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
    button('Start', () => nav.go('desks')),
  ]);
}

function deskSelectScreen(nav) {
  const card = (desk) => choiceCard({
    meta: desk.levelRange,
    title: desk.name,
    body: desk.description,
    status: desk.unlocked ? null : { text: `Locked: ${desk.lockedNote}`, open: false },
    onClick: desk.unlocked ? () => nav.go('levels', { deskId: desk.id }) : null,
  });
  return el('section', { className: 'screen' }, [
    backButton(() => nav.go('start')),
    el('header', { className: 'screen__header' }, [
      el('p', { className: 'eyebrow', text: 'Choose your desk' }),
      heading(2, 'Desk select'),
    ]),
    el('ul', { className: 'card-list card-list--two' }, DESKS.map((desk) => el('li', {}, [card(desk)]))),
  ]);
}

function levelListScreen(nav, { deskId }) {
  const desk = DESKS.find((d) => d.id === deskId);
  const card = (level) => choiceCard({
    meta: `Level ${level.number}`,
    title: level.name,
    body: level.concept,
    status: level.unlocked ? { text: 'Open', open: true } : { text: 'Locked', open: false },
    onClick: level.unlocked ? () => nav.go('level', { levelNumber: level.number }) : null,
  });
  return el('section', { className: 'screen' }, [
    backButton(() => nav.go('desks')),
    el('header', { className: 'screen__header' }, [
      el('p', { className: 'eyebrow', text: desk.levelRange }),
      heading(2, desk.name),
    ]),
    el('ul', { className: 'card-list' }, levelsForDesk(deskId).map((level) => el('li', {}, [card(level)]))),
  ]);
}

function levelPlaceholderScreen(nav, { levelNumber }) {
  const level = LEVELS.find((l) => l.number === levelNumber);
  return el('section', { className: 'screen' }, [
    backButton(() => nav.go('levels', { deskId: level.desk })),
    heading(2, `Level ${level.number}: ${level.name}`),
    el('p', { className: 'muted', text: 'Coming soon.' }),
  ]);
}

export const SCREENS = {
  start: startScreen,
  desks: deskSelectScreen,
  levels: levelListScreen,
  level: levelPlaceholderScreen,
};
