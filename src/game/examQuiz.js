/**
 * Final exam quiz: three multiple-choice questions built after the close from the player's own day
 * (docs/spec/final-exam.md section 10), one from each family: A a risk number, B a P&L explanation, C a "why".
 * Pure: the facts of the day come in from finalExam.js, which owns the market model and the API (buildQuiz).
 *
 * Units: money in dollars; yield moves in whole bp keyed by tenor (2, 5, 10, 30 years); vol moves in vol points;
 * the break-even move in index points.
 */
import { randomInt, shuffle } from '../sim/random.js';
import { formatLevel } from '../sim/index.js';
import { dollars, signed } from './examText.js';

const TENOR_LABELS = Object.freeze({ 2: '2y', 5: '5y', 10: '10y', 30: '30y' });
const TENORS = Object.keys(TENOR_LABELS);
const EVENT_NAMES = {
  cpi: 'the CPI release', payrolls: 'payrolls', fomc: 'the FOMC decision', fedChair: "the Fed Chair's remarks",
  downgrade: 'the Northwind downgrade', equityShock: 'the equity shock', geopolitics: 'the geopolitical news',
  quiet: 'the quiet hour', client: 'the client trade', lateDay: 'the late-day move',
};
/** Outcomes after which "which tenor moved most" is asked in family C: hot CPI and the hawkish Fed outcomes. */
const HAWKISH_OUTCOMES = new Set(['hot', 'hawkishHold', 'surpriseHike', 'hawkish']);
/** Family B's tenor fallback order: the scheduled events (slots 0 and 5) first, then the others. */
const TENOR_FALLBACK_ORDER = [0, 5, 1, 2, 3, 4, 6, 7];
const MIN_DV01_QUESTION = 1000;   // $ per bp: below this the DV01 question only tests rounding
const GREEK_DOMINANCE = 1.5;      // family B asks the Greek question when the largest part is ≥ 1.5× the second

const roundTo = (value, step) => Math.round(value / step) * step;
const pickOne = (rng, list) => list[randomInt(rng, 0, list.length - 1)];

/** A number question: the answer and ×0.5, ×1.5, ×2, each rounded to `step`; null unless all four differ. */
function numberQuestion(question, value, step, format, explain) {
  const multiples = [1, 0.5, 1.5, 2].map((m) => roundTo(Math.abs(value) * m, step));
  if (new Set(multiples).size !== 4 || multiples[1] <= 0) return null;
  const ascending = [...multiples].sort((a, b) => a - b);
  return {
    question, choices: ascending.map(format), answer: ascending.indexOf(multiples[0]), explanation: explain(format(multiples[0])),
  };
}

/**
 * A "which tenor moved most" (or least, pick = Math.min) question from bp moves per tenor; null unless exactly one
 * tenor is the answer and something moved.
 */
function extremeTenor(question, yieldsBp, eventIndex, pick = Math.max) {
  const sizes = TENORS.map((tenor) => Math.abs(yieldsBp[tenor]));
  const answer = pick(...sizes);
  if (Math.max(...sizes) === 0 || sizes.filter((size) => size === answer).length > 1) return null;
  const labels = Object.values(TENOR_LABELS);
  const moves = TENORS.map((tenor, i) => `${labels[i]} ${signed(yieldsBp[tenor], 0)} bp`).join(', ');
  const index = sizes.indexOf(answer);
  const why = pick === Math.max && index === 0
    ? ' The front end moves most on news about the Fed\'s next steps.'
    : '';
  return {
    question, choices: labels, answer: index, eventIndex,
    explanation: `The moves were ${moves}: the ${labels[index]} moved ${pick === Math.max ? 'most' : 'least'}.${why}`,
  };
}

/** "Which tenor moved most on [event]?" from the realised (whole-bp) move. */
function tenorQuestion(history, index) {
  const record = history.events[index];
  return record
    ? extremeTenor(`Which Treasury yield moved most on ${EVENT_NAMES[record.kind]}?`, record.move.yieldsBp, index)
    : null;
}

function textQuestion(rng, question, answer, distractors, explanation) {
  const choices = shuffle(rng, [answer, ...distractors]);
  return { question, choices, answer: choices.indexOf(answer), explanation };
}

