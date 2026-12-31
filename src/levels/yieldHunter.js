/**
 * Level 2 "Yield Hunter": lesson card, timed round (pick the highest yield to maturity of 3 bonds) and results.
 * Questions 1–5 ('sameIssuer'): Bonds A/B/C from one issuer with one maturity. Questions 6–10 ('credit'): three
 * maturities and ratings on today's Treasury curve, YTM = Treasury yield at that maturity + spread.
 * Every number shown comes from the contract (question fields, checkYieldHunter, toThirtySeconds); this file only
 * formats, compares and chooses which value to show.
 */
import {
  YIELD_HUNTER, createYieldHunterRound, checkYieldHunter, yieldHunterResult, toThirtySeconds,
} from '../contracts.js';
import { el, backButton, heading } from '../ui/dom.js';
import { lessonCard } from '../ui/lessonCard.js';
import { termRow } from '../ui/termHelp.js';
import { resultsCard } from '../ui/resultsCard.js';
import { createScoreBar } from '../ui/scoreBar.js';
import { createCountdown } from '../ui/countdown.js';
import { statItem } from '../ui/stats.js';
import {
  newSeed, goToDesk, liveRegion, bindKeys, revealBlock, markPick, finishLevel, verdictLine, resultActions, saveNote,
} from './shared.js';
import {
  formatYield, formatCoupon, formatPrice, formatSpread, formatPercentTenth, formatPercent, plural,
} from '../ui/format.js';

const LEVEL = 2;
const DESK = 'bonds';
const KEYS = { 1: 0, 2: 1, 3: 2 };
const CURVE_TENORS = [2, 5, 10];
const PAR_TOLERANCE = 1e-9; // ytm and coupon equal within rounding noise = priced at par
const WIDENED_NOTE = 'Real same-maturity bonds differ by a few bp; gaps are widened so you can tell them apart.';

/** Index of the bond with the largest value of `field` (first one on ties). */
function maxIndex(bonds, field) {
  return bonds.reduce((best, bond, i) => (bond[field] > bonds[best][field] ? i : best), 0);
}

/** Index of the bond with the lowest price (first one on ties). */
function cheapestIndex(bonds) {
  return bonds.reduce((best, bond, i) => (bond.price < bonds[best].price ? i : best), 0);
}

const hasSpread = (bond) => bond.spreadBp !== null && bond.spreadBp !== undefined;

/** Index of the bond with the widest credit spread (Treasuries count as none). */
function widestIndex(bonds) {
  const spread = (bond) => (hasSpread(bond) ? bond.spreadBp : -1);
  return bonds.reduce((best, bond, i) => (spread(bond) > spread(bonds[best]) ? i : best), 0);
}

const isTreasury = (bond) => bond.rating === 'UST';

/** "Break-even default rate ≈ 2.5% a year (spread ÷ 60% loss if default)", from the engine's value. */
function breakEvenText(bond) {
  return `Break-even default rate ≈ ${formatPercentTenth(bond.breakEvenDefaultRate)} a year `
    + `(spread ÷ ${formatPercent(YIELD_HUNTER.lossGivenDefault)} loss if default)`;
}

/** Reveal line for a credit question: the break-even default rate of its widest-spread bond. */
function breakEvenLine(question) {
  if (question.kind !== 'credit') return null;
  const bond = question.bonds[widestIndex(question.bonds)];
  if (!hasSpread(bond)) return null;
  return el('p', {
    className: 'muted',
    text: `${bond.label}, spread ${formatSpread(bond.spreadBp)}: ${breakEvenText(bond)}. A higher `
      + 'default rate would wipe out the extra yield.',
  });
}

function priceText(bond) {
  const decimal = formatPrice(bond.price);
  return isTreasury(bond) ? `${decimal} (${toThirtySeconds(bond.price)})` : decimal;
}

/** "5y Treasury 3.40% + 120 bp = 4.60%": the YTM build-up, from the engine's numbers. */
function buildUp(question, bond) {
  const treasury = `${bond.years}y Treasury ${formatYield(question.curve[bond.years])}`;
  if (!hasSpread(bond)) return `${treasury}, no spread`;
  return `${treasury} + ${formatSpread(bond.spreadBp)} = ${formatYield(bond.ytm)}`;
}

/** Why this bond's YTM is where it is, in a few words. */
function bondNote(question, bond) {
  if (question.kind === 'credit') return `YTM = ${buildUp(question, bond)}.`;
  if (bond.ytm > bond.couponRate + PAR_TOLERANCE) return 'Below 100: the pull to 100 lifts YTM above the coupon.';
  if (bond.ytm < bond.couponRate - PAR_TOLERANCE) return 'Above 100: losing the premium cuts YTM below the coupon.';
  return 'At par: YTM equals the coupon.';
}

