/**
 * Level 3 "Rate Shock": lesson card, portfolio builder (allocate the budget in $1mm steps) and scenario results.
 * Every number and rule shown comes from the contract (round fields, portfolioStats, evaluateRateShock); this file
 * only formats and chooses which value to show. The allocation (whole $mm per instrument) is UI state.
 */
import { RATE_SHOCK, createRateShockRound, portfolioStats, evaluateRateShock } from '../contracts.js';
import { el, button, backButton, heading } from '../ui/dom.js';
import { lessonCard } from '../ui/lessonCard.js';
import { resultsCard } from '../ui/resultsCard.js';
import { statItem } from '../ui/stats.js';
import { createRiskMeter } from '../ui/riskMeter.js';
import { dataTable } from '../ui/table.js';
import { newSeed, goToDesk, liveRegion, finishLevel, verdictLine, resultActions, saveNote } from './shared.js';
import { formatYield, formatBp, formatSignedDollars, formatDollars, formatFace, formatYears } from '../ui/format.js';

const LEVEL = 3;
const DESK = 'bonds';
const MM = 1000000; // $ per $1mm, to show $mm amounts with formatFace

const perBp = (dollars) => `${formatDollars(dollars)} per bp`;
const mmText = (mm) => formatFace(mm * MM);
const yieldText = (rate) => (Number.isFinite(rate) ? formatYield(rate) : '—');

/** The stress scenario: the largest shift. */
function stressScenario(scenarios) {
  return scenarios.reduce((a, b) => (Math.abs(b.shiftBp) > Math.abs(a.shiftBp) ? b : a));
}

function lessonScreen(nav) {
  return lessonCard({
    eyebrow: 'Level 3 · Bond desk',
    title: 'Rate Shock',
    points: [
      'Duration ≈ the % price change for a 1% (100 bp) move in yield. A 10-year with duration 8 loses about 8% '
        + 'if yields rise 1%.',
      'DV01 = dollars made or lost per 1 bp move. Longer bonds have more DV01: more risk per bp.',
      'Convexity: for big moves the price curve bends, so losses are smaller (and gains bigger) than duration '
        + 'alone predicts.',
      'Carry vs risk: longer bonds usually yield more, but every extra year adds DV01. Cash is safe but earns little.',
      'This level uses upward-sloping curves. Inverted curves are real too (2022–24): then cash out-yields '
        + 'long bonds.',
    ],
    callout: `Invest ${mmText(RATE_SHOCK.budgetMm)} in $1mm steps. Hit the yield target and stay within the DV01 `
      + `limit, then survive ${RATE_SHOCK.scenarioCount} rate shocks: the loss must stay within the loss limit `
      + `in at least ${RATE_SHOCK.scenariosToPass}. The stress is designed to break a portfolio that earns the `
      + 'target: passing means surviving the other three.',
    actionLabel: 'Build portfolio',
    onAction: () => nav.go('rateShock.build'),
    onBack: () => goToDesk(nav, DESK),
  });
}

/** One instrument row with − / + controls. Returns { node, refresh(amount, canAdd) }. */
function instrumentRow(instrument, onChange) {
  const amount = el('output', { className: 'alloc__amount', attrs: { 'aria-live': 'off' } });
  // aria-disabled (not disabled) so a focused button keeps focus when it stops being usable.
  const control = (symbol, delta, verb) => {
    const node = el('button', {
      className: 'btn btn--ghost alloc__step',
      attrs: { type: 'button', 'aria-label': `${verb} $1mm ${instrument.label}` },
    }, [el('span', { text: symbol, attrs: { 'aria-hidden': 'true' } })]);
    node.addEventListener('click', () => {
      if (node.getAttribute('aria-disabled') !== 'true') onChange(instrument.id, delta);
    });
    return node;
  };
  const minus = control('−', -1, 'Remove');
  const plus = control('+', 1, 'Add');

  const node = el('li', { className: 'alloc__row' }, [
    el('div', { className: 'alloc__info' }, [
      el('span', { className: 'alloc__name', text: instrument.label }),
      el('span', {
        className: 'alloc__facts',
        text: `Yield ${formatYield(instrument.ytm)} · Mod. duration ${formatYears(instrument.modDuration)} · `
          + `DV01 ${perBp(instrument.dv01PerMm)} per $1mm`,
      }),
    ]),
    el('div', { className: 'alloc__controls' }, [minus, amount, plus]),
  ]);

  function refresh(mm, canAdd) {
    amount.textContent = mmText(mm);
    minus.setAttribute('aria-disabled', String(mm <= 0));
    plus.setAttribute('aria-disabled', String(!canAdd));
  }

  return { node, refresh };
}

