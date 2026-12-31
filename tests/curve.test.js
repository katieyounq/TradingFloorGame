import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TENORS, curveYield, spread2s10s, curveTradeLegs, curveTradePnl } from '../src/engine/curve.js';
import { dv01 } from '../src/engine/bonds.js';
import { assertClose } from './helpers.js';

const curve = { date: '2001-01-04', yields: { 0.25: 0.0537, 2: 0.0477, 5: 0.0482, 10: 0.0503, 30: 0.0544 } };
const flat4 = { yields: { 0.25: 0.04, 2: 0.04, 5: 0.04, 10: 0.04, 30: 0.04 } };

function legDv01(face, years, yieldRate) {
  return (face * dv01({ couponRate: yieldRate, yieldRate, years })) / 100;
}

test('TENORS match the contract', () => {
  assert.deepEqual([...TENORS], [0.25, 2, 5, 10, 30]);
});

test('curveYield returns the curve value at each tenor', () => {
  for (const tenor of TENORS) assert.equal(curveYield(curve, tenor), curve.yields[tenor]);
});

test('curveYield interpolates linearly between tenors', () => {
  const simple = { yields: { 0.25: 0.01, 2: 0.04, 5: 0.046, 10: 0.05, 30: 0.06 } };
  assertClose(curveYield(simple, 3), 0.042, 1e-12, '3y: one third of the way from 4.0% to 4.6%');
  assertClose(curveYield(simple, 20), 0.055, 1e-12, '20y: midway between 10y and 30y');
  assertClose(curveYield(simple, 1.125), 0.025, 1e-12, 'midway between 3m and 2y');
  assertClose(curveYield(curve, 7), 0.0482 + 0.4 * (0.0503 - 0.0482), 1e-12, '7y');
});

test('curveYield is flat beyond the ends', () => {
  assert.equal(curveYield(curve, 0), curve.yields[0.25]);
  assert.equal(curveYield(curve, 0.1), curve.yields[0.25]);
  assert.equal(curveYield(curve, 40), curve.yields[30]);
  assert.throws(() => curveYield(curve, -1), RangeError);
  assert.throws(() => curveYield(curve, NaN), RangeError);
});

test('spread2s10s = 10y - 2y in bp, rounded to 0.1 bp', () => {
  assert.equal(spread2s10s(curve), 26);                       // 5.03% - 4.77%
  assert.equal(spread2s10s({ yields: { 2: 0.0441, 10: 0.0596 } }), 155);
  assert.equal(spread2s10s({ yields: { 2: 0.0403, 10: 0.0355 } }), -48);  // inverted (March 2023)
  assert.equal(spread2s10s({ yields: { 2: 0.04, 10: 0.040123 } }), 1.2);
});

test('curveTradeLegs: each leg has the target DV01 within $1', () => {
  for (const target of [10000, 2500]) {
    for (const c of [curve, flat4]) {
      const { face2, face10 } = curveTradeLegs(c, target);
      assertClose(legDv01(face2, 2, c.yields[2]), target, 1, '2y leg');
      assertClose(legDv01(face10, 10, c.yields[10]), target, 1, '10y leg');
      assert.ok(face2 > face10, 'the 2y leg needs more face for the same DV01');
    }
  }
});

test('curveTradeLegs on a flat 4% curve: about $52.5mm 2y and $12.2mm 10y for $10k per bp', () => {
  // DV01 references (per 100): 2y 0.0190, 10y 0.0818 -> 10,000 / 0.0190 * 100 = $52.6mm, $12.2mm.
  const { face2, face10 } = curveTradeLegs(flat4, 10000);
  assertClose(face2 / 1e6, 52.6, 0.3);
  assertClose(face10 / 1e6, 12.2, 0.1);
  assert.throws(() => curveTradeLegs(flat4, 0), RangeError);
});

test('curveTradePnl: steepener earns dv01Dollars x spread change; flattener the opposite', () => {
  // 2001-01-04 -> 2001-03-30 (FRED): 2y 4.77% -> 4.18%, 10y 5.03% -> 4.93%; spread 26 -> 75 bp.
  const next = { yields: { 0.25: 0.043, 2: 0.0418, 5: 0.0462, 10: 0.0493, 30: 0.0546 } };
  const steep = curveTradePnl({ direction: 'steepener', curveNow: curve, curveNext: next, dv01Dollars: 10000 });
  assert.deepEqual(steep, { pnl: 490000, change2yBp: -59, change10yBp: -10, spreadChangeBp: 49 });
  const flat = curveTradePnl({ direction: 'flattener', curveNow: curve, curveNext: next, dv01Dollars: 10000 });
  assert.equal(flat.pnl, -490000);
  // Independent leg view: long 2y gains 59 bp x $10k, short 10y loses 10 bp x $10k -> +$490k.
  assert.equal(steep.pnl, 10000 * -steep.change2yBp - 10000 * -steep.change10yBp);
});

test('curveTradePnl: a parallel shift makes no money for a DV01-neutral trade', () => {
  const shifted = { yields: { 0.25: 0.0587, 2: 0.0527, 5: 0.0532, 10: 0.0553, 30: 0.0594 } };
  const result = curveTradePnl({ direction: 'steepener', curveNow: curve, curveNext: shifted, dv01Dollars: 10000 });
  assert.equal(result.spreadChangeBp, 0);
  assert.equal(result.pnl, 0);
});

test('curveTradePnl: RangeError on unknown direction or bad DV01', () => {
  const base = { direction: 'steepener', curveNow: curve, curveNext: flat4, dv01Dollars: 10000 };
  assert.throws(() => curveTradePnl({ ...base, direction: 'long' }), RangeError);
  assert.throws(() => curveTradePnl({ ...base, dv01Dollars: -1 }), RangeError);
});