/**
 * How a miss happened. Same issuer: 'coupon', 'currentYield', 'cheapest' or 'other'.
 * Credit: 'widest' (picked the widest spread), 'longest' (picked the longest maturity) or 'credit'. Or 'timeout'.
 */
function missKind(question, pick) {
  if (pick === null) return 'timeout';
  const { bonds } = question;
  if (question.kind === 'credit') {
    if (pick === widestIndex(bonds)) return 'widest';
    if (pick === maxIndex(bonds, 'years')) return 'longest';
    return 'credit';
  }
  if (pick === maxIndex(bonds, 'couponRate')) return 'coupon';
  if (pick === maxIndex(bonds, 'currentYield')) return 'currentYield';
  if (pick === cheapestIndex(bonds)) return 'cheapest';
  return 'other';
}

const CREDIT_LEADS = {
  widest: 'Widest spread, but not the highest YTM. ',
  longest: 'Longest maturity, but not the highest YTM. ',
};

/** One- or two-sentence explanation for the reveal. */
function whyLine(question, pick, best) {
  const winner = question.bonds[best];
  const chosen = pick === null ? null : question.bonds[pick];
  const kind = pick === best ? 'right' : missKind(question, pick);

  if (question.kind === 'credit') {
    if (kind === 'right') {
      return hasSpread(winner)
        ? `${winner.label}: ${buildUp(question, winner)}. Its spread is pay for default risk, not free money.`
        : `${winner.label} wins on its point on the curve alone (${buildUp(question, winner)}).`;
    }
    const compare = chosen ? `${chosen.label}: ${buildUp(question, chosen)}; ` : '';
    return `${CREDIT_LEADS[kind] || ''}${compare}${winner.label}: ${buildUp(question, winner)}. Add both parts.`;
  }
  if (kind === 'coupon') {
    return `${chosen.label} has the highest coupon, but at ${formatPrice(chosen.price)} its YTM is only `
      + `${formatYield(chosen.ytm)}. YTM counts the price you pay, not just the coupon.`;
  }
  if (kind === 'currentYield') {
    return 'Current yield (coupon ÷ price) ignores the gain or loss to 100 at maturity; YTM includes it.';
  }
  if (kind === 'cheapest') {
    return `${chosen.label} is the cheapest, but ${winner.label}'s higher coupon more than pays for its `
      + `higher price: YTM ${formatYield(winner.ytm)} vs ${formatYield(chosen.ytm)}.`;
  }
  if (winner.ytm > winner.couponRate + PAR_TOLERANCE) {
    return `${winner.label} trades below 100, so the pull to 100 at maturity lifts its YTM above its coupon.`;
  }
  return `${winner.label}'s coupon is high enough to win even after the premium it loses by maturity.`;
}

function lessonScreen(nav) {
  return lessonCard({
    eyebrow: 'Level 2 · Bond desk',
    title: 'Yield Hunter',
    points: [
      { text: 'Coupon: the fixed interest a bond pays, as a % of 100 face.', terms: ['coupon', 'face'] },
      { text: 'Current yield = coupon ÷ price. Yield to maturity (YTM) also counts the gain or loss as the price '
        + 'moves to 100 at maturity.', terms: ['current-yield', 'ytm'] },
      { text: 'A bond priced below 100 (a discount) has a YTM above its coupon; above 100 (a premium), below it.',
        terms: ['par', 'discount-premium'] },
      { text: 'A corporate bond yields the Treasury yield at its maturity plus a credit spread (in bp). The spread '
        + 'pays you for default risk: it is not free money.',
      terms: ['corporate-bond', 'credit-spread', 'default', 'basis-point'] },
    ],
    callout: `Pick the bond with the highest YTM. ${YIELD_HUNTER.questions} picks, `
      + `${YIELD_HUNTER.secondsPerQuestion} seconds each, ${YIELD_HUNTER.passMark} right to pass. Keys 1, 2, 3.`,
    actionLabel: 'Start round',
    onAction: () => nav.go('yieldHunter.round'),
    onBack: () => goToDesk(nav, DESK),
  });
}