/** Family A: DV01 after the 08:30 decision, vega after the equity shock, or the calls' break-even move at the open. */
function familyA(rng, { history, breakEven }) {
  const money = (value) => `$${formatLevel(value)}`;
  const vega = history.vegaAfterShock ?? 0;
  const dv01First = history.dv01AfterFirst ?? 0;
  const candidates = [
    Math.abs(dv01First) >= MIN_DV01_QUESTION && numberQuestion(
      `How much DV01 were you ${dv01First < 0 ? 'short' : 'long'} just after the 08:30 decision ($ per bp, nearest $100)?`,
      dv01First, 100, money,
      (answer) => `DV01 is what the book makes if yields fall 1 bp. After your 08:30 trade you were `
        + `${dv01First < 0 ? 'short' : 'long'} about ${answer} per bp, so the book ${dv01First < 0 ? 'loses' : 'makes'} `
        + 'that much for each 1 bp fall in yields: the 10y, the Northwind bond and any 5y Treasuries added together.'),
    numberQuestion(`How much vega were you ${vega < 0 ? 'short' : 'long'} just after the equity shock ($ per vol point, nearest $100)?`,
      vega, 100, money,
      (answer) => `Vega is the P&L for a 1-point rise in implied vol. After your equity-shock decision the calls left you `
        + `${vega < 0 ? 'short' : 'long'} about ${answer} per vol point.`),
    numberQuestion('At the open, how far did the index have to move in a day for the calls\' gamma loss to equal their '
      + 'theta (break-even move √(2|θ|/Γ), nearest 5 points)?', breakEven, 5, (value) => `${value} points`,
      (answer) => `A short option earns theta each day and loses ½·Γ·move² on the move; they balance at √(2|θ|/Γ) ≈ ${answer}, `
        + 'about one day\'s 1 s.d. move (spot × vol / √365). Bigger daily moves lose money; smaller ones make it.'),
  ].filter(Boolean);
  return pickOne(rng, candidates);
}

/**
 * Family B: which Greek explains most of the option book's P&L, asked when the largest component is at least 1.5×
 * the second; otherwise a tenor question. On the rare day with no tenor question either (about 1 in 20,000), the
 * Greek question is asked anyway as long as one component is strictly largest.
 */
function familyB(facts) {
  const { attribution } = facts;
  const keys = ['delta', 'gamma', 'theta', 'vega'];
  const names = ['Delta', 'Gamma', 'Theta', 'Vega'];
  const sizes = keys.map((key) => Math.abs(attribution[key]));
  const sorted = [...sizes].sort((a, b) => b - a);
  const made = attribution.actual >= 0 ? 'made' : 'lost';
  const answer = sizes.indexOf(sorted[0]);
  const parts = keys.map((key, i) => `${names[i].toLowerCase()} ${dollars(roundTo(attribution[key], 100))}`);
  const other = attribution.actual - keys.reduce((sum, key) => sum + attribution[key], 0);
  const greek = {
    question: `Before bid/ask, your option book (the calls and their index hedge) ${made} `
      + `${dollars(Math.abs(roundTo(attribution.actual, 100)))} today. Which Greek explains most of it?`,
    choices: names,
    answer,
    explanation: `Using the Greeks at the start of each move (Δ·ΔS, ½Γ·ΔS², θ·Δt, vega·Δσ): ${parts.join(', ')}, `
      + `other (higher-order) ${dollars(roundTo(other, 100))}; together ${dollars(roundTo(attribution.actual, 100))}. `
      + `${names[answer]} was the largest part.`,
  };
  if (sorted[0] > 0 && sorted[0] >= GREEK_DOMINANCE * sorted[1]) return greek;
  const tenor = tenorFallback(facts);
  if (tenor) return tenor;
  if (sorted[0] > sorted[1]) return greek;
  throw new Error('buildQuiz: no valid family B question');
}

/**
 * Family B's fallback tenor question: the scheduled events first, then any event, then the whole day (open to
 * close). Rounded moves can tie (e.g. 2y +9 and 5y +8.6 -> +9), so an event is skipped unless one tenor moved most.
 * If every one ties (about 2% of days), which tenor moved least on an event, in the same order; null if none.
 */
function tenorFallback({ history, dayMove }) {
  for (const index of TENOR_FALLBACK_ORDER) {
    const question = tenorQuestion(history, index);
    if (question) return question;
  }
  const wholeDay = extremeTenor('Which Treasury yield moved most over the whole day?', dayMove, -1);
  if (wholeDay) return wholeDay;
  for (const index of TENOR_FALLBACK_ORDER) {
    const record = history.events[index];
    const least = extremeTenor(`Which Treasury yield moved least on ${EVENT_NAMES[record.kind]}?`, record.move.yieldsBp, index, Math.min);
    if (least) return least;
  }
  return null;
}

