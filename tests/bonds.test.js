import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bondPrice, bondYield, currentYield, macaulayDuration, modifiedDuration, convexity, dv01, shockPnl, toThirtySeconds,
} from '../src/engine/bonds.js';
import { assertClose } from './helpers.js';

test('a bond whose coupon equals its yield prices at par (100)', () => {
  for (const years of [1, 2, 5, 10, 30]) {
    for (const frequency of [1, 2]) {
      assertClose(bondPrice({ couponRate: 0.045, yieldRate: 0.045, years, frequency }), 100, 1e-9, `${years}y f${frequency}`);
    }
  }
  assertClose(bondPrice({ couponRate: 0.03, yieldRate: 0.03, years: 0.5 }), 100, 1e-9, '6-month semi-annual');
});

test('10y 5% coupon at a 6% yield: 92.5613 semi-annual, 92.6399 annual', () => {
  // Independent semi-annual calculation:
  // 2.5 * (1 - 1.03^-20) / 0.03 + 100 * 1.03^-20 = 37.1937 + 55.3676 = 92.5613.
  assert.equal(Number(bondPrice({ couponRate: 0.05, yieldRate: 0.06, years: 10, frequency: 2 }).toFixed(4)), 92.5613);
  assert.equal(Number(bondPrice({ couponRate: 0.05, yieldRate: 0.06, years: 10, frequency: 1 }).toFixed(4)), 92.6399);
});

test('frequency defaults to 2 (semi-annual)', () => {
  assert.equal(bondPrice({ couponRate: 0.05, yieldRate: 0.06, years: 10 }), bondPrice({ couponRate: 0.05, yieldRate: 0.06, years: 10, frequency: 2 }));
});

test('zero-coupon bond: 100 / (1 + y/f)^n', () => {
  // 5y, 4% semi-annual yield: 100 / 1.02^10 = 82.0348 (by hand: 1.02^10 = 1.218994).
  assertClose(bondPrice({ couponRate: 0, yieldRate: 0.04, years: 5 }), 82.0348, 5e-5);
  assertClose(bondPrice({ couponRate: 0, yieldRate: 0.04, years: 5, frequency: 1 }), 100 / 1.04 ** 5, 1e-9);
});

test('zero yield: price is the undiscounted sum of cash flows', () => {
  // 10y 5% semi-annual: 20 coupons of 2.5 plus 100 = 150.
  assertClose(bondPrice({ couponRate: 0.05, yieldRate: 0, years: 10 }), 150, 1e-9);
});

test('price falls when the yield rises', () => {
  for (const years of [2, 5, 10, 30]) {
    const lower = bondPrice({ couponRate: 0.04, yieldRate: 0.04, years });
    const higher = bondPrice({ couponRate: 0.04, yieldRate: 0.0401, years });
    assert.ok(higher < lower, `${years}y`);
  }
});

test('RangeError on invalid inputs', () => {
  const valid = { couponRate: 0.05, yieldRate: 0.05, years: 10, frequency: 2 };
  const cases = [
    { years: 2.3 },              // 4.6 periods: not whole
    { years: 0.5, frequency: 1 },
    { frequency: 4 },
    { frequency: 0 },
    { years: 0 },
    { years: -1 },
    { couponRate: -0.01 },
    { yieldRate: -0.0001 },
    { yieldRate: NaN },
  ];
  for (const change of cases) {
    assert.throws(() => bondPrice({ ...valid, ...change }), RangeError, JSON.stringify(change));
  }
});

test('years * frequency within 1e-9 of a whole number is accepted', () => {
  // 0.1 * 3 = 0.30000000000000004 in floating point; * 2 periods is not exactly 0.6 but is within tolerance.
  assert.doesNotThrow(() => bondPrice({ couponRate: 0.05, yieldRate: 0.05, years: 0.1 * 3 * 10, frequency: 2 }));
});

test('bondYield inverts bondPrice: 92.5613 for 10y 5% gives 6%', () => {
  const price = bondPrice({ couponRate: 0.05, yieldRate: 0.06, years: 10 });
  assertClose(bondYield({ price, couponRate: 0.05, years: 10 }), 0.06, 1e-10);
  // Rounded quote 92.5613 still solves to 6.0000%.
  assertClose(bondYield({ price: 92.5613, couponRate: 0.05, years: 10 }), 0.06, 1e-6);
  assertClose(bondYield({ price: 92.6399, couponRate: 0.05, years: 10, frequency: 1 }), 0.06, 1e-6);
});

