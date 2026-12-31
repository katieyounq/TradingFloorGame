/**
 * Level 7 "Greek Gym": lesson card, 12 simulated days (trade whole units of three instruments to bring delta,
 * gamma and vega inside their bands, then hold through the day's index move) and results. Every Greek, band and
 * check comes from the contract (round fields, positionGreeks, bandCheck, greekGymResult); this file only formats
 * it and picks the words. The position (whole units per instrument) is UI state.
 */
import { GREEK_GYM, INDEX, createGreekGymRound, positionGreeks, bandCheck, greekGymResult } from '../contracts.js';
import { el, button, backButton, heading } from '../ui/dom.js';
import { lessonCard } from '../ui/lessonCard.js';
import { termHelp, termRow } from '../ui/termHelp.js';
import { resultsCard } from '../ui/resultsCard.js';
import { createScoreBar } from '../ui/scoreBar.js';
import { createStepper } from '../ui/stepper.js';
import { createGreeksDashboard } from '../ui/greeksDashboard.js';
import { dataTable } from '../ui/table.js';
import {
  newSeed, goToDesk, liveRegion, revealBlock, finishLevel, verdictLine, resultActions, saveNote,
} from './shared.js';
import {
  formatIndexQuote, formatQuantity, formatSigned, formatSignedDollars, formatDollars, plural,
} from '../ui/format.js';

const LEVEL = 7;
const DESK = 'options';
const BAND_KEYS = ['delta', 'gamma', 'vega'];
const MAX_UNITS = 500; // stepper bound per instrument (UI input sanity; well beyond any position the bands need)

const fmtDelta = (v, unsigned) => `${unsigned ? Math.abs(v).toFixed(1) : formatSigned(v, 1)} units`;
const fmtGamma = (v, unsigned) => (unsigned ? Math.abs(v).toFixed(3) : formatSigned(v, 3));
const fmtVega = (v, unsigned) => (unsigned ? formatDollars(Math.abs(v)) : formatSignedDollars(v));
const GREEKS = [
  { key: 'delta', label: 'Delta (index units)', term: 'delta', format: fmtDelta },
  { key: 'gamma', label: 'Gamma (units per index point)', term: 'gamma', format: fmtGamma },
  { key: 'vega', label: 'Vega ($ per vol point)', term: 'vega', format: fmtVega },
];
const NAMES = { delta: 'Delta', gamma: 'Gamma', vega: 'Vega' };
const marks = (check) => BAND_KEYS.map((k) => `${NAMES[k]} ${check[k] ? '✓' : '✗'}`).join(' · ');

function lessonScreen(nav) {
  return lessonCard({
    eyebrow: 'Level 7 · Options desk',
    title: 'Greek Gym',
    points: [
      { text: `Delta: how many index units your book acts like. +6 = like owning 6 units of the ${INDEX.name}. `
        + 'Index units have delta 1 and nothing else.', terms: ['greeks', 'delta', 'index-unit'] },
      { text: 'Gamma: how much delta changes per 1-point index move. The short-dated at-the-money option carries the '
        + 'most.', terms: ['gamma', 'index-point', 'moneyness'] },
      { text: 'Vega: dollars made per 1 vol point rise in implied vol. The long-dated option carries the most (and '
        + 'little gamma).', terms: ['vega', 'vol-point', 'implied-vol'] },
      { text: 'Theta: dollars per day of time decay. Long options pay it; short options earn it.', terms: ['theta'] },
      { text: 'Order: set vega with the long-dated option, gamma with the short-dated one, then fix delta with index '
        + 'units. Bands are checked after each day\'s move, so big gamma makes delta drift out.',
      terms: ['target-band'] },
    ],
    callout: `${GREEK_GYM.steps} days. Trade, then hold through the day. Pass: all three Greeks in band after `
      + `at least ${GREEK_GYM.passSteps} of ${GREEK_GYM.steps} moves.`,
    actionLabel: 'Start the day',
    onAction: () => nav.go('greekGym.round'),
    onBack: () => goToDesk(nav, DESK),
  });
}

