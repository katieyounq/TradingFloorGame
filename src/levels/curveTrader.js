/**
 * Level 4 "Curve Trader": lesson card, 5 historical dates (pick a steepener or flattener on the 2s10s curve) and
 * results. Every number shown comes from the contract (episodes, spread2s10s, resolveCurveTrade,
 * curveTraderResult); this file only formats it and chooses which value to show.
 */
import {
  CURVE_TRADER, CURVE_DATA_SOURCE, TENORS, createCurveTraderRound, resolveCurveTrade, curveTraderResult, spread2s10s,
} from '../contracts.js';
import { el, backButton, heading } from '../ui/dom.js';
import { lessonCard } from '../ui/lessonCard.js';
import { termRow } from '../ui/termHelp.js';
import { resultsCard } from '../ui/resultsCard.js';
import { createScoreBar } from '../ui/scoreBar.js';
import { statItem } from '../ui/stats.js';
import { curveChart } from '../ui/curveChart.js';
import { dataTable } from '../ui/table.js';
import {
  newSeed, goToDesk, liveRegion, bindKeys, revealBlock, finishLevel, verdictLine, resultActions, saveNote,
} from './shared.js';
import { formatBpTenth, formatSignedDollars, formatDollars, formatFace, formatDate, plural } from '../ui/format.js';

const LEVEL = 4;
const DESK = 'bonds';
const KEYS = { s: 'steepener', S: 'steepener', f: 'flattener', F: 'flattener' };
const NAMES = { steepener: 'Steepener', flattener: 'Flattener' };

/** "steepened" / "flattened" / "didn't change", from the engine's spread change. */
function moveWord(spreadChangeBp) {
  if (spreadChangeBp > 0) return 'steepened';
  if (spreadChangeBp < 0) return 'flattened';
  return 'didn\'t change';
}

/** Leg description: who is long and short what, from the engine's DV01-neutral faces. */
function legsText(direction, legs) {
  const two = formatFace(Math.abs(legs.face2));
  const ten = formatFace(Math.abs(legs.face10));
  return direction === 'steepener'
    ? `Long ${two} 2y · short ${ten} 10y`
    : `Short ${two} 2y · long ${ten} 10y`;
}

function lessonScreen(nav) {
  return lessonCard({
    eyebrow: 'Level 4 · Bond desk',
    title: 'Curve Trader',
    points: [
      { text: 'The yield curve plots yield against maturity. 2s10s = 10-year yield − 2-year yield, in bp. '
        + 'Below zero, the curve is inverted.', terms: ['yield-curve', 'two-s-ten-s', 'inverted-curve'] },
      { text: 'Steepener: long 2-year, short 10-year, sized DV01-neutral (same $ per bp on each leg). '
        + 'It makes money if 2s10s rises.', terms: ['steepener', 'long-short'] },
      { text: 'Flattener: the opposite (short 2s, long 10s). It makes money if 2s10s falls.', terms: ['flattener'] },
      { text: 'DV01-neutral: if all yields move together you make about nothing; only the shape pays. '
        + 'Carry and roll-down are ignored here.', terms: ['dv01-neutral', 'carry', 'roll-down'] },
      { text: 'Rule of thumb: the 2-year follows the Fed. Hikes tend to flatten the curve; cuts tend to steepen it.',
        terms: ['fed'] },
    ],
    callout: `${CURVE_TRADER.dates} real dates (US Treasury yields; data: ${CURVE_DATA_SOURCE}). Read the macro `
      + `line, then pick steepener or flattener. ${formatDollars(CURVE_TRADER.dv01Dollars)} per bp on each leg. `
      + `Pass: right on ${CURVE_TRADER.passMark} of ${CURVE_TRADER.dates} and net P&L above $0.`,
    actionLabel: 'Start trading',
    onAction: () => nav.go('curveTrader.round'),
    onBack: () => goToDesk(nav, DESK),
  });
}

