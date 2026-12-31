/**
 * Player progress (unlocked levels and best scores), saved in a Storage-like object (e.g. localStorage).
 * Stored data is untrusted: it is parsed in try/catch and only valid parts are kept.
 */

const STORAGE_KEY = 'tradingFloor.progress';
const FIRST_LEVEL = 1;
const LAST_LEVEL = 8;
const MIN_SCORE = 0;
const MAX_SCORE = 9999; // each level defines its own score scale (src/contracts.js)
const OPTIONS_FIRST_LEVEL = 5;

function defaultProgress() {
  return { unlocked: [FIRST_LEVEL], best: {} };
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isLevel(value) {
  return Number.isInteger(value) && value >= FIRST_LEVEL && value <= LAST_LEVEL;
}

function cleanUnlocked(value) {
  const levels = Array.isArray(value) ? value.filter(isLevel) : [];
  return [...new Set([FIRST_LEVEL, ...levels])].sort((a, b) => a - b);
}

/** Canonical level keys only ("3", not "03" or "3.0"), so "__proto__" and other keys are rejected. */
function isLevelKey(key) {
  const level = Number(key);
  return isLevel(level) && String(level) === key;
}

function isScore(value) {
  return Number.isInteger(value) && value >= MIN_SCORE && value <= MAX_SCORE;
}

/** Keeps only level keys with integer scores 0–9999; anything else is dropped. */
function cleanBest(value) {
  const best = {};
  if (!isPlainObject(value)) return best;
  for (const key of Object.keys(value)) {
    const score = value[key];
    if (isLevelKey(key) && isScore(score)) best[key] = score;
  }
  return best;
}

/**
 * @param {Storage|null} storage Storage-like object with getItem
 * @returns {{ unlocked: number[], best: { [level: number]: number } }} default { unlocked: [1], best: {} } when
 *   storage is missing, unreadable or holds invalid data. Never throws.
 */
export function loadProgress(storage) {
  let data;
  try {
    data = JSON.parse(storage.getItem(STORAGE_KEY));
  } catch {
    return defaultProgress();
  }
  if (!isPlainObject(data)) return defaultProgress();
  return { unlocked: cleanUnlocked(data.unlocked), best: cleanBest(data.best) };
}

/**
 * @param {Storage|null} storage Storage-like object with setItem
 * @param {{ unlocked: number[], best: object }} progress
 * @returns {boolean} true if saved; false if storage is missing or fails. Never throws.
 */
export function saveProgress(storage, progress) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ unlocked: progress.unlocked, best: progress.best }));
    return true;
  } catch {
    return false;
  }
}

/**
 * Records a finished round. Does not mutate `progress`.
 * @param {{ unlocked: number[], best: object }} progress
 * @param {number} level 1–8
 * @param {{ correct: number, passed: boolean }} result
 * @returns {{ unlocked: number[], best: object }} best[level] = max(previous, correct); on a pass, level + 1 is
 *   unlocked (up to level 8)
 */
export function recordResult(progress, level, { correct, passed }) {
  const best = { ...progress.best };
  best[level] = Object.hasOwn(best, level) ? Math.max(best[level], correct) : correct;
  const unlocked = [...progress.unlocked];
  if (passed && level < LAST_LEVEL && !unlocked.includes(level + 1)) unlocked.push(level + 1);
  unlocked.sort((a, b) => a - b);
  return { unlocked, best };
}

/**
 * @param {{ unlocked: number[] }} progress
 * @param {'bonds'|'options'} deskId
 * @returns {boolean} bonds: always; options: once level 5 is unlocked (level 4 passed)
 */
export function isDeskUnlocked(progress, deskId) {
  if (deskId === 'bonds') return true;
  return deskId === 'options' && progress.unlocked.includes(OPTIONS_FIRST_LEVEL);
}
