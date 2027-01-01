/**
 * The ending: shown once, after the internship offer. Says what the player learned, floor by floor, then sends
 * them back into the building as an intern.
 */
import { el, button, heading } from '../dom.js';
import { spriteCanvas } from './sprites.js';
import { loadGame } from './state.js';
import { ENDING, STAGE_NAMES } from './story.js';

export function endingScreen(nav) {
  const { player } = loadGame();
  return el('section', { className: 'screen' }, [
    el('header', { className: 'screen__header' }, [
      el('p', { className: 'eyebrow', text: ENDING.eyebrow }),
      heading(1, ENDING.title),
      el('p', { className: 'lead', text: ENDING.lead }),
    ]),
    el('div', { className: 'ending__badge' }, [
      spriteCanvas(player.avatar, { scale: 6 }).node,
      el('p', { className: 'ending__rank', text: STAGE_NAMES.intern }),
    ]),
    el('div', { className: 'debrief' }, [
      el('h2', { text: ENDING.learnedTitle }),
      el('dl', { className: 'ending__floors' }, ENDING.floors.flatMap(({ name, text }) => [
        el('dt', { text: name }), el('dd', { text }),
      ])),
    ]),
    el('p', { className: 'ending__reality', text: ENDING.reality }),
    el('p', { className: 'muted', text: ENDING.close }),
    button('Back to the office', () => nav.go('office'), 'btn btn--primary btn--wide'),
  ]);
}
