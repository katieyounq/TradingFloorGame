/**
 * Score bar: "Question n/total" (or another unit, e.g. "Date n/total"), a count ("Correct n", or another label such as
 * "Traded n"), and one pip per question (pending, current, correct, wrong, or skipped for a result with
 * `skipped: true`, e.g. a quote nobody traded).
 * The pips are decorative (aria-hidden); the text carries the same information.
 */
import { el } from './dom.js';

/**
 * Returns { node, update(current, results, correctCount) }. current is 1-based; results is Array<{ correct }> so
 * far (for the pips); correctCount comes from the game (roundResult), so the bar never tallies the score itself.
 */
export function createScoreBar(total, unit = 'Question', countLabel = 'Correct') {
  const questionText = el('span', { className: 'score-bar__question' });
  const correctText = el('span', { className: 'score-bar__correct' });
  const pips = Array.from({ length: total }, () => el('li', { className: 'pip' }));
  const node = el('div', { className: 'score-bar' }, [
    questionText,
    correctText,
    el('ol', { className: 'score-bar__pips', attrs: { 'aria-hidden': 'true' } }, pips),
  ]);

  function update(current, results, correctCount) {
    questionText.textContent = `${unit} ${current}/${total}`;
    correctText.textContent = `${countLabel} ${correctCount}`;
    pips.forEach((pip, i) => {
      if (i < results.length && results[i].skipped) pip.className = 'pip pip--skipped';
      else if (i < results.length) pip.className = results[i].correct ? 'pip pip--correct' : 'pip pip--wrong';
      else pip.className = i === current - 1 ? 'pip pip--current' : 'pip';
    });
  }

  return { node, update };
}
