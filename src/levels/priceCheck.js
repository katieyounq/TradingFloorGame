/**
 * Level 1 "Price Check": lesson card, timed round and results screen.
 * Every number shown comes from the contract (question fields, checkAnswer, checkSizing); this file only formats it.
 * The last PRICE_CHECK.sizingQuestions questions add a P&L-sizing pick after the direction call (bonus score).
 */
import { PRICE_CHECK, createPriceCheckRound, checkAnswer, checkSizing, roundResult } from '../contracts.js';
import { el, backButton, heading } from '../ui/dom.js';
import { lessonCard } from '../ui/lessonCard.js';
import { termHelp, termRow } from '../ui/termHelp.js';
import { resultsCard } from '../ui/resultsCard.js';
import { createScoreBar } from '../ui/scoreBar.js';
import { statItem } from '../ui/stats.js';
import { createCountdown } from '../ui/countdown.js';
import {
  newSeed, goToDesk, liveRegion, bindKeys, revealBlock, finishLevel, verdictLine, resultActions, saveNote,
} from './shared.js';
import {
  formatYield, formatCoupon, formatBp, formatPrice, formatPoints, formatSignedDollars, formatDollars, formatFace,
  plural,
} from '../ui/format.js';

const LEVEL = 1;
const DESK = 'bonds';
const KEY_CHOICES = { ArrowUp: 'up', ArrowDown: 'down', u: 'up', U: 'up', d: 'down', D: 'down' };
const SIZING_KEYS = { 1: 0, 2: 1, 3: 2 };

/** The lesson's "How to read this" box, exactly as in docs/spec/glossary.md. */
const HOW_TO_READ = {
  title: 'How to read a bond price',
  lines: [
    { lead: 'Prices are per 100 of face:', text: 'what the bond costs for every $100 it repays at maturity. To get '
      + 'dollars, take price ÷ 100 × face: 99.5 on $1mm face is $995,000.', terms: ['face'] },
    { lead: 'A point', text: 'is 1 on that scale, i.e. 1% of face: $10,000 on $1mm.', terms: ['point'] },
    { lead: 'Treasuries are quoted in 32nds of a point:', text: '99-16 means 99 + 16/32 = 99.5, and a "+" adds half '
      + 'a 32nd (99-16+ = 99.515625). One 32nd on $1mm is $312.50.', terms: ['thirty-seconds'] },
    { lead: 'Yields move in basis points (bp):', text: '1 bp = 0.01%.', terms: ['basis-point'] },
    { lead: 'DV01', text: 'is the dollars a position makes when its yield falls 1 bp.', terms: ['dv01'] },
    { lead: 'Size P&L either way:', text: 'price change × face ÷ 100, or DV01 × bp moved.', terms: ['pnl'] },
  ],
  example: {
    text: 'You are long $1mm face of a 30-year Treasury at 99-16, and its DV01 is about $1,500 per bp. Its yield '
      + 'rises 5 bp, and the price falls about 24/32 (0.75 points) to 98-24.',
    lines: [
      'Way 1: 0.75 × $1mm ÷ 100 = $7,500 lost.',
      'Way 2: $1,500 × 5 bp = $7,500 lost.',
      'Both give the same answer.',
    ],
  },
};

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
      { text: 'Yields up, prices down. Yields down, prices up. Always opposite.', terms: ['yield', 'price-yield'] },
      { text: 'Why: a bond pays a fixed coupon. When new bonds yield more, yours is worth less, so its price falls.',
        terms: ['bond', 'coupon'] },
      { text: 'Yields move in basis points: 1 basis point (bp) = 0.01%.', terms: ['basis-point'] },
      { text: 'Longer maturity, bigger move: on $1mm, 1 bp is worth about $200 on a 2-year, $450 on a 5-year, $850 on '
        + 'a 10-year and $1,500–2,500 on a 30-year.', terms: ['maturity', 'mm'] },
      { text: 'Treasury prices are quoted per 100 face in 32nds: 99-24 = 99 + 24/32, and a + adds half a 32nd '
        + '(99-24+ = 99.765625).', terms: ['treasury', 'price-per-100', 'thirty-seconds'] },
    ],
    explainer: HOW_TO_READ,
    callout: {
      text: `You're long ${face} face of a Treasury. The yield moves: call the price, ▲ or ▼. `
        + `${PRICE_CHECK.questions} calls, ${PRICE_CHECK.secondsPerQuestion} seconds each, `
        + `${PRICE_CHECK.passMark} right to pass. Bonus: on the last ${PRICE_CHECK.sizingQuestions}, `
        + 'also size the P&L.',
      terms: ['long-short'],
    },
    actionLabel: 'Start round',
    onAction: () => nav.go('priceCheck.round'),
    onBack: () => goToDesk(nav, DESK),
  });
}

