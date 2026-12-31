/**
 * Level 8 "Hedge or Die": lesson card, 5 simulated days × 6 steps (you are short 10 options; set your hedge in
 * index units, then advance) and results with the P&L attribution against the once-a-day benchmark.
 * Every number shown comes from the contract (round fields, hedgeStep, hedgeOutcome, benchmarkHedges, hedgeResult,
 * INDEX); this file only formats it and picks the words. The hedge (whole index units per step) is UI state.
 */
import { HEDGE_OR_DIE, INDEX, createHedgeRound, hedgeStep, hedgeOutcome, hedgeResult } from '../contracts.js';
import { el, button, backButton, heading } from '../ui/dom.js';
import { lessonCard } from '../ui/lessonCard.js';
import { termHelp, termRow } from '../ui/termHelp.js';
import { resultsCard } from '../ui/resultsCard.js';
import { statItem, toneOf, toneFor } from '../ui/stats.js';
import { createStepper } from '../ui/stepper.js';
import { pnlChart } from '../ui/pnlChart.js';
import { dataTable } from '../ui/table.js';
import { newSeed, goToDesk, liveRegion, finishLevel, verdictLine, resultActions, saveNote } from './shared.js';
import { play } from '../ui/sound.js';
import {
  formatIndexLevel, formatIndexQuote, formatOptionPrice, formatYield, formatSigned, formatSignedDollars, formatDollars,
  formatUnits, formatDaysLeft, formatMoveBand, plural,
} from '../ui/format.js';

const LEVEL = 8;
const DESK = 'options';
const STEPS = HEDGE_OR_DIE.days * HEDGE_OR_DIE.stepsPerDay;
const MAX_HEDGE = 100; // stepper bound in index units (UI input sanity; far beyond any sensible hedge of 10 options)
/** Attribution parts: [key, row label, glossary id]. */
const PARTS = [
  ['delta', 'Delta (unhedged moves)', 'delta'],
  ['gamma', 'Gamma', 'gamma'],
  ['theta', 'Theta (time decay)', 'theta'],
  ['vega', 'Vega (implied vol moves)', 'vega'],
  ['costs', 'Trading costs', 'trading-cost'],
  ['residual', 'Residual', 'residual'],
];

const optionName = (option) => `${formatIndexLevel(option.strike)} ${option.type}`;
/** hedgeStep().breakEvenMove is null at expiry (no gamma or theta left to compare). */
const breakEvenText = (move) => (move === null ? 'none (at expiry)' : formatMoveBand(move));

function lessonScreen(nav) {
  return lessonCard({
    eyebrow: 'Level 8 · Options desk',
    title: 'Hedge or Die',
    points: [
      { text: `You are short ${HEDGE_OR_DIE.contracts} short-dated ${INDEX.name} options. Delta hedge with index `
        + `units: the suggested hedge (${HEDGE_OR_DIE.contracts} × option delta) makes your total delta zero.`,
      terms: ['long-short', 'delta-hedging', 'index-unit', 'delta'] },
      { text: 'Gamma: as the index moves, the option\'s delta changes and your hedge goes stale; a short option loses '
        + 'on big moves. Theta: time decay pays you every day.', terms: ['gamma', 'theta'] },
      { text: 'Break-even move: if the index moves more than this in a day, gamma losses beat your time decay; less, '
        + 'and theta wins. For an option near the strike it\'s about one day\'s typical move.',
      terms: ['break-even-move', 'gamma-vs-theta', 'moneyness'] },
      { text: 'Every unit you trade pays the bid/ask spread. Hedge too often and costs eat you; too rarely and one '
        + 'move can breach your risk limit.', terms: ['bid-ask', 'trading-cost', 'risk-limit'] },
      { text: 'The benchmark hedges once at the start of each day. Whether a hedged short option makes money mostly '
        + 'comes from realised vs implied vol, not from hedging skill.',
      terms: ['benchmark', 'realised-vol', 'implied-vol'] },
    ],
    callout: {
      text: `${HEDGE_OR_DIE.days} days × ${HEDGE_OR_DIE.stepsPerDay} steps. Pass: never breach the risk limit, `
        + `and keep trading costs within ${HEDGE_OR_DIE.costBudgetMultiple}× the benchmark's.`,
      terms: ['cost-budget'],
    },
    actionLabel: 'Start hedging',
    onAction: () => nav.go('hedgeOrDie.round'),
    onBack: () => goToDesk(nav, DESK),
  });
}

