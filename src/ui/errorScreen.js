/**
 * Friendly error screen: shown instead of a blank page when a screen fails to build or one of the game's
 * own errors escapes while playing (a round generator or engine call that throws). Neutral, calm words that fit a
 * menu, a round or the exam, and two ways on; never the error itself (no stack traces for players: the router logs
 * build errors to the console for developers).
 */
import { el, button, heading } from './dom.js';

/** onRetry: start again (a fresh round); onBack: leave; backLabel: text of the back button. Returns a <section>. */
export function errorScreen({ onRetry, onBack, backLabel }) {
  return el('section', { className: 'screen' }, [
    el('header', { className: 'screen__header' }, [
      el('p', { className: 'eyebrow', text: 'Hold on' }),
      heading(1, 'Something went wrong'),
    ]),
    el('p', { className: 'lead', text: 'Try again: starting afresh usually fixes it. Your saved progress is safe.' }),
    el('div', { className: 'actions' }, [
      button('Retry', onRetry),
      button(backLabel, onBack, 'btn btn--ghost'),
    ]),
  ]);
}
