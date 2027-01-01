import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  loadProgress, saveProgress, recordResult, recordExam, isDeskUnlocked, levelPassed, STORAGE_KEY, FIRST_LEVEL,
  LAST_LEVEL, MIN_SCORE, MAX_SCORE,
} from '../src/game/progress.js';

const KEY = 'tradingFloor.progress';
const DEFAULT = { unlocked: [1], best: {}, examScores: [] };

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (Object.hasOwn(data, key) ? data[key] : null),
    setItem: (key, value) => { data[key] = String(value); },
  };
}

const throwingStorage = {
  getItem() { throw new Error('denied'); },
  setItem() { throw new Error('quota'); },
};

test('empty, null or throwing storage loads the default', () => {
  assert.deepEqual(loadProgress(fakeStorage()), DEFAULT);
  assert.deepEqual(loadProgress(null), DEFAULT);
  assert.deepEqual(loadProgress(throwingStorage), DEFAULT);
});

test('save then load round-trips', () => {
  const storage = fakeStorage();
  const progress = { unlocked: [1, 2, 3], best: { 1: 9, 2: 7, 9: 8100 }, examScores: [8100, 6400] };
  assert.equal(saveProgress(storage, progress), true);
  assert.deepEqual(loadProgress(storage), progress);
});

test('saveProgress returns false without throwing when storage is missing or fails', () => {
  assert.equal(saveProgress(null, DEFAULT), false);
  assert.equal(saveProgress(throwingStorage, DEFAULT), false);
});

test('corrupted JSON or a non-object loads the default', () => {
  for (const raw of ['{not json', '', 'null', '42', '"text"', '[1,2]', 'true']) {
    assert.deepEqual(loadProgress(fakeStorage({ [KEY]: raw })), DEFAULT, raw);
  }
});

test('wrong types are dropped and valid parts kept', () => {
  const stored = {
    unlocked: [1, 2, '3', 2.5, 0, 9, -1, null, 2, 4],
    best: { 1: 8, 2: '7', 3: 25, 4: -1, 5: 6.5, 9: 5, x: 3, 6: 10000, 7: 0, 8: 9999, '03': 4, '2.0': 4 },
  };
  assert.deepEqual(loadProgress(fakeStorage({ [KEY]: JSON.stringify(stored) })), {
    unlocked: [1, 2, 4],
    best: { 1: 8, 3: 25, 7: 0, 8: 9999, 9: 5 },   // 9 = the final exam
    examScores: [],
  });
  assert.deepEqual(loadProgress(fakeStorage({ [KEY]: '{"unlocked":"all","best":[10]}' })), DEFAULT);
});

test('level 1 is always unlocked', () => {
  assert.deepEqual(loadProgress(fakeStorage({ [KEY]: '{"unlocked":[3],"best":{}}' })).unlocked, [1, 3]);
});

test('prototype-pollution keys are ignored', () => {
  const raw = '{"unlocked":[1],"best":{"__proto__":{"polluted":true},"constructor":5,"1":9},"__proto__":{"polluted":true}}';
  const progress = loadProgress(fakeStorage({ [KEY]: raw }));
  assert.deepEqual(progress, { unlocked: [1], best: { 1: 9 }, examScores: [] });
  assert.equal(Object.getPrototypeOf(progress.best), Object.prototype);
  assert.equal({}.polluted, undefined);
});

test('recordResult keeps the best score, unlocks the next level only on a pass and does not mutate', () => {
  const start = { unlocked: [1], best: { 1: 6 } };
  const snapshot = structuredClone(start);

  const failed = recordResult(start, 1, { correct: 7, passed: false });
  assert.deepEqual(failed, { unlocked: [1], best: { 1: 7 } });

  const passed = recordResult(failed, 1, { correct: 9, passed: true });
  assert.deepEqual(passed, { unlocked: [1, 2], best: { 1: 9 } });

  const worse = recordResult(passed, 1, { correct: 8, passed: true });
  assert.deepEqual(worse, { unlocked: [1, 2], best: { 1: 9 } });

  assert.deepEqual(start, snapshot);
});

