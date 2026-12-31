/**
 * Stat row: one label/value pair inside a <dl class="stats">. Shared by reveals, results and live panels.
 */
import { el } from './dom.js';

/** Tone from a value's sign: 'loss' below zero, 'gain' above, undefined (neutral) at zero. */
export function toneOf(value) {
  if (value < 0) return 'loss';
  return value > 0 ? 'gain' : undefined;
}

/** Tone from a contract boolean: 'gain' when it holds, 'loss' when it doesn't. */
export function toneFor(ok) {
  return ok ? 'gain' : 'loss';
}

/**
 * value: text, or an element placed inside the <dd> (for a value the screen updates live).
 * tone: 'gain' | 'loss' colours the value; omit for neutral. Returns a div.stats__item with dt + dd.
 */
export function statItem({ label, value, tone }) {
  const isText = typeof value === 'string';
  return el('div', { className: 'stats__item' }, [
    el('dt', { text: label }),
    el('dd', { className: tone ? `tone-${tone}` : '', text: isText ? value : undefined }, isText ? [] : [value]),
  ]);
}