function buildScreen(nav) {
  const round = createRateShockRound(newSeed());
  const allocation = Object.fromEntries(round.instruments.map((instrument) => [instrument.id, 0]));
  const rows = round.instruments.map((instrument) => instrumentRow(instrument, change));

  const allocated = el('span');
  const yieldValue = el('span');
  const duration = el('span');
  const meter = createRiskMeter({
    label: 'Portfolio DV01', limit: round.dv01Limit, format: perBp, limitLabel: 'DV01 limit',
  });
  const hint = el('p', { className: 'muted', attrs: { id: 'rs-hint' } });
  const run = button('Run scenarios', () => {
    if (run.getAttribute('aria-disabled') === 'true') return;
    nav.go('rateShock.results', { round, allocation: { ...allocation } });
  }, 'btn btn--primary btn--wide');
  run.setAttribute('aria-describedby', 'rs-hint');
  const live = liveRegion();

  function refresh(announce) {
    const stats = portfolioStats(round, allocation);
    const full = stats.totalMm >= RATE_SHOCK.budgetMm;
    rows.forEach((row, i) => row.refresh(allocation[round.instruments[i].id], !full));
    allocated.textContent = `${mmText(stats.totalMm)} of ${mmText(RATE_SHOCK.budgetMm)}`;
    yieldValue.textContent = `${yieldText(stats.yield)} ${stats.meetsYieldTarget ? '✓' : '✗'} `
      + `(target ${formatYield(round.yieldTarget)})`;
    yieldValue.className = stats.meetsYieldTarget ? 'tone-gain' : 'tone-loss';
    duration.textContent = Number.isFinite(stats.duration) ? formatYears(stats.duration) : '—';
    meter.update(stats.dv01, !stats.withinDv01Limit);
    run.setAttribute('aria-disabled', String(!stats.valid));
    if (!stats.valid) hint.textContent = `Allocate all ${mmText(RATE_SHOCK.budgetMm)} to run the scenarios.`;
    else if (!stats.withinDv01Limit) hint.textContent = 'DV01 is over its limit: this portfolio will fail.';
    else hint.textContent = 'Ready: run the four rate shocks.';
    if (announce) {
      live.textContent = `${announce}. Allocated ${mmText(stats.totalMm)}. Yield ${yieldText(stats.yield)}. `
        + `DV01 ${perBp(stats.dv01)}.`;
    }
  }

  function change(id, delta) {
    const full = portfolioStats(round, allocation).totalMm >= RATE_SHOCK.budgetMm;
    if (allocation[id] + delta < 0 || (delta > 0 && full)) return; // never below 0 or over the budget
    allocation[id] += delta;
    const instrument = round.instruments.find((i) => i.id === id);
    refresh(`${instrument.label} ${mmText(allocation[id])}`);
  }

  const screen = el('section', { className: 'screen' }, [
    backButton(() => goToDesk(nav, DESK)),
    el('header', { className: 'screen__header' }, [
      el('p', { className: 'eyebrow', text: 'Level 3 · Rate Shock' }),
      heading(2, `Build a ${mmText(RATE_SHOCK.budgetMm)} portfolio`),
      el('p', {
        className: 'muted',
        text: `Yield target ${formatYield(round.yieldTarget)} · DV01 limit ${perBp(round.dv01Limit)} · `
          + `Loss limit ${formatDollars(round.lossLimit)} per scenario`,
      }),
    ]),
    el('ul', { className: 'alloc' }, rows.map((row) => row.node)),
    el('dl', { className: 'stats' }, [
      statItem({ label: 'Allocated', value: allocated }),
      statItem({ label: 'Portfolio yield', value: yieldValue }),
      statItem({ label: 'Mod. duration', value: duration }),
    ]),
    meter.node,
    hint,
    run,
    live,
  ]);
  refresh('');
  return screen;
}

/** Scenario table: each shift's P&L three ways and the limit check. */
function scenarioTable(evaluation, lossLimit) {
  const stress = stressScenario(evaluation.scenarios);
  const money = (value) => ({ className: value < 0 ? 'tone-loss' : 'tone-gain', text: formatSignedDollars(value) });
  return dataTable({
    caption: `P&L per scenario (loss limit ${formatDollars(lossLimit)})`,
    label: 'Scenario results table',
    stack: true,
    head: ['Shift', 'Duration est.', 'Duration + convexity', 'Full reprice', 'Within limit'],
    rows: evaluation.scenarios.map((s) => [
      { text: s === stress ? `${formatBp(s.shiftBp)} stress` : formatBp(s.shiftBp) },
      money(s.durationEst),
      money(s.convexityEst),
      money(s.fullReprice),
      { className: s.withinLimit ? 'tone-gain' : 'tone-loss', text: s.withinLimit ? '✓ Yes' : '✗ No' },
    ]),
  });
}

