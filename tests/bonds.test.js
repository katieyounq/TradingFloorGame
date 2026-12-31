import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bondPrice } from '../src/engine/bonds.js';

function assertClose(actual, expected, tolerance, message) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message ?? ''} expected ${expected}, got ${actual}`);
}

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