/** One bond card (a button). Returns { node, reveal(isBest, isPick) }. */
function bondCard(question, bond, index, onPick) {
  const ytm = el('span', { className: 'bond__ytm' });
  const note = el('span', { className: 'bond__note' });
  const tags = el('span', { className: 'bond__tags' });
  const facts = [];
  if (question.kind === 'credit') facts.push(['Maturity', `${bond.years}y`]);
  facts.push(
    ['Coupon', formatCoupon(bond.couponRate)],
    ['Price', priceText(bond)],
    ['Current yield', formatYield(bond.currentYield)],
  );
  if (hasSpread(bond)) facts.push(['Spread', formatSpread(bond.spreadBp)]);

  const badge = bond.rating
    ? el('span', {
      className: `badge badge--${isTreasury(bond) ? 'treasury' : 'credit'}`,
      text: isTreasury(bond) ? 'Treasury' : bond.rating,
    })
    : null;

  const node = el('button', {
    className: 'bond',
    attrs: { type: 'button', 'aria-keyshortcuts': String(index + 1) },
    onClick: () => onPick(index),
  }, [
    el('span', { className: 'bond__top' }, [
      badge || el('span', { className: 'bond__label', text: bond.label }),
      el('span', { className: 'bond__key', text: String(index + 1), attrs: { 'aria-hidden': 'true' } }),
    ]),
    badge ? el('span', { className: 'bond__label', text: bond.label }) : null,
    el('span', { className: 'bond__facts' }, facts.map(([label, value]) => el('span', { className: 'bond__fact' }, [
      el('span', { className: 'bond__fact-label', text: label }),
      el('span', { className: 'bond__fact-value', text: value }),
    ]))),
    tags,
    ytm,
    note,
  ]);

  function reveal(isBest, isPick) {
    markPick({ node, tags, isBest, isPick, bestLabel: 'Highest YTM' });
    ytm.textContent = `YTM ${formatYield(bond.ytm)}`;
    note.textContent = bondNote(question, bond);
  }

  return { node, reveal };
}

/** Today's Treasury curve for a credit question, as a row of three stats. */
function curveRow(curve) {
  return el('div', { className: 'curve-row' }, [
    el('p', { className: 'muted', text: 'Today\'s Treasury curve' }),
    el('dl', { className: 'stats stats--row' }, CURVE_TENORS.map((t) => statItem({
      label: `${t}y`, value: formatYield(curve[t]),
    }))),
  ]);
}

function roundScreen(nav) {
  const questions = createYieldHunterRound(newSeed());
  const outcomes = []; // { question, pick, result }
  let index = 0;
  let answering = false;
  let cards = [];

  const scoreBar = createScoreBar(questions.length);
  const countdown = createCountdown(YIELD_HUNTER.secondsPerQuestion);
  const title = heading(1, '');
  const prompt = el('p', { className: 'question__move', attrs: { id: 'yh-prompt' } });
  title.setAttribute('aria-describedby', 'yh-prompt');
  const context = el('div', { className: 'question__context' });
  const grid = el('div', { className: 'bond-grid' });
  const reveal = el('div', { className: 'reveal' });
  const live = liveRegion();

  function updateScore() {
    const results = outcomes.map((o) => o.result);
    scoreBar.update(index + 1, results, yieldHunterResult(results).correct);
  }

  function showQuestion() {
    const question = questions[index];
    answering = true;
    if (question.kind === 'credit') {
      title.textContent = 'Credit: three issuers';
      prompt.textContent = 'Different maturities and ratings: which has the highest YTM?';
      context.replaceChildren(curveRow(question.curve));
    } else {
      title.textContent = `${question.bonds[0].years}-year bonds`;
      prompt.textContent = 'Bond A/B/C — same issuer, same maturity: which has the highest YTM?';
      context.replaceChildren(el('p', { className: 'muted footnote', text: WIDENED_NOTE }));
    }
    cards = question.bonds.map((bond, i) => bondCard(question, bond, i, pick));
    grid.replaceChildren(...cards.map((card) => card.node));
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
    const result = checkYieldHunter(question, choice);
    outcomes.push({ question, pick: choice, result });
    updateScore();
    cards.forEach((card, i) => card.reveal(i === result.best, i === choice));

    const why = whyLine(question, choice, result.best);
    const block = revealBlock({
      correct: result.correct,
      timedOut: choice === null,
      why,
      extra: [
        breakEvenLine(question),
        termRow(question.kind === 'credit'
          ? ['ytm', 'credit-spread', 'yield-curve', 'rating', 'break-even-default-rate', 'loss-given-default']
          : ['ytm', 'current-yield', 'coupon', 'price-per-100', 'discount-premium']),
      ],
      isLast: index === questions.length - 1,
      nextLabel: 'Next question',
      onNext: () => {
        index += 1;
        showQuestion();
      },
      onFinish: () => nav.go('yieldHunter.results', { outcomes }),
    });
    reveal.replaceChildren(...block.children);
    countdown.node.hidden = true;
    reveal.hidden = false;
    const ytms = question.bonds.map((bond) => `${bond.label} ${formatYield(bond.ytm)}`).join(', ');
    live.textContent = `${block.verdict}. YTMs: ${ytms}. ${why}`;
    block.next.focus();
  }

  bindKeys(nav, (key) => {
    if (!answering || KEYS[key] === undefined) return false;
    pick(KEYS[key]);
    return true;
  });
  nav.onLeave(() => countdown.stop());

  const screen = el('section', { className: 'screen' }, [
    backButton(() => goToDesk(nav, DESK)),
    scoreBar.node,
    el('div', { className: 'question' }, [title, prompt]),
    context,
    countdown.node,
    grid,
    reveal,
    live,
  ]);
  showQuestion();
  return screen;
}