function debriefLines(round, evaluation) {
  const { stats, scenarios } = evaluation;
  const lines = [];
  if (!evaluation.meetsYieldTarget) {
    lines.push(`Your yield of ${yieldText(stats.yield)} missed the ${formatYield(round.yieldTarget)} target: `
      + 'cash and short bonds are safe but don\'t earn enough carry.');
  }
  if (!evaluation.withinDv01Limit) {
    lines.push(`DV01 of ${perBp(stats.dv01)} broke the ${perBp(round.dv01Limit)} DV01 limit: a desk would `
      + 'make you cut risk before any shock. Swap some long bonds for shorter ones.');
  }
  const broken = scenarios.filter((s) => !s.withinLimit);
  const shifts = broken.map((s) => formatBp(s.shiftBp)).join(', ');
  if (evaluation.passed && broken.length) {
    lines.push(`You earned the carry inside the DV01 limit; only ${shifts} broke the `
      + `${formatDollars(round.lossLimit)} loss limit, and one miss is allowed.`);
  } else if (broken.length) {
    lines.push(`Losses broke the ${formatDollars(round.lossLimit)} limit on ${shifts} with DV01 of `
      + `${perBp(stats.dv01)}: too much rate risk for the limit. Shift some money to shorter bonds or cash.`);
  } else if (evaluation.meetsYieldTarget && evaluation.withinDv01Limit) {
    lines.push('You earned the carry and kept risk and every loss inside the limits: that is the desk\'s job.');
  }
  const stress = stressScenario(scenarios);
  lines.push(`Convexity on the ${formatBp(stress.shiftBp)} stress: duration alone said `
    + `${formatSignedDollars(stress.durationEst)}, the full reprice was ${formatSignedDollars(stress.fullReprice)}. `
    + 'Big moves hurt less than duration predicts.');
  return lines;
}

function resultsScreen(nav, { round, allocation }) {
  const evaluation = evaluateRateShock(round, allocation);
  const { stats } = evaluation;
  // Level 3 stores the contract's score: 0 unless the yield target and DV01 limit are both met.
  const { progress, saved } = finishLevel(LEVEL, { correct: evaluation.score, passed: evaluation.passed });
  const holdings = round.instruments
    .filter((instrument) => allocation[instrument.id] > 0)
    .map((instrument) => `${instrument.label} ${mmText(allocation[instrument.id])}`)
    .join(', ');
  const failReasons = [];
  if (!evaluation.meetsYieldTarget) failReasons.push('missed the yield target');
  if (!evaluation.withinDv01Limit) failReasons.push('DV01 over its limit');
  if (evaluation.scenariosPassed < RATE_SHOCK.scenariosToPass) failReasons.push('too many losses over the loss limit');

  return resultsCard({
    eyebrow: 'Level 3 · Rate Shock · Results',
    details: scenarioTable(evaluation, round.lossLimit),
    score: `${evaluation.scenariosPassed}/${evaluation.scenarios.length} scenarios passed`,
    passed: evaluation.passed,
    verdict: verdictLine({
      passed: evaluation.passed,
      level: LEVEL,
      rule: 'yield target met, DV01 within its limit and losses within the loss limit in '
        + `${RATE_SHOCK.scenariosToPass} or more scenarios`,
      notYet: failReasons.join(', '),
    }),
    stats: [
      {
        label: 'Portfolio yield',
        value: `${yieldText(stats.yield)} (target ${formatYield(round.yieldTarget)}) `
          + `${evaluation.meetsYieldTarget ? '✓' : '✗'}`,
        tone: evaluation.meetsYieldTarget ? 'gain' : 'loss',
      },
      {
        label: 'Portfolio DV01',
        value: `${perBp(stats.dv01)} (DV01 limit ${formatDollars(round.dv01Limit)}) `
          + `${evaluation.withinDv01Limit ? '✓' : '✗'}`,
        tone: evaluation.withinDv01Limit ? 'gain' : 'loss',
      },
      { label: 'Holdings', value: holdings },
      { label: 'Best score', value: `${progress.best[LEVEL]}/${RATE_SHOCK.scenarioCount}` },
    ],
    debrief: debriefLines(round, evaluation),
    note: saveNote(saved),
    actions: resultActions(nav, {
      level: LEVEL, deskId: DESK, retryScreen: 'rateShock.build', passed: evaluation.passed,
    }),
  });
}

/** Level 3 entry for the menus. */
export const RATE_SHOCK_LEVEL = {
  number: LEVEL,
  start: lessonScreen,
  screens: {
    'rateShock.build': buildScreen,
    'rateShock.results': resultsScreen,
  },
  bestLabel: (best) => `Best ${best}/${RATE_SHOCK.scenarioCount} scenarios`,
};
