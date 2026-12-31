/**
 * The machinery every level shares, so a level file only holds what is particular to its concept.
 * Progress rules (best score, unlocking) live in the contract's recordResult; this file only calls it.
 *
 * Round helpers:   newSeed, liveRegion, bindKeys, revealBlock, markPick, goToDesk
 * Results helpers: finishLevel, verdictLine, resultActions, saveNote
 */
import { loadProgress, saveProgress, recordResult } from '../contracts.js';
import { el, button } from '../ui/dom.js';
import { getStorage } from '../ui/storage.js';
import { play } from '../ui/sound.js';

/**
 * A fresh seed for a new round: a random positive 31-bit integer from the browser's CSPRNG, so a round can't be
 * rebuilt from the clock.
 */
export function newSeed() {
  const draw = new Uint32Array(1);
  crypto.getRandomValues(draw);
  return (draw[0] >>> 1) || 1;
}

/** Opens a desk's level list (back buttons and lesson cards). */
export function goToDesk(nav, deskId) {
  nav.go('levels', { deskId });
}

/** Visually hidden polite status region: set its textContent to announce a reveal. */
export function liveRegion() {
  return el('div', { className: 'visually-hidden', attrs: { 'aria-live': 'polite', role: 'status' } });
}

/**
 * Listens for plain (non-repeated, unmodified) key presses on the document until the screen is left.
 * handler(key) returns true if it used the key (the browser default is then prevented).
 */
export function bindKeys(nav, handler) {
  function onKey(event) {
    if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    if (handler(event.key)) event.preventDefault();
  }
  document.addEventListener('keydown', onKey);
  nav.onLeave(() => document.removeEventListener('keydown', onKey));
}

/**
 * The per-question reveal: "✓ Correct" / "✗ Wrong" (or "✗ Time's up"), a why line, optional extra elements, and
 * the Next / See results button. Returns { children, next, verdict }: put `children` in the reveal container,
 * focus `next`, and use `verdict` (plain text) in the live announcement. Plays the right or wrong tone (if sound
 * is on).
 * labels: { right, wrong } replace "Correct" / "Wrong".
 */
export function revealBlock({
  correct, timedOut = false, why, extra = [], isLast, nextLabel, onNext, onFinish,
  labels = { right: 'Correct', wrong: 'Wrong' },
}) {
  let verdict = correct ? labels.right : labels.wrong;
  if (timedOut) verdict = 'Time\'s up';
  const next = button(isLast ? 'See results' : nextLabel, isLast ? onFinish : onNext, 'btn btn--primary btn--wide');
  play(correct ? 'correct' : 'wrong');
  const children = [
    el('p', {
      className: correct ? 'reveal__verdict tone-gain' : 'reveal__verdict tone-loss',
      text: `${correct ? '✓' : '✗'} ${verdict}`,
    }),
    el('p', { className: 'reveal__rule', text: why }),
    ...extra.filter(Boolean),
    next,
  ];
  return { children, next, verdict };
}

/**
 * Marks one choice button after a pick: disables it, outlines the best answer (pick--best) and a wrong pick
 * (pick--wrong), and fills its tag slot with bestLabel and/or "Your pick".
 */
export function markPick({ node, tags, isBest, isPick, bestLabel }) {
  node.disabled = true;
  node.classList.toggle('pick--best', isBest);
  node.classList.toggle('pick--wrong', isPick && !isBest);
  const tagText = [isBest ? bestLabel : '', isPick ? 'Your pick' : ''].filter(Boolean);
  tags.replaceChildren(...tagText.map((text) => el('span', { className: 'tag', text })));
}

/** Records a finished round and saves it. Returns { progress, saved }. */
export function finishLevel(level, { correct, passed }) {
  const storage = getStorage();
  const progress = recordResult(loadProgress(storage), level, { correct, passed });
  return { progress, saved: saveProgress(storage, progress) };
}

/**
 * Results verdict: "Passed: <rule>. <unlocked>" or "Not yet: <notYet>.".
 * unlocked defaults to "Level <level + 1> unlocked."
 */
export function verdictLine({ passed, level, rule, notYet, unlocked = `Level ${level + 1} unlocked.` }) {
  return passed ? `Passed: ${rule}. ${unlocked}` : `Not yet: ${notYet}.`;
}

/**
 * Results buttons: Retry, Next level (only if passed) and Back to levels. `next` overrides the Next button
 * ({ label, go }) for the last level of a desk.
 */
export function resultActions(nav, { level, deskId, retryScreen, passed, next = null }) {
  const actions = [button('Retry', () => nav.go(retryScreen))];
  if (passed) {
    const nextButton = next || { label: 'Next level', go: () => nav.go('level', { levelNumber: level + 1 }) };
    actions.push(button(nextButton.label, nextButton.go));
  }
  actions.push(button('Back to levels', () => goToDesk(nav, deskId), 'btn btn--ghost'));
  return actions;
}

/** Note for the results screen when saving failed. */
export function saveNote(saved) {
  return saved ? '' : 'Progress could not be saved in this browser.';
}
