/**
 * The office HUD: the player's badge (their face, then their name under their career title or, with no name, their
 * career title under the badge they hold), their own cash,
 * the floor they are on, one line saying what to do next, a smaller line for a side quest under way, and the
 * button that opens the interview notebook.
 */
import { el, button } from '../dom.js';
import { formatDollars } from '../format.js';
import { spriteCanvas } from './sprites.js';
import { STAGE_NAMES, BADGE_NAMES, floorLine } from './story.js';

/**
 * @param {object} look the player's avatar
 * @param {{ onNotebook: () => void }} handlers
 * @returns {{ node: HTMLElement, update: (state: object) => void }}
 */
export function createHud(look, { onNotebook }) {
  const face = spriteCanvas(look, { crop: 'bust', scale: 2 });
  const badgeKind = el('span', { className: 'hud__badge-kind' });
  const title = el('span', { className: 'hud__title' });
  const badge = el('div', { className: 'hud__badge' }, [
    face.node,
    el('span', { className: 'hud__badge-text' }, [badgeKind, title]),
  ]);
  const cash = el('span', { className: 'hud__value' });
  const floorName = el('span', { className: 'hud__value' });
  const goal = el('p', { className: 'hud__goal' });
  const side = el('p', { className: 'hud__side' });
  const notebook = button('', onNotebook, 'btn btn--ghost hud__notebook');
  const node = el('div', { className: 'hud' }, [
    el('div', { className: 'hud__row' }, [
      badge,
      el('div', { className: 'hud__stat' }, [el('span', { className: 'hud__label', text: 'Your cash' }), cash]),
      el('div', { className: 'hud__stat hud__stat--floor' }, [
        el('span', { className: 'hud__label', text: 'Floor' }), floorName,
      ]),
      notebook,
    ]),
    goal,
    side,
  ]);

  /**
   * state: { stage, name: string ('' for none), cash, floor, goal: string, side: string ('' for none),
   * pages: number, pagesTotal: number, look }
   * With a name the badge reads like a real one: the name large, the career title above it.
   */
  function update(state) {
    badge.className = `hud__badge hud__badge--${state.stage}`;
    badgeKind.textContent = state.name ? STAGE_NAMES[state.stage] : BADGE_NAMES[state.stage];
    title.textContent = state.name || STAGE_NAMES[state.stage];
    cash.textContent = formatDollars(state.cash);
    floorName.textContent = floorLine(state.floor);
    goal.textContent = state.goal;
    side.textContent = state.side;
    side.hidden = state.side === '';
    notebook.textContent = `Notebook ${state.pages}/${state.pagesTotal}`;
    notebook.setAttribute('aria-label', `Notebook: ${state.pages} of ${state.pagesTotal} interview pages found, `
      + 'and the terms you have learned');
    face.paint(state.look);
  }

  return { node, update };
}
