/**
 * The floor directory: everyone and everything you can use on this floor as a plain list of buttons. Choosing
 * one walks the player there and interacts, exactly as tapping it on the map does, so the whole game can be
 * played by keyboard or screen reader. Furniture is deliberately not listed (what is hidden stays hidden; the
 * map announces whatever the player faces), with one exception: the furniture a side quest has already sent
 * the player to search.
 */
import { el, button } from '../dom.js';
import { panelHead } from './panelHost.js';
import { nameLine, floorTitle } from './story.js';
import { CAST } from './cast.js';
import { STALLS } from './lobbyText.js';
import { QUEST_TEXT } from './questText.js';

function label(thing, marks) {
  if (thing.kind === 'elevator') return 'Elevator';
  if (thing.kind === 'mirror') return 'Mirror: change your look or name';
  if (thing.kind === 'shop') return `${STALLS[thing.stall].kind}: ${CAST[thing.id].title} (${CAST[thing.id].name})`;
  const note = {
    goal: ' (your next step)', done: ' (desk passed)', quest: ' (has something for you)',
  }[marks[thing.id]] || '';
  return `${nameLine(thing.id)}${thing.role === 'coach' ? ': mental math drill' : ''}${note}`;
}

/**
 * @param {object} options floor; marks ({ [thingId]: 'goal' | 'done' | 'shop' | 'quest' }); sideSpot (from
 *   questScenes.sideSpot, or null); pages (notebook pages found); onChoose(thing or { kind: 'furniture', x, y });
 *   onNotebook(); onClose()
 * @returns {HTMLElement}
 */
export function directoryPanel({ floor, marks, sideSpot, pages, onChoose, onNotebook, onClose }) {
  const goalFirst = [...floor.things].sort((a, b) => (marks[b.id] === 'goal') - (marks[a.id] === 'goal'));
  const entries = goalFirst.map((thing) => button(label(thing, marks), () => onChoose(thing),
    marks[thing.id] === 'goal' ? 'btn btn--primary btn--wide' : 'btn btn--ghost btn--wide'));
  if (sideSpot) {
    entries.push(button(`Side quest: ${QUEST_TEXT[sideSpot.questId].title} (search here)`,
      () => onChoose({ kind: 'furniture', x: sideSpot.x, y: sideSpot.y }), 'btn btn--ghost btn--wide'));
  }
  entries.push(button(`Notebook: interview pages (${pages}) and terms`, onNotebook,
    'btn btn--ghost btn--wide'));
  return el('div', { className: 'panel' }, [
    panelHead(`Directory: ${floorTitle(floor)}`),
    el('p', { className: 'panel__lead', text: 'Choose who or what to walk to.' }),
    el('ul', { className: 'directory' }, entries.map((entry) => el('li', {}, [entry]))),
    button('Close', onClose, 'btn btn--ghost'),
    el('p', { className: 'muted office__hint', text: 'Walking away or pressing Escape also closes this.' }),
  ]);
}
