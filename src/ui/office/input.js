/**
 * Walking input for the office: arrow keys and WASD, and the on-screen arrow pad. One press is one step; holding
 * repeats after a short pause. The office screen asks next(now) each frame for the direction to step in.
 */
import { el } from '../dom.js';

const KEY_DIRECTIONS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right',
};
/** How long a direction must be held before steps repeat, in ms. */
const HOLD_MS = 220;
const MAX_QUEUED = 2;

/** True when the event's target is a control that uses the key itself (Space or Enter on a button). */
function onControl(event) {
  const { target } = event;
  return target instanceof Element && target.closest('button, a, input, select, textarea, summary') !== null;
}

/**
 * @param {object} options
 *   isBusy(): true while a dialogue, panel or ride is open (walking keys are then left alone, unless
 *     onWalkAway takes them)
 *   onWalkAway(): a direction was pressed while busy; returns true if that closed what was open (a small panel
 *     beside the map, such as the elevator's), so the player walks away from it with the same key
 *   onManual(): a direction was pressed (cancels a tap-to-walk)
 *   onInteract(): Space or Enter away from any button, while not busy
 *   onAdvance(): Space or Enter away from any button, while busy
 *   onEscape(): Escape while busy
 * @returns {{ next, clear, pad, detach }} pad: the on-screen arrow buttons (an element)
 */
export function createInput({ isBusy, onManual, onInteract, onAdvance, onEscape, onWalkAway = () => false }) {
  const held = []; // directions held down, most recent last
  const downAt = {};
  let taps = [];

  function press(direction) {
    if (held.includes(direction)) return;
    held.push(direction);
    downAt[direction] = performance.now();
    if (taps.length < MAX_QUEUED) taps.push(direction);
    onManual();
  }

  function release(direction) {
    const index = held.indexOf(direction);
    if (index >= 0) held.splice(index, 1);
  }

  function clear() {
    held.length = 0;
    taps = [];
  }

  /** The direction to step in now, or null: a fresh press first, then a direction held long enough. */
  function next(now) {
    if (taps.length) return taps.shift();
    const direction = held[held.length - 1];
    return direction && now - downAt[direction] >= HOLD_MS ? direction : null;
  }

  function onKeyDown(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const direction = KEY_DIRECTIONS[event.key];
    const confirm = event.key === ' ' || event.key === 'Enter';
    if (confirm && event.repeat) {
      // A held Enter or Space does nothing: it must not run through a conversation or press the button that
      // the first press moved focus to.
      event.preventDefault();
      return;
    }
    const typing = event.target instanceof Element && event.target.closest('input, select, textarea') !== null;
    if (isBusy()) {
      if (event.key === 'Escape') onEscape();
      else if (confirm && !onControl(event)) {
        onAdvance();
        event.preventDefault();
      } else if (direction && !typing && !event.repeat && onWalkAway()) {
        event.preventDefault();
        press(direction);
      }
      return;
    }
    if (direction) {
      if (typing) return;
      event.preventDefault();
      if (!event.repeat) press(direction);
    } else if (confirm && !onControl(event)) {
      event.preventDefault();
      onInteract();
    }
  }

  function onKeyUp(event) {
    const direction = KEY_DIRECTIONS[event.key];
    if (direction) release(direction);
  }

  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clear);

  const ARROWS = { up: '▲', left: '◀', right: '▶', down: '▼' };
  function padButton(direction) {
    const node = el('button', {
      className: `dpad__button dpad__button--${direction}`,
      text: ARROWS[direction],
      attrs: { type: 'button', 'aria-label': `Walk ${direction}` },
    });
    node.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      if (!isBusy()) press(direction);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((type) => node.addEventListener(type, () => {
      release(direction);
    }));
    // Keyboard activation (no pointer involved): one step.
    node.addEventListener('click', (event) => {
      if (event.detail === 0 && !isBusy()) {
        press(direction);
        release(direction);
      }
    });
    node.addEventListener('contextmenu', (event) => event.preventDefault());
    return node;
  }
  const pad = el('div', { className: 'dpad', attrs: { role: 'group', 'aria-label': 'Walk' } },
    ['up', 'left', 'right', 'down'].map(padButton));

  function detach() {
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', clear);
  }

  return { next, clear, pad, detach };
}