function roundScreen(nav) {
  const episodes = createCurveTraderRound(newSeed());
  const outcomes = []; // { episode, direction, result }
  let index = 0;
  let answering = false;

  const scoreBar = createScoreBar(episodes.length, 'Date');
  const title = heading(1, '');
  const context = el('p', { className: 'callout', attrs: { id: 'ct-context' } });
  title.setAttribute('aria-describedby', 'ct-context');
  const chartSlot = el('div', { className: 'chart-slot' });
  const spreadNow = el('p', { className: 'question__move' });
  const live = liveRegion();

  const choiceButton = (direction, detail, key) => el('button', {
    className: `choice choice--${direction}`,
    attrs: { type: 'button', 'aria-keyshortcuts': key },
    onClick: () => trade(direction),
  }, [
    el('span', { className: 'choice__label', text: NAMES[direction] }),
    el('span', { className: 'choice__detail', text: detail }),
    el('span', { className: 'choice__hint', text: key, attrs: { 'aria-hidden': 'true' } }),
  ]);
  const choices = el('div', { className: 'choices' }, [
    choiceButton('steepener', 'Long 2s, short 10s: wins if 2s10s rises', 'S'),
    choiceButton('flattener', 'Short 2s, long 10s: wins if 2s10s falls', 'F'),
  ]);
  const reveal = el('div', { className: 'reveal' });

  function updateScore() {
    const results = outcomes.map((o) => o.result);
    scoreBar.update(index + 1, results, curveTraderResult(results).correct);
  }

  function showDate() {
    const episode = episodes[index];
    answering = true;
    title.textContent = formatDate(episode.date);
    context.textContent = `Macro: ${episode.context}`;
    chartSlot.replaceChildren(curveChart({
      tenors: TENORS,
      series: [{ curve: episode.curveNow, label: formatDate(episode.date), variant: 'now' }],
      title: `Treasury yield curve on ${formatDate(episode.date)}`,
    }));
    const spread = spread2s10s(episode.curveNow);
    spreadNow.textContent = `2s10s: ${formatBpTenth(spread)}${spread < 0 ? ' (inverted)' : ''}`;
    updateScore();
    reveal.replaceChildren();
    reveal.hidden = true;
    choices.hidden = false;
    live.textContent = '';
    title.focus();
  }

  function trade(direction) {
    if (!answering) return;
    answering = false;
    const episode = episodes[index];
    const result = resolveCurveTrade(episode, direction);
    outcomes.push({ episode, direction, result });
    updateScore();

    chartSlot.replaceChildren(curveChart({
      tenors: TENORS,
      series: [
        { curve: episode.curveNow, label: formatDate(episode.date), variant: 'now' },
        { curve: episode.curveNext, label: formatDate(episode.nextDate), variant: 'next' },
      ],
      title: `Treasury yield curve on ${formatDate(episode.date)} and ${formatDate(episode.nextDate)}`,
    }));

    const why = `By ${formatDate(episode.nextDate)} the curve ${moveWord(result.spreadChangeBp)} `
      + `(2s10s ${formatBpTenth(result.spreadChangeBp)}), so the ${direction} `
      + `${result.pnl >= 0 ? 'made' : 'lost'} ${formatDollars(Math.abs(result.pnl))}.`;
    const block = revealBlock({
      correct: result.correct,
      why,
      labels: { right: 'Right call', wrong: 'Wrong way' },
      isLast: index === episodes.length - 1,
      nextLabel: 'Next date',
      onNext: () => {
        index += 1;
        showDate();
      },
      onFinish: () => nav.go('curveTrader.results', { outcomes }),
      extra: [
        el('dl', { className: 'stats' }, [
          statItem({
            label: '2s10s',
            value: `${formatBpTenth(result.spreadNowBp)} → ${formatBpTenth(result.spreadNextBp)}`,
            term: 'two-s-ten-s',
          }),
          statItem({ label: '2y yield change', value: formatBpTenth(result.change2yBp) }),
          statItem({ label: '10y yield change', value: formatBpTenth(result.change10yBp) }),
          statItem({ label: 'Your legs', value: legsText(direction, result.legs), term: 'dv01-neutral' }),
          statItem({
            term: ['pnl', 'dv01'],
            label: 'P&L (≈ DV01 × Δ2s10s)',
            value: formatSignedDollars(result.pnl),
            tone: result.pnl < 0 ? 'loss' : 'gain',
          }),
        ]),
        el('p', {
          className: 'muted footnote',
          text: `P&L ≈ ${formatDollars(CURVE_TRADER.dv01Dollars)} × change in 2s10s (DV01 approximation; `
            + 'convexity ignored).',
        }),
        el('p', { className: 'callout', text: `What happened next: ${episode.outcome}` }),
      ],
    });
    reveal.replaceChildren(...block.children);
    choices.hidden = true;
    reveal.hidden = false;
    live.textContent = `${block.verdict}. ${why}`;
    block.next.focus();
  }

  bindKeys(nav, (key) => {
    if (!answering || !KEYS[key]) return false;
    trade(KEYS[key]);
    return true;
  });

  const screen = el('section', { className: 'screen' }, [
    backButton(() => goToDesk(nav, DESK)),
    scoreBar.node,
    el('div', { className: 'question' }, [title, spreadNow]),
    context,
    chartSlot,
    termRow(['yield-curve', 'two-s-ten-s', 'steepener', 'flattener', 'dv01-neutral', 'fed']),
    choices,
    reveal,
    live,
  ]);
  showDate();
  return screen;
}