function roundScreen(nav) {
  const round = createHedgeRound(newSeed());
  const hedges = []; // hedges[i] = index units held after the decision at step i (UI state)
  let step = 0;
  let breachSounded = false; // the limit-breach tone plays once, when the P&L first passes the limit

  const title = heading(1, '');
  const news = el('p', { className: 'callout news-flash', attrs: { role: 'alert' } });
  const status = el('div');
  const chartSlot = el('div', { className: 'chart-slot' });
  const suggestion = el('span', { attrs: { id: 'hd-suggested' } });
  const trade = el('p', { className: 'ticket__quote' });
  const hedge = createStepper({
    term: 'index-unit',
    label: 'Your hedge (index units)',
    value: 0,
    steps: [1, 5],
    format: formatUnits,
    limits: () => ({ min: -MAX_HEDGE, max: MAX_HEDGE }),
    onChange: () => showTrade(),
  });
  const match = button('Match delta', () => {
    hedge.set(hedgeStep(round, step).suggestedHedge);
    showTrade();
  }, 'btn btn--ghost');
  match.setAttribute('aria-describedby', 'hd-suggested');
  const advance = button('', () => next(), 'btn btn--primary btn--wide');
  const live = liveRegion();

  const held = () => (step === 0 ? 0 : hedges[step - 1]);

  function showTrade() {
    const change = hedge.get() - held();
    trade.textContent = change === 0 ? 'No trade: hold your hedge.'
      : `Trade: ${change > 0 ? 'buy' : 'sell'} ${Math.abs(change)} unit${plural(Math.abs(change))}.`;
  }

  function showStep() {
    const info = hedgeStep(round, step);
    const outcome = hedgeOutcome(round, hedges, step);
    const day = Math.floor(step / HEDGE_OR_DIE.stepsPerDay) + 1;
    const part = (step % HEDGE_OR_DIE.stepsPerDay) + 1;
    title.textContent = `Day ${day}, step ${part} of ${HEDGE_OR_DIE.stepsPerDay}`;
    const flash = round.headline && step === round.shiftStep;
    news.hidden = !flash;
    news.textContent = flash ? `News flash: ${round.headline.replace(/\.$/, '')}. Implied vol is now `
      + `${formatYield(round.impliedVol[step])}.` : '';
    status.replaceChildren(el('dl', { className: 'stats' }, [
      statItem({ label: `${INDEX.name}`, value: formatIndexQuote(round.path[step]), term: 'index' }),
      statItem({ label: `Short ${HEDGE_OR_DIE.contracts} × ${optionName(round.option)}`,
        value: `${formatDaysLeft(info.daysLeft)} to expiry`, term: [round.option.type, 'expiry'] }),
      statItem({ label: 'Option value · implied vol',
        value: `${formatOptionPrice(info.optionValue)} pts · ${formatYield(round.impliedVol[step])}`,
        term: ['index-point', 'implied-vol'] }),
      statItem({ label: 'Option delta (per option)', value: formatSigned(info.optionDelta, 3), term: 'delta' }),
      statItem({ label: 'Break-even move today', value: breakEvenText(info.breakEvenMove), term: 'break-even-move' }),
      statItem({
        label: 'P&L so far', value: formatSignedDollars(outcome.pnl), tone: toneOf(outcome.pnl), term: 'pnl',
      }),
      statItem({ label: 'Trading costs so far', value: `${formatDollars(Math.abs(outcome.attribution.costs))} of `
        + `${formatDollars(round.costBudget)} budget`,
      tone: outcome.withinBudget ? undefined : 'loss', term: ['trading-cost', 'cost-budget'] }),
    ]));
    chartSlot.replaceChildren(pnlChart({
      values: outcome.pnlSeries, totalSteps: STEPS, stepsPerDay: HEDGE_OR_DIE.stepsPerDay, riskLimit: round.riskLimit,
    }));
    if (outcome.breached && !breachSounded) {
      breachSounded = true;
      play('alert');
    }
    suggestion.textContent = `Suggested hedge (zero delta): ${formatUnits(info.suggestedHedge)}. You hold `
      + `${formatUnits(held())}.`;
    hedge.set(held());
    showTrade();
    const lastOfDay = part === HEDGE_OR_DIE.stepsPerDay;
    advance.textContent = step === STEPS - 1 ? 'Finish the round' : lastOfDay ? `Go to day ${day + 1}` : 'Next step';
    live.textContent = `${title.textContent}. ${INDEX.name} ${formatIndexQuote(round.path[step])}. P&L `
      + `${formatSignedDollars(outcome.pnl)}. Break-even move today ${breakEvenText(info.breakEvenMove)}. `
      + `${suggestion.textContent}`;
    title.focus();
  }

  function next() {
    hedges[step] = hedge.get();
    step += 1;
    if (step === STEPS) nav.go('hedgeOrDie.results', { round, hedges: [...hedges] });
    else showStep();
  }

  const screen = el('section', { className: 'screen' }, [
    backButton(() => goToDesk(nav, DESK)),
    el('div', { className: 'question' }, [title]),
    news,
    chartSlot,
    termRow(['risk-limit', 'gamma-vs-theta']),
    status,
    el('div', { className: 'hedge-controls panel' }, [
      el('p', { className: 'muted' }, [suggestion, termHelp('delta-hedging')]),
      hedge.node,
      el('div', { className: 'hedge-controls__row' }, [match]),
      trade,
      el('p', { className: 'muted footnote', text: `Each unit traded costs ${formatOptionPrice(round.costPerUnit)} `
        + `index points (${formatDollars(INDEX.multiplier)} per point).` }),
    ]),
    advance,
    live,
  ]);
  showStep();
  return screen;
}

