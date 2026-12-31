/**
 * Final exam "The Trading Day": morning brief (market, opening book, limits, morning note, lesson), 8 headline
 * events with the clock (decide before scheduled numbers, respond after unscheduled moves), the end-of-day report
 * card, a 3-question quiz on the player's own day, and the score.
 * Every number shown comes from the contract (createExamDay, startExam, currentEvent, decide, markBook, buildQuiz,
 * examResult, recordExam, FINAL_EXAM); this file only formats it and picks the words. Future moves are never
 * available here: the engine keeps them private and EventView only lists outcomes and probabilities.
 */
import {
  FINAL_EXAM, createExamDay, startExam, currentEvent, decide, markBook, buildQuiz, examResult,
  loadProgress, saveProgress, recordExam,
} from '../contracts.js';
import { el, button, backButton, heading } from '../ui/dom.js';
import { statItem, toneOf } from '../ui/stats.js';
import { dataTable } from '../ui/table.js';
import { bookDashboard } from '../ui/bookDashboard.js';
import { termHelp, termRow } from '../ui/termHelp.js';
import { getStorage } from '../ui/storage.js';
import { play } from '../ui/sound.js';
import { newSeed, liveRegion, bindKeys, markPick, saveNote } from './shared.js';
import {
  formatDollars, formatSignedDollars, formatPercent, formatPercentTenth, formatScore, formatYieldBp, formatSpread,
  formatIndexLevel, formatCoupon, formatMm, formatBp, formatSigned, plural,
} from '../ui/format.js';

const EVENTS = FINAL_EXAM.events;
const CHOICE_KEYS = ['1', '2', '3', '4'];
const QUALITY = {
  best: { label: 'Best decision', tag: 'Best', tone: 'gain', mark: '✓' },
  ok: { label: 'OK decision', tag: 'OK', tone: undefined, mark: '•' },
  poor: { label: 'Poor decision', tag: 'Poor', tone: 'loss', mark: '✗' },
  notScored: { label: 'Not scored (stopped out)', tag: 'Not scored', tone: undefined, mark: '–' },
};
/** The display grade: a forced hold after a stop-out is not scored (the engine records it as 'poor', 0 points). */
const gradeOf = (quality, stoppedOut) => (stoppedOut ? 'notScored' : quality);
const LIMIT_NAMES = {
  dv01: 'DV01', cs01: 'CS01', delta: 'delta', vega: 'vega', singleName: 'single-name',
};
const TENORS = [2, 5, 10, 30];

/**
 * Words in the engine's headlines, outcomes, choices and reasons, and the glossary term each one names, in display
 * order. termsRow() shows a labelled "?" for every term found, so terms inside answer buttons and engine text are
 * still explained (the "?" never goes inside a button).
 */
const TEXT_TERMS = [
  [/\bCPI\b|\bm\/m\b/, 'cpi'],
  [/payrolls|jobs report/i, 'payrolls'],
  [/\bFOMC\b/, 'fomc'],
  [/\bFed\b/, 'fed'],
  [/consensus/i, 'consensus'],
  [/hawkish|dovish/i, 'hawkish-dovish'],
  [/front end|long end/i, 'front-end'],
  [/off-the-run/i, 'off-the-run'],
  [/\bmid\b/i, 'mid'],
  [/bid\/ask/i, 'bid-ask'],
  [/client/i, 'client-edge'],
  [/downgrade|notch/i, 'downgrade'],
  [/fallen angel/i, 'fallen-angel'],
  [/investment grade|high yield|\bIG\b|\bHY\b/, 'investment-grade'],
  [/\bCDX\b/, 'cdx'],
  [/flight to quality/i, 'flight-to-quality'],
  [/short squeeze/i, 'short-squeeze'],
  [/\bATM\b|at the money/i, 'moneyness'],
  [/\bvol\b/i, 'implied-vol'],
  [/\bDV01\b/, 'dv01'],
  [/\bCS01\b/, 'cs01'],
  [/\bdelta\b/i, 'delta'],
  [/\bgamma\b/i, 'gamma'],
  [/\bvega\b/i, 'vega'],
  [/\btheta\b|time decay/i, 'theta'],
  [/index units?/i, 'index-unit'],
  [/hedge/i, 'delta-hedging'],
  [/stress/i, 'stress-loss'],
  [/headroom/i, 'headroom'],
  [/\bstop\b|stopped out/i, 'stop-loss'],
];

