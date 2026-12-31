/**
 * Lesson card: the ~30-second read before a round. Back button, one heading, a few short points, an optional
 * callout and one action button.
 */
import { el, button, backButton, heading } from './dom.js';

/** Returns the lesson screen element. */
export function lessonCard({ eyebrow, title, points, callout = '', actionLabel, onAction, onBack }) {
  return el('section', { className: 'screen' }, [
    backButton(onBack),
    el('header', { className: 'screen__header' }, [
      el('p', { className: 'eyebrow', text: eyebrow }),
      heading(2, title),
    ]),
    el('ul', { className: 'lesson__points' }, points.map((text) => el('li', { text }))),
    callout ? el('p', { className: 'callout', text: callout }) : null,
    button(actionLabel, onAction, 'btn btn--primary btn--wide'),
  ]);
}
