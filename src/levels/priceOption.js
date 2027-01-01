/**
 * Level 6 "Price the Option": lesson card, 8 quotes (set a bid and an ask around the model value, then a customer
 * may trade) and results. Every number shown comes from the contract (quote fields, resolveQuote, quoteResult,
 * INDEX); this file only formats it and picks the words. Bid and ask are UI input on the tick grid (quoteTicket).
 */
import { PRICE_OPTION, INDEX, createQuoteRound, resolveQuote, quoteResult } from '../contracts.js';
import { el, backButton, heading } from '../ui/dom.js';
import { lessonCard } from '../ui/lessonCard.js';
import { termRow } from '../ui/termHelp.js';
import { resultsCard } from '../ui/resultsCard.js';
import { createScoreBar } from '../ui/scoreBar.js';
import { statItem, toneOf, toneFor } from '../ui/stats.js';
import { createQuoteTicket } from '../ui/quoteTicket.js';
import { dataTable } from '../ui/table.js';
import {
  newSeed, goToDesk, liveRegion, revealBlock, finishLevel, verdictLine, resultActions, saveNote,
} from './shared.js';
import {
  formatIndexLevel, formatOptionPrice, formatYield, formatDays, formatPercent, formatSigned, formatSignedDollars,
  formatDollars, formatVolPoints, plural,
} from '../ui/format.js';

const LEVEL = 6;
const DESK = 'options';
// Wording bands for the player's half-spread as a multiple of uncertainty (the lesson's ½–¾ sweet spot).
const TIGHT = 0.4;
const WIDE = 1.0;

const optionName = (option) => `${INDEX.name} ${formatIndexLevel(option.strike)} ${option.type}`;
const traded = (result) => result.customer !== null;
const pickedOff = (result) => result.customer === 'informed';

/** "0.62× your uncertainty" from the engine's ratio. */
const ratioText = (ratio) => `${ratio.toFixed(2)}× your uncertainty`;

function lessonScreen(nav) {
  return lessonCard({
    eyebrow: 'Level 6 · Options desk',
    title: 'Price the Option',
    points: [
      { text: 'Black-Scholes values a European option from spot, strike, time to expiry, interest rate, dividend '
        + 'yield and volatility.', terms: ['black-scholes', 'european-option', 'strike', 'volatility'] },
      { text: 'More volatility or more time usually makes calls and puts dearer: a bigger move by expiry is more '
        + 'likely.', terms: ['call', 'put', 'expiry'] },
      { text: 'Market making: you quote a bid (you buy) and an ask (you sell). Customers sell to you at your bid and '
        + 'buy from you at your ask.', terms: ['market-making', 'bid-ask'] },
      { text: 'Most customers are uninformed: they trade more often when your spread is tight. Some are informed: '
        + 'they know the true value and trade only when your quote is wrong. That is adverse selection.',
      terms: ['informed-flow', 'adverse-selection', 'model-true-vol'] },
      { text: 'Your model value is uncertain (±1 s.d. shown, in points and in vol points). A half-spread of about '
        + '½–¾ of that uncertainty balances the two.',
      terms: ['uncertainty', 'standard-deviation', 'index-point', 'vol-point', 'half-spread'] },
    ],
    callout: {
      text: `${PRICE_OPTION.quotes} quotes, ${PRICE_OPTION.contracts} contracts each `
        + `(${formatDollars(INDEX.multiplier)} per point). Pass: P&L above $0 and at least `
        + `${formatPercent(PRICE_OPTION.passTradedShare)} of quotes traded.`,
      terms: ['contract-multiplier', 'pnl'],
    },
    actionLabel: 'Start quoting',
    onAction: () => nav.go('priceOption.round'),
    onBack: () => goToDesk(nav, DESK),
  });
}

/** The option and market facts the player prices from. */
function quoteFacts(quote) {
  const { option, market } = quote;
  return el('dl', { className: 'stats' }, [
    statItem({
      label: 'Option', value: `${optionName(option)}, ${formatDays(option.years)} to expiry`,
      term: [option.type, 'strike', 'expiry', 'moneyness'],
    }),
    statItem({ label: `${INDEX.name} spot`, value: formatIndexLevel(market.spot), term: 'index' }),
    statItem({
      label: 'Rate · dividend yield', value: `${formatYield(market.rate)} · ${formatYield(market.divYield)}`,
      term: 'rate-dividend',
    }),
    statItem({ label: 'Model vol', value: formatYield(market.vol), term: ['model-true-vol', 'skew'] }),
    statItem({
      label: 'Model value', value: `${formatOptionPrice(quote.modelValue)} pts`, term: ['black-scholes', 'index-point'],
    }),
    statItem({
      term: ['uncertainty', 'standard-deviation', 'vol-point'],
      label: 'Uncertainty (1 s.d.)',
      value: `±${formatOptionPrice(quote.uncertainty)} pts · ±${formatVolPoints(quote.uncertaintyVolPoints)}`,
    }),
  ]);
}