/** A row of labelled "?" buttons for the glossary terms named in `texts` (null when none). */
function termsRow(...texts) {
  const all = texts.filter(Boolean).join(' ');
  const ids = TEXT_TERMS.filter(([pattern]) => pattern.test(all)).map(([, id]) => id);
  return ids.length ? termRow(ids) : null;
}

const toDesks = (nav) => nav.go('desks');
/** Tones (if sound is on): right or wrong for a graded decision; none for OK or not scored. */
const GRADE_CUES = { best: 'correct', poor: 'wrong' };

/* ---------- Small formatting helpers (text only) ---------- */

/** "best 8,123 · top 5: 8,123 · 7,400" for the menu card; "Open" before the first day. */
export function examStatusText(progress) {
  const scores = progress.examScores || [];
  if (!scores.length) return 'Open';
  return `Best ${formatScore(scores[0])} · Top ${scores.length}: ${scores.map(formatScore).join(' · ')}`;
}

/** Limit names from a breaches list or object: ['dv01'] or { dv01: true } -> "DV01". */
function breachText(breaches) {
  const keys = Array.isArray(breaches) ? breaches : Object.keys(breaches || {}).filter((k) => breaches[k]);
  return keys.length ? keys.map((k) => LIMIT_NAMES[k] || k).join(', ') : 'none';
}

/** Yield moves by tenor ({ 2: 12, 5: 10, 10: 6, 30: 4 }) -> "2y +12 bp, 5y +10 bp, 10y +6 bp, 30y +4 bp". */
function yieldsText(yieldsBp) {
  return TENORS.map((t) => `${t}y ${formatBp(Math.round(yieldsBp[t]))}`).join(', ');
}

/** The move as display lines (spec 5: whole bp, index to 0.01%, vol to 0.1 point). */
function moveItems(move) {
  const items = [];
  if (move.outcomeLabel) items.push(statItem({ label: 'Outcome', value: move.outcomeLabel }));
  items.push(statItem({ label: 'Treasury yields', value: yieldsText(move.yieldsBp), term: 'basis-point' }));
  items.push(statItem({ label: 'Northwind spread · CDX IG',
    value: `${formatBp(Math.round(move.spreadBp))} · ${formatBp(Math.round(move.cdxBp))}`,
    term: ['credit-spread', 'cdx'] }));
  items.push(statItem({ label: 'TFX 500 · ATM vol',
    value: `${formatSigned(move.indexPct, 2)}% · ${formatSigned(move.volPts, 1)} vol pts`,
    term: ['moneyness', 'vol-point'] }));
  return items;
}

/* ---------- Morning brief ---------- */

/** Market levels at the open (Day.market). */
function marketStats({ curve, spreadBp, cdxBp, spot, atmVol }) {
  return el('dl', { className: 'stats' }, [
    statItem({
      label: 'Treasury curve', value: TENORS.map((t) => `${t}y ${formatYieldBp(curve[t])}`).join(' · '),
      term: ['treasury', 'yield-curve'],
    }),
    statItem({
      label: 'Northwind 5y spread · CDX IG', value: `${formatSpread(spreadBp)} · ${formatSpread(cdxBp)}`,
      term: ['credit-spread', 'cdx'],
    }),
    statItem({
      label: 'TFX 500 · ATM vol', value: `${formatIndexLevel(spot)} · ${formatPercentTenth(atmVol)}`,
      term: ['index', 'moneyness', 'implied-vol'],
    }),
  ]);
}

