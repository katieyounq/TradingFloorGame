/**
 * Level 5 "Payoff Puzzle": lesson card, timed round (match a payoff or profit diagram to one of 4 positions) and
 * results. Every number shown comes from the contract (question fields, checkPayoff, payoffResult, INDEX); this file
 * only formats it, compares the legs of the choices (to name the player's mix-up) and picks which words to show.
 */
import { PAYOFF_PUZZLE, INDEX, createPayoffRound, checkPayoff, payoffResult } from '../contracts.js';
import { el, backButton, heading } from '../ui/dom.js';
import { lessonCard } from '../ui/lessonCard.js';
import { resultsCard } from '../ui/resultsCard.js';
import { createScoreBar } from '../ui/scoreBar.js';
import { createCountdown } from '../ui/countdown.js';
import { payoffChart } from '../ui/payoffChart.js';
import {
  newSeed, goToDesk, liveRegion, bindKeys, revealBlock, finishLevel, verdictLine, resultActions, saveNote,
} from './shared.js';
import { formatIndexLevel, formatPremium, formatDollars, plural } from '../ui/format.js';

const LEVEL = 5;
const DESK = 'options';
const KEYS = { 1: 0, 2: 1, 3: 2, 4: 3 };
const SINGLES = 5; // Q1–5 single options, Q6–10 spreads and straddles (contract)
const X_LABEL = `${INDEX.name} at expiry`;
const MODE_NAMES = { payoff: 'Payoff at expiry', profit: 'Profit including premium' };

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
  const chosen = fingerprint(question.choices[pick].legs);
  if (chosen === fingerprint(answer, { flipSide: true })) return 'side';
  if (chosen === fingerprint(answer, { swapType: true })) return 'type';
  if (fingerprint(question.choices[pick].legs, { ignoreStrike: true }) === fingerprint(answer, { ignoreStrike: true })) {
    return 'strike';
  }
  return 'other';
}

/** "point for point" when each leg is one unit, otherwise a plain "steadily". */
function rate(legs) {
  return legs.every((leg) => Math.abs(leg.qty) === 1) ? 'point for point' : 'steadily';
}

/** One sentence on a single call or put: where it kinks and which way it slopes. */
function singleShape(leg) {
  const k = strikeText(leg);
  const r = rate([leg]);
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

/** One sentence on a two-option structure, or null if it isn't one of the shapes this level uses. */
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
    if (put.strike < call.strike) {
      return long
        ? `Long strangle: flat between ${strikeText(put)} and ${strikeText(call)}, rising outside them. It gains on `
          + 'a big move either way.'
        : `Short strangle: flat between ${strikeText(put)} and ${strikeText(call)}, falling outside them.`;
    }
  }
  return null;
}

/** The shape of the answer's diagram: kinks at the strikes and the slopes between them. */
function shapeLine(legs) {
  if (legs.every(isOption) && legs.length === 1) return singleShape(legs[0]);
  if (legs.every(isOption) && legs.length === 2) {
    const line = pairShape(legs);
    if (line) return line;
  }
  const strikes = legs.filter(isOption).map(strikeText).join(', ');
  return `The line kinks at each strike (${strikes}); the slope changes there.`;
}

/** Payoff vs profit for this chart: premiums paid or received, and where the line crosses zero. */
function modeLine(question, legs) {
  if (question.mode === 'payoff') return 'Payoff at expiry ignores the premium: it is what the options are worth then.';
  const priced = legs.filter((leg) => isOption(leg) && typeof leg.premium === 'number');
  const premiums = priced.map((leg) => `${leg.qty > 0 ? 'paid' : 'received'} ${formatPremium(leg.premium)} for the `
    + `${strikeText(leg)} ${leg.kind}`).join('; ');
  const single = legs.length === 1 && priced.length === 1 ? legs[0] : null;
  let breakeven = 'so it crosses zero at the breakeven, not at the strike';
  if (single) {
    const op = single.kind === 'call' ? '+' : '−';
    breakeven = `so it crosses zero at the breakeven: strike ${op} premium (${strikeText(single)} ${op} `
      + `${formatPremium(single.premium)})`;
  }
  return `Profit = payoff − premium${premiums ? ` (you ${premiums})` : ''}. The whole line shifts by the premium, `
    + `${breakeven}.`;
}