test('bondYield(bondPrice(y)) round-trips for coupons, maturities, yields and frequencies', () => {
  for (const years of [0.5, 1, 2, 5, 10, 30]) {
    for (const couponRate of [0, 0.00125, 0.03, 0.08]) {
      for (const yieldRate of [0, 0.005, 0.0425, 0.06, 0.12]) {
        for (const frequency of [1, 2]) {
          if (!Number.isInteger(years * frequency)) continue;
          const price = bondPrice({ couponRate, yieldRate, years, frequency });
          const solved = bondYield({ price, couponRate, years, frequency });
          assertClose(bondPrice({ couponRate, yieldRate: solved, years, frequency }), price, 1e-10, `price ${years}y`);
          assertClose(solved, yieldRate, 1e-9, `${years}y c${couponRate} y${yieldRate} f${frequency}`);
        }
      }
    }
  }
});

test('bondYield: par price gives the coupon rate', () => {
  assertClose(bondYield({ price: 100, couponRate: 0.04375, years: 30 }), 0.04375, 1e-10);
});

test('bondYield: RangeError when price <= 0 or no yield in [0, 1] fits', () => {
  const bond = { couponRate: 0.05, years: 10 };
  for (const price of [0, -1, NaN, Infinity]) {
    assert.throws(() => bondYield({ ...bond, price }), RangeError, `price ${price}`);
  }
  // At a 0% yield the price is 150 (undiscounted cash flows), the highest possible: 151 needs a negative yield.
  assert.throws(() => bondYield({ ...bond, price: 151 }), RangeError);
  // At a 100% yield the price is about 10.0; 5 would need a yield above 100%.
  assert.throws(() => bondYield({ ...bond, price: 5 }), RangeError);
  assert.throws(() => bondYield({ ...bond, years: 2.3, price: 100 }), RangeError, 'bondPrice input errors pass through');
});

test('currentYield = annual coupon / price', () => {
  // 5 / 92.5613 = 0.0540183 (by hand); a discount bond's current yield sits between its coupon and its YTM.
  assertClose(currentYield({ price: 92.5613, couponRate: 0.05 }), 0.0540183, 1e-7);
  assert.equal(currentYield({ price: 100, couponRate: 0.04 }), 0.04);
  assert.throws(() => currentYield({ price: 0, couponRate: 0.04 }), RangeError);
  assert.throws(() => currentYield({ price: 100, couponRate: -0.01 }), RangeError);
});

test('Macaulay duration: zero-coupon = maturity; 2y 4% par = 1.9419', () => {
  for (const years of [1, 5, 30]) {
    assertClose(macaulayDuration({ couponRate: 0, yieldRate: 0.04, years }), years, 1e-12, `${years}y zero`);
  }
  // By hand: PVs 1.96078, 1.92234, 1.88464, 94.23223 at t = 0.5, 1, 1.5, 2; sum(t * PV) / 100 = 1.94194.
  assertClose(macaulayDuration({ couponRate: 0.04, yieldRate: 0.04, years: 2 }), 1.94194, 1e-5);
});

test('modified duration of a par bond matches the closed form (1 - (1 + y/2)^-2n) / y', () => {
  // 30y 4% par: (1 - 1.02^-60) / 0.04 = 17.3805.
  for (const years of [2, 5, 10, 30]) {
    const expected = (1 - 1.02 ** (-2 * years)) / 0.04;
    assertClose(modifiedDuration({ couponRate: 0.04, yieldRate: 0.04, years }), expected, 1e-10, `${years}y`);
  }
  assertClose(modifiedDuration({ couponRate: 0.04, yieldRate: 0.04, years: 30 }), 17.3805, 1e-4);
});

test('modified duration and convexity match finite differences of bondPrice', () => {
  const h = 1e-4;
  for (const bond of [
    { couponRate: 0.04, yieldRate: 0.04, years: 30 },
    { couponRate: 0.02, yieldRate: 0.055, years: 10 },
    { couponRate: 0.07, yieldRate: 0.03, years: 5, frequency: 1 },
  ]) {
    const price = bondPrice(bond);
    const up = bondPrice({ ...bond, yieldRate: bond.yieldRate + h });
    const down = bondPrice({ ...bond, yieldRate: bond.yieldRate - h });
    assertClose(modifiedDuration(bond), (down - up) / (2 * h * price), 1e-4, 'Dmod');
    assertClose(convexity(bond), (up + down - 2 * price) / (h * h * price), 1e-2, 'convexity');
  }
});

