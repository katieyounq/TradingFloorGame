/**
 * Level 5 "Payoff Puzzle": lesson card, timed round (match a payoff or profit diagram to one of 4 positions) and
 * results. Every number shown comes from the contract (question fields, checkPayoff, payoffResult, INDEX); this file
 * only formats it, compares the legs of the choices (to name the player's mix-up) and picks which words to show.
 */
import { PAYOFF_PUZZLE, INDEX, createPayoffRound, checkPayoff, payoffResult } from '../contracts.js';
import { el, backButton, heading } from '../ui/dom.js';
import { lessonCard } from '../ui/lessonCard.js';
import { termRow } from '../ui/termHelp.js';
import { resultsCard } from '../ui/resultsCard.js';
import { createScoreBar } from '../ui/scoreBar.js';
import { createCountdown } from '../ui/countdown.js';
import { payoffChart, PAYOFF_TITLES } from '../ui/payoffChart.js';
import {
  newSeed, goToDesk, liveRegion, bindKeys, revealBlock, markPick, finishLevel, verdictLine, resultActions, saveNote,
} from './shared.js';
import { formatIndexLevel, formatPremium, formatDollars, plural } from '../ui/format.js';

const LEVEL = 5;
const DESK = 'options';
const KEYS = { 1: 0, 2: 1, 3: 2, 4: 3 };
const X_LABEL = `${INDEX.name} at expiry`;

const isOption = (leg) => leg.kind === 'call' || leg.kind === 'put';
const side = (leg) => (leg.qty > 0 ? 'long' : 'short');
const strikeText = (leg) => formatIndexLevel(leg.strike);

/** Order-free fingerprint of a position: kind, strike and long/short of each leg. */
function fingerprint(legs, { flipSide = false, swapType = false, ignoreStrike = false } = {}) {
  return legs.map((leg) => {
    let kind = leg.kind;
    if (swapType && isOption(leg)) kind = kind === 'call' ? 'put' : 'call';
    const sign = Math.sign(leg.qty) * (flipSide ? -1 : 1);
    return `${kind}|${ignoreStrike ? '' : leg.strike ?? ''}|${sign}`;
  }).sort().join(';');
}

/** How a pick differs from the answer: 'side', 'type', 'strike', 'other', or 'timeout'. */
function missKind(question, pick) {
  if (pick === null) return 'timeout';
  const answer = question.choices[question.answer].legs;
  const picked = question.choices[pick].legs;
  const chosen = fingerprint(picked);
  if (chosen === fingerprint(answer, { flipSide: true })) return 'side';
  if (chosen === fingerprint(answer, { swapType: true })) return 'type';
  const shapeOnly = { ignoreStrike: true };
  if (fingerprint(picked, shapeOnly) === fingerprint(answer, shapeOnly)) return 'strike';
  return 'other';
}

/** One sentence on a single call or put: where it kinks and which way it slopes. */
function singleShape(leg) {
  const k = strikeText(leg);
  const r = 'point for point'; // every leg is ±1 unit (contract)
  if (leg.kind === 'call') {
    return leg.qty > 0
      ? `Long call: flat below the strike (${k}), then rises ${r} above it. The right to buy pays above ${k}.`
      : `Short call: flat below the strike (${k}), then falls ${r} above it. You owe the rise above ${k}.`;
  }
  return leg.qty > 0
    ? `Long put: rises ${r} as the index falls below the strike (${k}), flat above it. The right to sell pays `
      + `below ${k}.`
    : `Short put: falls ${r} as the index drops below the strike (${k}), flat above it. You owe the drop below ${k}.`;
}

/** One sentence on a two-option answer: bull call or bear put spread, long/short straddle, long strangle. */
function pairShape([a, b]) {
  const [lo, hi] = a.strike <= b.strike ? [a, b] : [b, a];
  if (a.kind === b.kind && side(a) !== side(b)) {
    const range = `${strikeText(lo)} and ${strikeText(hi)}`;
    if (a.kind === 'call' && side(lo) === 'long') {
      return `Bull call spread: flat below ${strikeText(lo)}, rises between ${range}, flat above `
        + `${strikeText(hi)}. The short call caps the gain.`;
    }
    if (a.kind === 'put' && side(hi) === 'long') {
      return `Bear put spread: flat above ${strikeText(hi)}, rises as the index falls between ${range}, flat below `
        + `${strikeText(lo)}. The short put caps the gain.`;
    }
    return null;
  }
  if (a.kind !== b.kind && side(a) === side(b)) {
    const put = a.kind === 'put' ? a : b;
    const call = a.kind === 'call' ? a : b;
    const long = side(a) === 'long';
    if (put.strike === call.strike) {
      return long
        ? `Long straddle: a V with its point at ${strikeText(call)}. It gains if the index moves far either way.`
        : `Short straddle: an upside-down V peaking at ${strikeText(call)}. It loses if the index moves far either `
          + 'way.';
    }
    if (put.strike < call.strike && long) {
      return `Long strangle: flat between ${strikeText(put)} and ${strikeText(call)}, rising outside them. It gains `
        + 'on a big move either way.';
    }
  }
  return null;
}