/** The opening book (Day.book), one row per position. */
function bookTable({ ust10, corporate, calls, indexUnits }, market) {
  return dataTable({
    caption: 'Opening book',
    label: 'Opening book',
    stack: true,
    wrap: true,
    head: ['Position', 'Size', 'Details'],
    rows: [
      [{ text: '10y Treasury', term: 'treasury' }, { text: `Long ${formatMm(ust10.face)}` },
        { text: `${formatCoupon(ust10.coupon)} coupon` }],
      [{ text: `${corporate.name} ${corporate.years}y corporate (${market.rating})`, term: 'corporate-bond' },
        { text: `Long ${formatMm(corporate.face)}` },
        { text: `${formatCoupon(corporate.coupon)} coupon, ${formatSpread(market.spreadBp)} over Treasuries` }],
      [{ text: 'TFX 500 calls (at the money)', term: 'moneyness' }, { text: `Short ${calls.contracts}` },
        { text: `Strike ${formatIndexLevel(calls.strike)}, ${calls.days} days to expiry` }],
      [{ text: 'TFX 500 index units', term: 'index-unit' }, { text: `Long ${indexUnits}` },
        { text: 'Delta hedge for the calls' }],
    ],
  });
}

function limitsList({ limits }) {
  const item = (text, terms) => el('li', {}, [text, termRow(terms)]);
  return el('ul', { className: 'lesson__points' }, [
    item(`DV01 within ±${formatDollars(limits.dv01)} per bp; CS01 within ±${formatDollars(limits.cs01)} per bp.`,
      ['risk-limit', 'dv01', 'cs01']),
    item(`Delta within ±${limits.delta} index units; vega within ±${formatDollars(limits.vega)} per vol point.`,
      ['delta', 'vega', 'vol-point']),
    item(`Northwind (single name): at most ${formatMm(limits.singleNameIG)} while investment grade, `
      + `${formatMm(limits.singleNameHY)} if it is cut to high yield.`, ['single-name-limit', 'investment-grade']),
    item(`Stop: if the day's loss passes ${formatDollars(limits.loss)}, the book is flattened.`,
      ['stop-loss', 'flatten']),
  ]);
}

function briefScreen(nav) {
  const day = createExamDay(newSeed());
  const state = startExam(day);
  const dash = bookDashboard({ caption: 'Risk report at the open', mark: markBook(state) });
  const template = day.template === 'fomc' ? 'FOMC day: CPI at 08:30, the Fed decision at 14:00.'
    : 'Payrolls Friday: jobs report at 08:30, the Fed Chair speaks at 14:00.';
  return el('section', { className: 'screen' }, [
    backButton(() => toDesks(nav)),
    el('header', { className: 'screen__header' }, [
      el('p', { className: 'eyebrow', text: 'Final exam · 08:00 New York' }),
      heading(1, 'Morning brief'),
    ]),
    el('p', { className: 'callout', text: day.morningNote }),
    el('p', { className: 'lead', text: template }),
    termsRow(day.morningNote, template),
    marketStats(day.market),
    el('p', { className: 'muted' }, ['Your book and the risk report on it:', termHelp('book'),
      termHelp('risk-report')]),
    bookTable(day.book, day.market),
    dash,
    el('h2', { text: 'Your limits' }),
    limitsList(day),
    el('h2', { text: 'How you are judged' }),
    el('ul', { className: 'lesson__points' }, [
      el('li', {}, ['Each decision is graded best, OK or poor on the information you had when you made it, '
        + 'never on what the market did next: luck doesn\'t change a decision\'s grade.', termHelp('decision-grade')]),
      el('li', {}, ['Before a scheduled number (data, the Fed) you see the outcomes, their odds and your P&L at '
        + 'each extreme. Other headlines hit first; then you respond.', termHelp('scheduled-event')]),
      el('li', {}, ['Limits matter: a decision that leaves a limit breached is graded down unless nothing could '
        + 'fix it, and hitting the stop flattens your book.', termHelp('limit-breach')]),
      el('li', { text: 'Score out of 9,999: decisions 45%, risk discipline 20%, P&L 15%, the closing quiz 20%.' }),
    ]),
    button('Start the day', () => nav.go('exam.event', { day, state, log: [] }), 'btn btn--primary btn--wide'),
  ]);
}