/** What happened to the quote, in one or two sentences. */
function whyLine(quote, result, { bid, ask }) {
  const where = result.side === 'buys' ? `bought from you at your ask ${formatOptionPrice(ask)}`
    : `sold to you at your bid ${formatOptionPrice(bid)}`;
  const truth = `The true value was ${formatOptionPrice(result.trueValue)}.`;
  if (!traded(result)) {
    const ratio = ratioText(result.spreadToUncertainty);
    return result.spreadToUncertainty > WIDE
      ? `Nobody traded. Your half-spread was ${ratio}: wide quotes are safe but uninformed customers walk away.`
      : `Nobody traded this time. At ${ratio} that's the luck of the draw: customers arrive at random, and the `
        + 'wider the quote, the fewer arrive.';
  }
  if (pickedOff(result)) {
    return `An informed customer ${where}. ${truth} They only trade when your quote is on the wrong side of the `
      + 'true value: that is adverse selection.';
  }
  return `An uninformed customer ${where}. ${truth} ${result.edge >= 0 ? 'You earned the spread.'
    : 'Even uninformed flow costs you when the true value is outside your quote.'}`;
}

function roundScreen(nav) {
  const quotes = createQuoteRound(newSeed());
  const outcomes = []; // { quote, bid, ask, result }
  let index = 0;

  const scoreBar = createScoreBar(quotes.length, 'Quote', 'Traded');
  const title = heading(1, '');
  const facts = el('div');
  const ticketSlot = el('div');
  const reveal = el('div', { className: 'reveal' });
  const live = liveRegion();

  const results = () => outcomes.map((o) => o.result);
  function updateScore() {
    const pips = outcomes.map(({ result }) => ({ correct: result.pnl >= 0, skipped: !traded(result) }));
    scoreBar.update(index + 1, pips, quoteResult(results()).traded);
  }

  function showQuote() {
    const quote = quotes[index];
    title.textContent = `Quote ${optionName(quote.option)}`;
    facts.replaceChildren(quoteFacts(quote));
    ticketSlot.replaceChildren(createQuoteTicket({
      tick: PRICE_OPTION.tick,
      modelValue: quote.modelValue,
      uncertainty: quote.uncertainty,
      format: formatOptionPrice,
      onSubmit: (prices) => submit(prices),
    }).node);
    ticketSlot.hidden = false;
    updateScore();
    reveal.replaceChildren();
    reveal.hidden = true;
    live.textContent = '';
    title.focus();
  }

  function submit({ bid, ask }) {
    const quote = quotes[index];
    const result = resolveQuote(quote, bid, ask);
    outcomes.push({ quote, bid, ask, result });
    updateScore();
    const why = whyLine(quote, result, { bid, ask });
    const ok = traded(result) && result.pnl >= 0;
    const block = revealBlock({
      correct: ok,
      why,
      labels: { right: 'Traded', wrong: traded(result) ? 'Traded at a loss' : 'No trade' },
      isLast: index === quotes.length - 1,
      nextLabel: 'Next quote',
      onNext: () => {
        index += 1;
        showQuote();
      },
      onFinish: () => nav.go('priceOption.results', { outcomes }),
      extra: [termRow(['informed-flow', 'adverse-selection']), el('dl', { className: 'stats' }, [
        statItem({
          label: 'Your quote', value: `${formatOptionPrice(bid)} / ${formatOptionPrice(ask)}`, term: 'bid-ask',
        }),
        statItem({
          term: 'half-spread',
          label: 'Half-spread',
          value: `${formatOptionPrice(result.halfSpread)} pts (${ratioText(result.spreadToUncertainty)})`,
        }),
        statItem({ label: 'Model value → true value', value: `${formatOptionPrice(quote.modelValue)} → `
          + `${formatOptionPrice(result.trueValue)}`, term: 'model-true-vol' }),
        statItem({ label: 'Model vol → true vol', value: `${formatYield(quote.market.vol)} → `
          + `${formatYield(result.trueVol)}` }),
        traded(result) ? statItem({ label: 'Edge per option', value: `${formatSigned(result.edge, 2)} pts`,
          tone: toneOf(result.edge), term: 'edge' }) : null,
        statItem({
          term: ['pnl', 'contract-multiplier'],
          label: `P&L (${PRICE_OPTION.contracts} contracts)`,
          value: formatSignedDollars(result.pnl),
          tone: toneOf(result.pnl),
        }),
      ])],
    });
    reveal.replaceChildren(...block.children);
    ticketSlot.hidden = true;
    reveal.hidden = false;
    live.textContent = `${block.verdict}. ${why} P&L ${formatSignedDollars(result.pnl)}.`;
    block.next.focus();
  }

  const screen = el('section', { className: 'screen' }, [
    backButton(() => goToDesk(nav, DESK)),
    scoreBar.node,
    el('div', { className: 'question' }, [title]),
    facts,
    termRow(['bid-ask', 'mid', 'half-spread', 'tick']),
    ticketSlot,
    reveal,
    live,
  ]);
  showQuote();
  return screen;
}

