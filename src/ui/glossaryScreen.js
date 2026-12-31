/**
 * Glossary screen: every term in the game with its explanation and worked example, A to Z.
 * Reached from the start screen and the desk menu; Back returns to where the player came from.
 */
import { el, backButton, heading } from './dom.js';
import { GLOSSARY } from './glossary.js';
import { termExplanation } from './termHelp.js';

const BACK = { start: 'start', desks: 'desks' };

/** Term ids sorted by title, ignoring case. */
const SORTED_IDS = Object.keys(GLOSSARY)
  .sort((a, b) => GLOSSARY[a].title.localeCompare(GLOSSARY[b].title, 'en', { sensitivity: 'base' }));

/** params.from: 'start' or 'desks' (the screen Back goes to; start if missing). */
export function glossaryScreen(nav, { from } = {}) {
  const back = BACK[from] || 'start';
  return el('section', { className: 'screen' }, [
    backButton(() => nav.go(back)),
    el('header', { className: 'screen__header' }, [
      el('p', { className: 'eyebrow', text: 'Reference' }),
      heading(1, 'Glossary'),
      el('p', { className: 'muted', text: 'Every term in the game, in plain English, with a worked example. '
        + 'In a level, tap a "?" next to a term to see the same explanation.' }),
    ]),
    el('ul', { className: 'glossary' }, SORTED_IDS.map((id) => el('li', {}, [
      el('article', { className: 'glossary__term', attrs: { 'aria-labelledby': `glossary-${id}` } }, [
        el('h2', { className: 'glossary__title', text: GLOSSARY[id].title, attrs: { id: `glossary-${id}` } }),
        ...termExplanation(id),
      ]),
    ]))),
    backButton(() => nav.go(back)),
  ]);
}
