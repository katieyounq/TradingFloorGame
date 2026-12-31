/** Shared test assertions. */
import assert from 'node:assert/strict';

/** Fails unless |actual − expected| <= tolerance. */
export function assertClose(actual, expected, tolerance, message) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message ?? ''} expected ${expected}, got ${actual}`);
}

/** True if a decimal rate is an exact whole number of bp as stored (e.g. 0.0425, not 0.042500000001). */
export function isWholeBp(rate) {
  return rate === Math.round(rate * 10000) / 10000;
}