/** Why Northwind fell on the downgrade: with the player's own loss when the bonds were held. */
function downgradeQuestion(rng, corpPnl, spreadBp) {
  const question = corpPnl < 0
    ? `Your Northwind bonds fell ${dollars(-corpPnl)} on the downgrade while Treasuries barely moved. Why?`
    : 'Northwind bonds fell on the downgrade while Treasuries barely moved. Why?';
  return textQuestion(rng, question, 'Northwind\'s own credit spread jumped: the loss was issuer risk, not rates',
    ['The corporate has a longer duration than the 10y', 'The Treasury hedge was too small', 'Its coupon is lower than the 10y\'s'],
    `The downgrade widened Northwind's spread by ${spreadBp} bp while Treasury yields moved about 1 bp at most. A `
      + 'Treasury hedge only covers rates. The 5y corporate\'s duration (~4.4) is shorter than the 10y\'s (~8), not longer.');
}

/**
 * Family C, choosing only valid questions; a tenor question avoids the event family B asked about. If none is
 * valid, the downgrade question without the player's amount (the downgrade happens every day).
 */
function familyC(rng, { history }, excludeIndex) {
  const candidates = [];
  const downgrade = history.downgrade;
  const downgradeSpread = history.events.find((record) => record?.kind === 'downgrade').move.spreadBp;
  if (downgrade && downgrade.corpHeld > 0 && downgrade.corpPnl < 0) {
    candidates.push(() => downgradeQuestion(rng, downgrade.corpPnl, downgradeSpread));
  }
  history.events.forEach((record, index) => {
    if (!record) return;
    if (HAWKISH_OUTCOMES.has(record.outcome) && index !== excludeIndex && tenorQuestion(history, index)) {
      candidates.push(() => tenorQuestion(history, index));
    }
    const premium = (record.outcome === 'inLine' && (record.kind === 'cpi' || record.kind === 'payrolls'))
      || (record.kind === 'fomc' && record.outcome === 'dovishHold');
    if (premium && record.move.volPts < 0) {
      const known = record.kind === 'fomc' ? 'decision' : 'number';
      candidates.push(() => textQuestion(rng, `Why did implied vol fall after ${EVENT_NAMES[record.kind]}?`,
        `The event premium came out once the ${known} was known`,
        ['Your calls lost value to theta', 'Your index hedge trades pushed it down', 'The Fed sold options'],
        `Before a scheduled event, options carry extra implied vol for the risk of a big move. Once the ${known} was out, `
          + `that premium came out and ATM vol fell ${Math.abs(record.move.volPts).toFixed(1)} points. Theta and hedge `
          + 'trades don\'t change implied vol.'));
    }
  });
  if (history.cdxBoughtOnDowngrade) {
    candidates.push(() => textQuestion(rng, 'You bought CDX IG protection after the Northwind downgrade. What does it protect you against?',
      'Market-wide credit spread moves, not Northwind\'s own news',
      ['A further Northwind downgrade', 'Rising Treasury yields', 'Only a default of the whole index'],
      `CDX IG is an index of 125 investment-grade names. On the downgrade it moved about 1 bp while Northwind's spread `
        + `moved ${downgradeSpread} bp: it hedges the market's credit moves (the CS01), not one issuer's own news, `
        + 'and it was bought after the jump, so it could never have offset that loss.'));
  }
  return candidates.length > 0 ? pickOne(rng, candidates)() : downgradeQuestion(rng, 0, downgradeSpread);
}

/**
 * The three questions, one per family, drawing from `rng` in a fixed order (A, then C) so the quiz is
 * deterministic per day and decisions.
 * @param {object} rng  seeded generator (sim/random.js createRng)
 * @param {object} facts  {
 *   history: { events: [{ kind, outcome, move: { yieldsBp (bp), volPts, spreadBp } } | undefined] (per slot),
 *     downgrade: { corpHeld ($mm), corpPnl ($) } | null, cdxBoughtOnDowngrade, dv01AfterFirst ($/bp) | null,
 *     vegaAfterShock ($/vol point) | null },
 *   attribution: { actual, delta, gamma, theta, vega } ($, option book P&L before bid/ask and its Greek parts),
 *   breakEven: index points (√(2|θ|/Γ) of the calls at the open),
 *   dayMove: { 2, 5, 10, 30 } (bp, open to close) }
 * @returns {Array<{ question: string, choices: string[], answer: number, explanation: string }>}
 * @throws {Error} if family B has no valid question (not reached in tests over 3,000 days)
 */
export function questionsFor(rng, facts) {
  const a = familyA(rng, facts);
  const b = familyB(facts);
  const c = familyC(rng, facts, b.eventIndex ?? -1);
  return [a, b, c].map(({ question, choices, answer, explanation }) => ({ question, choices, answer, explanation }));
}