function roundScreen(nav) {
  const questions = createPriceCheckRound(newSeed());
  const outcomes = []; // { question, choice, result, sizingChoice?, sizingCorrect? }
  let index = 0;
  let phase = 'direction'; // 'direction' -> ('sizing' ->) 'reveal'

  const scoreBar = createScoreBar(questions.length);
  const countdown = createCountdown(PRICE_CHECK.secondsPerQuestion);
  const title = heading(1, '');
  const move = el('p', { className: 'question__move', attrs: { id: 'question-move' } });
  title.setAttribute('aria-describedby', 'question-move');
  const live = liveRegion();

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
  const sizingButtons = el('div', { className: 'sizing__choices' });
  const sizing = el('div', { className: 'sizing' }, [
    el('p', {
      className: 'sizing__prompt',
      text: `Bonus: how big is the P&L on ${formatFace(PRICE_CHECK.face)}, up or down?`,
    }),
    el('p', { className: 'muted' }, ['Hint: DV01 (about $ per bp) × bp moved.', termHelp('dv01')]),
    sizingButtons,
  ]);
  const reveal = el('div', { className: 'reveal' });

  function updateScore() {
    const results = outcomes.map((o) => o.result);
    scoreBar.update(index + 1, results, roundResult(results).correct);
  }

  function hideAll() {
    choices.hidden = true;
    countdown.node.hidden = true;
    sizing.hidden = true;
    reveal.hidden = true;
  }

  function showQuestion() {
    const question = questions[index];
    phase = 'direction';
    title.textContent = bondLabel(question.bond);
    move.textContent = moveLabel(question);
    updateScore();
    reveal.replaceChildren();
    hideAll();
    choices.hidden = false;
    countdown.node.hidden = false;
    live.textContent = '';
    title.focus();
    countdown.start(() => answer(null));
  }

  function answer(choice) {
    if (phase !== 'direction') return;
    countdown.stop();
    const question = questions[index];
    const outcome = { question, choice, result: checkAnswer(question, choice) };
    outcomes.push(outcome);
    if (question.sizing) showSizing(question, choice);
    else showReveal(outcome);
  }

  /** The P&L-sizing pick: shown after the direction call, before anything is revealed. */
  function showSizing(question, choice) {
    phase = 'sizing';
    hideAll();
    sizingButtons.replaceChildren(...question.sizing.ranges.map((range, i) => el('button', {
      className: 'choice choice--size',
      attrs: { type: 'button', 'aria-keyshortcuts': String(i + 1) },
      onClick: () => size(i),
    }, [
      el('span', { className: 'choice__label', text: range.label }),
      el('span', { className: 'choice__hint', text: `${i + 1}`, attrs: { 'aria-hidden': 'true' } }),
    ])));
    sizing.hidden = false;
    const called = choice === null ? 'Time\'s up on the call' : `You called price ${choice}`;
    live.textContent = `${called}. Bonus: pick the size of the P&L, 1 to 3.`;
    sizingButtons.firstChild.focus();
  }

  function size(rangeIndex) {
    if (phase !== 'sizing') return;
    const outcome = outcomes[outcomes.length - 1];
    outcome.sizingChoice = rangeIndex;
    outcome.sizingCorrect = checkSizing(outcome.question, rangeIndex);
    outcome.result = { ...outcome.result, sizingCorrect: outcome.sizingCorrect };
    showReveal(outcome);
  }

  function sizingLine(outcome) {
    if (outcome.sizingChoice === undefined) return '';
    const { ranges, answer: right } = outcome.question.sizing;
    if (outcome.sizingCorrect) return `Bonus ✓: "${ranges[right].label}" was the right size.`;
    return `Bonus ✗: you picked "${ranges[outcome.sizingChoice].label}"; `
      + `the right range was "${ranges[right].label}".`;
  }

  function showReveal({ question, choice, result, ...sizingOutcome }) {
    phase = 'reveal';
    updateScore();
    const face = formatFace(question.face);
    const sizeText = sizingLine({ question, ...sizingOutcome });
    const block = revealBlock({
      correct: result.correct,
      timedOut: choice === null,
      why: ruleLine(question),
      isLast: index === questions.length - 1,
      nextLabel: 'Next question',
      onNext: () => {
        index += 1;
        showQuestion();
      },
      onFinish: () => nav.go('priceCheck.results', { outcomes }),
      extra: [
        sizeText
          ? el('p', { className: sizingOutcome.sizingCorrect ? 'tone-gain' : 'tone-loss', text: sizeText })
          : null,
        el('dl', { className: 'stats' }, [
        statItem({
          label: 'Price per 100',
          value: `${formatPrice(question.oldPrice)} → ${formatPrice(question.newPrice)}`,
          term: 'price-per-100',
        }),
        statItem({
          label: 'In 32nds', value: `${question.oldPrice32} → ${question.newPrice32}`, term: 'thirty-seconds',
        }),
        statItem({
          label: 'Change',
          value: formatPoints(result.priceChange),
          tone: result.priceChange < 0 ? 'loss' : 'gain',
          term: 'point',
        }),
        statItem({
          label: `P&L on ${face}`,
          value: formatSignedDollars(result.pnl),
          tone: result.pnl < 0 ? 'loss' : 'gain',
          term: 'pnl',
        }),
          statItem({
            label: 'DV01 (≈)', value: `${formatDollars(result.dollarsPerBp)} per bp on ${face}`, term: 'dv01',
          }),
        ]),
        termRow(['basis-point', 'face', 'mm']),
      ],
    });
    reveal.replaceChildren(...block.children);
    hideAll();
    reveal.hidden = false;
    live.textContent = `${block.verdict}. ${ruleLine(question)} P&L ${formatSignedDollars(result.pnl)}. ${sizeText}`
      .trim();
    block.next.focus();
  }

  bindKeys(nav, (key) => {
    if (phase === 'direction' && KEY_CHOICES[key]) answer(KEY_CHOICES[key]);
    else if (phase === 'sizing' && SIZING_KEYS[key] !== undefined) size(SIZING_KEYS[key]);
    else return false;
    return true;
  });
  nav.onLeave(() => countdown.stop());

  const screen = el('section', { className: 'screen' }, [
    backButton(() => goToDesk(nav, DESK)),
    scoreBar.node,
    el('div', { className: 'question' }, [title, move]),
    countdown.node,
    choices,
    sizing,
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

/** Debrief line about the sizing bonus misses ('' if none were missed). */
function sizingDebrief(outcomes) {
  const missed = outcomes.filter((o) => o.sizingChoice !== undefined && !o.sizingCorrect);
  if (missed.length === 0) return '';
  const { question, result } = missed[0];
  return `Sizing: the ${question.bond.years}-year moved ${formatBp(question.moveBp)} at about `
    + `${formatDollars(result.dollarsPerBp)} per bp, so ${formatSignedDollars(result.pnl)}. `
    + 'Size P&L as DV01 × bp.';
}

function resultsScreen(nav, { outcomes }) {
  // Bonus picks travel in each result as sizingCorrect, as roundResult expects.
  const summary = roundResult(outcomes.map((o) => o.result));
  const { progress, saved } = finishLevel(LEVEL, { correct: summary.correct, passed: summary.passed });

  const biggest = outcomes.reduce((a, b) => (Math.abs(b.result.pnl) > Math.abs(a.result.pnl) ? b : a));
  const best = progress.best[LEVEL];
  const actions = resultActions(nav, {
    level: LEVEL, deskId: DESK, retryScreen: PRICE_CHECK_LEVEL.retryScreen, passed: summary.passed,
  });

  return resultsCard({
    eyebrow: 'Level 1 · Price Check · Results',
    score: `${summary.correct}/${summary.total} correct`,
    passed: summary.passed,
    verdict: verdictLine({
      passed: summary.passed,
      level: LEVEL,
      rule: `${PRICE_CHECK.passMark} needed`,
      notYet: `you need ${PRICE_CHECK.passMark} of ${summary.total} to pass`,
    }),
    stats: [
      {
        label: 'Biggest P&L swing',
        value: `${formatSignedDollars(biggest.result.pnl)} (${biggest.question.bond.years}-year, `
          + `${formatBp(biggest.question.moveBp)})`,
        tone: biggest.result.pnl < 0 ? 'loss' : 'gain',
        term: 'pnl',
      },
      {
        label: 'P&L sizing (not needed to pass)',
        value: `Bonus ${summary.bonus}/${PRICE_CHECK.sizingQuestions}`,
        term: 'dv01',
      },
      { label: 'Best score', value: `${best}/${summary.total}` },
    ],
    debrief: [maturityLine(outcomes), missesLine(outcomes), sizingDebrief(outcomes)].filter(Boolean),
    note: saveNote(saved),
    actions,
  });
}

/** Level 1 entry for the menus: its first screen, the extra screens to register, and the best-score label. */
export const PRICE_CHECK_LEVEL = {
  number: LEVEL,
  start: lessonScreen,
  retryScreen: 'priceCheck.round', // starts a fresh round: the results and error screens' Retry
  screens: {
    'priceCheck.round': roundScreen,
    'priceCheck.results': resultsScreen,
  },
  bestLabel: (best) => `Best ${best}/${PRICE_CHECK.questions}`,
};
