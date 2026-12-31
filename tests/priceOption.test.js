import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRICE_OPTION, createQuoteRound, resolveQuote, quoteResult } from '../src/game/priceOption.js';
import { bsPrice, bsGreeks, skewVol } from '../src/engine/options.js';
import { assertClose } from './helpers.js';

const SEEDS = Array.from({ length: 300 }, (_, i) => i * 7919 + 3);
const rounds = SEEDS.map((seed) => createQuoteRound(seed));
const quotes = rounds.flat();
const TICK = 0.05;

const toTick = (x) => Math.round(x / TICK) * TICK;
const cents = (x) => Number(x.toFixed(2));

/** A symmetric quote of half-spread h around the model value, on the tick, bid at least one tick. */
function quoteAround(q, h) {
  let bid = Math.max(TICK, toTick(q.modelValue - h));
  let ask = toTick(q.modelValue + h);
  if (ask <= bid) {
    bid = Math.max(TICK, Math.floor(q.modelValue / TICK) * TICK);
    ask = bid + TICK;
  }
  return [cents(bid), cents(ask)];
}

test('PRICE_OPTION constants match the contract', () => {
  assert.deepEqual({ ...PRICE_OPTION }, { quotes: 8, contracts: 10, passTradedShare: 0.6, tick: 0.05 });
  assert.ok(Object.isFrozen(PRICE_OPTION));
});

test('deterministic per seed; different seeds differ; integer seed required', () => {
  assert.deepEqual(createQuoteRound(5), createQuoteRound(5));
  assert.notDeepEqual(createQuoteRound(5), createQuoteRound(6));
  assert.throws(() => createQuoteRound(0.5), TypeError);
  const q = quotes[0];
  assert.deepEqual(resolveQuote(q, ...quoteAround(q, 1)), resolveQuote(q, ...quoteAround(q, 1)));
});

test('quotes: 2-8 week European options, strikes 90-110% of spot in 5% steps, realistic market', () => {
  for (const round of rounds) {
    assert.equal(round.length, PRICE_OPTION.quotes);
    for (const q of round) {
      const { option, market } = q;
      assert.ok(option.type === 'call' || option.type === 'put');
      const weeks = (option.years * 365) / 7;
      assert.ok(Math.abs(weeks - Math.round(weeks)) < 1e-9 && weeks >= 2 && weeks <= 8, `${weeks} weeks`);
      const steps = (option.strike / market.spot - 1) / 0.05;
      assert.ok(Math.abs(steps - Math.round(steps)) <= 2.5 / 4800 / 0.05 + 1e-12 && Math.abs(Math.round(steps)) <= 2, `strike ${option.strike}`);
      assert.equal(option.strike % 5, 0, "rounded to 5 points, so at most 2.5 points from 90-110% of spot");
      assert.ok(market.spot >= 4800 && market.spot <= 5200);
      assert.ok(market.rate >= 0.02 && market.rate <= 0.05);
      assert.ok(market.vol >= 0.08 - 1e-12 && market.vol <= 0.45, `vol ${market.vol}`);
      assert.equal(q.modelValue, bsPrice(option, market));
      assert.ok(q.modelValue >= 5);
      assert.ok(q.sigmaGap >= 1 && q.sigmaGap <= 2.5, `sigmaGap ${q.sigmaGap}`);
      assertClose(q.uncertainty, bsGreeks(option, market).vega * q.sigmaGap, 1e-12);
      assert.ok(Number.isInteger(q.seed));
    }
    // One market per round; model vol from skewVol with a put skew (lower strikes, higher vol).
    const sorted = [...round].sort((a, b) => a.option.strike - b.option.strike);
    for (let i = 1; i < sorted.length; i += 1) assert.ok(sorted[i].market.vol <= sorted[i - 1].market.vol + 1e-12);
    assert.equal(new Set(round.map((q) => q.market.spot)).size, 1);
  }
  // sigmaGap is higher for out-of-the-money and short-dated options: 1.0 ATM 8 weeks, 2.5 at 10% and 2 weeks.
  const atm8 = quotes.find((q) => Math.abs(q.option.strike / q.market.spot - 1) < 0.01 && Math.round(q.option.years * 52.14) === 8);
  assert.equal(atm8.sigmaGap, 1);
  assert.ok(quotes.some((q) => q.sigmaGap === 2.5));
});

