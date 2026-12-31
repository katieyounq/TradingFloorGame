import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadProgress, saveProgress, recordResult, isDeskUnlocked } from '../src/game/progress.js';

const KEY = 'tradingFloor.progress';
const DEFAULT = { unlocked: [1], best: {} };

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
  const progress = { unlocked: [1, 2, 3], best: { 1: 9, 2: 7 } };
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
    best: { 1: 8, 3: 25, 7: 0, 8: 9999 },
  });
  assert.deepEqual(loadProgress(fakeStorage({ [KEY]: '{"unlocked":"all","best":[10]}' })), DEFAULT);
});

test('level 1 is always unlocked', () => {
  assert.deepEqual(loadProgress(fakeStorage({ [KEY]: '{"unlocked":[3],"best":{}}' })).unlocked, [1, 3]);
});

test('prototype-pollution keys are ignored', () => {
  const raw = '{"unlocked":[1],"best":{"__proto__":{"polluted":true},"constructor":5,"1":9},"__proto__":{"polluted":true}}';
  const progress = loadProgress(fakeStorage({ [KEY]: raw }));
  assert.deepEqual(progress, { unlocked: [1], best: { 1: 9 } });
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