/** Named two-option shapes (as pairShape words them) and their glossary ids. */
const SHAPE_TERMS = [
  [/^Bull call spread/, 'bull-call-spread'], [/^Bear put spread/, 'bear-put-spread'],
  [/straddle/, 'straddle'], [/strangle/, 'strangle'],
];

/** Glossary ids for the answer's position type: the option type(s), plus the named spread or straddle. */
function shapeTerms(legs) {
  const kinds = [...new Set(legs.map((leg) => leg.kind))];
  if (legs.length === 1) return kinds;
  const line = pairShape(legs) || '';
  const named = SHAPE_TERMS.filter(([pattern]) => pattern.test(line)).map(([, id]) => id);
  return [...kinds, ...named];
}

/** The shape of the answer's diagram (answers are always one of the contract's nine position types). */
function shapeLine(legs) {
  return legs.length === 1 ? singleShape(legs[0]) : pairShape(legs);
}

/** Payoff vs profit for this chart: the net premium and the breakevens, both from the contract. */
function modeLine(question) {
  if (question.mode === 'payoff') return 'Payoff at expiry ignores the premium: it is what the options are worth then.';
  const paid = question.netPremium >= 0;
  const levels = question.breakevens.map(formatIndexLevel).join(' and ');
  return `Profit = payoff − premium. You ${paid ? 'paid' : 'received'} a net ${formatPremium(question.netPremium)}, `
    + `so the whole line shifts ${paid ? 'down' : 'up'} by that much and crosses zero at the breakeven`
    + `${question.breakevens.length === 1 ? '' : 's'} (${levels}), not at the strike.`;
}

const MISS_LINES = {
  side: 'You picked the opposite side: a short position is the long one flipped across the zero line.',
  type: 'You picked the other option type: calls pay when the index ends above the strike, puts when it ends below.',
  strike: 'Right shape, wrong strikes: check which K markers the line actually kinks at.',
  other: 'Compare the shape first: where does it kink, and which way does it slope on each side?',
};

function lessonScreen(nav) {
  return lessonCard({
    eyebrow: 'Level 5 · Options desk',
    title: 'Payoff Puzzle',
    points: [
      { text: 'A call is the right (not the duty) to buy the index at the strike; a put is the right to sell. Our '
        + `index is the fictional ${INDEX.name}, with European options: exercised only at expiry.`,
      terms: ['option', 'call', 'put', 'strike', 'index', 'european-option', 'expiry'] },
      { text: 'Payoff at expiry: a call pays index − strike if above the strike, else 0; a put pays strike − index if '
        + 'below, else 0.', terms: ['payoff'] },
      { text: 'Long = you bought it and paid the premium. Short = you sold it, kept the premium and owe the payoff: '
        + 'the long chart flipped upside down.', terms: ['long-short', 'premium'] },
      { text: 'Profit = payoff − premium. The line shifts down by the premium paid (up by the premium received, if '
        + 'short), so it crosses zero at the breakeven, not at the strike.', terms: ['profit', 'breakeven'] },
      { text: `Values are in index points per option (${formatDollars(INDEX.multiplier)} per point).`,
        terms: ['index-point', 'contract-multiplier'] },
    ],
    callout: 'Match each chart to its position. Read the title first: "Payoff at expiry" or "Profit including '
      + `premium". ${PAYOFF_PUZZLE.questions} charts, ${PAYOFF_PUZZLE.secondsPerQuestion} seconds each, `
      + `${PAYOFF_PUZZLE.passMark} right to pass. Keys 1–4.`,
    actionLabel: 'Start round',
    onAction: () => nav.go('payoffPuzzle.round'),
    onBack: () => goToDesk(nav, DESK),
  });
}