test('resolveQuote validates the quote: 0 < bid < ask, both on the 0.05 tick', () => {
  const q = quotes[0];
  for (const [bid, ask] of [[10, 10], [11, 10], [0, 1], [-1, 1], [10.02, 11], [10, 11.01], [NaN, 1], [1, Infinity]]) {
    assert.throws(() => resolveQuote(q, bid, ask), RangeError, `${bid}/${ask}`);
  }
  assert.doesNotThrow(() => resolveQuote(q, 10.05, 10.1));
  assert.doesNotThrow(() => resolveQuote(q, 0.05, 999.95));
  assert.doesNotThrow(() => resolveQuote(q, 0.1 + 0.2, 0.7), 'floating-point 0.30000000000000004 is on the tick');
  const r = resolveQuote(q, 10, 12);
  assert.equal(r.halfSpread, 1);
  assertClose(r.spreadToUncertainty, 1 / q.uncertainty, 1e-12);
});

test('edge and pnl: customer buys at your ask (edge ask − true), sells at your bid (edge true − bid)', () => {
  let buys = 0;
  let sells = 0;
  let none = 0;
  for (const q of quotes) {
    const [bid, ask] = quoteAround(q, 0.6 * q.uncertainty);
    const r = resolveQuote(q, bid, ask);
    assert.deepEqual(Object.keys(r).sort(),
      ['customer', 'edge', 'halfSpread', 'pnl', 'price', 'side', 'spreadToUncertainty', 'trueValue', 'trueVol']);
    assertClose(r.halfSpread, (ask - bid) / 2, 1e-12);
    assertClose(r.spreadToUncertainty, r.halfSpread / q.uncertainty, 1e-12);
    if (r.side === 'buys') {
      buys += 1;
      assert.equal(r.price, ask);
      assertClose(r.edge, ask - r.trueValue, 1e-12);
    } else if (r.side === 'sells') {
      sells += 1;
      assert.equal(r.price, bid);
      assertClose(r.edge, r.trueValue - bid, 1e-12);
    } else {
      none += 1;
      assert.equal(r.customer, null);
      assert.equal(r.price, null);
      assert.equal(r.edge, 0);
    }
    assert.equal(r.pnl, r.edge * 10 * 100);
    assert.equal(r.side === null, r.customer === null);
  }
  assert.ok(buys > 300 && sells > 300 && none > 100, `${buys} ${sells} ${none}`);
});

test('the true value is the model at a vol within ±2.5 σgap of the model vol', () => {
  for (const q of quotes) {
    const { trueValue } = resolveQuote(q, ...quoteAround(q, q.uncertainty));
    const low = bsPrice(q.option, { ...q.market, vol: q.market.vol - (2.5 * q.sigmaGap) / 100 });
    const high = bsPrice(q.option, { ...q.market, vol: q.market.vol + (2.5 * q.sigmaGap) / 100 });
    assert.ok(trueValue >= low - 1e-9 && trueValue <= high + 1e-9);
  }
});

test('the true value and customer do not depend on the price quoted', () => {
  let bothUninformed = 0;
  let bothInformed = 0;
  for (const q of quotes) {
    const a = resolveQuote(q, ...quoteAround(q, 0.5 * q.uncertainty));
    const b = resolveQuote(q, ...quoteAround(q, 0.8 * q.uncertainty));
    assert.equal(a.trueValue, b.trueValue);
    // The informed/uninformed draw is the quote's own: one quote can't meet an informed customer and the other an
    // uninformed one.
    assert.ok(!(a.customer === 'informed' && b.customer === 'uninformed'));
    assert.ok(!(a.customer === 'uninformed' && b.customer === 'informed'));
    if (a.customer === 'uninformed' && b.customer === 'uninformed') {
      bothUninformed += 1;
      assert.equal(a.side, b.side, 'same uninformed side whatever the price');
    }
    if (a.customer === 'informed' && b.customer === 'informed') {
      bothInformed += 1;
      assert.equal(a.side, b.side, 'same informed side when the true value is outside both quotes');
    }
  }
  assert.ok(bothUninformed > 500 && bothInformed > 50, `${bothUninformed} ${bothInformed}`);
});