/* ---------- Events ---------- */

function outcomesTable(outcomes) {
  return dataTable({
    caption: 'Possible outcomes (decide before the number)',
    label: 'Possible outcomes',
    stack: true,
    wrap: true,
    head: ['Outcome', 'Chance', 'Range', 'Your P&L at the extreme'],
    rows: outcomes.map((o) => [
      { text: o.name },
      { text: formatPercent(o.prob) },
      { text: o.rangeText },
      { className: o.pnlAtExtreme < 0 ? 'tone-loss' : '', text: formatSignedDollars(o.pnlAtExtreme) },
    ]),
  });
}

/** One choice button (keys 1–4). Returns { node, tags }. */
function choiceButton(choice, index, onPick) {
  const tags = el('span', { className: 'choice__tags' });
  const node = el('button', {
    className: 'choice choice--position choice--exam',
    attrs: { type: 'button', 'aria-keyshortcuts': CHOICE_KEYS[index] },
    onClick: () => onPick(index),
  }, [
    el('span', { className: 'choice__label', text: choice.label }),
    tags,
    el('span', { className: 'choice__hint', text: CHOICE_KEYS[index], attrs: { 'aria-hidden': 'true' } }),
  ]);
  return { node, tags };
}

function stopBanner(text) {
  return el('p', { className: 'callout callout--alert', attrs: { role: 'alert' }, text });
}

const STOP_TEXT = `Stopped out: the day's loss passed ${formatDollars(FINAL_EXAM.stopLoss)}, so risk management `
  + 'flattened your book. The remaining events still play so you can learn from them, but they no longer score.';
const STOPPED_TEXT = 'Stopped out earlier: your book is flat. This event is for learning only.';

/**
 * One event. params: day, state (from startExam or decide), log (decisions so far), lastPnl (P&L after the previous
 * event's move, from decide's markAfterMove; undefined at 08:30) and wasStopped (stopped out by then).
 * decide() returns a state that has already entered the next event, so the feedback uses markAfterMove (the book
 * after this event's number, before the next headline) and never markBook of the returned state.
 */