/** Attribution table: you vs the benchmark, part by part. */
function attributionTable({ outcome, benchmark }) {
  const money = (v) => ({ className: v < 0 ? 'tone-loss' : '', text: formatSignedDollars(v) });
  return dataTable({
    caption: 'Where your P&L came from',
    label: 'P&L attribution table',
    stack: true,
    head: ['Part', 'You', 'Benchmark (daily hedge)'],
    rows: [
      ...PARTS.map(([key, label, term]) => [
        { text: label, term }, money(outcome.attribution[key]), money(benchmark.attribution[key]),
      ]),
      [{ text: 'Total P&L' }, money(outcome.pnl), money(benchmark.pnl)],
    ],
  });
}

/** Why the P&L breached: the attribution part with the biggest loss at the worst point of the round. */
function breachCause(round, hedges, outcome) {
  const worstStep = outcome.pnlSeries.indexOf(outcome.worstPnl);
  const { attribution } = hedgeOutcome(round, hedges, worstStep);
  return ['delta', 'gamma', 'vega', 'costs'].reduce((a, b) => (attribution[b] < attribution[a] ? b : a));
}

const BREACH_LINES = {
  delta: 'an unhedged delta let a move run against you. Re-hedge when the index has moved.',
  gamma: 'you were hedged, but big moves cost a short-gamma book whatever you do: the index moved more than implied '
    + 'vol priced in.',
  vega: 'the jump in implied vol did the damage: a short option loses when implied vol rises, and delta hedging '
    + 'can\'t protect you from that.',
  costs: 'trading costs did most of the damage: each re-hedge pays the bid/ask spread.',
};

/**
 * Gamma vs theta, tied to the path's realised vol and implied vol from hedgeResult. The two usually agree; when
 * they don't, the big moves came near the strike (or away from it), where gamma is biggest (or small).
 */
function volLine({ outcome, realisedVol, impliedVol }) {
  const { gamma, theta } = outcome.attribution;
  const gammaWon = -gamma > theta;
  const vols = `realised vol ${formatYield(realisedVol)}`;
  const implied = `implied ${formatYield(impliedVol)}`;
  let why;
  if (gammaWon && realisedVol > impliedVol) {
    why = `${vols} beat ${implied} (the index moved more than the option priced in), so the short option lost`;
  } else if (!gammaWon && realisedVol <= impliedVol) {
    why = `${vols} stayed at or under ${implied} (the index moved less than the option priced in), so time `
      + 'decay won';
  } else if (gammaWon) {
    why = `${vols} was at or under ${implied} over the whole path, but the big moves came near the strike, where your `
      + 'gamma is biggest, so the short option still lost';
  } else {
    why = `${vols} was above ${implied} over the whole path, but the big moves came away from the strike, where `
      + 'your gamma is small, so time decay still won';
  }
  return `Gamma ${formatSignedDollars(gamma)} vs theta ${formatSignedDollars(theta)}: ${why}. That is realised vs `
    + 'implied vol, not hedging skill.';
}

