import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bsPrice, bsGreeks, payoffAt, profitAt, skewVol } from '../src/engine/options.js';
import { createRng } from '../src/sim/random.js';
import { assertClose } from './helpers.js';

const call = (strike, years) => ({ type: 'call', strike, years });
const put = (strike, years) => ({ type: 'put', strike, years });

/** Many seeded random inputs across the realism band and beyond (deep in/out of the money, short and long dated). */
function randomCases(count, seed) {
  const rng = createRng(seed);
  return Array.from({ length: count }, () => {
    const spot = 50 + rng.next() * 5000;
    return {
      strike: spot * (0.6 + rng.next() * 0.8),
      years: 0.02 + rng.next() * 3,
      market: { spot, rate: rng.next() * 0.08, divYield: rng.next() * 0.05, vol: 0.08 + rng.next() * 0.6 },
    };
  });
}

test('Hull reference: S 42, K 40, r 10%, σ 20%, T 0.5, q 0 -> call 4.76, put 0.81', () => {
  // J. Hull, Options, Futures, and Other Derivatives, Black-Scholes worked example (d1 0.7693, d2 0.6278).
  const market = { spot: 42, rate: 0.1, divYield: 0, vol: 0.2 };
  assert.equal(bsPrice(call(40, 0.5), market).toFixed(2), '4.76');
  assert.equal(bsPrice(put(40, 0.5), market).toFixed(2), '0.81');
  assertClose(bsPrice(call(40, 0.5), market), 4.7594, 0.00005);
  assertClose(bsPrice(put(40, 0.5), market), 0.8086, 0.00005);
});

test('Hull reference with a dividend yield: index 930, K 900, r 8%, q 3%, σ 20%, T 2/12 -> call 51.83', () => {
  // Hull, "Options on stock indices" worked example (European call on an index paying a 3% dividend yield).
  const market = { spot: 930, rate: 0.08, divYield: 0.03, vol: 0.2 };
  assert.equal(bsPrice(call(900, 2 / 12), market).toFixed(2), '51.83');
});

test('Hull reference Greeks: S 49, K 50, r 5%, σ 20%, T 0.3846 (20 weeks), q 0 (call)', () => {
  // Hull's delta-hedging example: delta 0.522, gamma 0.066, theta −4.31 per year, vega 12.1 per unit of σ;
  // 4-significant-figure values from the contract (independent calculation).
  const greeks = bsGreeks(call(50, 0.3846), { spot: 49, rate: 0.05, divYield: 0, vol: 0.2 });
  assertClose(greeks.delta, 0.5216, 0.00005, 'delta');
  assertClose(greeks.gamma, 0.06555, 0.000005, 'gamma');
  assertClose(greeks.vega, 0.1211, 0.00005, 'vega per vol point');
  assertClose(greeks.theta, -0.0118, 0.00005, 'theta per calendar day');
  assertClose(greeks.theta * 365, -4.31, 0.005, 'annual theta (Hull −4.31)');
});

test('reference with a dividend yield: S 100, K 100, r 5%, q 2%, σ 20%, T 1', () => {
  // Contract reference values: d1 = (0.03 + 0.02) / 0.2 = 0.25, d2 = 0.05.
  const market = { spot: 100, rate: 0.05, divYield: 0.02, vol: 0.2 };
  assertClose(bsPrice(call(100, 1), market), 9.2270, 0.00005, 'call');
  assertClose(bsPrice(put(100, 1), market), 6.3301, 0.00005, 'put');
  const greeks = bsGreeks(call(100, 1), market);
  assertClose(greeks.delta, 0.5869, 0.00005, 'delta');
  assertClose(greeks.gamma, 0.018951, 0.0000005, 'gamma');
  assertClose(greeks.vega, 0.3790, 0.00005, 'vega per vol point');
  assertClose(greeks.theta, -0.0139, 0.00005, 'theta per calendar day');
});

test('put-call parity with dividends C − P = S·e^(−qT) − K·e^(−rT) across 500 random inputs', () => {
  for (const { strike, years, market } of randomCases(500, 1)) {
    const parity = market.spot * Math.exp(-market.divYield * years) - strike * Math.exp(-market.rate * years);
    const difference = bsPrice(call(strike, years), market) - bsPrice(put(strike, years), market);
    assertClose(difference, parity, 1e-9 * market.spot, JSON.stringify({ strike, years, market }));
  }
});

