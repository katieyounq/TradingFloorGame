/**
 * The machinery every level shares, so a level file only holds what is particular to its concept.
 * Progress rules (best score, unlocking) live in the contract's recordResult; this file only calls it.
 *
 * Round helpers:   newSeed, liveRegion, bindKeys, revealBlock, markPick, toOffice
 * Results helpers: finishLevel, verdictLine, resultActions, saveNote
 */
import { loadProgress, saveProgress, recordResult, loadPlayer, savePlayer, payForLevel } from '../contracts.js';
import { el, button } from '../ui/dom.js';
import { getStorage, isPersistent, NOT_SAVED_NOTE } from '../ui/storage.js';
import { play } from '../ui/sound.js';
import { payText, nextStepText } from '../ui/office/story.js';

/**
 * A fresh seed for a new round: a random positive 31-bit integer from the browser's CSPRNG, so a round can't be
 * rebuilt from the clock.
 */
export function newSeed() {
  const draw = new Uint32Array(1);
  crypto.getRandomValues(draw);
  return (draw[0] >>> 1) || 1;
}

/** Goes back to the office, where the player left it (back buttons, lesson cards, results). */
export function toOffice(nav) {
  nav.go('office');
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

/**
 * Records a finished round, pays the player for it (once per round: the results screen calls this when it is
 * built) and saves both. Returns { progress, saved, reward }: reward is the results card's cash box,
 * { headline, why, next } (next: who to see now, after a pass; otherwise '').
 */
export function finishLevel(level, { correct, passed }) {
  const storage = getStorage();
  const progress = recordResult(loadProgress(storage), level, { correct, passed });
  const { player, pay } = payForLevel(loadPlayer(storage), level, { correct, passed });
  const saved = [saveProgress(storage, progress), savePlayer(storage, player)].every(Boolean);
  const reward = { ...payText(pay, passed, player.cash), next: passed ? nextStepText(progress, player) : '' };
  return { progress, saved, reward };
}

/** Results verdict: "Passed: <rule>." (plus `unlocked`, if given) or "Not yet: <notYet>.". */
export function verdictLine({ passed, rule, notYet, unlocked = '' }) {
  if (!passed) return `Not yet: ${notYet}.`;
  return unlocked ? `Passed: ${rule}. ${unlocked}` : `Passed: ${rule}.`;
}

/** Results buttons: Retry (a fresh round) and Back to the office. */
export function resultActions(nav, retryScreen) {
  return [
    button('Retry', () => nav.go(retryScreen), 'btn btn--ghost'),
    button('Back to the office', () => toOffice(nav)),
  ];
}

/** Note for the results screen when the result could not be saved in the browser ('' when it was). */
export function saveNote(saved) {
  return saved && isPersistent() ? '' : NOT_SAVED_NOTE;
}