function eventScreen(nav, { day, state, log, lastPnl, wasStopped = false }) {
  const view = currentEvent(state);
  const mark = markBook(state);
  const pre = view.phase === 'pre';
  const live = liveRegion();
  const dash = bookDashboard({ mark, caption: pre ? `Risk report at ${view.time}, before the number`
    : `Risk report at ${view.time}, after the move` });
  const feedbackSlot = el('div', { className: 'reveal' });
  feedbackSlot.hidden = true;
  let decided = false;

  const buttons = view.choices.map((choice, i) => choiceButton(choice, i, (index) => pick(index)));

  function pick(index) {
    if (decided) return;
    decided = true;
    const choice = view.choices[index];
    const { state: next, feedback, move, markAfterMove } = decide(state, choice.id);
    const grade = gradeOf(feedback.quality, mark.stoppedOut);
    const q = QUALITY[grade];
    buttons.forEach((b) => { b.node.disabled = true; });
    buttons[index].node.classList.add(`choice--${grade}`);
    buttons[index].tags.replaceChildren(el('span', { className: 'tag', text: `Your pick · ${q.tag}` }));

    const newLog = [...log, {
      time: view.time, headline: view.headline, choice: choice.label, quality: grade,
      reason: feedback.reason, breaches: feedback.breachesAfter,
    }];
    const stoppedByNumber = markAfterMove.stoppedOut && !mark.stoppedOut;
    if (stoppedByNumber) play('alert');
    else if (GRADE_CUES[grade]) play(GRADE_CUES[grade]);
    const carry = {
      day, state: next, log: newLog, lastPnl: markAfterMove.pnl, wasStopped: markAfterMove.stoppedOut,
    };
    const nextView = currentEvent(next);
    const go = button(nextView ? `Next: ${nextView.time}` : 'Close the day (16:00)',
      () => nav.go(nextView ? 'exam.event' : 'exam.close', carry), 'btn btn--primary btn--wide');
    const breaches = breachText(feedback.breachesAfter);
    const costText = feedback.cost < 0 ? `${formatDollars(Math.abs(feedback.cost))} client edge earned`
      : `${formatDollars(feedback.cost)} bid/ask paid`;
    feedbackSlot.replaceChildren(...[
      el('p', { className: `reveal__verdict ${q.tone ? `tone-${q.tone}` : ''}`, text: `${q.mark} ${q.label}` }),
      el('p', { className: 'reveal__rule', text: feedback.reason }),
      termsRow(feedback.reason),
      el('dl', { className: 'stats' }, [
        statItem({ label: 'Trading cost', value: costText, tone: feedback.cost < 0 ? 'gain' : undefined,
          term: ['trading-cost', 'client-edge'] }),
        statItem({ label: 'Stress loss before → after your trade',
          value: `${formatDollars(feedback.stressBefore)} → ${formatDollars(feedback.stressAfter)}`,
          term: 'stress-loss' }),
        statItem({ label: 'Headroom to the stop', value: formatDollars(feedback.headroom), term: 'headroom' }),
        statItem({ label: 'Limits breached after your trade', value: breaches,
          tone: breaches === 'none' ? 'gain' : 'loss', term: 'limit-breach' }),
      ]),
      pre ? el('h2', { text: 'The number is out' }) : null,
      pre ? el('dl', { className: 'stats' }, [
        ...moveItems(move),
        statItem({ label: 'Your P&L: before the number → after',
          value: `${formatSignedDollars(mark.pnl)} → ${formatSignedDollars(markAfterMove.pnl)}`,
          tone: toneOf(markAfterMove.pnl) }),
      ]) : null,
      stoppedByNumber ? stopBanner(STOP_TEXT) : null,
      pre ? bookDashboard({ caption: 'Risk report after your trade and the number', mark: markAfterMove }) : null,
      go,
    ].filter(Boolean));
    feedbackSlot.hidden = false;
    live.textContent = `${q.label}. ${feedback.reason}${pre ? ` The number: ${move.outcomeLabel}. P&L now `
      + `${formatSignedDollars(markAfterMove.pnl)}.` : ''}`;
    go.focus();
  }

  bindKeys(nav, (key) => {
    const i = CHOICE_KEYS.indexOf(key);
    if (decided || i < 0 || i >= buttons.length) return false;
    pick(i);
    return true;
  });

  const stoppedNow = mark.stoppedOut && !wasStopped;
  if (stoppedNow) play('alert');
  return el('section', { className: 'screen' }, [
    backButton(() => toDesks(nav)),
    el('header', { className: 'screen__header' }, [
      el('p', { className: 'eyebrow', text: `${view.time} New York · Event ${view.index + 1} of ${EVENTS}` }),
      heading(1, view.headline),
      el('p', { className: pre ? 'tag tag--pre' : 'tag tag--post',
        text: pre ? 'Scheduled: decide before the number' : 'Just hit the tape: the market has moved' }),
    ]),
    termsRow(view.headline, ...(view.outcomes || []).map((o) => o.name), ...view.choices.map((c) => c.label)),
    stoppedNow ? stopBanner(STOP_TEXT) : null,
    mark.stoppedOut && !stoppedNow ? stopBanner(STOPPED_TEXT) : null,
    pre ? outcomesTable(view.outcomes) : null,
    lastPnl === undefined ? null : el('dl', { className: 'stats' }, [statItem({
      label: 'P&L after the last event → now',
      value: `${formatSignedDollars(lastPnl)} → ${formatSignedDollars(mark.pnl)}`,
      tone: toneOf(mark.pnl),
    })]),
    dash,
    el('h2', { text: 'Your move' }),
    el('div', { className: 'choices choices--exam' }, buttons.map((b) => b.node)),
    feedbackSlot,
    live,
  ]);
}