test('quotes are out-of-the-money or at-the-money only: puts at 90-100% of spot, calls at 100-110%', () => {
  for (const q of quotes) {
    const step = Math.round((q.option.strike / q.market.spot - 1) / 0.05);
    if (step < 0) assert.equal(q.option.type, 'put', `strike ${q.option.strike} below spot`);
    if (step > 0) assert.equal(q.option.type, 'call', `strike ${q.option.strike} above spot`);
    const intrinsic = q.option.type === 'call'
      ? Math.max(q.market.spot - q.option.strike, 0) : Math.max(q.option.strike - q.market.spot, 0);
    assert.ok(intrinsic <= 2.5, 'at most the 5-point strike rounding in the money');
    assert.ok(q.modelValue >= intrinsic, 'never below intrinsic value');
    assert.ok(q.uncertainty >= 0.1, `uncertainty ${q.uncertainty} is at least 2 ticks`);
  }
  const atm = quotes.filter((q) => Math.abs(q.option.strike - q.market.spot) <= 2.5);
  assert.ok(atm.some((q) => q.option.type === 'call') && atm.some((q) => q.option.type === 'put'), 'ATM: either type');
});

test('informed customers trade only when the true value is outside the quote, always against you', () => {
  let informed = 0;
  for (const q of quotes) {
    for (const k of [0, 0.5, 1, 2]) {
      const [bid, ask] = quoteAround(q, k * q.uncertainty);
      const r = resolveQuote(q, bid, ask);
      if (r.customer !== 'informed') continue;
      informed += 1;
      if (r.side === 'buys') assert.ok(r.trueValue > ask);
      else assert.ok(r.trueValue < bid);
      assert.ok(r.edge < 0, 'informed flow always loses you money');
    }
  }
  assert.ok(informed > 300, `${informed}`);
  // A quote that brackets every possible true value never trades with an informed customer.
  for (const q of quotes.slice(0, 300)) {
    const r = resolveQuote(q, 0.05, cents(toTick(q.modelValue * 3 + 100)));
    assert.notEqual(r.customer, 'informed');
  }
});

test('uninformed flow: ~75% of customers; arrival falls with the spread as exp(−0.35 (h/u)²)', () => {
  const share = (k) => quotes.filter((q) => resolveQuote(q, ...quoteAround(q, k * q.uncertainty)).customer === 'uninformed')
    .length / quotes.length;
  // Expected share = 0.75 × exp(−0.35 k²): k 0.5 -> 0.688, k 1 -> 0.528, k 2 -> 0.185 (± sampling, 2,400 quotes).
  assertClose(share(0.5), 0.75 * Math.exp(-0.35 * 0.25), 0.04, 'k 0.5');
  assertClose(share(1), 0.75 * Math.exp(-0.35), 0.04, 'k 1');
  assertClose(share(2), 0.75 * Math.exp(-1.4), 0.04, 'k 2');
});

