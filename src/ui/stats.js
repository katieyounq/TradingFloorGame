/**
 * Stat row: one label/value pair inside a <dl class="stats">. Shared by reveals, results and live panels.
 */
import { el } from './dom.js';
import { termHelp } from './termHelp.js';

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
 * tone: 'gain' | 'loss' colours the value; omit for neutral. term: a glossary id, or several, for "?" buttons after
 * the label (several are shown with their names so each "?" is clear, on their own line under the label so they
 * never split it from its value). Returns a div.stats__item with dt + dd.
 */
export function statItem({ label, value, tone, term }) {
  const isText = typeof value === 'string';
  const terms = [term].flat().filter(Boolean);
  const labelled = terms.length > 1;
  const help = terms.map((id) => termHelp(id, { labelled }));
  return el('div', { className: labelled ? 'stats__item stats__item--terms' : 'stats__item' }, [
    el('dt', {}, labelled ? [label, el('span', { className: 'term-row' }, help)] : [label, ...help]),
    el('dd', { className: tone ? `tone-${tone}` : '', text: isText ? value : undefined }, isText ? [] : [value]),
  ]);
}