/** Table of the five trades. */
function tradesTable(outcomes) {
  return dataTable({
    caption: 'Your trades',
    label: 'Trades table',
    stack: true,
    head: ['Date', 'Your trade', '2s10s change', 'P&L'],
    rows: outcomes.map(({ episode, direction, result }) => [
      { text: formatDate(episode.date) },
      { text: `${result.correct ? '✓' : '✗'} ${NAMES[direction]}` },
      { text: formatBpTenth(result.spreadChangeBp) },
      { className: result.pnl < 0 ? 'tone-loss' : 'tone-gain', text: formatSignedDollars(result.pnl) },
    ]),
  });
}

/** Debrief lines: the player's misses, then the macro rule of thumb. */
function debriefLines(outcomes, summary) {
  const misses = outcomes.filter((o) => !o.result.correct);
  const lines = [];
  if (misses.length === 0) {
    lines.push(`${summary.total}/${summary.total}: you read every macro setup the way the curve moved.`);
  } else {
    const { episode, direction, result } = misses[0];
    const others = misses.length - 1;
    lines.push(`On ${formatDate(episode.date)} you put on a ${direction}, but the curve `
      + `${moveWord(result.spreadChangeBp)} (2s10s ${formatBpTenth(result.spreadChangeBp)}).`
      + (others > 0 ? ` ${others} other call${plural(others)} also went the wrong way.` : ''));
  }
  lines.push('The 2-year tracks expected Fed policy; the 10-year also prices growth and inflation. '
    + 'Hikes usually flatten the curve; cuts usually steepen it. Markets move ahead of the Fed, and growth scares '
    + 'can flatten the curve even as cuts begin (2019).');
  return lines;
}

function resultsScreen(nav, { outcomes }) {
  const summary = curveTraderResult(outcomes.map((o) => o.result));
  const { progress, saved } = finishLevel(LEVEL, { correct: summary.correct, passed: summary.passed });
  const reasons = [];
  if (summary.correct < CURVE_TRADER.passMark) {
    reasons.push(`right on ${summary.correct} of ${summary.total} (${CURVE_TRADER.passMark} needed)`);
  }
  if (!(summary.netPnl > 0)) reasons.push('net P&L not above $0');

  return resultsCard({
    eyebrow: 'Level 4 · Curve Trader · Results',
    score: `${summary.correct}/${summary.total} right`,
    passed: summary.passed,
    verdict: verdictLine({
      passed: summary.passed,
      level: LEVEL,
      rule: `right on ${CURVE_TRADER.passMark} or more dates with positive net P&L`,
      unlocked: 'Bond desk complete: options desk unlocked.',
      notYet: reasons.join(' and '),
    }),
    details: el('div', { className: 'scenario-block' }, [
      termRow(['two-s-ten-s', 'steepener', 'flattener']),
      tradesTable(outcomes),
    ]),
    stats: [
      {
        label: 'Net P&L', value: formatSignedDollars(summary.netPnl), tone: summary.netPnl < 0 ? 'loss' : 'gain',
        term: 'pnl',
      },
      { label: 'Best score', value: `${progress.best[LEVEL]}/${summary.total}` },
    ],
    debrief: debriefLines(outcomes, summary),
    note: saveNote(saved),
    actions: resultActions(nav, {
      level: LEVEL,
      deskId: DESK,
      retryScreen: CURVE_TRADER_LEVEL.retryScreen,
      passed: summary.passed,
      next: { label: 'Go to options desk', go: () => nav.go('desks') },
    }),
  });
}

/** Level 4 entry for the menus. */
export const CURVE_TRADER_LEVEL = {
  number: LEVEL,
  start: lessonScreen,
  retryScreen: 'curveTrader.round', // starts a fresh round: the results and error screens' Retry
  screens: {
    'curveTrader.round': roundScreen,
    'curveTrader.results': resultsScreen,
  },
  bestLabel: (best) => `Best ${best}/${CURVE_TRADER.dates}`,
};