/** One position choice (a button). Returns { node, reveal(isBest, isPick) }. */
function choiceButton(choice, index, onPick) {
  const tags = el('span', { className: 'choice__tags' });
  const node = el('button', {
    className: 'choice choice--position',
    attrs: { type: 'button', 'aria-keyshortcuts': String(index + 1) },
    onClick: () => onPick(index),
  }, [
    el('span', { className: 'choice__label', text: choice.label }),
    tags,
    el('span', { className: 'choice__hint', text: String(index + 1), attrs: { 'aria-hidden': 'true' } }),
  ]);

  function reveal(isBest, isPick) {
    markPick({ node, tags, isBest, isPick, bestLabel: 'Answer' });
  }

  return { node, reveal };
}

/** The question's diagram; once answered, profit charts also mark the breakevens. */
function chartFor(question, answered) {
  return payoffChart({
    mode: question.mode,
    spots: question.spots,
    values: question.values,
    strikes: question.strikes,
    xLabel: X_LABEL,
    breakevens: answered ? question.breakevens : [],
  });
}

function roundScreen(nav) {
  const questions = createPayoffRound(newSeed());
  const outcomes = []; // { question, pick, result }
  let index = 0;
  let answering = false;
  let buttons = [];

  const scoreBar = createScoreBar(questions.length, 'Chart');
  const countdown = createCountdown(PAYOFF_PUZZLE.secondsPerQuestion);
  const title = heading(1, '');
  const prompt = el('p', { className: 'question__move', attrs: { id: 'pp-prompt' } });
  title.setAttribute('aria-describedby', 'pp-prompt');
  const chartSlot = el('div', { className: 'chart-slot' });
  const grid = el('div', { className: 'choices choices--four' });
  const reveal = el('div', { className: 'reveal' });
  const live = liveRegion();

  function updateScore() {
    const results = outcomes.map((o) => o.result);
    scoreBar.update(index + 1, results, payoffResult(results).correct);
  }

  function showQuestion() {
    const question = questions[index];
    answering = true;
    title.textContent = index < PAYOFF_PUZZLE.singles ? 'Single option' : 'Spread or straddle';
    prompt.textContent = `${PAYOFF_TITLES[question.mode]}: which position draws this chart?`;
    chartSlot.replaceChildren(chartFor(question, false));
    buttons = question.choices.map((choice, i) => choiceButton(choice, i, pick));
    grid.replaceChildren(...buttons.map((b) => b.node));
    updateScore();
    reveal.replaceChildren();
    reveal.hidden = true;
    countdown.node.hidden = false;
    live.textContent = '';
    title.focus();
    countdown.start(() => pick(null));
  }

  function pick(choice) {
    if (!answering) return;
    answering = false;
    countdown.stop();
    const question = questions[index];
    const result = checkPayoff(question, choice);
    outcomes.push({ question, pick: choice, result });
    updateScore();
    buttons.forEach((b, i) => b.reveal(i === result.best, i === choice));
    if (question.mode === 'profit') chartSlot.replaceChildren(chartFor(question, true));

    const answer = question.choices[result.best];
    const kind = result.correct ? null : missKind(question, choice);
    const why = shapeLine(answer.legs); // the answer itself is tagged on its button
    const block = revealBlock({
      correct: result.correct,
      timedOut: choice === null,
      why,
      isLast: index === questions.length - 1,
      nextLabel: 'Next chart',
      onNext: () => {
        index += 1;
        showQuestion();
      },
      onFinish: () => nav.go('payoffPuzzle.results', { outcomes }),
      extra: [
        MISS_LINES[kind] ? el('p', { className: 'tone-loss', text: MISS_LINES[kind] }) : null,
        el('p', { className: 'muted', text: modeLine(question) }),
        termRow(question.mode === 'payoff' ? ['payoff', 'strike', ...shapeTerms(answer.legs)]
          : ['profit', 'premium', 'breakeven', ...shapeTerms(answer.legs)]),
      ],
    });
    reveal.replaceChildren(...block.children);
    countdown.node.hidden = true;
    reveal.hidden = false;
    live.textContent = `${block.verdict}. Answer: ${answer.label}. ${why} ${MISS_LINES[kind] || ''}`;
    block.next.focus();
  }

  bindKeys(nav, (key) => {
    if (!answering || KEYS[key] === undefined || KEYS[key] >= questions[index].choices.length) return false;
    pick(KEYS[key]);
    return true;
  });
  nav.onLeave(() => countdown.stop());

  const screen = el('section', { className: 'screen' }, [
    backButton(() => goToDesk(nav, DESK)),
    scoreBar.node,
    el('div', { className: 'question' }, [title, prompt]),
    chartSlot,
    countdown.node,
    grid,
    reveal,
    live,
  ]);
  showQuestion();
  return screen;
}

