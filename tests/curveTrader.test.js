import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CURVE_TRADER, createCurveTraderRound, resolveCurveTrade, curveTraderResult } from '../src/game/curveTrader.js';
import { EPISODES } from '../data/treasury_curves.js';
import { spread2s10s } from '../src/engine/curve.js';
import { dv01 } from '../src/engine/bonds.js';
import { assertClose } from './helpers.js';

const SEEDS = Array.from({ length: 300 }, (_, i) => i * 7919 + 2);

test('CURVE_TRADER constants match the contract', () => {
  assert.deepEqual({ ...CURVE_TRADER }, { dates: 5, dv01Dollars: 10000, passMark: 3 });
});

test('a round is 5 distinct episodes in date order, deterministic per seed', () => {
  const seen = new Set();
  for (const seed of SEEDS) {
    const round = createCurveTraderRound(seed);
    assert.equal(round.length, 5);
    assert.equal(new Set(round.map((e) => e.id)).size, 5);
    round.forEach((episode, i) => {
      assert.ok(EPISODES.includes(episode));
      if (i > 0) assert.ok(round[i - 1].date < episode.date);
      seen.add(episode.id);
    });
  }
  assert.deepEqual(createCurveTraderRound(8), createCurveTraderRound(8));
  assert.notDeepEqual(createCurveTraderRound(1).map((e) => e.id), createCurveTraderRound(2).map((e) => e.id));
  assert.equal(seen.size, EPISODES.length, 'every episode gets played');
  assert.throws(() => createCurveTraderRound(1.5), TypeError);
});

test('resolveCurveTrade: pnl = $10k x spread change; flattener is the mirror; exactly one direction is right', () => {
  for (const episode of EPISODES) {
    const steep = resolveCurveTrade(episode, 'steepener');
    const flat = resolveCurveTrade(episode, 'flattener');
    assert.equal(steep.spreadNowBp, spread2s10s(episode.curveNow));
    assert.equal(steep.spreadNextBp, spread2s10s(episode.curveNext));
    assertClose(steep.spreadChangeBp, steep.spreadNextBp - steep.spreadNowBp, 1e-9);
    assertClose(steep.spreadChangeBp, steep.change10yBp - steep.change2yBp, 1e-9);
    assertClose(steep.pnl, 10000 * steep.spreadChangeBp, 1e-6);
    assert.equal(flat.pnl, -steep.pnl);
    assert.equal(steep.correct, steep.pnl > 0);
    assert.notEqual(steep.correct, flat.correct);
  }
});

test('resolveCurveTrade: legs are DV01-neutral at $10k per bp each', () => {
  for (const episode of EPISODES) {
    const { legs } = resolveCurveTrade(episode, 'steepener');
    for (const [face, years] of [[legs.face2, 2], [legs.face10, 10]]) {
      const yieldRate = episode.curveNow.yields[years];
      assertClose((face * dv01({ couponRate: yieldRate, yieldRate, years })) / 100, 10000, 1, `${episode.id} ${years}y`);
    }
  }
});

test('resolveCurveTrade: Lehman 2008 steepener made +$810k (2s10s 169 -> 250 bp)', () => {
  const lehman = EPISODES.find((e) => e.id === '2008-lehman');
  const result = resolveCurveTrade(lehman, 'steepener');
  assert.equal(result.spreadNowBp, 169);
  assert.equal(result.spreadNextBp, 250);
  assert.equal(result.pnl, 810000);
  assert.equal(result.correct, true);
  assert.throws(() => resolveCurveTrade(lehman, 'bullish'), RangeError);
});

test('curveTraderResult: passes with >= 3 right and net P&L > 0', () => {
  const r = (correct, pnl) => ({ correct, pnl });
  assert.deepEqual(curveTraderResult([r(true, 100), r(true, 50), r(true, 10), r(false, -20), r(false, -30)]),
    { correct: 3, total: 5, netPnl: 110, passed: true });
  assert.equal(curveTraderResult([r(true, 10), r(true, 10), r(true, 10), r(false, -500), r(false, -1)]).passed, false,
    'right direction but net loss');
  assert.equal(curveTraderResult([r(true, 900), r(true, 900), r(false, -1), r(false, -1), r(false, -1)]).passed, false,
    'net gain but only 2 right');
});

test('episodes are deep-frozen: a returned episode cannot be changed, so later rounds see the real data', () => {
  const lehman = EPISODES.find((e) => e.id === '2008-lehman');
  assert.ok(Object.isFrozen(EPISODES) && Object.isFrozen(lehman) && Object.isFrozen(lehman.curveNow.yields));
  const round = createCurveTraderRound(3);
  const episode = round[0];
  const before = JSON.stringify(createCurveTraderRound(3));
  // ES modules run in strict mode, so a write to a frozen object throws instead of failing silently.
  assert.throws(() => { episode.curveNow.yields[10] = 0.5; }, TypeError);
  assert.throws(() => { episode.context = 'changed'; }, TypeError);
  assert.throws(() => { round[1].curveNext.yields[2] = 0; }, TypeError);
  assert.equal(JSON.stringify(createCurveTraderRound(3)), before);
  assert.equal(lehman.curveNow.yields[2], 0.0178);
});
