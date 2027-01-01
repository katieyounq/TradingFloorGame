/**
 * The drill's number pad: a read-only display and buttons for 0–9, the decimal point, the minus sign, delete,
 * Enter and (tier 3) Skip. It is built from buttons, never an <input>, so a phone does not open its own keyboard.
 * The pad only edits text; whether the text is a right answer is the game module's business.
 */
import { el } from '../dom.js';

const MAX_LENGTH = 12;
const MINUS = '\u2212';
const KEY_ROWS = [['7', '8', '9'], ['4', '5', '6'], ['1', '2', '3']];

/**
 * @param {object} options
 * @param {boolean} options.withSkip adds the Skip key (tier 3)
 * @param {(typed: string) => void} options.onEnter called with what has been typed ('' if nothing)
 * @param {() => void} options.onSkip
 * @returns {{ node: HTMLElement, press: (key: string) => boolean, clear: () => void,
 *   setLocked: (locked: boolean) => void }} press takes '0'–'9', '.', '-', 'Backspace' or 'Enter' (the names of
 *   the hardware keys) and returns whether it was one of those; a locked pad ignores every key.
 */
export function createKeypad({ withSkip, onEnter, onSkip }) {
  let typed = '';
  let locked = false;
  const shown = el('span', { className: 'drill-display__typed', attrs: { 'aria-live': 'polite' } });
  const empty = el('span', {
    className: 'drill-display__empty', text: 'Your answer', attrs: { 'aria-hidden': 'true' },
  });
  const display = el('p', { className: 'drill-display' }, [
    el('span', { className: 'visually-hidden', text: 'Typed so far: ' }), shown, empty,
  ]);

  function show() {
    shown.textContent = typed.replace('-', MINUS);
    empty.hidden = typed !== '';
  }

  function edit(key) {
    if (key === 'Backspace') typed = typed.slice(0, -1);
    else if (key === '-') typed = typed.startsWith('-') ? typed.slice(1) : `-${typed}`;
    else if (typed.length >= MAX_LENGTH || (key === '.' && typed.includes('.'))) return;
    else typed += key;
    show();
  }

  function press(key) {
    const known = key === 'Enter' || key === 'Backspace' || /^[0-9.-]$/.test(key);
    if (!known || locked) return known;
    if (key === 'Enter') onEnter(typed);
    else edit(key);
    return true;
  }

  const keys = [];
  function keyButton(label, onClick, { name = '', modifier = '' } = {}) {
    const node = el('button', {
      className: modifier ? `drill-key drill-key--${modifier}` : 'drill-key',
      text: label,
      attrs: name ? { type: 'button', 'aria-label': name } : { type: 'button' },
      onClick: () => { if (!locked) onClick(); },
    });
    keys.push(node);
    return node;
  }
  const typing = (label, key = label, name = '') => keyButton(label, () => press(key), { name, modifier: 'sign' });
  const digit = (label) => keyButton(label, () => press(label));

  const pad = el('div', { className: 'drill-keypad', attrs: { role: 'group', 'aria-label': 'Number pad' } }, [
    ...KEY_ROWS[0].map(digit), typing('⌫', 'Backspace', 'Delete'),
    ...KEY_ROWS[1].map(digit), typing(MINUS, '-', 'Minus'),
    ...KEY_ROWS[2].map(digit), typing('.', '.', 'Decimal point'),
    withSkip ? keyButton('Skip', onSkip, { modifier: 'skip' }) : null,
    keyButton('0', () => press('0'), { modifier: withSkip ? '' : 'double' }),
    keyButton('Enter', () => press('Enter'), { modifier: 'enter' }),
  ]);
  show();

  return {
    node: el('div', { className: 'drill-entry' }, [display, pad]),
    press,
    clear() {
      typed = '';
      show();
    },
    setLocked(value) {
      locked = value;
      // aria-disabled, not disabled: a key that has keyboard focus keeps it from one question to the next.
      keys.forEach((key) => key.setAttribute('aria-disabled', String(locked)));
    },
  };
}
