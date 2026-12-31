import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INDEX, gbmPath } from '../src/sim/index.js';
import { createRng } from '../src/sim/random.js';
import { assertClose } from './helpers.js';

test('INDEX matches the contract and is read-only', () => {
  assert.deepEqual({ ...INDEX }, { name: 'TFX 500', multiplier: 100 });
  assert.ok(Object.isFrozen(INDEX));
});

test('gbmPath: deterministic per seed, length steps + 1, starts at spot, always positive', () => {
  const params = { spot: 4500, vol: 0.2, years: 0.25, steps: 30 };
  assert.deepEqual(gbmPath(createRng(7), params), gbmPath(createRng(7), params));
  assert.notDeepEqual(gbmPath(createRng(7), params), gbmPath(createRng(8), params));
  for (const steps of [1, 5, 30, 250]) {
    const path = gbmPath(createRng(steps), { ...params, steps, vol: 0.35 });
    assert.equal(path.length, steps + 1);
    assert.equal(path[0], 4500);
    assert.ok(path.every((level) => level > 0 && Number.isFinite(level)));
  }
});

test('gbmPath: each step follows the formula S·exp((μ − ½σ²)dt + σ√dt·Z) with the rng normals', () => {
  const params = { spot: 100, vol: 0.3, years: 1, steps: 4, drift: 0.05 };
  const path = gbmPath(createRng(3), params);
  const rng = createRng(3);
  const dt = 0.25;
  let level = 100;
  for (let i = 1; i <= 4; i += 1) {
    level *= Math.exp((0.05 - 0.045) * dt + 0.3 * Math.sqrt(dt) * rng.normal());
    assertClose(path[i], level, 1e-12);
  }
});

test('gbmPath: zero vol grows at the drift exactly', () => {
  const path = gbmPath(createRng(1), { spot: 100, vol: 0, years: 2, steps: 8, drift: 0.03 });
  assertClose(path[8], 100 * Math.exp(0.06), 1e-9);
});

test('log returns over many paths: mean ≈ (drift − ½σ²)·T, std ≈ σ√T (lognormal)', () => {
  const rng = createRng(2024);
  const cases = [
    { spot: 4000, vol: 0.2, years: 0.5, steps: 10, drift: 0 },
    { spot: 100, vol: 0.35, years: 1, steps: 12, drift: 0.06 },
    { spot: 5000, vol: 0.12, years: 0.04, steps: 6, drift: 0.02 },
  ];
  const paths = 20000;
  for (const params of cases) {
    const logReturns = Array.from({ length: paths }, () => {
      const path = gbmPath(rng, params);
      return Math.log(path[path.length - 1] / params.spot);
    });
    const mean = logReturns.reduce((a, b) => a + b, 0) / paths;
    const variance = logReturns.reduce((a, b) => a + (b - mean) ** 2, 0) / (paths - 1);
    const expectedStd = params.vol * Math.sqrt(params.years);
    // 4 standard errors: s.e.(mean) = σ√T/√N; s.e.(std) ≈ σ√T/√(2N).
    assertClose(mean, (params.drift - params.vol ** 2 / 2) * params.years, 4 * expectedStd / Math.sqrt(paths), 'mean');
    assertClose(Math.sqrt(variance), expectedStd, 4 * expectedStd / Math.sqrt(2 * paths), 'std');
  }
});

test('gbmPath rejects bad parameters with RangeError', () => {
  const ok = { spot: 100, vol: 0.2, years: 1, steps: 10 };
  for (const bad of [{ spot: 0 }, { spot: -1 }, { vol: -0.1 }, { years: 0 }, { steps: 0 }, { steps: 2.5 },
    { spot: NaN }, { drift: Infinity }]) {
    assert.throws(() => gbmPath(createRng(1), { ...ok, ...bad }), RangeError, JSON.stringify(bad));
  }
});
