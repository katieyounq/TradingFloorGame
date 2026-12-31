/**
 * Level 1 "Price Check": lesson card, timed round and results screen.
 * Every number shown comes from the contract (question fields and checkAnswer); this file only formats it.
 */
import {
  PRICE_CHECK, createPriceCheckRound, checkAnswer, roundResult, loadProgress, saveProgress, recordResult,
} from '../contracts.js';
import { el, button, backButton, heading } from '../ui/dom.js';
import { lessonCard } from '../ui/lessonCard.js';
import { resultsCard } from '../ui/resultsCard.js';
import { createScoreBar } from '../ui/scoreBar.js';
import { statItem } from '../ui/stats.js';
import { createCountdown } from '../ui/countdown.js';
import { getStorage } from '../ui/storage.js';
import {
  formatYield, formatCoupon, formatBp, formatPrice, formatPoints, formatSignedDollars, formatDollars, formatFace,
  plural,
} from '../ui/format.js';

const LEVEL = 1;
const KEY_CHOICES = { ArrowUp: 'up', ArrowDown: 'down', u: 'up', U: 'up', d: 'down', D: 'down' };

function bondLabel(bond) {
  return `${bond.years}-year Treasury, ${formatCoupon(bond.couponRate)} coupon`;
}

function moveLabel(question) {
  return `Yield ${formatYield(question.oldYield)} → ${formatYield(question.newYield)} (${formatBp(question.moveBp)})`;
}

/** "Yield up 12 bp, so price down." — the rule applied to this question. */
function ruleLine(question) {
  const yieldWord = question.moveBp > 0 ? 'up' : 'down';
  return `Yield ${yieldWord} ${Math.abs(question.moveBp)} bp, so price ${question.answer}.`;
}

function lessonScreen(nav) {
  const face = formatFace(PRICE_CHECK.face);
  return lessonCard({
    eyebrow: 'Level 1 · Bond desk',
    title: 'Price Check',
    points: [
      'Yields up, prices down. Yields down, prices up. Always opposite.',
      'Why: a bond pays a fixed coupon. When new bonds yield more, yours is worth less, so its price falls.',
      'Longer maturity, bigger move: on $1mm, 1 bp is worth about $200 on a 2-year and $1,500–2,500 on a 30-year.',
      '1 basis point (bp) = 0.01%.',
    ],
    callout: `You're long ${face} face of a Treasury. The yield moves: call the price, ▲ or ▼. `
      + `${PRICE_CHECK.questions} calls, ${PRICE_CHECK.secondsPerQuestion} seconds each, `
      + `${PRICE_CHECK.passMark} right to pass.`,
    actionLabel: 'Start round',
    onAction: () => nav.go('priceCheck.round'),
    onBack: () => nav.go('levels', { deskId: 'bonds' }),
  });
}