/** Table of the eight quotes. */
function quotesTable(outcomes) {
  return dataTable({
    caption: 'Your quotes',
    label: 'Quotes table',
    stack: true,
    head: ['Option', 'Half-spread', 'Customer', 'P&L'],
    rows: outcomes.map(({ quote, result }) => [
      { text: optionName(quote.option) },
      { text: ratioText(result.spreadToUncertainty).replace(' your uncertainty', ' unc.') },
      { text: traded(result) ? `${result.customer} ${result.side}` : 'no trade' },
      { className: result.pnl < 0 ? 'tone-loss' : '', text: formatSignedDollars(result.pnl) },
    ]),
  });
}

/** Debrief lines from the player's spread choices and what they led to. */
function debriefLines(outcomes) {
  const lines = [];
  const hit = outcomes.filter((o) => pickedOff(o.result) && o.result.pnl < 0);
  const idle = outcomes.filter((o) => !traded(o.result));
  const tight = outcomes.filter((o) => o.result.spreadToUncertainty < TIGHT).length;
  const wide = outcomes.filter((o) => o.result.spreadToUncertainty > WIDE).length;
  if (hit.length) {
    const n = hit.length;
    lines.push(`${n} quote${plural(n)} ${n === 1 ? 'was' : 'were'} picked off by informed customers`
      + `${tight ? ` (${tight} of your quotes were tighter than ${TIGHT}× uncertainty)` : ''}: when the model is `
      + 'wrong, a tight quote is the one that gets hit.');
  }
  if (idle.length) {
    const n = idle.length;
    lines.push(`${n} quote${plural(n)} found no customer${wide ? ` (${wide} were wider than ${WIDE}× uncertainty)`
      : ''}: wide quotes are safe, but you need trades to earn the spread.`);
  }
  if (!hit.length && !idle.length) lines.push('Every quote traded and none was picked off: well-judged spreads.');
  lines.push('The sweet spot is a half-spread of about ½–¾ of your uncertainty: wide enough to survive informed '
    + 'flow, tight enough that most customers trade.');
  return lines;
}

function resultsScreen(nav, { outcomes }) {
  const summary = quoteResult(outcomes.map((o) => o.result));
  const { progress, saved } = finishLevel(LEVEL, { correct: summary.score, passed: summary.passed });
  const reasons = [];
  if (!summary.profitable) reasons.push('P&L not above $0');
  if (!summary.tradedEnough) {
    reasons.push(`only ${formatPercent(summary.tradedShare)} of quotes traded `
      + `(${formatPercent(PRICE_OPTION.passTradedShare)} needed)`);
  }
  return resultsCard({
    eyebrow: 'Level 6 · Price the Option · Results',
    score: `${formatSignedDollars(summary.pnl)} P&L`,
    passed: summary.passed,
    verdict: verdictLine({
      passed: summary.passed,
      level: LEVEL,
      rule: `P&L above $0 with ${formatPercent(PRICE_OPTION.passTradedShare)} or more of quotes traded`,
      notYet: reasons.join(' and '),
    }),
    details: el('div', { className: 'scenario-block' }, [
      termRow(['half-spread', 'uncertainty', 'informed-flow', 'adverse-selection']),
      quotesTable(outcomes),
    ]),
    stats: [
      { label: 'P&L', value: formatSignedDollars(summary.pnl), tone: toneFor(summary.profitable), term: 'pnl' },
      {
        label: 'Quotes traded',
        value: `${summary.traded}/${summary.total} (${formatPercent(summary.tradedShare)}, need `
          + `${formatPercent(PRICE_OPTION.passTradedShare)})`,
        tone: toneFor(summary.tradedEnough),
      },
      { label: 'Best passing round', value: PRICE_OPTION_LEVEL.bestLabel(progress.best[LEVEL]) },
    ],
    debrief: debriefLines(outcomes),
    note: saveNote(saved),
    actions: resultActions(nav, {
      level: LEVEL, deskId: DESK, retryScreen: PRICE_OPTION_LEVEL.retryScreen, passed: summary.passed,
    }),
  });
}

/** Level 6 entry for the menus. */
export const PRICE_OPTION_LEVEL = {
  number: LEVEL,
  start: lessonScreen,
  retryScreen: 'priceOption.round', // starts a fresh round: the results and error screens' Retry
  screens: {
    'priceOption.round': roundScreen,
    'priceOption.results': resultsScreen,
  },
  bestLabel: (best) => (best > 0 ? `Best ${best}/${PRICE_OPTION.quotes} traded` : 'Not passed yet'),
};
