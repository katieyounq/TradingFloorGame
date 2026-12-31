/**
 * Lesson card: the ~30-second read before a round. Back button, one heading, a few short points, an optional
 * "How to read this" box, an optional callout and one action button.
 * A point (or box line) is a string, or { lead?, text, terms? }: lead is a bold lead-in, terms are glossary ids shown
 * as labelled "?" buttons after the text.
 */
import { el, button, backButton, heading } from './dom.js';
import { termRow } from './termHelp.js';

/** One line: an optional bold lead-in, the text and its term buttons, as the children of an <li> or <p>. */
function lineChildren(line) {
  const { lead = '', text, terms = [] } = typeof line === 'string' ? { text: line } : line;
  return [
    lead ? el('strong', { text: lead }) : null,
    lead ? ' ' : null,
    text,
    terms.length ? termRow(terms) : null,
  ];
}

/**
 * The "How to read this" box: { title, lines, example?: { text, lines } } -> <section> with an h2, a list and a
 * worked example (its intro paragraph and steps).
 */
function explainerBox({ title, lines, example = null }) {
  return el('section', { className: 'explainer', attrs: { 'aria-labelledby': 'explainer-title' } }, [
    el('h2', { className: 'explainer__title', text: title, attrs: { id: 'explainer-title' } }),
    el('ul', { className: 'explainer__lines' }, lines.map((line) => el('li', {}, lineChildren(line)))),
    example ? el('div', { className: 'term-example' }, [
      el('h3', { className: 'term-example__title', text: 'Example' }),
      el('p', { text: example.text }),
      el('ul', { className: 'explainer__steps' }, example.lines.map((text) => el('li', { text }))),
    ]) : null,
  ]);
}

/** Returns the lesson screen element. explainer: optional box shown after the points (see explainerBox);
 * callout: a line like a point (string or { text, terms }). */
export function lessonCard({
  eyebrow, title, points, explainer = null, callout = '', actionLabel, onAction, onBack,
}) {
  return el('section', { className: 'screen' }, [
    backButton(onBack),
    el('header', { className: 'screen__header' }, [
      el('p', { className: 'eyebrow', text: eyebrow }),
      heading(1, title),
    ]),
    el('ul', { className: 'lesson__points' }, points.map((point) => el('li', {}, lineChildren(point)))),
    explainer ? explainerBox(explainer) : null,
    callout ? el('p', { className: 'callout' }, lineChildren(callout)) : null,
    button(actionLabel, onAction, 'btn btn--primary btn--wide'),
  ]);
}