function debriefLines(round, hedges, result) {
  const { outcome, benchmark, costBudget } = result;
  const costs = Math.abs(outcome.attribution.costs);
  const lines = [];
  if (outcome.breached) {
    lines.push(`Your P&L fell to ${formatSignedDollars(outcome.worstPnl)}, past the ${formatDollars(round.riskLimit)} `
      + `limit: ${BREACH_LINES[breachCause(round, hedges, outcome)]}`);
  }
  if (!outcome.withinBudget) {
    lines.push(`Costs of ${formatDollars(costs)} broke the ${formatDollars(costBudget)} budget (benchmark `
      + `${formatDollars(Math.abs(benchmark.attribution.costs))}): you traded more often than the risk needed.`);
  }
  if (!lines.length) {
    lines.push(`Within the limit and on budget: costs ${formatDollars(costs)} of ${formatDollars(costBudget)}, `
      + `P&L ${formatSignedDollars(outcome.pnl)} vs the benchmark's ${formatSignedDollars(benchmark.pnl)}.`);
  }
  lines.push(volLine(result));
  lines.push('Hedge more often when gamma is high (near expiry and with the index near the strike), when delta goes '
    + 'stale fastest, and less when gamma is low: each trade costs.');
  return lines;
}

function resultsScreen(nav, { round, hedges }) {
  const result = hedgeResult(round, hedges);
  const { outcome, costBudget } = result;
  const costs = Math.abs(outcome.attribution.costs);
  const { saved } = finishLevel(LEVEL, { correct: result.score, passed: result.passed });
  const reasons = [];
  if (outcome.breached) reasons.push('the risk limit was breached');
  if (!outcome.withinBudget) reasons.push('trading costs went over budget');
  return resultsCard({
    eyebrow: 'Level 8 · Hedge or Die · Results',
    score: `${formatSignedDollars(outcome.pnl)} P&L`,
    passed: result.passed,
    verdict: verdictLine({
      passed: result.passed,
      level: LEVEL,
      rule: 'no breach and costs within budget',
      unlocked: 'Options desk complete.',
      notYet: reasons.join(' and '),
    }),
    details: el('div', { className: 'scenario-block' }, [
      termRow(['pnl-attribution', 'benchmark']),
      attributionTable(result),
    ]),
    stats: [
      { label: 'Worst P&L (limit)', value: `${formatSignedDollars(outcome.worstPnl)} `
        + `(−${formatDollars(round.riskLimit)}) ${outcome.breached ? '✗' : '✓'}`,
      tone: toneFor(!outcome.breached), term: 'risk-limit' },
      { label: 'Trading costs (budget)', value: `${formatDollars(costs)} (${formatDollars(costBudget)}) `
        + `${outcome.withinBudget ? '✓' : '✗'}`, tone: toneFor(outcome.withinBudget), term: 'cost-budget' },
      { label: 'Benchmark P&L', value: formatSignedDollars(result.benchmark.pnl), term: 'benchmark' },
      {
        label: `Realised vol (path) vs implied${round.headline ? ' (start → end)' : ''}`,
        term: ['realised-vol', 'implied-vol'],
        value: `${formatYield(result.realisedVol)} vs ${formatYield(result.impliedVol)}`
          + `${round.headline ? ` → ${formatYield(result.impliedVolEnd)}` : ''}`,
      },
    ],
    debrief: debriefLines(round, hedges, result),
    note: saveNote(saved),
    actions: resultActions(nav, {
      level: LEVEL,
      deskId: DESK,
      retryScreen: HEDGE_OR_DIE_LEVEL.retryScreen,
      passed: result.passed,
      next: { label: 'Back to desks', go: () => nav.go('desks') },
    }),
  });
}

/** Level 8 entry for the menus. */
export const HEDGE_OR_DIE_LEVEL = {
  number: LEVEL,
  start: lessonScreen,
  retryScreen: 'hedgeOrDie.round', // starts a fresh round: the results and error screens' Retry
  screens: {
    'hedgeOrDie.round': roundScreen,
    'hedgeOrDie.results': resultsScreen,
  },
  bestLabel: (best) => (best > 0 ? 'Passed' : 'Not passed yet'),
};
