/**
 * The dialogue box: the speaker's portrait and name, one piece of text at a time, a Next button (Space, Enter or
 * a tap anywhere on the box also advance) and, with the last piece, the choices if the conversation has any.
 * The text sits in a polite live region, so each new line is read out, speaker first, while focus stays on the
 * button.
 */
import { el, button } from '../dom.js';
import { spriteCanvas } from './sprites.js';
import { CAST } from './cast.js';
import { nameLine } from './story.js';

/**
 * @returns {{ node, open, advance, isOpen }}
 *   open(script, { onEffect(effect), onChoice(choice), onClose() }): shows a Script (see story.js). onChoice gets
 *   the chosen choice object; onClose runs when a conversation without choices ends. A script with
 *   stacked: true shows its choices as equal full-width buttons (a quest's three answers).
 */
export function createDialogue() {
  const portrait = el('div', { className: 'dialogue__portrait' });
  const name = el('p', { className: 'dialogue__name' });
  const text = el('p', { className: 'dialogue__text', attrs: { 'aria-live': 'polite' } });
  const actions = el('div', { className: 'dialogue__actions' });
  const node = el('div', { className: 'dialogue', attrs: { role: 'group', 'aria-label': 'Conversation' } }, [
    portrait,
    el('div', { className: 'dialogue__body' }, [name, text, actions]),
  ]);
  node.hidden = true;

  let script = null;
  let handlers = null;
  let index = 0;

  function finish(choice) {
    const done = handlers;
    script = null;
    handlers = null;
    node.hidden = true;
    actions.replaceChildren();
    if (choice) done.onChoice(choice);
    else done.onClose();
  }

  function show() {
    const step = script.steps[index];
    const last = index === script.steps.length - 1;
    node.classList.toggle('dialogue--narration', step.who === null);
    if (step.who === null) {
      portrait.replaceChildren();
      name.textContent = '';
    } else {
      portrait.replaceChildren(spriteCanvas(CAST[step.who].look, { crop: 'bust', scale: 4 }).node);
      name.textContent = nameLine(step.who);
    }
    portrait.hidden = step.who === null;
    name.hidden = step.who === null;
    // The speaker's name leads the line for screen readers; sighted players see it above, with the portrait.
    const speaker = step.who === null ? null
      : el('span', { className: 'visually-hidden', text: `${CAST[step.who].name}: ` });
    text.replaceChildren(...[speaker, step.text].filter(Boolean));
    if (step.effect) handlers.onEffect(step.effect);
    const choices = last && script.choices ? script.choices : null;
    const stacked = Boolean(choices) && script.stacked === true;
    const styleOf = (i) => (stacked ? 'btn btn--ghost btn--answer' : i === 0 ? 'btn btn--primary' : 'btn btn--ghost');
    const buttons = choices
      ? choices.map((choice, i) => button(choice.label, () => finish(choice), styleOf(i)))
      : [button(last ? 'Done' : 'Next ▸', advance, 'btn btn--primary')];
    actions.classList.toggle('dialogue__actions--stacked', stacked);
    actions.replaceChildren(...buttons);
    buttons[0].focus({ preventScroll: true });
    reveal();
  }

  /**
   * Keeps the whole box on screen as it grows (a quest's three answers are much taller than one line): scrolled
   * just into view when it fits the window, otherwise with its first line at the top.
   */
  function reveal() {
    const fits = node.getBoundingClientRect().height <= window.innerHeight;
    node.scrollIntoView({ block: fits ? 'nearest' : 'start' });
  }

  /** Moves to the next piece of text, or ends a conversation that has no choices. Waits at the choices. */
  function advance() {
    if (!script) return;
    if (index < script.steps.length - 1) {
      index += 1;
      show();
    } else if (!script.choices) finish(null);
  }

  function open(nextScript, nextHandlers) {
    script = nextScript;
    handlers = nextHandlers;
    index = 0;
    node.hidden = false;
    show();
  }

  // A tap anywhere on the box (not on a button) advances.
  node.addEventListener('click', (event) => {
    if (!(event.target instanceof Element) || !event.target.closest('button')) advance();
  });

  return { node, open, advance, isOpen: () => script !== null };
}