test('prices lie within no-arbitrage bounds', () => {
  for (const { strike, years, market } of randomCases(500, 2)) {
    const spotDisc = market.spot * Math.exp(-market.divYield * years);
    const strikeDisc = strike * Math.exp(-market.rate * years);
    const c = bsPrice(call(strike, years), market);
    const p = bsPrice(put(strike, years), market);
    assert.ok(c >= Math.max(spotDisc - strikeDisc, 0) - 1e-9 && c <= spotDisc + 1e-9);
    assert.ok(p >= Math.max(strikeDisc - spotDisc, 0) - 1e-9 && p <= strikeDisc + 1e-9);
  }
});

test('every Greek matches central finite differences of bsPrice (calls and puts, 300 random inputs)', () => {
  for (const { strike, years, market } of randomCases(300, 3)) {
    for (const option of [call(strike, years), put(strike, years)]) {
      const g = bsGreeks(option, market);
      const price = (m, o = option) => bsPrice(o, m);
      const label = JSON.stringify({ option, market });
      const h = market.spot * 1e-4;
      const up = price({ ...market, spot: market.spot + h });
      const down = price({ ...market, spot: market.spot - h });
      assertClose(g.delta, (up - down) / (2 * h), 1e-6, `delta ${label}`);
      const gammaFd = (up - 2 * price(market) + down) / (h * h);
      assertClose(g.gamma, gammaFd, 1e-6 + 1e-4 * Math.abs(g.gamma), `gamma ${label}`);
      const dv = 1e-5;
      const vegaFd = (price({ ...market, vol: market.vol + dv }) - price({ ...market, vol: market.vol - dv })) / (2 * dv);
      assertClose(g.vega, vegaFd / 100, 1e-6 * market.spot, `vega ${label}`);
      // Theta: change in value as time passes, i.e. as years DEcreases, per calendar day.
      const dt = 1e-5;
      const thetaFd = (price(market, { ...option, years: years - dt }) - price(market, { ...option, years: years + dt }))
        / (2 * dt) / 365;
      assertClose(g.theta, thetaFd, 1e-7 * market.spot, `theta ${label}`);
    }
  }
});

test('theta ≈ the value change over one calendar day (years decreases by 1/365)', () => {
  const option = call(4000, 0.25);
  const market = { spot: 4000, rate: 0.04, divYield: 0.015, vol: 0.2 };
  const oneDay = bsPrice({ ...option, years: 0.25 - 1 / 365 }, market) - bsPrice(option, market);
  const { theta } = bsGreeks(option, market);
  assert.ok(theta < 0, 'a long ATM option loses value as time passes');
  assertClose(theta, oneDay, 0.005 * Math.abs(theta));
});

test('Greek signs: long calls and puts have gamma and vega > 0; call delta in (0,1), put delta in (−1,0)', () => {
  for (const { strike, years, market } of randomCases(200, 4)) {
    const c = bsGreeks(call(strike, years), market);
    const p = bsGreeks(put(strike, years), market);
    assert.ok(c.delta > 0 && c.delta < 1 && p.delta < 0 && p.delta > -1);
    assert.ok(c.gamma >= 0 && c.vega >= 0);
    assertClose(c.gamma, p.gamma, 1e-12, 'same gamma');
    assertClose(c.vega, p.vega, 1e-12, 'same vega');
    assertClose(c.delta - p.delta, Math.exp(-market.divYield * years), 1e-12, 'delta parity e^(−qT)');
  }
});

test('at expiry (years 0) the price is intrinsic value and vol may be anything', () => {
  const market = { spot: 105, rate: 0.03, divYield: 0.01, vol: 0 };
  assert.equal(bsPrice(call(100, 0), market), 5);
  assert.equal(bsPrice(put(100, 0), market), 0);
  assert.equal(bsPrice(put(110, 0), market), 5);
  assert.equal(bsPrice(call(110, 0), market), 0);
  assert.deepEqual(bsGreeks(call(100, 0), market), { delta: 1, gamma: 0, theta: 0, vega: 0 });
  assert.deepEqual(bsGreeks(put(100, 0), market), { delta: 0, gamma: 0, theta: 0, vega: 0 });
  assert.deepEqual(bsGreeks(put(110, 0), market), { delta: -1, gamma: 0, theta: 0, vega: 0 });
  assert.equal(bsGreeks(call(105, 0), market).delta, 0.5);
  assert.equal(bsGreeks(put(105, 0), market).delta, -0.5);
});

