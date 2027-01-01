import { test } from 'node:test';
import assert from 'node:assert/strict';
import { termsIn } from '../src/ui/examTerms.js';
import { GLOSSARY } from '../src/ui/glossary.js';
import { buildQuiz } from '../src/game/finalExam.js';
import { play, tryAll, POLICIES } from './finalExamPlay.js';

test('termsIn: spot cases', () => {
  assert.deepEqual(termsIn('Take it and hedge: sell $5mm 10y (DV01-matched)'), ['dv01', 'dv01-neutral']);
  assert.deepEqual(termsIn('The Treasury hedge was too small'), []);
  assert.ok(termsIn('Re-hedge delta: buy 3 index units').includes('delta-hedging'));
  assert.deepEqual(termsIn('takes the worst case (rates up)'), ['stress-loss']);
  assert.ok(termsIn('DV01-flat is not curve-flat').includes('curve-flat'));
  assert.deepEqual(termsIn('bid/ask spread'), ['bid-ask']);
  // Squaring up is not flattening; only flattening the book links "flatten".
  assert.ok(!termsIn('Square up for the close').includes('flatten'));
  assert.ok(!termsIn('Square up for the close (re-hedge delta, DV01 to 75% of the limit)').includes('flatten'));
  assert.ok(termsIn('Flatten everything').includes('flatten'));
});

test('termsIn: each id once, in display order; non-strings and empty text give []', () => {
  for (const value of [null, undefined, 42, {}, ['DV01'], '']) assert.deepEqual(termsIn(value), []);
  const ids = termsIn('DV01 and DV01 again, delta, delta, vega, the calls, the calls');
  assert.equal(new Set(ids).size, ids.length);
  // Display order is the table's order, not the order in the text.
  assert.deepEqual(termsIn('vega then DV01'), termsIn('DV01 then vega'));
});

/**
 * A sentence about a non-option hedge: it mentions hedging next to Treasuries, CDX, the client trade or DV01, and
 * nothing about delta, index units or the calls.
 */
const NON_DELTA_HEDGE = /hedg/i;
const RATES_OR_CREDIT = /Treasur|\bCDX\b|client|Take it|DV01|\b10y\b|covers rates/i;
const OPTION_WORDS = /delta|index unit|\bcalls?\b|re-hedge/i;

/** Every engine-written exam text over a day: headlines, outcomes, choice labels, all reasons, the quiz. */
function examTexts(seed) {
  const { state, steps } = play(seed, POLICIES.random);
  const texts = [];
  for (const s of steps) {
    texts.push(s.view.headline, ...s.view.choices.map((c) => c.label));
    for (const o of s.view.outcomes ?? []) texts.push(o.name, o.rangeText);
    for (const r of tryAll(s.before, s.view)) texts.push(r.feedback.reason, r.move.outcomeLabel);
  }
  for (const q of buildQuiz(state)) texts.push(q.question, ...q.choices, q.explanation);
  return texts;
}

test('termsIn over the real exam text of 200 days: every id is in the glossary; non-option hedges never map to delta-hedging', () => {
  let texts = 0;
  let nonDeltaHedges = 0;
  const seen = new Set();
  for (let seed = 1; seed <= 200; seed += 1) {
    for (const text of examTexts(seed)) {
      texts += 1;
      const ids = termsIn(text);
      assert.equal(new Set(ids).size, ids.length, text);
      for (const id of ids) {
        assert.ok(id in GLOSSARY, `unknown id ${id} for: ${text}`);
        seen.add(id);
      }
      for (const sentence of text.split(/(?<=[.;:])\s+/)) {
        if (NON_DELTA_HEDGE.test(sentence) && RATES_OR_CREDIT.test(sentence) && !OPTION_WORDS.test(sentence)) {
          nonDeltaHedges += 1;
          assert.ok(!termsIn(sentence).includes('delta-hedging'), sentence);
        }
      }
    }
  }
  assert.ok(texts > 20000 && nonDeltaHedges > 100 && seen.size > 30, `${texts} texts, ${nonDeltaHedges} non-option hedges, ${seen.size} ids`);
});
