import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/sim/random.js';

function draws(rng, count) {
  return Array.from({ length: count }, () => rng.next());
}

test('same seed gives an identical sequence', () => {
  assert.deepEqual(draws(createRng(42), 100), draws(createRng(42), 100));
});

test('createRng(42) gives the known first three draws', () => {
  // Reference values from the published mulberry32 algorithm (Tommy Ettinger), seed 42.
  const rng = createRng(42);
  assert.deepEqual(draws(rng, 3), [0.6011037519201636, 0.44829055899754167, 0.8524657934904099]);
});

test('different seeds give different sequences', () => {
  assert.notDeepEqual(draws(createRng(1), 100), draws(createRng(2), 100));
});

test('next() stays in [0, 1) over 10,000 draws', () => {
  const rng = createRng(7);
  for (let i = 0; i < 10000; i += 1) {
    const x = rng.next();
    assert.ok(x >= 0 && x < 1, `draw ${i} out of range: ${x}`);
  }
});

test('normal() has mean ~0 and variance ~1 over 20,000 draws', () => {
  // Standard normal: mean 0, variance 1. With n = 20,000 the standard error of the mean is 1/sqrt(n) ~ 0.007
  // and of the variance sqrt(2/n) ~ 0.01, so a ±0.05 tolerance is about 5 standard errors.
  const rng = createRng(12345);
  const n = 20000;
  const samples = Array.from({ length: n }, () => rng.normal());
  const mean = samples.reduce((sum, x) => sum + x, 0) / n;
  const variance = samples.reduce((sum, x) => sum + (x - mean) ** 2, 0) / (n - 1);
  assert.ok(Math.abs(mean) < 0.05, `mean ${mean}`);
  assert.ok(Math.abs(variance - 1) < 0.05, `variance ${variance}`);
});

test('non-integer seed throws TypeError', () => {
  for (const seed of [1.5, '1', NaN, Infinity, undefined, null]) {
    assert.throws(() => createRng(seed), TypeError);
  }
});