test('quoteResult: pnl sum, traded share, pass rule', () => {
  const r = (customer, pnl) => ({ customer, pnl });
  const five = [r('uninformed', 100), r('uninformed', -50), r('informed', -20), r('uninformed', 10), r('uninformed', 5),
    r(null, 0), r(null, 0), r(null, 0)];
  assert.deepEqual(quoteResult(five), {
    pnl: 45, traded: 5, total: 8, tradedShare: 0.625, profitable: true, tradedEnough: true, passed: true, score: 5,
  });
  const four = five.map((x, i) => (i === 4 ? r(null, 0) : x));
  assert.equal(quoteResult(four).passed, false, '4 of 8 traded is below 60%');
  assert.equal(quoteResult(four).score, 0, 'score is 0 when the round is failed');
  assert.equal(quoteResult(four).profitable, true);
  assert.equal(quoteResult(four).tradedEnough, false);
  const losing = five.map((x, i) => (i === 0 ? r('uninformed', -100) : x));
  assert.equal(quoteResult(losing).passed, false, 'pnl must be positive');
  assert.equal(quoteResult(losing).score, 0);
  assert.equal(quoteResult(losing).profitable, false);
  assert.equal(quoteResult(losing).tradedEnough, true);
  // A partial list (live display) after 3 quotes.
  assert.deepEqual(quoteResult(five.slice(0, 3)), {
    pnl: 30, traded: 3, total: 3, tradedShare: 1, profitable: true, tradedEnough: true, passed: true, score: 3,
  });
  const all = Array(8).fill(r('uninformed', 10));
  assert.equal(quoteResult(all).score, 8);
  assert.deepEqual(quoteResult([]), {
    pnl: 0, traded: 0, total: 0, tradedShare: 0, profitable: false, tradedEnough: false, passed: false, score: 0,
  });
});

test("calibration (3,000 rounds) reproduces pass-rate shape by half-spread / uncertainty", () => {
  const passRate = (k) => {
    const seeds = Array.from({ length: 3000 }, (_, i) => i + 100000);
    return seeds.filter((seed) => quoteResult(createQuoteRound(seed)
      .map((q) => resolveQuote(q, ...quoteAround(q, k * q.uncertainty)))).passed).length / seeds.length;
  };
  const rates = Object.fromEntries([0, 0.5, 0.75, 1, 1.5].map((k) => [k, passRate(k)]));
  const label = JSON.stringify(rates);
  // 0 -> ~28%, 0.5-0.75 -> ~75%, 1.0 -> ~59%, 1.5 -> ~14%.
  assertClose(rates[0], 0.28, 0.06, label);
  assertClose(rates[0.5], 0.75, 0.06, label);
  assertClose(rates[0.75], 0.75, 0.06, label);
  assertClose(rates[1], 0.59, 0.06, label);
  assertClose(rates[1.5], 0.14, 0.06, label);
  assert.ok(Math.min(rates[0.5], rates[0.75]) > Math.max(rates[0], rates[1], rates[1.5]), label);
});

test('quotes carry uncertaintyVolPoints = sigmaGap; uncertainty = vega × uncertaintyVolPoints', () => {
  for (const q of quotes) {
    assert.equal(q.uncertaintyVolPoints, q.sigmaGap);
    assertClose(q.uncertainty, bsGreeks(q.option, q.market).vega * q.uncertaintyVolPoints, 1e-9);
  }
});

test('resolveQuote reveals trueVol: trueValue is bsPrice at it; within ±2.5 σgap; independent of the price quoted', () => {
  let sum = 0;
  let sumSquares = 0;
  for (const q of quotes) {
    const a = resolveQuote(q, ...quoteAround(q, 0.5 * q.uncertainty));
    const b = resolveQuote(q, ...quoteAround(q, 1.5 * q.uncertainty));
    assert.equal(a.trueVol, b.trueVol);
    assert.equal(a.trueValue, bsPrice(q.option, { ...q.market, vol: a.trueVol }));
    const z = ((a.trueVol - q.market.vol) * 100) / q.sigmaGap;
    assert.ok(Math.abs(z) <= 2.5 + 1e-9, `z ${z}`);
    sum += z;
    sumSquares += z * z;
  }
  // Normal truncated at ±2.5: mean 0, variance 1 − 2·2.5·φ(2.5) / (2Φ(2.5) − 1) = 1 − 5 × 0.017528 / 0.987581 = 0.9113.
  // 2,400 quotes: s.e. of the mean ~0.02, of the variance ~0.026.
  const n = quotes.length;
  assertClose(sum / n, 0, 0.08, 'mean z');
  assertClose(sumSquares / n - (sum / n) ** 2, 0.9113, 0.1, 'variance of z');
});