const MISS_PHRASES = {
  side: (n) => `${n} time${plural(n)} you mixed up long and short (a short position is the long one flipped)`,
  type: (n) => `${n} time${plural(n)} you mixed up call and put (calls pay above the strike, puts below)`,
  strike: (n) => `${n} time${plural(n)} you had the right shape but the wrong strikes`,
  other: (n) => `${n} other miss${n === 1 ? '' : 'es'}`,
  timeout: (n) => `${n} chart${plural(n)} timed out`,
};

/** Debrief line about the player's misses, by kind, plus any payoff-vs-profit pattern. */
function missesLine(outcomes) {
  const misses = outcomes.filter((o) => !o.result.correct);
  if (misses.length === 0) return 'Every chart right: you read the kinks, the slopes and the premium shift.';
  const parts = Object.entries(MISS_PHRASES)
    .map(([kind, phrase]) => [phrase, misses.filter((o) => missKind(o.question, o.pick) === kind).length])
    .filter(([, n]) => n > 0)
    .map(([phrase, n]) => phrase(n));
  const profitMisses = misses.filter((o) => o.pick !== null && o.question.mode === 'profit').length;
  const profitNote = profitMisses > 0
    ? ` ${profitMisses} wrong pick${profitMisses === 1 ? ' was' : 's were'} on profit charts: profit = payoff − `
      + 'premium, so the whole line shifts by the premium and crosses zero at the breakeven, not the strike.'
    : '';
  return `${parts.join('; ')}.${profitNote}`;
}

function resultsScreen(nav, { outcomes }) {
  const summary = payoffResult(outcomes.map((o) => o.result));
  const { progress, saved } = finishLevel(LEVEL, { correct: summary.correct, passed: summary.passed });
  const partScore = (filter) => {
    const part = payoffResult(outcomes.filter(filter).map((o) => o.result));
    return `${part.correct}/${part.total}`;
  };

  return resultsCard({
    eyebrow: 'Level 5 · Payoff Puzzle · Results',
    score: `${summary.correct}/${summary.total} correct`,
    passed: summary.passed,
    verdict: verdictLine({
      passed: summary.passed,
      level: LEVEL,
      rule: `${PAYOFF_PUZZLE.passMark} needed`,
      notYet: `you need ${PAYOFF_PUZZLE.passMark} of ${summary.total} to pass`,
    }),
    stats: [
      { label: 'Single calls and puts', value: partScore((o, i) => i < PAYOFF_PUZZLE.singles) },
      {
        label: 'Spreads and straddles', value: partScore((o, i) => i >= PAYOFF_PUZZLE.singles),
        term: ['bull-call-spread', 'straddle'],
      },
      { label: 'Payoff charts', value: partScore((o) => o.question.mode === 'payoff'), term: 'payoff' },
      { label: 'Profit charts', value: partScore((o) => o.question.mode === 'profit'), term: 'profit' },
      { label: 'Best score', value: `${progress.best[LEVEL]}/${summary.total}` },
    ],
    debrief: [
      missesLine(outcomes),
      'A long option can lose only its premium; a short option keeps the premium but takes the flipped payoff, '
        + 'and a short call\'s loss has no cap.',
    ],
    note: saveNote(saved),
    actions: resultActions(nav, {
      level: LEVEL, deskId: DESK, retryScreen: PAYOFF_PUZZLE_LEVEL.retryScreen, passed: summary.passed,
    }),
  });
}

/** Level 5 entry for the menus. */
export const PAYOFF_PUZZLE_LEVEL = {
  number: LEVEL,
  start: lessonScreen,
  retryScreen: 'payoffPuzzle.round', // starts a fresh round: the results and error screens' Retry
  screens: {
    'payoffPuzzle.round': roundScreen,
    'payoffPuzzle.results': resultsScreen,
  },
  bestLabel: (best) => `Best ${best}/${PAYOFF_PUZZLE.questions}`,
};