/** Per-unit Greeks of one instrument at a step, as a short line (from positionGreeks with 1 unit). */
function perUnitText(round, instrument, step) {
  const unit = Object.fromEntries(round.instruments.map((i) => [i.id, i.id === instrument.id ? 1 : 0]));
  const g = positionGreeks(round, unit, step);
  return `Per unit: Δ ${formatSigned(g.delta, 2)} · Γ ${formatSigned(g.gamma, 4)} · vega `
    + `${formatSignedDollars(g.vega)} · theta ${formatSignedDollars(g.theta)}/day`;
}

function roundScreen(nav) {
  const round = createGreekGymRound(newSeed());
  const position = { ...round.startPosition };
  const outcomes = []; // { step, position, after, check }
  let step = 0;
  let trading = false;

  const scoreBar = createScoreBar(GREEK_GYM.steps, 'Day', 'In band');
  const title = heading(1, '');
  const indexLine = el('p', { className: 'question__move' });
  const dashboard = createGreeksDashboard({
    greeks: GREEKS, targets: round.targets, bands: round.bands, caption: 'Your Greeks now',
  });
  const thetaText = el('span');
  const theta = el('p', { className: 'muted' }, [thetaText, termHelp('theta')]);
  const perUnit = {};
  const steppers = round.instruments.map((instrument) => {
    perUnit[instrument.id] = el('span', { className: 'alloc__facts' });
    const stepper = createStepper({
      label: instrument.label,
      value: position[instrument.id] ?? 0,
      steps: [1, 10],
      labelHidden: true,
      format: formatQuantity,
      limits: () => ({ min: -MAX_UNITS, max: MAX_UNITS }),
      onChange: (q) => {
        position[instrument.id] = q;
        refresh();
      },
    });
    return { instrument, stepper };
  });
  const trades = el('ul', { className: 'alloc' }, steppers.map(({ instrument, stepper }) => el('li', {
    className: 'alloc__row',
  }, [
    el('div', { className: 'alloc__info' }, [
      el('span', { className: 'alloc__name', text: instrument.label }),
      perUnit[instrument.id],
    ]),
    stepper.node,
  ])));
  const hold = button('Hold through the next day', () => holdDay(), 'btn btn--primary btn--wide');
  const tradePanel = el('div', { className: 'trade-panel' }, [
    termRow(['index-unit', 'moneyness', 'target-band']), trades, hold,
  ]);
  const reveal = el('div', { className: 'reveal' });
  const live = liveRegion();

  function updateScore() {
    const sofar = greekGymResult(round, outcomes.map((o) => o.position));
    scoreBar.update(step + 1, sofar.perStep.map((ok) => ({ correct: ok })), sofar.inBandSteps);
  }

  function refresh() {
    const greeks = positionGreeks(round, position, step);
    dashboard.update(greeks, bandCheck(round, greeks), 'Your Greeks now (before the move)');
    thetaText.textContent = `Theta: ${formatSignedDollars(greeks.theta)} per day.`;
  }

  function showDay() {
    trading = true;
    title.textContent = `Day ${step + 1} of ${GREEK_GYM.steps}`;
    indexLine.textContent = `${INDEX.name} at ${formatIndexQuote(round.path[step])}`;
    for (const { instrument, stepper } of steppers) {
      stepper.set(position[instrument.id] ?? 0);
      perUnit[instrument.id].textContent = perUnitText(round, instrument, step);
    }
    refresh();
    updateScore();
    tradePanel.hidden = false;
    reveal.replaceChildren();
    reveal.hidden = true;
    live.textContent = '';
    title.focus();
  }

  function holdDay() {
    if (!trading) return;
    trading = false;
    const held = { ...position };
    const after = positionGreeks(round, held, step + 1);
    const check = bandCheck(round, after);
    outcomes.push({ step, position: held, after, check });
    updateScore();
    dashboard.update(after, check, 'Your Greeks after the move');
    thetaText.textContent = `Theta: ${formatSignedDollars(after.theta)} per day.`;
    const moved = `${INDEX.name} ${formatIndexQuote(round.path[step])} → ${formatIndexQuote(round.path[step + 1])}.`;
    const out = BAND_KEYS.filter((k) => !check[k]).map((k) => NAMES[k].toLowerCase());
    const why = check.all
      ? `${moved} All three Greeks held their bands through the move.`
      : `${moved} Out of band after the move: ${out.join(', ')}.${!check.delta && check.gamma
        ? ' Gamma turns index moves into delta: re-hedge with index units.' : ''}`;
    const block = revealBlock({
      correct: check.all,
      why,
      labels: { right: 'In band', wrong: 'Out of band' },
      isLast: step === GREEK_GYM.steps - 1,
      nextLabel: 'Next day',
      onNext: () => {
        step += 1;
        showDay();
      },
      onFinish: () => nav.go('greekGym.results', { round, outcomes }),
    });
    reveal.replaceChildren(...block.children);
    tradePanel.hidden = true;
    reveal.hidden = false;
    live.textContent = `${block.verdict}. ${why} ${marks(check)}.`;
    block.next.focus();
  }

  const screen = el('section', { className: 'screen' }, [
    backButton(() => goToDesk(nav, DESK)),
    scoreBar.node,
    el('div', { className: 'question' }, [title, indexLine]),
    dashboard.node,
    theta,
    tradePanel,
    reveal,
    live,
  ]);
  showDay();
  return screen;
}

