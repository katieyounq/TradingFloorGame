/**
 * Term help: a small "?" button next to a term that opens its explanation from the glossary in a native modal
 * <dialog> (title, paragraphs, worked example, Close). Escape, Close or a click on the backdrop closes it; focus
 * moves into the dialog and returns to the "?" afterwards. While the dialog is open, key presses stay inside it, so a
 * level's keyboard shortcuts behind it don't fire. closeTerm() closes it when the screen changes or a timer runs out.
 *
 * One "?" per term per screen: watchTermDuplicates(root) shows only the first visible "?" of each term and hides the
 * rest (it re-checks whenever elements are added or removed or a panel is shown or hidden; text-only changes such as
 * a countdown's tick are ignored).
 */
import { el } from './dom.js';
import { GLOSSARY } from './glossary.js';

let dialog = null;
let parts = null; // { title, content, close } of the dialog
let opener = null;

/** The glossary entry for `id`; throws on an unknown id so a typo fails loudly in development. */
function termEntry(id) {
  const term = GLOSSARY[id];
  if (!term) throw new Error(`Unknown glossary term: ${id}`);
  return term;
}

/**
 * A worked example block: an "Example" heading, its paragraphs and, optionally, a list of steps. Shared by the
 * explanations here and the Level 1 lesson box.
 */
export function termExample(paragraphs, steps = []) {
  return el('div', { className: 'term-example' }, [
    el('h3', { className: 'term-example__title', text: 'Example' }),
    ...paragraphs.map((text) => el('p', { text })),
    steps.length ? el('ul', { className: 'term-example__steps' }, steps.map((text) => el('li', { text }))) : null,
  ]);
}

/** The explanation of one term as elements: its paragraphs, then its worked example (if any). */
export function termExplanation(id) {
  const { body, example } = termEntry(id);
  return [...body.map((text) => el('p', { text })), example ? termExample(example) : null].filter(Boolean);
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
    if (back && back.isConnected && !back.hidden) back.focus();
    else document.querySelector('[data-screen-heading]')?.focus();
  });
  parts = { title, content, close };
  document.body.append(dialog);
  return dialog;
}

/** Opens the explanation of term `id`; focus returns to `from` when it closes. */
function openTerm(id, from) {
  const term = termEntry(id);
  const box = getDialog();
  parts.title.textContent = term.title;
  parts.content.replaceChildren(...termExplanation(id));
  opener = from;
  if (!box.open) box.showModal();
  box.scrollTop = 0;
  parts.close.focus();
}

/** Closes the explanation dialog if it is open (screen change, round timer ran out). */
export function closeTerm() {
  if (dialog && dialog.open) dialog.close();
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

/**
 * True when a "?" sits inside a hidden panel: an ancestor above it has `hidden`. Its own term row doesn't count (rows
 * are hidden here only when all their buttons are duplicates).
 */
function inHiddenPanel(node) {
  let parent = node.parentElement;
  if (parent && parent.classList.contains('term-row')) parent = parent.parentElement;
  return Boolean(parent && parent.closest('[hidden]'));
}

/**
 * Shows the first visible "?" of each term inside `root` and hides later ones. A focused "?" that becomes a
 * duplicate hands focus to the visible one; a term row whose buttons are all hidden is hidden too.
 */
function dedupe(root) {
  const first = new Map(); // term id -> the visible "?" kept
  const buttons = [...root.querySelectorAll('[data-term]')];
  for (const node of buttons) {
    if (inHiddenPanel(node)) continue;
    const id = node.getAttribute('data-term');
    const duplicate = first.has(id);
    if (!duplicate) first.set(id, node);
    if (node.hidden !== duplicate) {
      if (duplicate && node === document.activeElement) first.get(id).focus();
      node.hidden = duplicate;
    }
  }
  for (const row of root.querySelectorAll('.term-row')) {
    const empty = ![...row.children].some((button) => !button.hidden);
    if (row.hidden !== empty) row.hidden = empty;
  }
}

/** True for a mutation that can change which "?" is first: elements added or removed, or `hidden` toggled. */
const relevant = (record) => record.type === 'attributes'
  || [...record.addedNodes, ...record.removedNodes].some((node) => node.nodeType === Node.ELEMENT_NODE);

/**
 * Keeps one "?" per term visible in `root` (the app's screen container) as screens and panels change, and closes
 * the explanation if the "?" that opened it leaves the screen.
 */
export function watchTermDuplicates(root) {
  const observer = new MutationObserver((records) => {
    if (!records.some(relevant)) return;
    // The round moved on under the dialog (its "?" was removed or hidden): close the stale explanation.
    if (dialog && dialog.open && opener && (!opener.isConnected || inHiddenPanel(opener))) closeTerm();
    dedupe(root);
  });
  observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
}