const MISS_PHRASES = {
  currentYield: (n) => `${n} time${plural(n)} you went by current yield, which ignores the pull to 100`,
  cheapest: (n) => `${n} time${plural(n)} you picked the cheapest bond, but a higher coupon won`,
  other: (n) => `${n} other same-issuer miss${n === 1 ? '' : 'es'}`,
  widest: (n) => `${n} time${plural(n)} you chased the widest spread, but a higher point on the curve won`,
  longest: (n) => `${n} time${plural(n)} you picked the longest bond, but another bond's Treasury yield + spread `
    + 'was higher',
  credit: (n) => `${n} other credit miss${n === 1 ? '' : 'es'}: add the Treasury yield and the spread`,
  timeout: (n) => `${n} pick${plural(n)} timed out`,
};

/** Debrief line about the player's misses (or a clean round). */
function missesLine(outcomes) {
  const misses = outcomes.filter((o) => !o.result.correct);
  if (misses.length === 0) return 'Every pick right: YTM counts the coupon, the price and the pull to 100.';
  const count = (kind) => misses.filter((o) => missKind(o.question, o.pick) === kind).length;
  const parts = [];
  const coupon = misses.find((o) => missKind(o.question, o.pick) === 'coupon');
  if (coupon) {
    const bond = coupon.question.bonds[coupon.pick];
    const n = count('coupon');
    parts.push(`${n} time${plural(n)} you picked the highest coupon, but its high price cut the YTM `
      + `(e.g. ${formatCoupon(bond.couponRate)} at ${formatPrice(bond.price)}: YTM ${formatYield(bond.ytm)})`);
  }
  for (const [kind, phrase] of Object.entries(MISS_PHRASES)) {
    const n = count(kind);
    if (n > 0) parts.push(phrase(n));
  }
  return `${parts.join('; ')}.`;
}

/** Debrief line about credit: the widest spread the player saw, and what it pays for. */
function creditLine(outcomes) {
  const corporates = outcomes.flatMap((o) => o.question.bonds.filter(hasSpread));
  if (corporates.length === 0) return '';
  const widest = corporates[widestIndex(corporates)];
  return `Spreads ran up to ${formatSpread(widest.spreadBp)} (${widest.rating}). Extra yield is pay for default `
    + 'risk, not a free lunch: if the issuer defaults, you lose far more than the spread earned. '
    + `${breakEvenText(widest)}. Historically, BBB issuers default about 0.2% a year, so most of a spread pays `
    + 'for risk and liquidity, not expected losses.';
}

function resultsScreen(nav, { outcomes }) {
  const summary = yieldHunterResult(outcomes.map((o) => o.result));
  const { progress, saved } = finishLevel(LEVEL, { correct: summary.correct, passed: summary.passed });
  const kindScore = (kind) => {
    const part = yieldHunterResult(outcomes.filter((o) => o.question.kind === kind).map((o) => o.result));
    return `${part.correct}/${part.total}`;
  };

  return resultsCard({
    eyebrow: 'Level 2 · Yield Hunter · Results',
    score: `${summary.correct}/${summary.total} correct`,
    passed: summary.passed,
    verdict: verdictLine({
      passed: summary.passed,
      level: LEVEL,
      rule: `${YIELD_HUNTER.passMark} needed`,
      notYet: `you need ${YIELD_HUNTER.passMark} of ${summary.total} to pass`,
    }),
    stats: [
      { label: 'Same issuer (coupon vs price)', value: kindScore('sameIssuer'), term: 'ytm' },
      { label: 'Credit (curve + spread)', value: kindScore('credit'), term: 'credit-spread' },
      { label: 'Best score', value: `${progress.best[LEVEL]}/${summary.total}` },
    ],
    debrief: [missesLine(outcomes), creditLine(outcomes)].filter(Boolean),
    note: saveNote(saved),
    actions: resultActions(nav, {
      level: LEVEL, deskId: DESK, retryScreen: YIELD_HUNTER_LEVEL.retryScreen, passed: summary.passed,
    }),
  });
}

/** Level 2 entry for the menus. */
export const YIELD_HUNTER_LEVEL = {
  number: LEVEL,
  start: lessonScreen,
  retryScreen: 'yieldHunter.round', // starts a fresh round: the results and error screens' Retry
  screens: {
    'yieldHunter.round': roundScreen,
    'yieldHunter.results': resultsScreen,
  },
  bestLabel: (best) => `Best ${best}/${YIELD_HUNTER.questions}`,
};