test('recordResult does not unlock beyond level 8', () => {
  const progress = { unlocked: [1, 2, 3, 4, 5, 6, 7, 8], best: {} };
  assert.deepEqual(recordResult(progress, 8, { correct: 10, passed: true }).unlocked, [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('isDeskUnlocked: bonds always; options once level 5 is unlocked', () => {
  assert.equal(isDeskUnlocked(DEFAULT, 'bonds'), true);
  assert.equal(isDeskUnlocked(DEFAULT, 'options'), false);
  assert.equal(isDeskUnlocked({ unlocked: [1, 2, 3, 4], best: {} }, 'options'), false);
  const afterLevel4 = recordResult({ unlocked: [1, 2, 3, 4], best: {} }, 4, { correct: 4, passed: true });
  assert.equal(isDeskUnlocked(afterLevel4, 'options'), true);
});

test('loadProgress validates examScores: integers 0–9999 only, top 5, highest first; best[10] dropped', () => {
  const stored = {
    unlocked: [1], best: { 9: 7200, 10: 5 },
    examScores: [5000, '6000', 7200, 10000, -1, 4.5, null, { name: 'x' }, 3000, 9999, 0, 8000],
  };
  assert.deepEqual(loadProgress(fakeStorage({ [KEY]: JSON.stringify(stored) })),
    { unlocked: [1], best: { 9: 7200 }, examScores: [9999, 8000, 7200, 5000, 3000] });
  for (const examScores of ['8000', { 0: 8000 }, 8000, null]) {
    assert.deepEqual(loadProgress(fakeStorage({ [KEY]: JSON.stringify({ unlocked: [1], best: {}, examScores }) })), DEFAULT);
  }
});

test('recordExam: best[9] = max, examScores = top 5 highest first; does not mutate; rejects bad scores', () => {
  const start = { unlocked: [1, 2], best: { 1: 9 }, examScores: [] };
  const snapshot = structuredClone(start);
  let progress = start;
  for (const score of [6000, 8200, 4000, 7000, 9100, 5000, 3000]) progress = recordExam(progress, score);
  assert.deepEqual(progress, { unlocked: [1, 2], best: { 1: 9, 9: 9100 }, examScores: [9100, 8200, 7000, 6000, 5000] });
  assert.deepEqual(recordExam(progress, 8200).examScores, [9100, 8200, 8200, 7000, 6000], 'equal scores both kept');
  assert.equal(recordExam(progress, 100).best[9], 9100);
  assert.deepEqual(recordExam({ unlocked: [1], best: {} }, 4000), { unlocked: [1], best: { 9: 4000 }, examScores: [4000] });
  assert.deepEqual(start, snapshot);
  for (const bad of [-1, 10000, 50.5, '7000', NaN]) assert.throws(() => recordExam(start, bad), RangeError);
  // recordResult keeps the exam scores.
  assert.deepEqual(recordResult(progress, 1, { correct: 5, passed: false }).examScores, progress.examScores);
  const storage = fakeStorage();
  saveProgress(storage, progress);
  assert.deepEqual(loadProgress(storage), progress);
});

test("isDeskUnlocked(progress, 'exam'): once level 8 is passed (best[8] >= 1)", () => {
  assert.equal(isDeskUnlocked(DEFAULT, 'exam'), false);
  assert.equal(isDeskUnlocked({ unlocked: [1, 2, 3, 4, 5, 6, 7, 8], best: { 8: 0 } }, 'exam'), false);
  assert.equal(isDeskUnlocked({ unlocked: [1, 2, 3, 4, 5, 6, 7, 8], best: { 8: 1 } }, 'exam'), true);
  assert.equal(isDeskUnlocked({ unlocked: [1], best: { 7: 9 } }, 'exam'), false);
});

test('the storage key and the level and score bounds are exported with their documented values', () => {
  assert.equal(STORAGE_KEY, KEY);
  assert.deepEqual([FIRST_LEVEL, LAST_LEVEL, MIN_SCORE, MAX_SCORE], [1, 8, 0, 9999]);
});

test('levelPassed: levels 1-7 by the next level being unlocked, level 8 by a best score of 1 or more', () => {
  const start = { unlocked: [1], best: {}, examScores: [] };
  for (let level = 0; level <= 10; level += 1) assert.equal(levelPassed(start, level), false, `level ${level}`);

  // Level 3 was played and failed with points: played, but not passed.
  const stuck = { unlocked: [1, 2, 3], best: { 1: 9, 2: 8, 3: 2 }, examScores: [] };
  assert.deepEqual([1, 2, 3, 4].map((level) => levelPassed(stuck, level)), [true, true, false, false]);

  const sevenDone = { unlocked: [1, 2, 3, 4, 5, 6, 7, 8], best: { 7: 5 }, examScores: [] };
  assert.equal(levelPassed(sevenDone, 7), true);
  assert.equal(levelPassed(sevenDone, 8), false, 'level 8 unlocked but not played');
  assert.equal(levelPassed({ ...sevenDone, best: { 8: 0 } }, 8), false);
  assert.equal(levelPassed({ ...sevenDone, best: { 8: 1 } }, 8), true);
  assert.equal(levelPassed({ ...sevenDone, best: { 8: 1 } }, 8), isDeskUnlocked({ ...sevenDone, best: { 8: 1 } }, 'exam'));

  // recordResult is what makes a level passed.
  const passed = recordResult(start, 1, { correct: 6, passed: true });
  const failed = recordResult(start, 1, { correct: 6, passed: false });
  assert.deepEqual([levelPassed(passed, 1), levelPassed(failed, 1)], [true, false]);

  for (const level of [9, -1, 1.5, '1', null, undefined, NaN]) {
    assert.equal(levelPassed(sevenDone, level), false, String(level));
  }
});