test('convexity of a 5y zero at 4% = 10 * 11 / (4 * 1.02^2) = 26.4321 years^2', () => {
  assertClose(convexity({ couponRate: 0, yieldRate: 0.04, years: 5 }), 26.4321, 1e-4);
});

test('DV01 references: 4% par bonds 0.0190 / 0.0449 / 0.0818 / 0.1738 per 100 ($ per $1mm x 10,000)', () => {

  const expected = { 2: 0.0190, 5: 0.0449, 10: 0.0818, 30: 0.1738 };
  for (const [years, value] of Object.entries(expected)) {
    const result = dv01({ couponRate: 0.04, yieldRate: 0.04, years: Number(years) });
    assert.equal(Number(result.toFixed(4)), value, `${years}y`);
    assert.ok(result > 0);
  }
});

test('DV01 is close to Dmod * P / 10,000 and grows with maturity', () => {
  let previous = 0;
  for (const years of [2, 5, 10, 30]) {
    const bond = { couponRate: 0.03, yieldRate: 0.045, years };
    const value = dv01(bond);
    assertClose(value, (modifiedDuration(bond) * bondPrice(bond)) / 10000, 1e-6, `${years}y`);
    assert.ok(value > previous);
    previous = value;
  }
});

test('shockPnl: 30y 4% par +150 bp: duration -26.07, full reprice -21.92, convexity estimate in between', () => {
  // Full reprice by hand: bondPrice(4%, 5.5%, 30y) = 78.08 -> -21.92.
  const result = shockPnl({ couponRate: 0.04, yieldRate: 0.04, years: 30, face: 100, shiftBp: 150 });
  assert.equal(Number(result.durationEst.toFixed(2)), -26.07);
  assert.equal(Number(result.fullReprice.toFixed(2)), -21.92);
  assert.ok(result.convexityEst > result.durationEst && Math.abs(result.convexityEst - result.fullReprice) < 1);
});

test('shockPnl scales with face and is a gain when yields fall', () => {
  const base = { couponRate: 0.04, yieldRate: 0.04, years: 10, shiftBp: -25 };
  const small = shockPnl({ ...base, face: 100 });
  const large = shockPnl({ ...base, face: 1000000 });
  for (const key of ['durationEst', 'convexityEst', 'fullReprice']) {
    assertClose(large[key], small[key] * 10000, 1e-6, key);
    assert.ok(small[key] > 0, key);
  }
  // Convexity: full reprice beats the duration estimate both ways.
  assert.ok(small.fullReprice > small.durationEst);
  const up = shockPnl({ ...base, shiftBp: 25, face: 100 });
  assert.ok(up.fullReprice > up.durationEst);
});

test('shockPnl: RangeError on bad face, shift or a negative shifted yield', () => {
  const base = { couponRate: 0.04, yieldRate: 0.04, years: 10, face: 100, shiftBp: 10 };
  assert.throws(() => shockPnl({ ...base, face: 0 }), RangeError);
  assert.throws(() => shockPnl({ ...base, shiftBp: NaN }), RangeError);
  assert.throws(() => shockPnl({ ...base, shiftBp: -500 }), RangeError);
});

test('toThirtySeconds: 32nds with "+" for a half, rounded to the nearest 1/64', () => {
  assert.equal(toThirtySeconds(99.765625), '99-24+');   // 99 + 24.5/32 (contract example)
  assert.equal(toThirtySeconds(100), '100-00');
  assert.equal(toThirtySeconds(99.09375), '99-03');      // 99 + 3/32
  assert.equal(toThirtySeconds(101.5), '101-16');
  assert.equal(toThirtySeconds(99.999), '100-00');       // rounds up into the next point
  assert.equal(toThirtySeconds(99.99), '99-31+');        // 6399.36/64 -> 6399/64 = 99 + 31.5/32
  assert.equal(toThirtySeconds(98.0078125), '98-00+');   // exactly 1/128 above 98: half rounds up to 1/64
  assert.equal(toThirtySeconds(0), '0-00');
});

test('toThirtySeconds: RangeError on negative or non-finite prices', () => {
  for (const price of [-0.01, NaN, Infinity, -Infinity]) {
    assert.throws(() => toThirtySeconds(price), RangeError, String(price));
  }
});
