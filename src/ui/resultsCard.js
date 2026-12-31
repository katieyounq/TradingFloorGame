/**
 * Results screen: score headline, pass/fail verdict, a few stats, the debrief and action buttons.
 */
import { el, heading } from './dom.js';
import { statItem } from './stats.js';
import { play } from './sound.js';

/**
 * stats: Array<{ label, value, tone?: 'gain' | 'loss' }>; debrief: string[] (1–2 lines);
 * actions: HTMLElement[] (buttons); details: optional element (e.g. a table) shown between the headline and the stats.
 * Returns the results screen element; plays the level-passed tone when passed (if sound is on).
 */
export function resultsCard({ eyebrow, score, passed, verdict, details = null, stats, debrief, note = '', actions }) {
  if (passed) play('passed');
  return el('section', { className: 'screen' }, [
    el('header', { className: 'screen__header' }, [
      el('p', { className: 'eyebrow', text: eyebrow }),
      heading(1, score),
      el('p', { className: passed ? 'verdict verdict--pass' : 'verdict verdict--fail', text: verdict }),
    ]),
    details,
    el('dl', { className: 'stats' }, stats.map(statItem)),
    el('div', { className: 'debrief' }, [
      el('h2', { text: 'Debrief' }),
      ...debrief.map((text) => el('p', { text })),
    ]),
    note ? el('p', { className: 'muted', text: note }) : null,
    el('div', { className: 'actions' }, actions),
  ]);
}