const MISS_LINES = {
  side: 'You picked the opposite side: a short position is the long one flipped across the zero line.',
  type: 'You picked the other option type: calls pay when the index ends above the strike, puts when it ends below.',
  strike: 'Right shape, wrong strikes: read the K markers where the line kinks.',
  other: 'Compare the shape first: where does it kink, and which way does it slope on each side?',
};

function lessonScreen(nav) {
  return lessonCard({
    eyebrow: 'Level 5 · Options desk',
    title: 'Payoff Puzzle',
    points: [
      `A call is the right (not the duty) to buy the index at the strike; a put is the right to sell. Our index is `
        + `the fictional ${INDEX.name}, with European options: used only at expiry.`,
      'Payoff at expiry: a call pays index − strike if above the strike, else 0; a put pays strike − index if below, '
        + 'else 0.',
      'Long = you bought it and paid the premium. Short = you sold it, kept the premium and owe the payoff: the '
        + 'long chart flipped upside down.',
      'Profit = payoff − premium paid. The line shifts down by the premium, so it crosses zero at the breakeven, '
        + 'not at the strike.',
      `Values are in index points per option (${formatDollars(INDEX.multiplier)} per point).`,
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
    node.disabled = true;
    node.classList.toggle('choice--best', isBest);
    node.classList.toggle('choice--wrong', isPick && !isBest);
    const tagText = [isBest ? 'Answer' : '', isPick ? 'Your pick' : ''].filter(Boolean);
    tags.replaceChildren(...tagText.map((text) => el('span', { className: 'tag', text })));
  }

  return { node, reveal };
}

function roundScreen(nav) {
  const questions = createPayoffRound(newSeed());
  const outcomes = []; // { question, pick, result }
  let index = 0;
  let answering = false;
  let buttons = [];

  const scoreBar = createScoreBar(questions.length, 'Chart');
  const countdown = createCountdown(PAYOFF_PUZZLE.secondsPerQuestion);
  const title = heading(2, '');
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
    title.textContent = index < SINGLES ? 'Single option' : 'Spread or straddle';
    prompt.textContent = `${MODE_NAMES[question.mode]}: which position draws this chart?`;
    chartSlot.replaceChildren(payoffChart({
      mode: question.mode,
      spots: question.spots,
      values: question.values,
      strikes: question.strikes,
      xLabel: X_LABEL,
    }));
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

    const answer = question.choices[result.best];
    const kind = result.correct ? null : missKind(question, choice);
    const why = `${answer.label}. ${shapeLine(answer.legs)}`;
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
        el('p', { className: 'muted', text: modeLine(question, answer.legs) }),
      ],
    });
    reveal.replaceChildren(...block.children);
    countdown.node.hidden = true;
    reveal.hidden = false;
    live.textContent = `${block.verdict}. ${why} ${MISS_LINES[kind] || ''}`;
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
      { label: 'Single calls and puts', value: partScore((o, i) => i < SINGLES) },
      { label: 'Spreads and straddles', value: partScore((o, i) => i >= SINGLES) },
      { label: 'Payoff charts', value: partScore((o) => o.question.mode === 'payoff') },
      { label: 'Profit charts', value: partScore((o) => o.question.mode === 'profit') },
      { label: 'Best score', value: `${progress.best[LEVEL]}/${summary.total}` },
    ],
    debrief: [
      missesLine(outcomes),
      'A long option can lose only its premium; a short option keeps the premium but takes the flipped payoff, '
        + 'and a short call\'s loss has no cap.',
    ],
    note: saveNote(saved),
    actions: resultActions(nav, {
      level: LEVEL, deskId: DESK, retryScreen: 'payoffPuzzle.round', passed: summary.passed,
    }),
  });
}

/** Level 5 entry for the menus. */
export const PAYOFF_PUZZLE_LEVEL = {
  number: LEVEL,
  start: lessonScreen,
  screens: {
    'payoffPuzzle.round': roundScreen,
    'payoffPuzzle.results': resultsScreen,
  },
  bestLabel: (best) => `Best ${best}/${PAYOFF_PUZZLE.questions}`,
};
