/**
 * Player progress (unlocked levels and best scores), saved in a Storage-like object (e.g. localStorage).
 * Stored data is untrusted: it is parsed in try/catch and only valid parts are kept.
 */

/** The Storage key progress is saved under (also removed by resetGame in career.js). */
export const STORAGE_KEY = 'tradingFloor.progress';
/** The levels a mentor gives run from FIRST_LEVEL to LAST_LEVEL. */
export const FIRST_LEVEL = 1;
export const LAST_LEVEL = 8;
/** Stored scores are integers from MIN_SCORE to MAX_SCORE; each level defines its own scale (src/contracts.js). */
export const MIN_SCORE = 0;
export const MAX_SCORE = 9999;
const OPTIONS_FIRST_LEVEL = 5;
const EXAM_LEVEL = 9;      // best[9] holds the final exam's best score (0–9999)
const EXAM_GATE_LEVEL = 8; // the exam opens once level 8 has been passed (best[8] >= 1)
const EXAM_SCORES_KEPT = 5;

function defaultProgress() {
  return { unlocked: [FIRST_LEVEL], best: {}, examScores: [] };
}

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** True for an integer level number FIRST_LEVEL–LAST_LEVEL (the exam is not a level). */
export function isLevel(value) {
  return Number.isInteger(value) && value >= FIRST_LEVEL && value <= LAST_LEVEL;
}

function cleanUnlocked(value) {
  const levels = Array.isArray(value) ? value.filter(isLevel) : [];
  return [...new Set([FIRST_LEVEL, ...levels])].sort((a, b) => a - b);
}

/** Canonical level or exam keys only ("3", not "03" or "3.0"), so "__proto__" and other keys are rejected. */
function isBestKey(key) {
  const level = Number(key);
  return (isLevel(level) || level === EXAM_LEVEL) && String(level) === key;
}

/** True for an integer score MIN_SCORE–MAX_SCORE. */
export function isScore(value) {
  return Number.isInteger(value) && value >= MIN_SCORE && value <= MAX_SCORE;
}

/** Keeps only level keys (1–8, and 9 for the exam) with integer scores 0–9999; anything else is dropped. */
function cleanBest(value) {
  const best = {};
  if (!isPlainObject(value)) return best;
  for (const key of Object.keys(value)) {
    const score = value[key];
    if (isBestKey(key) && isScore(score)) best[key] = score;
  }
  return best;
}

/** The highest EXAM_SCORES_KEPT scores, highest first. */
function topScores(scores) {
  return [...scores].sort((a, b) => b - a).slice(0, EXAM_SCORES_KEPT);
}

/** Keeps only integer scores 0–9999 (no names or dates), at most the top 5; anything else is dropped. */
function cleanExamScores(value) {
  return Array.isArray(value) ? topScores(value.filter(isScore)) : [];
}

/**
 * @param {Storage|null} storage Storage-like object with getItem
 * @returns {{ unlocked: number[], best: { [level: number]: number }, examScores: number[] }}
 *   best[9] is the final exam's best score; examScores = the top 5 exam scores, highest first (integers 0–9999).
 *   Default { unlocked: [1], best: {}, examScores: [] } when storage is missing, unreadable or holds invalid data;
 *   invalid parts are dropped. Never throws.
 */
export function loadProgress(storage) {
  let data;
  try {
    data = JSON.parse(storage.getItem(STORAGE_KEY));
  } catch {
    return defaultProgress();
  }
  if (!isPlainObject(data)) return defaultProgress();
  return {
    unlocked: cleanUnlocked(data.unlocked),
    best: cleanBest(data.best),
    examScores: cleanExamScores(data.examScores),
  };
}

/**
 * @param {Storage|null} storage Storage-like object with setItem
 * @param {{ unlocked: number[], best: object, examScores?: number[] }} progress
 * @returns {boolean} true if saved; false if storage is missing or fails. Never throws.
 */
export function saveProgress(storage, progress) {
  try {
    const { unlocked, best, examScores = [] } = progress;
    storage.setItem(STORAGE_KEY, JSON.stringify({ unlocked, best, examScores }));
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
 * @returns {{ unlocked: number[], best: object, examScores: number[] }} best[level] = max(previous, correct); on a
 *   pass, level + 1 is unlocked (up to level 8); examScores carried over unchanged
 */
export function recordResult(progress, level, { correct, passed }) {
  const best = { ...progress.best };
  best[level] = Object.prototype.hasOwnProperty.call(best, level) ? Math.max(best[level], correct) : correct;
  const unlocked = [...progress.unlocked];
  if (passed && level < LAST_LEVEL && !unlocked.includes(level + 1)) unlocked.push(level + 1);
  unlocked.sort((a, b) => a - b);
  return { ...progress, unlocked, best };
}

/**
 * Records a finished final exam. Does not mutate `progress`.
 * @param {{ unlocked: number[], best: object, examScores?: number[] }} progress
 * @param {number} score  integer 0–9999 (examResult's score)
 * @returns {{ unlocked: number[], best: object, examScores: number[] }} best[9] = max(previous, score);
 *   examScores = top 5 of the previous scores plus this one, highest first (numbers only, no names or dates)
 * @throws {RangeError} unless score is an integer 0–9999
 */
export function recordExam(progress, score) {
  if (!isScore(score)) throw new RangeError('recordExam: score must be an integer 0–9999');
  const best = { ...progress.best };
  best[EXAM_LEVEL] = Object.prototype.hasOwnProperty.call(best, EXAM_LEVEL) ? Math.max(best[EXAM_LEVEL], score) : score;
  return { ...progress, best, examScores: topScores([...(progress.examScores ?? []), score]) };
}

/**
 * @param {{ unlocked: number[], best: object }} progress
 * @param {number} level
 * @returns {boolean} levels 1–7: the next level is unlocked (progress.unlocked includes level + 1); level 8: its
 *   best score is 1 or more (the exam gate's rule); false for anything else
 */
export function levelPassed(progress, level) {
  if (level === EXAM_GATE_LEVEL) return (progress.best?.[EXAM_GATE_LEVEL] ?? 0) >= 1;
  return isLevel(level) && progress.unlocked.includes(level + 1);
}

/**
 * @param {{ unlocked: number[], best: object }} progress
 * @param {'bonds'|'options'|'exam'} deskId
 * @returns {boolean} bonds: always; options: once level 5 is unlocked (level 4 passed); exam: once level 8 has
 *   been passed (best[8] >= 1)
 */
export function isDeskUnlocked(progress, deskId) {
  if (deskId === 'bonds') return true;
  if (deskId === 'exam') return levelPassed(progress, EXAM_GATE_LEVEL);
  return deskId === 'options' && progress.unlocked.includes(OPTIONS_FIRST_LEVEL);
}
