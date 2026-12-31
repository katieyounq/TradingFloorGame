/**
 * Stat row: one label/value pair inside a <dl class="stats">. Shared by reveals and results screens.
 */
import { el } from './dom.js';

/** tone: 'gain' | 'loss' colours the value; omit for neutral. Returns a div.stats__item with dt + dd. */
export function statItem({ label, value, tone }) {
  return el('div', { className: 'stats__item' }, [
    el('dt', { text: label }),
    el('dd', { className: tone ? `tone-${tone}` : '', text: value }),
  ]);
}
