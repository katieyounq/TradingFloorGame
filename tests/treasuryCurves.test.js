import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOURCE, EPISODES } from '../data/treasury_curves.js';
import { TENORS, spread2s10s } from '../src/engine/curve.js';

const DAY_MS = 24 * 60 * 60 * 1000;
// The Fed discontinued the 30-year constant-maturity yield from 2002-02-18 to 2006-02-08 (the Treasury had
// stopped issuing 30-year bonds), so episodes avoid that window.
const DGS30_GAP = ['2002-02-18', '2006-02-08'];

function isValidIsoDate(text) {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && new Date(`${text}T00:00:00Z`).toISOString().startsWith(text);
}

function daysBetween(a, b) {
  return (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS;
}

test('SOURCE names FRED and the H.15 release', () => {
  assert.equal(SOURCE, 'FRED, Board of Governors of the Federal Reserve System (H.15)');
});

test('10-12 episodes with unique ids, one-line context and one-line outcome', () => {
  assert.ok(EPISODES.length >= 10 && EPISODES.length <= 12, `${EPISODES.length} episodes`);
  assert.equal(new Set(EPISODES.map((e) => e.id)).size, EPISODES.length);
  for (const episode of EPISODES) {
    assert.deepEqual(Object.keys(episode).sort(),
      ['context', 'curveNext', 'curveNow', 'date', 'id', 'nextDate', 'outcome']);
    assert.match(episode.id, /^[a-z0-9-]+$/);
    assert.equal(typeof episode.context, 'string');
    assert.ok(episode.context.length > 20 && episode.context.length <= 160, episode.id);
    assert.ok(!episode.context.includes('\n'), episode.id);
    assert.equal(typeof episode.outcome, 'string');
    assert.ok(episode.outcome.length > 20 && episode.outcome.length <= 160, episode.id);
    assert.ok(!episode.outcome.includes('\n'), episode.id);
    assert.notEqual(episode.outcome, episode.context, episode.id);
  }
});

test('outcomes that quote yields match the curves (e.g. taper tantrum 10y 2.02% -> 2.65%)', () => {
  const percent = (rate) => `${(rate * 100).toFixed(2)}%`;
  for (const id of ['2013-taper-talk', '2021-reopening']) {
    const episode = EPISODES.find((e) => e.id === id);
    assert.ok(episode.outcome.includes(`from ${percent(episode.curveNow.yields[10])} to ${percent(episode.curveNext.yields[10])}`), id);
  }
  // Inversions the outcomes describe are in the nextDate curves.
  for (const id of ['2000-fed-tightening', '2019-trade-war', '2022-jumbo-hike']) {
    const { yields } = EPISODES.find((e) => e.id === id).curveNext;
    assert.ok(yields[2] > yields[10], id);
  }
});

test('EPISODES is deep-frozen, outcome included', () => {
  for (const episode of EPISODES) {
    assert.ok(Object.isFrozen(episode) && Object.isFrozen(episode.curveNext.yields), episode.id);
    assert.throws(() => { episode.outcome = 'changed'; }, TypeError);
  }
});

test('dates are valid, 1990-2024, ~1-3 months apart, chronological, and avoid the DGS30 gap', () => {
  let previous = '';
  for (const episode of EPISODES) {
    const { date, nextDate } = episode;
    assert.ok(isValidIsoDate(date) && isValidIsoDate(nextDate), episode.id);
    assert.ok(date >= '1990-01-01' && nextDate <= '2024-12-31', episode.id);
    const gap = daysBetween(date, nextDate);
    assert.ok(gap >= 28 && gap <= 95, `${episode.id}: ${gap} days`);
    assert.ok(date > previous, `${episode.id} is in date order`);
    previous = nextDate;
    for (const d of [date, nextDate]) assert.ok(d < DGS30_GAP[0] || d > DGS30_GAP[1], `${episode.id} ${d}`);
    for (const d of [date, nextDate]) assert.notEqual(new Date(`${d}T00:00:00Z`).getUTCDay() % 6, 0, 'weekday');
    assert.equal(episode.curveNow.date, date);
    assert.equal(episode.curveNext.date, nextDate);
  }
});

test('every curve has all five tenors in whole bp within 0-10%', () => {
  for (const episode of EPISODES) {
    for (const curve of [episode.curveNow, episode.curveNext]) {
      assert.deepEqual(Object.keys(curve.yields).map(Number).sort((a, b) => a - b), [...TENORS]);
      for (const tenor of TENORS) {
        const value = curve.yields[tenor];
        assert.ok(value >= 0 && value <= 0.1, `${episode.id} ${tenor}y ${value}`);
        assert.equal(value, Math.round(value * 10000) / 10000, `${episode.id} ${tenor}y whole bp`);
      }
      assert.ok(curve.yields[2] >= 0.001, `${episode.id}: 2y high enough for a DV01`);
    }
  }
});

test('outcomes include both steepening and flattening, and no episode is unchanged', () => {
  const changes = EPISODES.map((e) => spread2s10s(e.curveNext) - spread2s10s(e.curveNow));
  assert.ok(changes.every((change) => change !== 0));
  assert.ok(changes.filter((change) => change > 0).length >= 4, 'steepeners');
  assert.ok(changes.filter((change) => change < 0).length >= 4, 'flatteners');
});

test('spot check against FRED: 2008-09-15 (Lehman) 2y 1.78%, 10y 3.47%', () => {
  const lehman = EPISODES.find((e) => e.date === '2008-09-15');
  assert.equal(lehman.curveNow.yields[2], 0.0178);
  assert.equal(lehman.curveNow.yields[10], 0.0347);
});
