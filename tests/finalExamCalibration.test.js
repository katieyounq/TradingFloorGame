import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildQuiz, examResult } from '../src/game/finalExam.js';
import { createRng } from '../src/sim/random.js';
import { play, POLICIES } from './finalExamPlay.js';

// Separate file so the 3,000-seed run goes in parallel with the rest of the suite.
test('calibration (3,000 seeds per policy): docs/spec/final-exam.md section 9 targets; the quiz is always built', () => {
  const quizRate = { perfect: 1, simple: 0.85, expensive: 0.85, random: 0.25, nothing: 0.25 };
  const stats = {};
  for (const [name, policy] of Object.entries(POLICIES)) {
    let sum = 0;
    let gradeA = 0;
    let stops = 0;
    for (let seed = 1; seed <= 3000; seed += 1) {
      const rng = createRng(seed * 7 + 1);
      const { state } = play(seed, policy, rng);
      const quiz = buildQuiz(state);
      assert.equal(quiz.length, 3, `quiz for seed ${seed} (${name})`);
      const answers = quiz.map((q) => (rng.next() < quizRate[name] ? q.answer : (q.answer + 1 + Math.floor(rng.next() * 3)) % 4));
      const r = examResult(state, answers);
      sum += r.score;
      if (r.grade === 'A') gradeA += 1;
      if (r.stoppedOut) stops += 1;
    }
    stats[name] = { mean: sum / 3000, A: gradeA / 3000, stop: stops / 3000 };
  }
  const label = JSON.stringify(stats);
  assert.ok(stats.perfect.mean >= 8600 && stats.perfect.A >= 0.90, label);
  assert.ok(stats.simple.mean >= 7400 && stats.simple.mean <= 8300, label);
  assert.ok(stats.expensive.mean >= 5200 && stats.expensive.mean <= 6500, label);
  assert.ok(stats.random.mean >= 4300 && stats.random.mean <= 5300 && stats.random.A <= 0.005, label);
  assert.ok(stats.nothing.mean <= 4000, label);
  assert.ok(stats.perfect.stop <= 0.035, label);
  assert.ok(stats.nothing.stop >= 0.08 && stats.nothing.stop <= 0.15, label);
  // Simple rules stop out <= 6% (the design's true rate is ~5.2% over 12,000 seeds).
  assert.ok(stats.simple.stop <= 0.06, label);
});