/* ---------- Close: report card ---------- */

function decisionsTable(log) {
  return dataTable({
    caption: 'Your decisions',
    label: 'Decisions table',
    stack: true,
    wrap: true,
    head: ['Time', 'Headline', 'Your choice', 'Grade', 'Why'],
    rows: log.map((e) => [
      { text: e.time },
      { text: e.headline },
      { text: e.choice },
      { className: QUALITY[e.quality].tone ? `tone-${QUALITY[e.quality].tone}` : '', text: QUALITY[e.quality].tag },
      { text: e.reason },
    ]),
  });
}

const money = (v) => ({ className: v < 0 ? 'tone-loss' : '', text: formatSignedDollars(v) });

/** P&L attribution by desk (examResult().pnlByDesk; the parts sum to the day's P&L). */
function deskTable({ rates, credit, options }, pnl) {
  return dataTable({
    caption: 'P&L by desk',
    label: 'P&L by desk',
    head: ['Desk', 'P&L'],
    rows: [
      [{ text: 'Rates (Treasuries)' }, money(rates)],
      [{ text: 'Credit (Northwind, CDX)', term: 'cdx' }, money(credit)],
      [{ text: 'Options (calls and index hedge)' }, money(options)],
      [{ text: 'Total' }, money(pnl)],
    ],
  });
}

/** The day's peak use of each limit (examResult().peakLimitUse: largest |exposure| ÷ limit). */
function limitUseTable(use, limits) {
  const row = (label, key, limitText) => [
    { text: label, term: key }, { text: formatPercent(use[key]) }, { text: limitText },
  ];
  return dataTable({
    caption: 'Peak limit use over the day (100% = at the limit)',
    label: 'Peak limit use',
    head: ['Risk', 'Peak use', 'Limit'],
    rows: [
      row('DV01', 'dv01', `±${formatDollars(limits.dv01)}/bp`),
      row('CS01', 'cs01', `±${formatDollars(limits.cs01)}/bp`),
      row('Delta', 'delta', `±${limits.delta} units`),
      row('Vega', 'vega', `±${formatDollars(limits.vega)}/vol pt`),
    ],
  });
}

/** The options desk's P&L by Greek before bid/ask (examResult().optionPnlByGreek). */
function greekTable({ delta, gamma, theta, vega, other }) {
  return dataTable({
    caption: 'Options desk P&L by Greek (before bid/ask)',
    label: 'Options P&L by Greek',
    head: ['Greek', 'P&L'],
    rows: [
      [{ text: 'Delta (index moves)', term: 'delta' }, money(delta)],
      [{ text: 'Gamma (big moves)', term: 'gamma' }, money(gamma)],
      [{ text: 'Theta (time decay)', term: 'theta' }, money(theta)],
      [{ text: 'Vega (implied vol moves)', term: 'vega' }, money(vega)],
      [{ text: 'Other' }, money(other)],
    ],
  });
}