test('price converges to intrinsic value as expiry nears', () => {
  const market = { spot: 105, rate: 0.03, divYield: 0.01, vol: 0.2 };
  assertClose(bsPrice(call(100, 1e-8), market), 5, 1e-6);
  assertClose(bsPrice(put(110, 1e-8), market), 5, 1e-6);
});

test('bsPrice and bsGreeks reject bad inputs with RangeError', () => {
  const market = { spot: 100, rate: 0.03, divYield: 0, vol: 0.2 };
  const bad = [
    [call(100, 1), { ...market, spot: 0 }],
    [call(100, 1), { ...market, spot: -5 }],
    [call(0, 1), market],
    [call(-1, 1), market],
    [call(100, -0.1), market],
    [call(100, 1), { ...market, vol: 0 }],
    [call(100, 1), { ...market, vol: -0.2 }],
    [call(100, 1), { ...market, rate: NaN }],
    [call(Infinity, 1), market],
    [{ type: 'straddle', strike: 100, years: 1 }, market],
  ];
  for (const [option, m] of bad) {
    assert.throws(() => bsPrice(option, m), RangeError, JSON.stringify({ option, m }));
    assert.throws(() => bsGreeks(option, m), RangeError, JSON.stringify({ option, m }));
  }
});

test('payoffAt: single legs, long and short', () => {
  assert.equal(payoffAt([{ kind: 'call', strike: 100, qty: 1 }], 120), 20);
  assert.equal(payoffAt([{ kind: 'call', strike: 100, qty: 1 }], 80), 0);
  assert.equal(payoffAt([{ kind: 'call', strike: 100, qty: -2 }], 120), -40);
  assert.equal(payoffAt([{ kind: 'put', strike: 100, qty: 1 }], 80), 20);
  assert.equal(payoffAt([{ kind: 'put', strike: 100, qty: 1 }], 120), 0);
  assert.equal(payoffAt([{ kind: 'put', strike: 100, qty: -1 }], 70), -30);
  assert.equal(payoffAt([{ kind: 'index', qty: 3 }], 90), 270);
  assert.equal(payoffAt([{ kind: 'index', qty: -1 }], 90), -90);
  assert.equal(payoffAt([], 90), 0);
});

test('payoffAt: spreads, straddles and strangles', () => {
  const bullCall = [{ kind: 'call', strike: 90, qty: 1 }, { kind: 'call', strike: 110, qty: -1 }];
  assert.deepEqual([70, 90, 100, 110, 130].map((s) => payoffAt(bullCall, s)), [0, 0, 10, 20, 20]);
  const bearPut = [{ kind: 'put', strike: 110, qty: 1 }, { kind: 'put', strike: 90, qty: -1 }];
  assert.deepEqual([70, 90, 100, 110, 130].map((s) => payoffAt(bearPut, s)), [20, 20, 10, 0, 0]);
  const straddle = [{ kind: 'call', strike: 100, qty: 1 }, { kind: 'put', strike: 100, qty: 1 }];
  assert.deepEqual([80, 100, 115].map((s) => payoffAt(straddle, s)), [20, 0, 15]);
  const shortStraddle = straddle.map((leg) => ({ ...leg, qty: -1 }));
  assert.deepEqual([80, 100, 115].map((s) => payoffAt(shortStraddle, s)), [-20, 0, -15]);
  const strangle = [{ kind: 'put', strike: 90, qty: 1 }, { kind: 'call', strike: 110, qty: 1 }];
  assert.deepEqual([70, 90, 100, 110, 125].map((s) => payoffAt(strangle, s)), [20, 0, 0, 0, 15]);
  // Covered call: long index, short call.
  const covered = [{ kind: 'index', qty: 1 }, { kind: 'call', strike: 100, qty: -1 }];
  assert.deepEqual([80, 100, 130].map((s) => payoffAt(covered, s)), [80, 100, 100]);
});