function roundScreen(nav) {
  const questions = createPriceCheckRound(Math.floor(Date.now() % 2147483647));
  const outcomes = []; // { question, choice, result }
  let index = 0;
  let answering = false;

  const scoreBar = createScoreBar(questions.length);
  const countdown = createCountdown(PRICE_CHECK.secondsPerQuestion);
  const title = heading(2, '');
  const move = el('p', { className: 'question__move', attrs: { id: 'question-move' } });
  title.setAttribute('aria-describedby', 'question-move');
  const live = el('div', { className: 'visually-hidden', attrs: { 'aria-live': 'polite', role: 'status' } });

  const choiceButton = (choice, symbol, label, keys) => el('button', {
    className: `choice choice--${choice}`,
    attrs: { type: 'button', 'aria-label': label, 'aria-keyshortcuts': keys },
    onClick: () => answer(choice),
  }, [
    el('span', { className: 'choice__label', text: `Price ${symbol}` }),
    el('span', {
      className: 'choice__hint',
      text: choice === 'up' ? 'U or ↑' : 'D or ↓',
      attrs: { 'aria-hidden': 'true' },
    }),
  ]);
  const choices = el('div', { className: 'choices' }, [
    choiceButton('up', '▲', 'Price up', 'U ArrowUp'),
    choiceButton('down', '▼', 'Price down', 'D ArrowDown'),
  ]);
  const reveal = el('div', { className: 'reveal' });

  function updateScore() {
    const results = outcomes.map((o) => o.result);
    scoreBar.update(index + 1, results, roundResult(results).correct);
  }

  function showQuestion() {
    const question = questions[index];
    answering = true;
    title.textContent = bondLabel(question.bond);
    move.textContent = moveLabel(question);
    updateScore();
    reveal.replaceChildren();
    reveal.hidden = true;
    choices.hidden = false;
    countdown.node.hidden = false;
    live.textContent = '';
    title.focus();
    countdown.start(() => answer(null));
  }

  function answer(choice) {
    if (!answering) return;
    answering = false;
    countdown.stop();
    const question = questions[index];
    const result = checkAnswer(question, choice);
    outcomes.push({ question, choice, result });
    updateScore();
    showReveal(question, choice, result);
  }

  function showReveal(question, choice, result) {
    let verdict = result.correct ? 'Correct' : 'Wrong';
    if (choice === null) verdict = 'Time\'s up';
    const isLast = index === questions.length - 1;
    const face = formatFace(question.face);
    const next = button(isLast ? 'See results' : 'Next question', () => {
      if (isLast) nav.go('priceCheck.results', { outcomes });
      else {
        index += 1;
        showQuestion();
      }
    }, 'btn btn--primary btn--wide');

    reveal.replaceChildren(
      el('p', {
        className: result.correct ? 'reveal__verdict tone-gain' : 'reveal__verdict tone-loss',
        text: `${result.correct ? '✓' : '✗'} ${verdict}`,
      }),
      el('p', { className: 'reveal__rule', text: ruleLine(question) }),
      el('dl', { className: 'stats' }, [
        statItem({
          label: 'Price per 100',
          value: `${formatPrice(question.oldPrice)} → ${formatPrice(question.newPrice)}`,
        }),
        statItem({
          label: 'Change',
          value: formatPoints(result.priceChange),
          tone: result.priceChange < 0 ? 'loss' : 'gain',
        }),
        statItem({
          label: `P&L on ${face}`,
          value: formatSignedDollars(result.pnl),
          tone: result.pnl < 0 ? 'loss' : 'gain',
        }),
        statItem({ label: 'DV01 (≈)', value: `${formatDollars(result.dollarsPerBp)} per bp on ${face}` }),
      ]),
      next,
    );
    choices.hidden = true;
    countdown.node.hidden = true;
    reveal.hidden = false;
    live.textContent = `${verdict}. ${ruleLine(question)} P&L ${formatSignedDollars(result.pnl)}.`;
    next.focus();
  }

  function onKey(event) {
    if (!answering || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    const choice = KEY_CHOICES[event.key];
    if (!choice) return;
    event.preventDefault();
    answer(choice);
  }

  document.addEventListener('keydown', onKey);
  nav.onLeave(() => {
    countdown.stop();
    document.removeEventListener('keydown', onKey);
  });

  const screen = el('section', { className: 'screen' }, [
    backButton(() => nav.go('levels', { deskId: 'bonds' })),
    scoreBar.node,
    el('div', { className: 'question' }, [title, move]),
    countdown.node,
    choices,
    reveal,
    live,
  ]);
  // The router focuses the heading once the screen is attached.
  showQuestion();
  return screen;
}

/** Debrief line about maturity: compares $ per bp on the shortest and longest maturities the player saw. */
function maturityLine(outcomes) {
  const perBp = new Map(); // years -> largest dollarsPerBp seen
  for (const { question, result } of outcomes) {
    const years = question.bond.years;
    perBp.set(years, Math.max(perBp.get(years) ?? 0, result.dollarsPerBp));
  }
  const maturities = [...perBp.keys()].sort((a, b) => a - b);
  if (maturities.length < 2) return '';
  const short = maturities[0];
  const long = maturities[maturities.length - 1];
  const face = formatFace(outcomes[0].question.face);
  return `On ${face}, 1 bp was worth up to ${formatDollars(perBp.get(long))} on the ${long}-year `
    + `but only ${formatDollars(perBp.get(short))} on the ${short}-year: longer maturity, bigger move.`;
}

/** Debrief line about the player's misses (or a clean round). */
function missesLine(outcomes) {
  const timedOut = outcomes.filter((o) => o.choice === null).length;
  const wrongUp = outcomes.filter((o) => o.choice === 'up' && o.question.answer === 'down').length;
  const wrongDown = outcomes.filter((o) => o.choice === 'down' && o.question.answer === 'up').length;
  if (timedOut + wrongUp + wrongDown === 0) {
    return 'Every call right: yield and price always move in opposite directions.';
  }
  const parts = [];
  if (wrongUp) parts.push(`${wrongUp} time${plural(wrongUp)} you called the price up when the yield rose`);
  if (wrongDown) parts.push(`${wrongDown} time${plural(wrongDown)} you called it down when the yield fell`);
  if (timedOut) parts.push(`${timedOut} call${plural(timedOut)} timed out`);
  return `${parts.join('; ')}. Remember: yield up = price down, yield down = price up.`;
}

function resultsScreen(nav, { outcomes }) {
  const summary = roundResult(outcomes.map((o) => o.result));
  const storage = getStorage();
  const progress = recordResult(loadProgress(storage), LEVEL, { correct: summary.correct, passed: summary.passed });
  const saved = saveProgress(storage, progress);

  const biggest = outcomes.reduce((a, b) => (Math.abs(b.result.pnl) > Math.abs(a.result.pnl) ? b : a));
  const best = progress.best[LEVEL];

  const actions = [button('Retry', () => nav.go('priceCheck.round'))];
  if (summary.passed) actions.push(button('Next level', () => nav.go('level', { levelNumber: LEVEL + 1 })));
  actions.push(button('Back to levels', () => nav.go('levels', { deskId: 'bonds' }), 'btn btn--ghost'));

  return resultsCard({
    eyebrow: 'Level 1 · Price Check · Results',
    score: `${summary.correct}/${summary.total} correct`,
    passed: summary.passed,
    verdict: summary.passed
      ? `Passed: ${PRICE_CHECK.passMark} needed. Level 2 unlocked.`
      : `Not yet: you need ${PRICE_CHECK.passMark} of ${summary.total} to pass.`,
    stats: [
      {
        label: 'Biggest P&L swing',
        value: `${formatSignedDollars(biggest.result.pnl)} (${biggest.question.bond.years}-year, `
          + `${formatBp(biggest.question.moveBp)})`,
        tone: biggest.result.pnl < 0 ? 'loss' : 'gain',
      },
      { label: 'Best score', value: `${best}/${summary.total}` },
    ],
    debrief: [maturityLine(outcomes), missesLine(outcomes)].filter(Boolean),
    note: saved ? '' : 'Progress could not be saved in this browser.',
    actions,
  });
}

/** Level 1 entry for the menus: its first screen, the extra screens to register, and the best-score label. */
export const PRICE_CHECK_LEVEL = {
  number: LEVEL,
  start: lessonScreen,
  screens: {
    'priceCheck.round': roundScreen,
    'priceCheck.results': resultsScreen,
  },
  bestLabel: (best) => `Best ${best}/${PRICE_CHECK.questions}`,
};