function closeScreen(nav, { day, state, log, wasStopped = false }) {
  const mark = markBook(state);
  const count = (q) => log.filter((e) => e.quality === q).length;
  const quiz = buildQuiz(state);
  // The quiz isn't answered yet: read only the day's fields (not the score) from this call.
  const {
    pnlByDesk, peakLimitUse, optionPnlByGreek, costs, breachedDecisions: breached,
  } = examResult(state, quiz.map(() => null));
  if (mark.stoppedOut && !wasStopped) play('alert');
  return el('section', { className: 'screen' }, [
    el('header', { className: 'screen__header' }, [
      el('p', { className: 'eyebrow', text: 'Final exam · 16:00 close' }),
      heading(1, `End-of-day report: ${formatSignedDollars(mark.pnl)}`),
    ]),
    mark.stoppedOut && !wasStopped ? stopBanner(STOP_TEXT) : null,
    mark.stoppedOut && wasStopped ? stopBanner('You were stopped out today: the book was flattened at the stop.')
      : null,
    el('dl', { className: 'stats' }, [
      statItem({ label: 'P&L today', value: formatSignedDollars(mark.pnl), tone: toneOf(mark.pnl), term: 'pnl' }),
      statItem({ term: 'decision-grade', label: 'Decisions', value: `${count('best')} best · ${count('ok')} OK · ${count('poor')} poor`
        + `${count('notScored') ? ` · ${count('notScored')} not scored` : ''}` }),
      statItem({ label: 'Decisions that left a limit breached', value: `${breached} of ${log.length}`,
        tone: breached ? 'loss' : 'gain', term: 'limit-breach' }),
    ]),
    deskTable(pnlByDesk, mark.pnl),
    greekTable(optionPnlByGreek),
    el('dl', { className: 'stats' }, [
      statItem({ label: 'Bid/ask paid today (all desks; client edge not included)', value: formatDollars(costs),
        term: ['bid-ask', 'client-edge'] }),
    ]),
    limitUseTable(peakLimitUse, mark.limitsInForce),
    decisionsTable(log),
    bookDashboard({ caption: 'Risk report at the close', mark }),
    el('p', { className: 'lead', text: `Last part: ${quiz.length} quick question${plural(quiz.length)} on your own `
      + 'day.' }),
    button('Take the quiz', () => nav.go('exam.quiz', { day, state, log, quiz, answers: [] }),
      'btn btn--primary btn--wide'),
  ]);
}

/* ---------- Quiz ---------- */

function quizScreen(nav, { day, state, log, quiz, answers }) {
  const index = answers.length;
  const question = quiz[index];
  const live = liveRegion();
  const reveal = el('div', { className: 'reveal' });
  reveal.hidden = true;
  let done = false;
  const buttons = question.choices.map((text, i) => choiceButton({ label: text }, i, (k) => pick(k)));

  function pick(k) {
    if (done) return;
    done = true;
    const correct = k === question.answer;
    play(correct ? 'correct' : 'wrong');
    buttons.forEach((b, i) => markPick({
      node: b.node, tags: b.tags, isBest: i === question.answer, isPick: i === k, bestLabel: 'Answer',
    }));
    const isLast = index === quiz.length - 1;
    const nextAnswers = [...answers, k];
    const go = button(isLast ? 'See your score' : 'Next question', () => (isLast
      ? nav.go('exam.result', { day, state, log, quiz, answers: nextAnswers })
      : nav.go('exam.quiz', { day, state, log, quiz, answers: nextAnswers })), 'btn btn--primary btn--wide');
    const verdict = correct ? '✓ Correct' : '✗ Not quite';
    reveal.replaceChildren(...[
      el('p', { className: `reveal__verdict ${correct ? 'tone-gain' : 'tone-loss'}`, text: verdict }),
      el('p', { className: 'reveal__rule', text: `Answer: ${question.choices[question.answer]}` }),
      el('p', { text: question.explanation }),
      termsRow(question.explanation),
      go,
    ].filter(Boolean));
    reveal.hidden = false;
    live.textContent = `${verdict}. Answer: ${question.choices[question.answer]}. ${question.explanation}`;
    go.focus();
  }

  bindKeys(nav, (key) => {
    const i = CHOICE_KEYS.indexOf(key);
    if (i < 0 || i >= buttons.length || done) return false;
    pick(i);
    return true;
  });

  return el('section', { className: 'screen' }, [
    el('header', { className: 'screen__header' }, [
      el('p', { className: 'eyebrow', text: `Closing quiz · question ${index + 1} of ${quiz.length}` }),
      heading(1, question.question),
    ]),
    termsRow(question.question, ...question.choices),
    el('div', { className: 'choices choices--exam' }, buttons.map((b) => b.node)),
    reveal,
    live,
  ]);
}

/* ---------- Score ---------- */