test('profitAt subtracts premiums paid and adds premiums received', () => {
  const longCall = [{ kind: 'call', strike: 100, qty: 1, premium: 4 }];
  assert.equal(profitAt(longCall, 80), -4);
  assert.equal(profitAt(longCall, 104), 0);   // break-even = strike + premium
  assert.equal(profitAt(longCall, 120), 16);
  const shortPut = [{ kind: 'put', strike: 100, qty: -1, premium: 3 }];
  assert.equal(profitAt(shortPut, 120), 3);
  assert.equal(profitAt(shortPut, 97), 0);   // break-even = strike − premium
  assert.equal(profitAt(shortPut, 80), -17);
  const bullCall = [{ kind: 'call', strike: 90, qty: 1, premium: 12 }, { kind: 'call', strike: 110, qty: -1, premium: 3 }];
  assert.equal(profitAt(bullCall, 70), -9);   // net debit 9
  assert.equal(profitAt(bullCall, 130), 11);   // width 20 − debit 9
  const straddle = [{ kind: 'call', strike: 100, qty: 1, premium: 5 }, { kind: 'put', strike: 100, qty: 1, premium: 4 }];
  assert.equal(profitAt(straddle, 100), -9);
  assert.equal(profitAt(straddle, 109), 0);
  assert.equal(profitAt(straddle, 91), 0);
  const shortStraddle = straddle.map((leg) => ({ ...leg, qty: -leg.qty }));
  assert.equal(profitAt(shortStraddle, 100), 9);
  assert.equal(profitAt([{ kind: 'index', qty: 2, premium: 95 }], 100), 10);
});

test('payoffAt and profitAt reject bad legs and spots with RangeError', () => {
  assert.throws(() => payoffAt([{ kind: 'swap', qty: 1 }], 100), RangeError);
  assert.throws(() => payoffAt([{ kind: 'call', qty: 1 }], 100), RangeError);
  assert.throws(() => payoffAt([{ kind: 'put', strike: 0, qty: 1 }], 100), RangeError);
  assert.throws(() => payoffAt([{ kind: 'call', strike: 100, qty: NaN }], 100), RangeError);
  assert.throws(() => payoffAt([{ kind: 'call', strike: 100, qty: 1 }], -1), RangeError);
  assert.throws(() => payoffAt([{ kind: 'call', strike: 100, qty: 1 }], NaN), RangeError);
  assert.throws(() => payoffAt(null, 100), RangeError);
  assert.throws(() => profitAt([{ kind: 'call', strike: 100, qty: 1 }], 100), RangeError);
});

test('skewVol: put skew (lower strikes higher vol), ATM = atmVol, call side at most 4 vol points below ATM', () => {
  assert.equal(skewVol({ atmVol: 0.2, skew: 0.3, spot: 4000, strike: 4000 }), 0.2);
  // 0.2 − 0.3·ln(0.9) = 0.2 + 0.0316082 (independent: ln 0.9 = −0.1053605)
  assertClose(skewVol({ atmVol: 0.2, skew: 0.3, spot: 4000, strike: 3600 }), 0.2316082, 1e-7);
  // 0.2 − 0.3·ln(1.1) = 0.2 − 0.0285931 (ln 1.1 = 0.0953102): above the 0.16 cap, so unchanged
  assertClose(skewVol({ atmVol: 0.2, skew: 0.3, spot: 4000, strike: 4400 }), 0.1714069, 1e-7);
  // Steep skew far above the spot: 0.15 − 0.8·ln(1.1) = 0.0738 -> capped at 0.15 − 0.04 = 0.11
  assertClose(skewVol({ atmVol: 0.15, skew: 0.8, spot: 100, strike: 110 }), 0.11, 1e-12);
  const strikes = [3000, 3500, 4000, 4200, 4400];
  const vols = strikes.map((strike) => skewVol({ atmVol: 0.18, skew: 0.25, spot: 4000, strike }));
  for (let i = 1; i < vols.length; i += 1) assert.ok(vols[i] < vols[i - 1], 'vol falls as strike rises');
  for (const strike of [5000, 6000, 8000]) {
    assertClose(skewVol({ atmVol: 0.18, skew: 0.25, spot: 4000, strike }), 0.14, 1e-12, `flat at ${strike}`);
  }
  assert.throws(() => skewVol({ atmVol: 0.2, skew: 0.3, spot: 0, strike: 100 }), RangeError);
  assert.throws(() => skewVol({ atmVol: 0.2, skew: 0.3, spot: 100, strike: -1 }), RangeError);
  assert.throws(() => skewVol({ atmVol: NaN, skew: 0.3, spot: 100, strike: 100 }), RangeError);
  assert.throws(() => skewVol({ atmVol: 0.04, skew: 0.3, spot: 100, strike: 100 }), RangeError);
  assert.throws(() => skewVol({ atmVol: 0.2, skew: NaN, spot: 100, strike: 100 }), RangeError);
});
