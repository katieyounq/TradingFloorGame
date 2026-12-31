/** Shared final-exam test helpers: play a day with a policy, and the calibration policies of spec section 9. */
import { createExamDay, startExam, currentEvent, decide, markBook } from '../src/game/finalExam.js';
import { createRng } from '../src/sim/random.js';

export const SCHEDULED = new Set(['cpi', 'payrolls', 'fomc', 'fedChair']);

/** Plays a day with a policy (state, view, rng) -> choiceId; returns the day, the final state and every step. */
export function play(seed, policy, rng = createRng(seed * 7 + 1)) {
  const day = createExamDay(seed);
  let state = startExam(day);
  const steps = [];
  while (currentEvent(state)) {
    const view = currentEvent(state);
    const choiceId = policy(state, view, rng);
    const result = decide(state, choiceId);
    steps.push({ before: state, view, choiceId, ...result });
    state = result.state;
  }
  return { day, state, steps };
}

/** Every choice of the current event decided on the same state (pure, so this is safe). */
export const tryAll = (state, view) => view.choices.map((c) => ({ id: c.id, ...decide(state, c.id) }));
export const holdPolicy = (state, view) => view.choices[0].id;

export const POLICIES = {
  perfect: (state, view) => (state.stoppedOut ? 'hold' : tryAll(state, view).find((r) => r.feedback.quality === 'best').id),
  /** Section 9 "simple rules", including the cut before the geopolitical headline. */
  simple: (state, view) => {
    const book = markBook(state);
    const ids = view.choices.map((c) => c.id);
    if (state.stoppedOut) return 'hold';
    if (SCHEDULED.has(view.kind) || view.kind === 'geopolitics') return book.dv01 > 0.75 * 12000 ? 'cutHalf' : 'hold';
    if (view.kind === 'downgrade') return ids.includes('sellToLimit') ? 'sellToLimit' : 'hold';
    if (view.kind === 'equityShock') {
      if (Math.abs(book.vega) > 0.8 * 15000) return 'buyHalfCalls';
      return Math.abs(book.delta) > 3 ? 'rehedge' : 'hold';
    }
    if (view.kind === 'client') return 'takeHedge';
    return Math.abs(book.delta) > 3 ? 'rehedge' : 'hold';
  },
  expensive: (state, view) => tryAll(state, view).reduce((a, b) => (b.feedback.cost > a.feedback.cost ? b : a)).id,
  random: (state, view, rng) => view.choices[Math.floor(rng.next() * view.choices.length)].id,
  nothing: holdPolicy,
};