function componentRows(result, quizLength) {
  const { components: c } = result;
  return [
    [{ text: 'Decisions (45%)' },
      { text: `${result.decisionPoints} of ${result.maxDecisionPoints} points (best 2, OK 1, poor 0)` },
      { text: formatPercent(c.D) }],
    [{ text: 'Risk discipline (20%)' }, { text: result.stoppedOut ? 'Stopped out: this part is zero'
      : `${result.breachedDecisions} decision${plural(result.breachedDecisions)} left a limit breached` },
    { text: formatPercent(c.R) }],
    [{ text: 'P&L (15%)' }, { text: `${formatSignedDollars(result.pnl)} on the day` }, { text: formatPercent(c.P) }],
    [{ text: 'Quiz (20%)' }, { text: `${result.quizCorrect} of ${quizLength} correct` }, { text: formatPercent(c.Q) }],
  ];
}

function debriefLines(result, log) {
  const lines = [];
  const poor = log.filter((e) => e.quality === 'poor');
  if (poor.length) {
    // The reason opens with its grade ("Poor: it …"); the sentence already says so, so drop it and capitalise.
    const reason = poor[0].reason.replace(/^Poor: /, '');
    lines.push(`Your first poor call was at ${poor[0].time}. ${reason.charAt(0).toUpperCase()}${reason.slice(1)}`);
  }
  else lines.push('No poor decisions: you traded what the risk needed and no more.');
  if (result.stoppedOut) {
    lines.push('The stop took the book away. Cut risk before the scheduled numbers when a bad outcome could cost '
      + 'more than your headroom.');
  } else if (result.breachedDecisions) {
    lines.push('Leaving a limit breached costs you twice: the decision grade and the risk-discipline score. Fix '
      + 'breaches at the first chance.');
  } else {
    lines.push('You stayed inside every limit all day: that is the risk discipline a desk head looks for.');
  }
  lines.push('P&L counts least: the market path was the same whatever you did, so the grade is about decisions.');
  return lines;
}

function resultScreen(nav, { log, state, quiz, answers }) {
  const result = examResult(state, answers);
  const storage = getStorage();
  const progress = recordExam(loadProgress(storage), result.score);
  const saved = saveProgress(storage, progress);
  play('passed'); // the day is finished; the exam has no pass/fail, so every completed exam gets the same tone
  return el('section', { className: 'screen' }, [
    el('header', { className: 'screen__header' }, [
      el('p', { className: 'eyebrow', text: 'Final exam · Score' }),
      heading(1, `${formatScore(result.score)} · Grade ${result.grade}`),
      el('p', { className: 'verdict',
        text: `Out of 9,999. Grade A from ${formatScore(FINAL_EXAM.gradeCutoffs.A)}, B from `
          + `${formatScore(FINAL_EXAM.gradeCutoffs.B)}, C from ${formatScore(FINAL_EXAM.gradeCutoffs.C)}, D from `
          + `${formatScore(FINAL_EXAM.gradeCutoffs.D)}.` }),
    ]),
    dataTable({
      caption: 'How your score was built',
      label: 'Score components',
      stack: true,
      wrap: true,
      head: ['Part', 'What you did', 'Score on this part'],
      rows: componentRows(result, quiz.length),
    }),
    el('dl', { className: 'stats' }, [
      statItem({ label: 'Your top scores', value: progress.examScores.map(formatScore).join(' · ') }),
    ]),
    el('div', { className: 'debrief' }, [
      el('h2', { text: 'Debrief' }),
      ...debriefLines(result, log).map((text) => el('p', { text })),
    ]),
    saveNote(saved) ? el('p', { className: 'muted', text: saveNote(saved) }) : null,
    el('div', { className: 'actions' }, [
      button('New day', () => nav.go('exam.brief')),
      button('Back to desks', () => toDesks(nav), 'btn btn--ghost'),
    ]),
  ]);
}

/** Final exam screens for the registry. */
export const FINAL_EXAM_SCREENS = {
  'exam.brief': briefScreen,
  'exam.event': eventScreen,
  'exam.close': closeScreen,
  'exam.quiz': quizScreen,
  'exam.result': resultScreen,
};