/** Table of the 12 days: index move and which bands held. */
function daysTable(round, outcomes) {
  const mark = (ok) => ({ className: ok ? 'tone-gain' : 'tone-loss', text: ok ? '✓' : '✗' });
  return dataTable({
    caption: 'Bands after each move',
    label: 'Days table',
    stack: true,
    head: ['Day', `${INDEX.name}`, 'Delta', 'Gamma', 'Vega'],
    rows: outcomes.map(({ step, check }) => [
      { text: `Day ${step + 1}` },
      { text: `${formatIndexQuote(round.path[step])} → ${formatIndexQuote(round.path[step + 1])}` },
      mark(check.delta),
      mark(check.gamma),
      mark(check.vega),
    ]),
  });
}

const LESSONS = {
  delta: 'delta drifts as the index moves when you carry gamma: re-hedge it with index units every day',
  gamma: 'gamma comes mostly from the short-dated option; it also grows as that option nears expiry',
  vega: 'vega comes mostly from the long-dated option: size that first, then fix gamma and delta',
};

function debriefLines(outcomes) {
  const misses = BAND_KEYS.map((k) => [k, outcomes.filter((o) => !o.check[k]).length]).filter(([, n]) => n > 0);
  if (misses.length === 0) return ['Every Greek held its band after every move: a clean book.'];
  misses.sort((a, b) => b[1] - a[1]);
  const [worst] = misses[0];
  const counts = misses.map(([k, n]) => `${NAMES[k]} was out on ${n} day${plural(n)}`).join('; ');
  return [`${counts}.`, `Biggest leak: ${LESSONS[worst]}.`];
}

function resultsScreen(nav, { round, outcomes }) {
  const summary = greekGymResult(round, outcomes.map((o) => o.position));
  const { progress, saved } = finishLevel(LEVEL, { correct: summary.score, passed: summary.passed });
  return resultsCard({
    eyebrow: 'Level 7 · Greek Gym · Results',
    score: `${summary.inBandSteps}/${summary.total} days in band`,
    passed: summary.passed,
    verdict: verdictLine({
      passed: summary.passed,
      level: LEVEL,
      rule: `${GREEK_GYM.passSteps} needed`,
      notYet: `you need all three Greeks in band after ${GREEK_GYM.passSteps} of ${summary.total} moves`,
    }),
    details: el('div', { className: 'scenario-block' }, [
      termRow(['delta', 'gamma', 'vega']),
      daysTable(round, outcomes),
    ]),
    stats: [
      {
        label: 'Days in band', value: `${summary.inBandSteps}/${summary.total} (need ${GREEK_GYM.passSteps})`,
        term: 'target-band',
      },
      { label: 'Best score', value: `${progress.best[LEVEL]}/${summary.total}` },
    ],
    debrief: debriefLines(outcomes),
    note: saveNote(saved),
    actions: resultActions(nav, {
      level: LEVEL, deskId: DESK, retryScreen: GREEK_GYM_LEVEL.retryScreen, passed: summary.passed,
    }),
  });
}

/** Level 7 entry for the menus. */
export const GREEK_GYM_LEVEL = {
  number: LEVEL,
  start: lessonScreen,
  retryScreen: 'greekGym.round', // starts a fresh round: the results and error screens' Retry
  screens: {
    'greekGym.round': roundScreen,
    'greekGym.results': resultsScreen,
  },
  bestLabel: (best) => `Best ${best}/${GREEK_GYM.steps} days`,
};
