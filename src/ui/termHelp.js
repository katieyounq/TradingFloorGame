/**
 * Term help: a small "?" button next to a term that opens its explanation from the glossary in a native modal
 * <dialog> (title, paragraphs, worked example, Close). Escape, Close or a click on the backdrop closes it; focus
 * moves into the dialog and returns to the "?" afterwards. While the dialog is open, key presses stay inside it, so a
 * level's keyboard shortcuts behind it don't fire.
 *
 * One "?" per term per screen: watchTermDuplicates(root) shows only the first visible "?" of each term and hides the
 * rest (it re-checks whenever the screen changes, e.g. a reveal appears or a hidden panel is shown).
 */
import { el } from './dom.js';
import { GLOSSARY } from './glossary.js';

let dialog = null;
let parts = null; // { title, content, close } of the dialog
let opener = null;

/** The glossary entry for `id`; throws on an unknown id so a typo fails loudly in development. */
export function termEntry(id) {
  const term = GLOSSARY[id];
  if (!term) throw new Error(`Unknown glossary term: ${id}`);
  return term;
}

/**
 * The explanation of one term as elements: its paragraphs, then the worked example (if any) under a heading of
 * `exampleLevel` (h3 by default). Shared by the dialog and the Glossary screen.
 */
export function termExplanation(id, exampleLevel = 3) {
  const { body, example } = termEntry(id);
  const nodes = body.map((text) => el('p', { text }));
  if (example) {
    nodes.push(el('div', { className: 'term-example' }, [
      el(`h${exampleLevel}`, { className: 'term-example__title', text: 'Example' }),
      ...example.map((text) => el('p', { text })),
    ]));
  }
  return nodes;
}

/** Builds the single shared dialog the first time it is needed. */
function getDialog() {
  if (dialog) return dialog;
  const title = el('h2', { className: 'term-dialog__title', attrs: { id: 'term-dialog-title' } });
  const content = el('div', { className: 'term-dialog__content' });
  const close = el('button', {
    className: 'btn btn--ghost term-dialog__close',
    text: 'Close',
    attrs: { type: 'button' },
    onClick: () => dialog.close(),
  });
  dialog = el('dialog', {
    className: 'term-dialog',
    attrs: { 'aria-labelledby': 'term-dialog-title' },
  }, [
    el('div', { className: 'term-dialog__inner' }, [
      el('div', { className: 'term-dialog__head' }, [title, close]),
      content,
    ]),
  ]);
  dialog.addEventListener('keydown', (event) => event.stopPropagation());
  // A click on the backdrop lands on the <dialog> itself (its content sits in __inner).
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    const back = opener;
    opener = null;
    if (back && back.isConnected) back.focus();
    else document.querySelector('[data-screen-heading]')?.focus();
  });
  parts = { title, content, close };
  document.body.append(dialog);
  return dialog;
}

/** Opens the explanation of term `id`; focus returns to `from` when it closes. */
export function openTerm(id, from = null) {
  const term = termEntry(id);
  const box = getDialog();
  parts.title.textContent = term.title;
  parts.content.replaceChildren(...termExplanation(id));
  opener = from;
  if (!box.open) box.showModal();
  box.scrollTop = 0;
  parts.close.focus();
}

/**
 * The "?" button for term `id` (accessible name "What is <title>?"). With `labelled`, the button also shows the
 * term's title ("DV01 ?"), for rows of terms where a bare "?" would be ambiguous. The button's box is at least
 * 44 × 44 px; the visible glyph is smaller (styles/base.css).
 */
export function termHelp(id, { labelled = false } = {}) {
  const { title } = termEntry(id);
  const node = el('button', {
    className: labelled ? 'term-help term-help--labelled' : 'term-help',
    attrs: { type: 'button', 'aria-label': `What is ${title}?`, 'aria-haspopup': 'dialog', 'data-term': id },
  }, [
    el('span', { className: 'term-help__face', attrs: { 'aria-hidden': 'true' } }, [
      labelled ? el('span', { className: 'term-help__label', text: title }) : null,
      el('span', { className: 'term-help__glyph', text: '?' }),
    ]),
  ]);
  node.addEventListener('click', () => openTerm(id, node));
  return node;
}

/** A row of labelled term buttons (e.g. after a lesson point, or under a round's reveal). */
export function termRow(ids) {
  return el('span', { className: 'term-row' }, ids.map((id) => termHelp(id, { labelled: true })));
}

/** Shows the first visible "?" of each term inside `root` and hides later ones. */
function dedupe(root) {
  const seen = new Set();
  for (const node of root.querySelectorAll('[data-term]')) {
    // Inside a hidden panel: not visible, so it neither counts as first nor needs changing.
    if (node.parentElement && node.parentElement.closest('[hidden]')) continue;
    const id = node.getAttribute('data-term');
    const duplicate = seen.has(id);
    seen.add(id);
    if (node.hidden !== duplicate) node.hidden = duplicate;
  }
}

/** Keeps one "?" per term visible in `root` (the app's screen container) as screens and panels change. */
export function watchTermDuplicates(root) {
  const observer = new MutationObserver(() => dedupe(root));
  observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
}
