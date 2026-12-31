import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FINAL_EXAM, createExamDay, startExam, currentEvent, decide, markBook, buildQuiz, examResult,
} from '../src/game/finalExam.js';
import { bondPrice, dv01, modifiedDuration } from '../src/engine/bonds.js';
import { bsPrice, bsGreeks, skewVol } from '../src/engine/options.js';
import { auctionCouponRate } from '../src/sim/yields.js';
import { play, tryAll, holdPolicy, POLICIES, SCHEDULED } from './finalExamPlay.js';
import { assertClose } from './helpers.js';

// ---- independent pricing from the spec (docs/spec/final-exam.md sections 1–4), straight from the engine ----------
const TENORS = [2, 5, 10, 30];
const UNSCHEDULED = ['downgrade', 'equityShock', 'geopolitics', 'client'];

function bonds(day, market) {
  return {
    ust10: { couponRate: day.book.ust10.coupon, yieldRate: market.curve[10] / 1e4, years: 10 },
    ust5: { couponRate: auctionCouponRate(day.market.curve[5]), yieldRate: market.curve[5] / 1e4, years: 5 },
    corp: { couponRate: day.book.corporate.coupon, yieldRate: (market.curve[5] + market.spreadBp) / 1e4, years: 5 },
  };
}

function callTerms(day, market) {
  const strike = day.book.calls.strike;
  return {
    option: { type: 'call', strike, years: (30 - market.hour / 8) / 365 },
    market: {
      spot: market.spot, rate: market.curve[2] / 1e4, divYield: 0.015,
      vol: skewVol({ atmVol: market.atmVol, skew: 0.5, spot: market.spot, strike }),
    },
  };
}

/** Book value in dollars: bonds per $1mm face, CDX $450 per bp per $1mm vs the open, index and calls × $100. */
function valueOf(day, market, positions) {
  const b = bonds(day, market);
  const { option, market: m } = callTerms(day, market);
  return positions.ust10 * bondPrice(b.ust10) * 1e4 + positions.ust5 * bondPrice(b.ust5) * 1e4
    + positions.corp * bondPrice(b.corp) * 1e4 + positions.cdx * 450 * (market.cdxBp - day.market.cdxBp)
    + positions.index * market.spot * 100 + positions.calls * bsPrice(option, m) * 100;
}

function riskOf(day, market, positions) {
  const b = bonds(day, market);
  const d = { ust10: dv01(b.ust10) * 1e4, ust5: dv01(b.ust5) * 1e4, corp: dv01(b.corp) * 1e4 };
  const { option, market: m } = callTerms(day, market);
  const g = bsGreeks(option, m);
  return {
    d,
    greeks: g,
    dv01: positions.ust10 * d.ust10 + positions.ust5 * d.ust5 + positions.corp * d.corp,
    cs01: positions.corp * d.corp - positions.cdx * 450,
    delta: positions.index + positions.calls * g.delta,
    vega: positions.calls * g.vega * 100,
    theta: positions.calls * g.theta * 100,
    gamma: positions.calls * g.gamma,
  };
}

function applyMove(market, move) {
  const curve = {};
  for (const t of TENORS) curve[t] = market.curve[t] + move.yieldsBp[t];
  return {
    ...market, curve, spreadBp: market.spreadBp + move.spreadBp, cdxBp: market.cdxBp + move.cdxBp,
    spot: market.spot * (1 + move.indexPct / 100), atmVol: Math.max(0.08, market.atmVol + move.volPts / 100),
  };
}

// ---- the spec's move table (section 6), restated independently ---------------------------------------------------
const Y = (a, f2, f5, f30) => ({ 2: f2 * a, 5: f5 * a, 10: a, 30: f30 * a });
const F = (a2, f5, f10, f30) => ({ 2: a2, 5: f5 * a2, 10: f10 * a2, 30: f30 * a2 });
const SPEC_OUTCOMES = {
  cpi: {
    hot: [0.35, (u) => ({ y: Y(8 + 10 * u, 1.3, 1.15, 0.7), s: 2 * u, c: 1, i: -(0.8 + u), v: 1 + 1.5 * u })],
    inLine: [0.30, (u) => ({ y: Y(-3 + 6 * u, 1.3, 1.15, 0.7), s: 0, c: 0, i: -0.3 + 0.6 * u, v: -1 })],
    cool: [0.35, (u) => ({ y: Y(-(8 + 10 * u), 1.3, 1.15, 0.7), s: -2 * u, c: -1, i: 0.8 + u, v: -(1 + u) })],
  },
  payrolls: {
    strong: [0.35, (u) => ({ y: Y(6 + 9 * u, 1.2, 1.15, 0.75), s: -1, c: -1, i: -0.6 + u, v: -0.5 + 1.5 * u })],
    inLine: [0.30, (u) => ({ y: Y(-3 + 6 * u, 1.2, 1.15, 0.75), s: 0, c: 0, i: -0.3 + 0.6 * u, v: -1 })],
    weak: [0.35, (u) => ({ y: Y(-(6 + 9 * u), 1.2, 1.15, 0.75), s: 2 + 3 * u, c: 1 + 2 * u, i: -(0.5 + u), v: 1 + u })],
  },
  fomc: {
    hawkishHold: [0.40, (u) => ({ y: F(5 + 7 * u, 0.9, 0.6, 0.4), s: 2 * u, c: 1, i: -(0.5 + u), v: 0.5 + u })],
    dovishHold: [0.40, (u) => ({ y: F(-(5 + 7 * u), 0.9, 0.6, 0.4), s: -1, c: -1, i: 0.5 + u, v: -(1 + u) })],
    surpriseHike: [0.10, (u) => ({ y: F(15 + 10 * u, 0.75, 0.5, 0.3), s: 5, c: 3, i: -(1.5 + u), v: 2 + 2 * u })],
    surpriseCut: [0.10, (u) => ({ y: F(-(15 + 10 * u), 0.75, 0.5, 0.3), s: -2, c: -2, i: 1 + u, v: 2 + 2 * u })],
  },
  fedChair: {
    hawkish: [0.5, (u) => ({ y: F(0.5 * (5 + 7 * u), 0.9, 0.6, 0.4), s: 1, c: 0, i: -(0.25 + 0.5 * u), v: 0.5 })],
    dovish: [0.5, (u) => ({ y: F(-0.5 * (5 + 7 * u), 0.9, 0.6, 0.4), s: -1, c: 0, i: 0.25 + 0.5 * u, v: -0.5 })],
  },
};

/** True if a rounded move equals the spec formula at some u in [0, 1) (scan u finely; rounding tolerances apply). */
function matchesSomeU(formula, move) {
  for (let k = 0; k <= 1000; k += 1) {
    const m = formula(k / 1000);
    const ok = TENORS.every((t) => Math.abs(move.yieldsBp[t] - m.y[t]) <= 0.5 + 1e-9)
      && Math.abs(move.spreadBp - m.s) <= 0.5 + 1e-9 && Math.abs(move.cdxBp - m.c) <= 0.5 + 1e-9
      && Math.abs(move.indexPct - m.i) <= 0.005 + 1e-9 && Math.abs(move.volPts - m.v) <= 0.05 + 1e-9;
    if (ok) return true;
  }
  return false;
}

const SEEDS = Array.from({ length: 200 }, (_, i) => i * 7919 + 11);
const days = SEEDS.map((seed) => createExamDay(seed));
const holdPlays = SEEDS.map((seed) => play(seed, holdPolicy));
const randomPlays = SEEDS.map((seed) => play(seed, POLICIES.random));

// ---- tests ---------------------------------------------------------------------------------------------------------
test('FINAL_EXAM constants match the contract', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(FINAL_EXAM)),
    { events: 8, quizQuestions: 3, stopLoss: 350000, gradeCutoffs: { A: 8500, B: 7000, C: 5500, D: 4000 } });
  assert.ok(Object.isFrozen(FINAL_EXAM) && Object.isFrozen(FINAL_EXAM.gradeCutoffs));
});

test('deterministic per seed and choices; different seeds differ; integer seed required; foreign days rejected', () => {
  assert.deepEqual(createExamDay(5), createExamDay(5));
  assert.notDeepEqual(createExamDay(5), createExamDay(6));
  assert.throws(() => createExamDay(1.5), TypeError);
  assert.throws(() => startExam(structuredClone(createExamDay(5))), TypeError);
  const a = play(77, POLICIES.random);
  const b = play(77, POLICIES.random);
  assert.deepEqual(a.steps.map((s) => [s.choiceId, s.feedback, s.move]), b.steps.map((s) => [s.choiceId, s.feedback, s.move]));
  assert.deepEqual(examResult(a.state, [0, 1, 2]), examResult(b.state, [0, 1, 2]));
  assert.deepEqual(buildQuiz(a.state), buildQuiz(b.state));
});

test('section 1: opening market ranges, coupons, strike', () => {
  for (const day of days) {
    const { curve, spreadBp, cdxBp, spot, atmVol, rate, divYield, rating } = day.market;
    const slope = curve[10] - curve[2];
    assert.ok(Number.isInteger(curve[2]) && curve[2] >= 325 && curve[2] <= 475);
    assert.ok(slope >= -30 && slope <= 80);
    assert.equal(curve[5], curve[2] + Math.round(0.55 * slope));
    assert.ok(curve[30] - curve[10] >= 10 && curve[30] - curve[10] <= 40);
    assert.ok(spreadBp >= 120 && spreadBp <= 170 && Number.isInteger(spreadBp));
    assert.ok(cdxBp >= 50 && cdxBp <= 70 && Number.isInteger(cdxBp));
    assert.ok(Number.isInteger(spot) && spot >= 4800 && spot <= 5200);
    assert.ok(Number.isInteger(Math.round(atmVol * 100)) && atmVol >= 0.15 && atmVol <= 0.22);
    assertClose(Math.abs(atmVol * 100 - Math.round(atmVol * 100)), 0, 1e-9);
    assert.equal(rate, curve[2] / 10000);
    assert.equal(divYield, 0.015);
    assert.equal(rating, 'BBB');
    assert.equal(day.book.ust10.coupon, auctionCouponRate(curve[10]));
    assert.equal(day.book.corporate.coupon, auctionCouponRate(curve[5] + spreadBp));
    assert.equal(day.book.calls.strike, Math.ceil(spot / 25) * 25);
    assert.equal(day.book.calls.days, 30);
  }
  assert.ok(days.some((d) => d.template === 'fomc') && days.some((d) => d.template === 'payrolls'));
});

test('section 1: one calendar day of theta passes by 16:00 (years = (30 − hour/8)/365)', () => {
  const { day, state } = holdPlays[0];
  assert.equal(state.market.hour, 8);
  const { option } = callTerms(day, state.market);
  assertClose(option.years * 365, 29, 1e-12);
});

test('section 2: opening book and its risk', () => {
  let overDv01 = 0;
  for (const day of days) {
    const { book } = day;
    assert.ok([6, 8, 10, 12, 14].includes(book.ust10.face));
    assert.equal(book.corporate.face, 5);
    assert.equal(book.corporate.name, 'Northwind');
    assert.ok([15, 20, 24].includes(book.calls.contracts));
    const open = { ...day.market, hour: 0 };
    const positions = { ust10: book.ust10.face, ust5: 0, corp: 5, cdx: 0, index: 0, calls: -book.calls.contracts };
    const risk = riskOf(day, open, positions);
    assert.equal(book.indexUnits, Math.round(book.calls.contracts * risk.greeks.delta));
    assert.ok(risk.d.ust10 > 740 && risk.d.ust10 < 900, `10y DV01 per $1mm ${risk.d.ust10}`);
    assert.ok(5 * risk.d.corp > 2000 && 5 * risk.d.corp < 2300, `corporate DV01 ${5 * risk.d.corp}`);
    assert.ok(-risk.vega > 8000 && -risk.vega < 15000, `vega ${risk.vega}`);
    // Spec: theta ≈ $3.7k/day for 20 calls (it scales with vol: ~$2.9k at 15% to ~$4.8k at 22%).
    if (book.calls.contracts === 20) assert.ok(risk.theta > 2800 && risk.theta < 5000, `theta ${risk.theta}`);
    const over = Math.abs(risk.dv01) > 12000;
    if (over) overDv01 += 1;
    assert.equal(/overnight client trade/.test(day.morningNote), over);
    if (book.ust10.face === 14) assert.ok(over, '$14mm days open over the DV01 limit');
    if (book.ust10.face <= 10) assert.ok(!over);
  }
  // Spec: ~20% of days. $14mm days (20%) always are; some $12mm days (DV01 ≈ $11.9k–12.2k) are too.
  assert.ok(overDv01 / days.length > 0.15 && overDv01 / days.length < 0.35, `share over DV01 ${overDv01 / days.length}`);
});

test('section 3: limits', () => {
  assert.deepEqual({ ...days[0].limits },
    { dv01: 12000, cs01: 3000, delta: 5, vega: 15000, loss: 350000, singleNameIG: 5, singleNameHY: 2 });
});

test('section 5: timeline, templates, slots, quiet hour and draws', () => {
  const quietSlots = { 3: 0, 4: 0 };
  for (const { day, steps } of holdPlays) {
    const kinds = steps.map((s) => s.view.kind);
    assert.deepEqual(steps.map((s) => s.view.time), ['08:30', '09:45', '10:30', '11:30', '12:30', '14:00', '14:45', '15:30']);
    assert.equal(kinds[0], day.template === 'fomc' ? 'cpi' : 'payrolls');
    assert.equal(kinds[5], day.template === 'fomc' ? 'fomc' : 'fedChair');
    assert.equal(kinds[7], 'lateDay');
    const middle = kinds.slice(1, 5);
    const quietAt = middle.indexOf('quiet') + 1;
    assert.ok(quietAt === 3 || quietAt === 4, 'quiet hour at slot 4 or 5');
    quietSlots[quietAt] += 1;
    assert.deepEqual([...middle.filter((k) => k !== 'quiet'), kinds[6]].sort(), [...UNSCHEDULED].sort());
    for (const s of steps) assert.equal(s.view.phase, SCHEDULED.has(s.view.kind) ? 'pre' : 'post');
  }
  assert.ok(quietSlots[3] > 60 && quietSlots[4] > 60, JSON.stringify(quietSlots));
});

test('section 5: the market path never depends on the player\'s choices', () => {
  for (let i = 0; i < 60; i += 1) {
    const a = holdPlays[i];
    const b = randomPlays[i];
    assert.deepEqual(a.steps.map((s) => s.move), b.steps.map((s) => s.move));
    assert.deepEqual(a.state.market, b.state.market);
  }
});

test('section 5: moves are rounded as displayed (whole bp, index 0.01%, vol 0.1 point)', () => {
  for (const { steps } of randomPlays) {
    for (const { move } of steps) {
      for (const t of TENORS) assert.ok(Number.isInteger(move.yieldsBp[t]));
      assert.ok(Number.isInteger(move.spreadBp) && Number.isInteger(move.cdxBp));
      assertClose(move.indexPct * 100, Math.round(move.indexPct * 100), 1e-6);
      assertClose(move.volPts * 10, Math.round(move.volPts * 10), 1e-6);
    }
  }
});

test('section 6: scheduled moves follow the table; outcome frequencies match the probabilities', () => {
  const counts = {};
  const seeds = Array.from({ length: 1500 }, (_, i) => i + 5000);
  for (const seed of seeds) {
    const { steps } = play(seed, holdPolicy);
    for (const s of steps.filter((step) => SCHEDULED.has(step.view.kind))) {
      const [, formula] = SPEC_OUTCOMES[s.view.kind][s.move.outcome];
      assert.ok(matchesSomeU(formula, s.move), `${s.view.kind} ${s.move.outcome} ${JSON.stringify(s.move)}`);
      const key = `${s.view.kind}.${s.move.outcome}`;
      counts[key] = (counts[key] ?? 0) + 1;
    }
  }
  const totals = { cpi: 0, payrolls: 0, fomc: 0, fedChair: 0 };
  for (const key of Object.keys(counts)) totals[key.split('.')[0]] += counts[key];
  for (const [kind, outcomes] of Object.entries(SPEC_OUTCOMES)) {
    for (const [name, [prob]] of Object.entries(outcomes)) {
      const share = (counts[`${kind}.${name}`] ?? 0) / totals[kind];
      // ~750 draws per kind: s.e. of a share <= 0.018; tolerance 0.06.
      assert.ok(Math.abs(share - prob) < 0.06, `${kind} ${name} ${share} vs ${prob}`);
    }
  }
});

test('section 6: pre-event views list outcomes with ranges and the book\'s P&L at u = 1, never the realised move', () => {
  for (const { day, steps } of holdPlays.slice(0, 80)) {
    for (const s of steps.filter((step) => step.view.phase === 'pre')) {
      const spec = SPEC_OUTCOMES[s.view.kind];
      assert.equal(s.view.outcomes.length, Object.keys(spec).length);
      assertClose(s.view.outcomes.reduce((a, o) => a + o.prob, 0), 1, 1e-12);
      Object.values(spec).forEach(([prob, formula], i) => {
        const o = s.view.outcomes[i];
        assert.equal(o.prob, prob);
        assert.equal(typeof o.rangeText, 'string');
        const m = formula(1);
        const move = {
          yieldsBp: Object.fromEntries(TENORS.map((t) => [t, Math.round(m.y[t])])), spreadBp: Math.round(m.s),
          cdxBp: Math.round(m.c), indexPct: Math.round(m.i * 100) / 100, volPts: Math.round(m.v * 10) / 10,
        };
        const base = valueOf(day, s.before.market, s.before.positions);
        assertClose(o.pnlAtExtreme, valueOf(day, applyMove(s.before.market, move), s.before.positions) - base, 1e-6);
      });
      assert.doesNotMatch(JSON.stringify(s.view), /"u"|"d"|"x"|yieldsBp/);
    }
  }
});

test('section 6: unscheduled moves follow the spec', () => {
  const seen = {};
  const seeds = Array.from({ length: 800 }, (_, i) => i + 20000);
  const near = (a, b, tol) => Math.abs(a - b) <= tol + 1e-9;
  const within = (v, lo, hi, tol) => v >= Math.min(lo, hi) - tol - 1e-9 && v <= Math.max(lo, hi) + tol + 1e-9;
  for (const seed of seeds) {
    const { steps } = play(seed, holdPolicy);
    for (const { view, move } of steps) {
      if (SCHEDULED.has(view.kind) || view.kind === 'lateDay') continue;
      seen[move.outcome] = (seen[move.outcome] ?? 0) + 1;
      const y = move.yieldsBp;
      switch (move.outcome) {
        case 'fallenAngel':
        case 'oneNotch':
          if (move.outcome === 'fallenAngel') assert.ok(within(move.spreadBp, 45, 80, 0.5));
          else assert.ok(within(move.spreadBp, 15, 30, 0.5));
          assert.equal(move.cdxBp, 1);
          assert.ok(TENORS.every((t) => y[t] === y[10] && within(y[t], -1, 0, 0.5)));
          assert.ok(within(move.indexPct, -0.2, 0, 0.005));
          assert.equal(move.volPts, 0);
          break;
        case 'sellOff':
          assert.ok(within(move.indexPct, -2, -4, 0.005));
          assert.ok(within(move.volPts, 1.8 * Math.abs(move.indexPct) - 1, 1.8 * Math.abs(move.indexPct) + 1, 0.06));
          assert.ok(within(y[10], -3, -8, 0.5) && near(y[2], 1.2 * y[10], 1.1) && near(y[5], 1.1 * y[10], 1.1) && near(y[30], 0.8 * y[10], 0.9));
          assert.ok(within(move.spreadBp, 8, 20, 0.5) && within(move.cdxBp, 5, 12, 0.5));
          break;
        case 'squeeze':
          assert.ok(within(move.indexPct, 1.5, 2.5, 0.005) && within(move.volPts, -1, -2, 0.05));
          assert.ok(TENORS.every((t) => y[t] === y[10]) && within(y[10], 2, 5, 0.5));
          assert.ok(within(move.spreadBp, -3, -7, 0.5) && within(move.cdxBp, -2, -4, 0.5));
          break;
        case 'flightToQuality':
          assert.ok(within(y[10], -8, -15, 0.5) && near(y[2], 0.9 * y[10], 1) && y[5] === y[10] && near(y[30], 0.85 * y[10], 1));
          assert.ok(within(move.spreadBp, 3, 10, 0.5) && within(move.cdxBp, 2, 6, 0.5));
          assert.ok(within(move.indexPct, -0.5, -1.5, 0.005) && within(move.volPts, 1, 3, 0.05));
          break;
        case 'deEscalation':
          assert.ok(within(y[10], 5, 10, 0.5) && near(y[2], 0.9 * y[10], 1) && y[5] === y[10]);
          assert.ok(within(move.spreadBp, -3, -7, 0.5) && within(move.cdxBp, -2, -4, 0.5));
          assert.ok(within(move.indexPct, 0.5, 1.5, 0.005) && within(move.volPts, -1, -2, 0.05));
          break;
        case 'quiet':
          assert.ok(TENORS.every((t) => y[t] === y[10]) && within(y[10], -2, 2, 0));
          assert.ok(within(move.indexPct, -0.3, 0.3, 0.005) && within(move.volPts, 0, -0.5, 0.05));
          assert.equal(move.spreadBp, 0);
          break;
        case 'clientSells':
        case 'clientBuys':
          assert.ok(TENORS.every((t) => y[t] === 0) && move.indexPct === 0 && move.volPts === 0 && move.cdxBp === 0);
          break;
        default:
          assert.fail(`unexpected outcome ${move.outcome}`);
      }
    }
  }
  const share = (a, b) => seen[a] / (seen[a] + seen[b]);
  assert.ok(Math.abs(share('fallenAngel', 'oneNotch') - 0.5) < 0.07, 'fallen angel 50%');
  assert.ok(Math.abs(share('sellOff', 'squeeze') - 0.7) < 0.07, 'sell-off 70%');
  assert.ok(Math.abs(share('flightToQuality', 'deEscalation') - 0.65) < 0.07, 'flight to quality 65%');
  assert.ok(Math.abs(share('clientSells', 'clientBuys') - 0.5) < 0.07, 'client sells 50%');
});

test('section 6: late-day move = −f × the day\'s cumulative move, f = ±(0.3 to 0.6); issuer spread moves with CDX', () => {
  let small = 0;
  let large = 0;
  for (const seed of Array.from({ length: 600 }, (_, i) => i + 40000)) {
    const { day, steps } = play(seed, holdPolicy);
    let spotFactor = 1;
    const cum = { y10: 0, vol: 0, cdx: 0 };
    let atm = day.market.atmVol;
    for (const s of steps.slice(0, 7)) {
      spotFactor *= 1 + s.move.indexPct / 100;
      cum.y10 += s.move.yieldsBp[10];
      cum.cdx += s.move.cdxBp;
      const next = Math.max(0.08, atm + s.move.volPts / 100);
      cum.vol += (next - atm) * 100;
      atm = next;
    }
    const cumIndex = (spotFactor - 1) * 100;
    const move = steps[7].move;
    assert.ok(move.outcome === 'reversal' || move.outcome === 'acceleration');
    assert.ok(TENORS.every((t) => move.yieldsBp[t] === move.yieldsBp[10]), 'parallel');
    assert.equal(move.spreadBp, move.cdxBp, 'issuer spread moves with CDX');
    const sign = move.outcome === 'reversal' ? 1 : -1;
    if (Math.abs(cumIndex) < 1) {
      small += 1;
      assert.ok(Math.abs(move.indexPct) >= 0.5 - 0.005 && Math.abs(move.indexPct) <= 1 + 0.005);
      continue;
    }
    large += 1;
    const f = -move.indexPct / cumIndex;
    assert.ok(sign * f >= 0.3 - 0.01 && sign * f <= 0.6 + 0.01, `f ${f} (${move.outcome})`);
    const tol = (c) => 0.5 + 0.01 * Math.abs(c) + 1e-9;
    assert.ok(Math.abs(move.yieldsBp[10] + f * cum.y10) <= tol(cum.y10), `10y ${move.yieldsBp[10]} vs ${-f * cum.y10}`);
    assert.ok(Math.abs(move.cdxBp + f * cum.cdx) <= tol(cum.cdx), `cdx ${move.cdxBp} vs ${-f * cum.cdx}`);
    assert.ok(Math.abs(move.volPts + f * cum.vol) <= 0.05 + 0.01 * Math.abs(cum.vol) + 1e-9, `vol ${move.volPts} vs ${-f * cum.vol}`);
  }
  assert.ok(small > 30 && large > 30, `${small} ${large}`);
});

test('section 7: choice sizes from the state at decision time; section 4: costs per trade', () => {
  const tenYearCost = 1e4 / 128;   // $78.125 per $1mm
  for (const p of holdPlays.slice(0, 60)) {
    for (const s of p.steps) {
      const { before, view } = s;
      if (before.stoppedOut) continue;
      const day = p.day;
      const risk = riskOf(day, before.market, before.positions);
      const all = tryAll(before, view);
      // Positions right after the trade (later moves don't change positions unless they stop the desk out).
      if (all.some((r) => r.state.stoppedOut)) continue;
      const results = Object.fromEntries(all.map((r) => [r.id, r]));
      const pos = (id) => results[id].state.positions;
      const change = (id, leg) => pos(id)[leg] - before.positions[leg];
      if (SCHEDULED.has(view.kind)) {
        const cut = risk.dv01 === 0 ? 0 : -Math.sign(risk.dv01) * Math.max(1, Math.abs(Math.round(risk.dv01 / 2 / risk.d.ust10)));
        assert.equal(change('cutHalf', 'ust10'), cut);
        assertClose(results.cutHalf.feedback.cost, Math.abs(cut) * tenYearCost, 1e-9);
        assert.equal(change('goFlat', 'ust10'), 0 - Math.round(risk.dv01 / risk.d.ust10));
        if (view.kind === 'fomc' || view.kind === 'fedChair') {
          assert.equal(pos('buyAllCalls').calls, 0);
          assert.ok(Math.abs(riskOf(day, before.market, pos('buyAllCalls')).delta) <= 0.5);
        } else {
          assert.equal(pos('sellCorp').corp, 0);
        }
      }
      if (view.kind === 'downgrade') {
        const rating = s.before.lastMove.rating;
        const after = { ...before.market, rating };
        const hs = { 'BB+': 10, 'BBB-': 5 }[rating];
        const corpCost = before.positions.corp * 1e6 * hs * 1e-4 * modifiedDuration(bonds(day, after).corp);
        assertClose(results.sellAll.feedback.cost, corpCost, 1e-6);
        if (rating === 'BB+') assert.equal(pos('sellToLimit').corp, Math.min(2, before.positions.corp));
        else assert.equal(pos('sellHalf').corp, before.positions.corp / 2);
        const cdx = Math.round(Math.max(0, risk.cs01) / 450);
        assert.equal(change('buyCdx', 'cdx'), cdx);
        assertClose(results.buyCdx.feedback.cost, cdx * 112.5, 1e-9);
        assert.match(results.buyCdx.feedback.reason, /hedges market-wide spreads, not Northwind's own risk/);
      }
      if (view.kind === 'equityShock') {
        const contracts = -before.positions.calls;
        assert.equal(change('buyHalfCalls', 'calls'), Math.round(contracts / 2));
        assert.equal(pos('buyAllCalls').calls, 0);
        const units = Math.round(risk.delta);
        assert.equal(change('rehedge', 'index'), 0 - units);
        assertClose(results.rehedge.feedback.cost, Math.abs(units) * 50, 1e-9);
        const stressed = (before.market.atmVol - day.market.atmVol) * 100 >= 3 - 1e-9;
        const callCost = contracts * risk.greeks.vega * (stressed ? 0.5 : 0.25) * 100;
        const unitsAfter = Math.abs(Math.round(riskOf(day, before.market, { ...before.positions, calls: 0 }).delta));
        assertClose(results.buyAllCalls.feedback.cost, callCost + unitsAfter * 50, 1e-6);
      }
      if (view.kind === 'quiet') {
        assert.equal(change('sellMoreCalls', 'calls'), -10);
        assert.ok(Math.abs(riskOf(day, before.market, pos('sellMoreCalls')).delta) <= 0.5);
        assert.ok(Object.values(pos('flattenAll')).every((v) => v === 0));
      }
      if (view.kind === 'client') {
        const sells = s.before.lastMove.outcome === 'clientSells';
        assert.equal(change('takeHold', 'ust5'), sells ? 10 : -10);
        assertClose(results.takeHold.feedback.cost, -3125, 1e-9, 'client edge 1/32 on $10mm, no bid/ask');
        const hedge = Math.round((10 * risk.d.ust5) / risk.d.ust10);
        assert.equal(change('takeHedge', 'ust10'), sells ? -hedge : hedge);
        assertClose(results.takeHedge.feedback.cost, -3125 + hedge * tenYearCost, 1e-9);
        assert.equal(change('decline', 'ust5'), 0);
      }
      if (view.kind === 'geopolitics') {
        assert.equal(change('addTenYear', 'ust10'), 5);
        assert.equal(pos('sellCorp').corp, 0);
      }
      if (view.kind === 'lateDay') {
        const squared = riskOf(day, before.market, pos('squareUp'));
        assert.ok(Math.abs(squared.delta) <= 0.5);
        assert.ok(Math.abs(squared.dv01) <= Math.max(9000 + squared.d.ust10 / 2, Math.abs(risk.dv01) <= 9000 ? 9000 : 0) + 1e-6);
        assert.equal(change('addTenYear', 'ust10'), 5);
      }
    }
  }
});

test('section 7: a choice that trades nothing grades as hold', () => {
  // Sell the corporate at the data release; at the downgrade the sell choices then trade nothing.
  let checked = 0;
  for (const seed of SEEDS.slice(0, 40)) {
    const { steps } = play(seed, (state, view) => (view.index === 0 ? view.choices[3].id : view.choices[0].id));
    const s = steps.find((step) => step.view.kind === 'downgrade');
    if (s.before.stoppedOut) continue;
    const results = tryAll(s.before, s.view);
    const hold = results.find((r) => r.id === 'hold');
    for (const r of results.filter((x) => ['sellToLimit', 'sellHalf', 'sellAll'].includes(x.id))) {
      assert.equal(r.feedback.quality, hold.feedback.quality);
      assert.equal(r.feedback.cost, 0);
      assert.match(r.feedback.reason, /counts as holding/);
      checked += 1;
    }
  }
  assert.ok(checked > 40);
});

test('section 8: grading = utility formula from the feedback numbers; best ties, ok, poor', () => {
  let ties = 0;
  let oks = 0;
  for (const p of randomPlays.slice(0, 80)) {
    for (const s of p.steps) {
      if (s.before.stoppedOut) continue;
      const results = tryAll(s.before, s.view);
      const book = markBook(s.before);
      const U = results.map(({ feedback: f }) => {
        assertClose(f.stressBefore, book.stressLoss, 1e-6);
        assertClose(f.headroom, Math.max(0, 350000 + book.pnl), 1e-6);
        const S = f.stressAfter;
        const H = f.headroom;
        return -f.cost - 0.10 * Math.max(0, S - 0.5 * H) - 0.50 * Math.max(0, S - H)
          - 0.05 * Math.max(0, S - f.stressBefore) - 50000 * f.breachesAfter.length;
      });
      const best = Math.max(...U);
      const minBreaches = Math.min(...results.map((r) => r.feedback.breachesAfter.length));
      const tol = Math.max(2500, 0.2 * Math.abs(best));
      results.forEach((r, i) => {
        const expected = U[i] >= best - 1e-6 ? 'best'
          : r.feedback.breachesAfter.length === minBreaches && U[i] >= best - tol ? 'ok' : 'poor';
        assert.equal(r.feedback.quality, expected, `${s.view.kind} ${r.id}`);
        // breachesAfter: the limits breached after the trade, checked independently
        const risk = riskOf(p.day, s.before.market, r.state.positions);
        const rating = s.before.market.rating;
        const independent = [
          Math.abs(risk.dv01) > 12000 && 'dv01', Math.abs(risk.cs01) > 3000 && 'cs01', Math.abs(risk.delta) > 5 && 'delta',
          Math.abs(risk.vega) > 15000 && 'vega', r.state.positions.corp > (rating === 'BB+' ? 2 : 5) + 1e-9 && 'singleName',
        ].filter(Boolean);
        if (!r.state.stoppedOut) assert.deepEqual(r.feedback.breachesAfter, independent);
        if (r.feedback.quality === 'ok') oks += 1;
        assert.equal(typeof r.feedback.reason, 'string');
        if (r.feedback.quality !== 'best') {
          // The reason leads with the largest part of the utility gap to the best choice.
          const bi = results.findIndex((x) => x.feedback.quality === 'best');
          const penalty = (f) => -U[results.findIndex((x) => x.feedback === f)] - f.cost - 50000 * f.breachesAfter.length;
          const bf = results[bi].feedback;
          const gaps = {
            breach: 50000 * (r.feedback.breachesAfter.length - bf.breachesAfter.length),
            cost: r.feedback.cost - bf.cost,
            stress: penalty(r.feedback) - penalty(bf),
          };
          const dominant = ['breach', 'cost', 'stress'].reduce((x, y) => (gaps[y] > gaps[x] ? y : x));
          const costPattern = r.id === 'decline' ? /^(OK|Poor): it forgoes \$3,125 of client edge/ : /worse than the best choice/;
          const pattern = { breach: /leaves the book over its/, cost: costPattern, stress: /worst case/ }[dominant];
          assert.match(r.feedback.reason, pattern, `${dominant} ${JSON.stringify(gaps)}`);
        }
      });
      if (results.filter((r) => r.feedback.quality === 'best').length > 1) ties += 1;
    }
  }
  assert.ok(ties > 10 && oks > 50, `ties ${ties} oks ${oks}`);
});

test('section 8: stress is the worst full repricing over the scenario set, no time passing', () => {
  const generic = [
    { yieldsBp: { 2: 12, 5: 12, 10: 12, 30: 10 }, spreadBp: 5, cdxBp: 2, indexPct: -1, volPts: 1 },
    { yieldsBp: { 2: -12, 5: -12, 10: -12, 30: -10 }, spreadBp: 0, cdxBp: 0, indexPct: 1, volPts: -1 },
    { yieldsBp: { 2: 0, 5: 0, 10: 0, 30: 0 }, spreadBp: 25, cdxBp: 8, indexPct: -3, volPts: 5 },
    { yieldsBp: { 2: 8, 5: 8, 10: 8, 30: 8 }, spreadBp: -10, cdxBp: -5, indexPct: 2.5, volPts: -2 },
  ];
  for (const p of holdPlays.slice(0, 40)) {
    for (const s of p.steps.filter((step) => !SCHEDULED.has(step.view.kind) && !step.before.stoppedOut)) {
      const base = valueOf(p.day, s.before.market, s.before.positions);
      const worst = Math.min(0, ...generic.map((m) => valueOf(p.day, applyMove(s.before.market, m), s.before.positions) - base));
      assertClose(markBook(s.before).stressLoss, -worst, 1e-6);
    }
    for (const s of p.steps.filter((step) => SCHEDULED.has(step.view.kind) && !step.before.stoppedOut)) {
      const worst = Math.min(0, ...s.view.outcomes.map((o) => o.pnlAtExtreme));
      assertClose(markBook(s.before).stressLoss, -worst, 1e-6);
    }
  }
});

test('markBook: P&L and risk match an independent repricing; a held book has P&L = value change', () => {
  for (const { day, state, steps } of holdPlays.slice(0, 60)) {
    if (state.stoppedOut) continue;
    const open = { ...day.market, hour: 0 };
    const positions = { ust10: day.book.ust10.face, ust5: 0, corp: 5, cdx: 0, index: day.book.indexUnits, calls: -day.book.calls.contracts };
    assert.deepEqual({ ...state.positions }, positions, 'hold and decline trade nothing');
    const book = markBook(state);
    assertClose(book.pnl, valueOf(day, state.market, positions) - valueOf(day, open, positions), 1e-6);
    const risk = riskOf(day, state.market, positions);
    for (const key of ['dv01', 'cs01', 'delta', 'vega', 'theta', 'gamma']) assertClose(book[key], risk[key], 1e-6, key);
    assert.equal(book.singleName, 5);
    assertClose(book.headroom, Math.max(0, 350000 + book.pnl), 1e-9);
    assert.equal(steps.length, 8);
  }
});

test('section 3: stop-loss flattens the book at bid/ask; later decisions score 0; R = 0', () => {
  let stops = 0;
  for (const { state, steps } of holdPlays) {
    if (!state.stoppedOut) continue;
    stops += 1;
    const first = steps.findIndex((s) => s.state.stoppedOut);
    assert.ok(Object.values(state.positions).every((v) => v === 0), 'flat');
    assert.ok(markBook(steps[first].before).pnl >= -350000, 'not stopped before the loss limit');
    const pnlAtStop = markBook(steps[first].state).pnl;
    assert.ok(pnlAtStop < -350000, 'stopped below −$350k (after closing costs)');
    for (const s of steps.slice(first + 1)) {
      assert.deepEqual(s.view.choices.map((c) => c.id), ['hold']);
      assert.equal(s.feedback.quality, 'poor');
      assert.match(s.feedback.reason, /^Not scored: stopped out\. /);
      assertClose(markBook(s.state).pnl, pnlAtStop, 1e-6, 'a flat book makes nothing');
    }
    assert.ok(state.decisions.slice(first + 1).every((d) => d.points === 0));
    assert.equal(examResult(state, [null, null, null]).components.R, 0);
  }
  assert.ok(stops >= 10, `stops ${stops}`);
});

test('section 9: score formula and grades', () => {
  const grade = (score) => (score >= 8500 ? 'A' : score >= 7000 ? 'B' : score >= 5500 ? 'C' : score >= 4000 ? 'D' : 'F');
  for (const { state } of randomPlays) {
    const quiz = buildQuiz(state);
    for (const answers of [quiz.map((q) => q.answer), [null, null, null], [quiz[0].answer, (quiz[1].answer + 1) % 4, null]]) {
      const r = examResult(state, answers);
      const correct = answers.filter((a, i) => a === quiz[i].answer).length;
      const points = state.decisions.reduce((a, d) => a + ({ best: 2, ok: 1, poor: 0 })[d.quality], 0);
      const breached = state.decisions.filter((d) => d.breached).length;
      assert.equal(r.decisionPoints, points);
      assert.equal(r.breachedDecisions, breached);
      const D = points / 16;
      const R = state.stoppedOut ? 0 : Math.max(0, 1 - breached / 4);
      const P = Math.min(1, Math.max(0, 0.5 + markBook(state).pnl / 700000));
      const Q = correct / 3;
      assert.deepEqual(r.components, { D, R, P, Q });
      assert.equal(r.score, Math.round(9999 * (0.45 * D + 0.20 * R + 0.15 * P + 0.20 * Q)));
      assert.equal(r.grade, grade(r.score));
      assert.equal(r.pnl, markBook(state).pnl);
    }
  }
  const { state } = randomPlays[0];
  for (const bad of [[0, 1], [0, 1, 4], [0, 1, 'a'], null, [0.5, 1, 2]]) assert.throws(() => examResult(state, bad), RangeError);
  assert.throws(() => examResult(startExam(days[0]), [0, 0, 0]), RangeError);
  assert.equal(grade(8500), 'A');
  assert.equal(grade(8499), 'B');
});

const TENOR_NAMES = ['2y', '5y', '10y', '30y'];
const EVENT_TEXT = {
  'the CPI release': 'cpi', payrolls: 'payrolls', 'the FOMC decision': 'fomc', "the Fed Chair's remarks": 'fedChair',
  'the Northwind downgrade': 'downgrade', 'the equity shock': 'equityShock', 'the geopolitical news': 'geopolitics',
  'the quiet hour': 'quiet', 'the client trade': 'client', 'the late-day move': 'lateDay',
};

/** Checks a tenor question against the moves the player saw. */
function checkTenor(q, steps, day) {
  const most = q.question.match(/moved (most|least) (?:on (.+)\?|over the whole day\?)/);
  assert.ok(most, q.question);
  let move;
  if (most[2]) move = steps.find((s) => s.view.kind === EVENT_TEXT[most[2]]).move.yieldsBp;
  else move = Object.fromEntries(TENORS.map((t) => [t, steps.at(-1).state.market.curve[t] - day.market.curve[t]]));
  const sizes = TENORS.map((t) => Math.abs(move[t]));
  const target = most[1] === 'most' ? Math.max(...sizes) : Math.min(...sizes);
  assert.equal(sizes.filter((x) => x === target).length, 1, 'a single answer');
  assert.deepEqual(q.choices, TENOR_NAMES);
  assert.equal(sizes[q.answer], target);
}

test('section 10: quiz families, distractors and validity', () => {
  const families = { dv01: 0, vega: 0, breakEven: 0, greek: 0, tenorB: 0, downgrade: 0, tenorC: 0, vol: 0, cdx: 0 };
  const seeds = Array.from({ length: 400 }, (_, i) => i + 60000);
  for (const seed of seeds) {
    const plays = [play(seed, POLICIES.random), play(seed, (state, view) => (view.kind === 'downgrade' && !state.stoppedOut ? 'buyCdx' : view.choices[0].id))];
    for (const { day, state, steps } of plays) {
      const quiz = buildQuiz(state);
      assert.equal(quiz.length, 3);
      for (const q of quiz) {
        assert.equal(q.choices.length, 4);
        assert.equal(new Set(q.choices).size, 4);
        assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4);
      }
      // A: risk numbers, ×0.5 ×1.5 ×2 distractors, rounded, distinct, ascending.
      const [a, b, c] = quiz;
      const numbers = a.choices.map((x) => Number(x.replace(/[$, a-z]/g, '')));
      assert.deepEqual([...numbers].sort((p, q) => p - q), numbers, 'ascending');
      const step = /points/.test(a.choices[0]) ? 5 : 100;
      let exact;
      // Positions right after the decision are those of the next state, unless that decide call stopped the desk out.
      const after = (s) => (s.state.stoppedOut && !s.before.stoppedOut ? null : s.state.positions);
      if (/DV01/.test(a.question)) {
        families.dv01 += 1;
        if (after(steps[0])) {
          const signedDv01 = riskOf(day, steps[0].before.market, after(steps[0])).dv01;
          assert.ok(Math.abs(signedDv01) >= 1000, 'asked only when |DV01| >= $1,000');
          const side = signedDv01 < 0 ? 'short' : 'long';
          assert.match(a.question, new RegExp(`DV01 were you ${side}`));
          assert.match(a.explanation, new RegExp(`you were ${side}`));
          exact = Math.abs(signedDv01);
        }
      } else if (/vega/.test(a.question)) {
        families.vega += 1;
        const shock = steps.find((s) => s.view.kind === 'equityShock');
        if (after(shock)) exact = Math.abs(riskOf(day, shock.before.market, after(shock)).vega);
      } else {
        families.breakEven += 1;
        const g = riskOf(day, { ...day.market, hour: 0 }, { ust10: 0, ust5: 0, corp: 0, cdx: 0, index: 0, calls: -1 }).greeks;
        exact = Math.sqrt((2 * Math.abs(g.theta)) / Math.abs(g.gamma));
      }
      if (exact !== undefined) {
        const expected = [1, 0.5, 1.5, 2].map((m) => Math.round((exact * m) / step) * step);
        assert.deepEqual(numbers, [...expected].sort((p, q) => p - q));
        assert.equal(numbers[a.answer], expected[0]);
      }
      // B: which Greek, else a tenor question.
      if (/Which Greek/.test(b.question)) {
        families.greek += 1;
        assert.deepEqual(b.choices, ['Delta', 'Gamma', 'Theta', 'Vega']);
        assert.match(b.question, /^Before bid\/ask, /);
        // The explanation's parts (four Greeks + other) add up to the total it states (each rounded to $100).
        const amounts = [...b.explanation.matchAll(/(?:delta|gamma|theta|vega|\)) (−?)\$([\d,]+)/g)]
          .map((m) => (m[1] ? -1 : 1) * Number(m[2].replace(/,/g, '')));
        const total = b.explanation.match(/together (−?)\$([\d,]+)/);
        assert.equal(amounts.length, 5, b.explanation);
        assertClose(amounts.reduce((x, y) => x + y, 0), (total[1] ? -1 : 1) * Number(total[2].replace(/,/g, '')), 250);
        const greeks = examResult(state, [null, null, null]).optionPnlByGreek;
        assert.equal(amounts[4], Math.round(greeks.other / 100) * 100 + 0);
      } else {
        families.tenorB += 1;
        checkTenor(b, steps, day);
      }
      // C: why questions, only when valid.
      if (/Northwind bonds fell/.test(c.question)) {
        assert.equal(c.choices[c.answer], "Northwind's own credit spread jumped: the loss was issuer risk, not rates");
        if (/^Your/.test(c.question)) {
          families.downgrade += 1;
          const s = steps.find((x) => x.view.kind === 'downgrade');
          // Held when the downgrade hit (positions are flat only if that move itself stopped the desk out).
          assert.ok(s.before.positions.corp > 0 || s.before.stoppedOut, 'held at the downgrade');
        }
      } else if (/moved (most|least)/.test(c.question)) {
        families.tenorC += 1;
        checkTenor(c, steps, day);
        const kind = EVENT_TEXT[c.question.match(/on (.+)\?/)[1]];
        const outcome = steps.find((s) => s.view.kind === kind).move.outcome;
        assert.ok((kind === 'cpi' && outcome === 'hot') || ['hawkishHold', 'surpriseHike', 'hawkish'].includes(outcome), `${kind} ${outcome}`);
        assert.notEqual(b.question, c.question);
      } else if (/vol fall/.test(c.question)) {
        families.vol += 1;
        const kind = EVENT_TEXT[c.question.match(/after (.+)\?/)[1]];
        const outcome = steps.find((s) => s.view.kind === kind).move.outcome;
        assert.ok(outcome === 'inLine' || outcome === 'dovishHold');
        assert.match(c.choices[c.answer], /event premium came out/);
      } else {
        families.cdx += 1;
        assert.match(c.question, /CDX/);
        assert.equal(c.question, 'You bought CDX IG protection after the Northwind downgrade. What does it protect you against?');
        assert.equal(c.choices[c.answer], "Market-wide credit spread moves, not Northwind's own news");
        assert.deepEqual([...c.choices].sort(), ['A further Northwind downgrade', "Market-wide credit spread moves, not Northwind's own news",
          'Only a default of the whole index', 'Rising Treasury yields']);
        assert.match(c.explanation, /bought after the jump, so it could never have offset that loss/);
        assert.equal(steps.find((x) => x.view.kind === 'downgrade').choiceId, 'buyCdx', 'CDX was bought on the downgrade');
      }
    }
  }
  for (const [name, count] of Object.entries(families)) assert.ok(count > 0, `family ${name} never asked: ${JSON.stringify(families)}`);
  assert.throws(() => buildQuiz(startExam(days[0])), RangeError);
});

test('no future move is exposed; inputs are never mutated; unknown choices rejected', () => {
  for (const day of days.slice(0, 20)) {
    assert.deepEqual(Object.keys(day).sort(), ['book', 'limits', 'market', 'morningNote', 'template']);
    assert.ok(Object.isFrozen(day) && Object.isFrozen(day.market.curve));
    assert.doesNotMatch(JSON.stringify(day), /"u"|"d"|"x"|events|kind/);
    let state = startExam(day);
    while (currentEvent(state)) {
      const view = currentEvent(state);
      for (let k = state.index + 1; k < 8; k += 1) assert.equal(state.history.events[k], undefined, 'no future move in the state');
      assert.doesNotMatch(JSON.stringify(view), /"u"|"d"|"x"/);
      if (view.phase === 'pre') assert.equal(state.history.events[state.index], undefined, 'scheduled move not drawn yet');
      const snapshot = JSON.stringify(state);
      assert.throws(() => decide(state, 'nope'), RangeError);
      const next = decide(state, view.choices[view.choices.length - 1].id).state;
      assert.equal(JSON.stringify(state), snapshot, 'decide does not mutate its input');
      assert.ok(Object.isFrozen(next));
      state = next;
    }
    assert.equal(currentEvent(state), null);
    assert.throws(() => decide(state, 'hold'), RangeError);
  }
});

// ---- contract additions: ids and labels, markAfterMove, reasons, limitsInForce, explanations, desk P&L, limit use ----
test('outcomes carry ids; moves carry outcomeLabel', () => {
  for (const { steps } of randomPlays.slice(0, 60)) {
    for (const s of steps) {
      assert.equal(typeof s.move.outcomeLabel, 'string');
      if (s.view.phase === 'pre') {
        assert.deepEqual(s.view.outcomes.map((o) => o.id), Object.keys(SPEC_OUTCOMES[s.view.kind]));
        assert.equal(s.view.outcomes.find((o) => o.id === s.move.outcome).name, s.move.outcomeLabel);
      }
    }
  }
});

test('markAfterMove = the book after the trade and this event\'s move, before the next event\'s move', () => {
  let checked = 0;
  for (const { day, steps } of randomPlays.slice(0, 80)) {
    for (const s of steps) {
      const next = s.state;
      if (next.stoppedOut || s.before.stoppedOut) continue;
      const marketAfter = s.view.phase === 'pre' ? applyMove(s.before.market, s.move) : s.before.market;
      const { positions } = next;
      const nextMoveValue = valueOf(day, next.market, positions) - valueOf(day, marketAfter, positions);
      assertClose(s.markAfterMove.pnl, markBook(next).pnl - nextMoveValue, 1e-6);
      const risk = riskOf(day, marketAfter, positions);
      assertClose(s.markAfterMove.dv01, risk.dv01, 1e-6);
      assertClose(s.markAfterMove.delta, risk.delta, 1e-6);
      assert.equal(s.markAfterMove.stoppedOut, false);
      checked += 1;
    }
  }
  assert.ok(checked > 400);
});

test('feedback.reason explains the grade: dominant term, and what the best choice did better', () => {
  let declines = 0;
  for (const p of holdPlays.slice(0, 120)) {
    for (const s of p.steps) {
      if (s.before.stoppedOut) continue;
      const results = tryAll(s.before, s.view);
      const best = results.find((r) => r.feedback.quality === 'best');
      const bestLabel = s.view.choices.find((c) => c.id === best.id).label;
      for (const r of results) {
        const { reason, quality } = r.feedback;
        // Every reason starts with Best: / OK: / Poor: (stop-out reasons, skipped here, start with Not scored:); a no-trade choice says so right after the label.
        const label = { best: 'Best: ', ok: 'OK: ', poor: 'Poor: ' }[quality];
        assert.ok(reason.startsWith(label), reason);
        const tradesNothing = s.view.choices.find((c) => c.id === r.id).label.endsWith(' (nothing to trade)');
        assert.equal(reason.startsWith(`${label}trades nothing here, so it counts as holding. It `), tradesNothing, reason);
        assert.ok(!/Trades nothing/.test(reason), reason);
        const body = reason.replace(/^(Best|OK|Poor): trades nothing here, so it counts as holding\. It /, '$1: it ');
        if (quality === 'best') {
          assert.match(body, /^Best: /);
          // Every best reason states the stress change, also when the best choice still breaches.
          assert.match(body, /worst case/, reason);
        }
        else {
          assert.match(body, quality === 'ok' ? /^OK: / : /^Poor: /);
          assert.ok(reason.includes(`the best choice, "${bestLabel}"`), reason);
          assert.match(body, /limit|bid\/ask|client edge|costs nothing|worst case/);
        }
        if (r.id === 'decline') {
          assert.match(reason, /forgoes \$3,125 of client edge|\$3,125 of client edge, which declining forgoes/);
          assert.equal(reason.split('$3,125').length - 1, 1, `client edge named once: ${reason}`);
          if (quality !== 'best') declines += 1;
        }
      }
    }
  }
  assert.ok(declines > 50, `declines graded below best ${declines}`);
});

test('markBook.limitsInForce: single name drops to $2mm once Northwind is BB+', () => {
  let fallen = 0;
  for (const { steps } of holdPlays) {
    for (const s of steps) {
      const limits = markBook(s.before).limitsInForce;
      const hy = s.before.market.rating === 'BB+';
      assert.deepEqual({ ...limits }, { dv01: 12000, cs01: 3000, delta: 5, vega: 15000, singleName: hy ? 2 : 5, stopLoss: 350000 });
      if (hy) fallen += 1;
    }
  }
  assert.ok(fallen > 50);
});

test('quiz items carry an explanation', () => {
  for (const { state } of randomPlays) {
    for (const q of buildQuiz(state)) assert.ok(typeof q.explanation === 'string' && q.explanation.length > 40, q.question);
  }
});

test('examResult.pnlByDesk sums to pnl; for a held book each desk is its legs\' value change', () => {
  for (const { state } of [...randomPlays, ...holdPlays]) {
    const r = examResult(state, [null, null, null]);
    assertClose(r.pnlByDesk.rates + r.pnlByDesk.credit + r.pnlByDesk.options, r.pnl, 1e-6);
  }
  for (const { day, state } of holdPlays) {
    if (state.stoppedOut) continue;
    const r = examResult(state, [null, null, null]);
    const open = { ...day.market, hour: 0 };
    const zero = { ust10: 0, ust5: 0, corp: 0, cdx: 0, index: 0, calls: 0 };
    const change = (legs) => valueOf(day, state.market, { ...zero, ...legs }) - valueOf(day, open, { ...zero, ...legs });
    assertClose(r.pnlByDesk.rates, change({ ust10: day.book.ust10.face }), 1e-6);
    assertClose(r.pnlByDesk.credit, change({ corp: 5 }), 1e-6);
    assertClose(r.pnlByDesk.options, change({ index: day.book.indexUnits, calls: -day.book.calls.contracts }), 1e-6);
  }
});

test('examResult.peakLimitUse = max |exposure| / limit over the day\'s marks', () => {
  for (const { day, state, steps } of randomPlays) {
    const open = { ...day.market, hour: 0 };
    const openPositions = { ust10: day.book.ust10.face, ust5: 0, corp: 5, cdx: 0, index: day.book.indexUnits, calls: -day.book.calls.contracts };
    const marks = [riskOf(day, open, openPositions), ...steps.flatMap((s) => [markBook(s.before), s.markAfterMove]), markBook(state)];
    const limits = { dv01: 12000, cs01: 3000, delta: 5, vega: 15000 };
    const r = examResult(state, [null, null, null]);
    for (const key of Object.keys(limits)) {
      assertClose(r.peakLimitUse[key], Math.max(...marks.map((m) => Math.abs(m[key]) / limits[key])), 1e-9, key);
    }
  }
});

// ---- Scenario and scoring regression tests
const GENERIC = [
  ['rates up', { yieldsBp: { 2: 12, 5: 12, 10: 12, 30: 10 }, spreadBp: 5, cdxBp: 2, indexPct: -1, volPts: 1 }],
  ['rates down', { yieldsBp: { 2: -12, 5: -12, 10: -12, 30: -10 }, spreadBp: 0, cdxBp: 0, indexPct: 1, volPts: -1 }],
  ['risk-off', { yieldsBp: { 2: 0, 5: 0, 10: 0, 30: 0 }, spreadBp: 25, cdxBp: 8, indexPct: -3, volPts: 5 }],
  ['risk-on', { yieldsBp: { 2: 8, 5: 8, 10: 8, 30: 8 }, spreadBp: -10, cdxBp: -5, indexPct: 2.5, volPts: -2 }],
];
const money = (x) => `${x < 0 ? '−' : ''}$${Math.round(Math.abs(x)).toLocaleString('en-US')}`;

/** The worst scenario for a step's event by an independent repricing: { name, loss }. */
function worstScenario(day, step, positions) {
  const base = valueOf(day, step.before.market, positions);
  const scenarios = step.view.phase === 'pre'
    ? Object.values(SPEC_OUTCOMES[step.view.kind]).map(([, formula], i) => {
      const m = formula(1);
      return [step.view.outcomes[i].name, {
        yieldsBp: Object.fromEntries(TENORS.map((t) => [t, Math.round(m.y[t])])), spreadBp: Math.round(m.s),
        cdxBp: Math.round(m.c), indexPct: Math.round(m.i * 100) / 100, volPts: Math.round(m.v * 10) / 10,
      }];
    })
    : GENERIC;
  let worst = { name: null, loss: 0 };
  for (const [name, move] of scenarios) {
    const loss = base - valueOf(day, applyMove(step.before.market, move), positions);
    if (loss > worst.loss) worst = { name, loss };
  }
  return worst;
}

const worstText = (w) => (w.loss > 0 ? `${money(-w.loss)} (${w.name})` : '$0 (no scenario loses)');

test('reasons name the worst scenario before and after; unchanged stress reads "leaves the worst case at"', () => {
  let checked = 0;
  for (const p of randomPlays.slice(0, 80)) {
    for (const s of p.steps) {
      if (s.before.stoppedOut) continue;
      for (const r of tryAll(s.before, s.view)) {
        if (r.state.stoppedOut) continue;
        const { reason } = r.feedback;
        const own = reason.match(/(?:it|and) (leaves|takes) the worst case[^;.]*/);
        if (!own) continue;   // led by cost or breach without a stress clause for this choice
        const before = worstScenario(p.day, s, s.before.positions);
        const after = worstScenario(p.day, s, r.state.positions);
        if (Math.abs(after.loss - before.loss) < 0.5) {
          assert.ok(own[0].includes(`leaves the worst case at ${worstText(after)}`), reason);
        } else if (before.name === after.name && before.loss > 0 && after.loss > 0) {
          assert.ok(own[0].includes(`takes the worst case (${after.name}) from ${money(-before.loss)} to ${money(-after.loss)}`), reason);
        } else {
          assert.ok(own[0].includes(`takes the worst case from ${worstText(before)} to ${worstText(after)}`), reason);
        }
        checked += 1;
      }
    }
  }
  assert.ok(checked > 300, `checked ${checked}`);
});

test('fixed clauses: "DV01-flat is not curve-flat" and "your delta was offsetting the worst case"', () => {
  let curve = 0;
  let treasuryNamed = 0;
  let delta = 0;
  let squareUps = 0;
  // Extra random days so the client's 5y Treasuries are sometimes the larger 5y long when the Fed decides.
  const plays = [...randomPlays, ...Array.from({ length: 150 }, (_, i) => play(50000 + i, POLICIES.random))];
  for (const p of plays) {
    for (const s of p.steps) {
      if (s.before.stoppedOut) continue;
      for (const r of tryAll(s.before, s.view)) {
        const { reason, stressAfter, stressBefore } = r.feedback;
        const before = s.before.positions;
        const after = r.state.positions;   // equal to the positions right after the trade unless stopped out
        if (r.state.stoppedOut) continue;
        const curveMatch = /DV01-flat is not curve-flat: long (the 5y corporate|the client's 5y Treasuries), short the 10y/.exec(reason);
        const tradesSomething = !s.view.choices.find((c) => c.id === r.id).label.endsWith(' (nothing to trade)');
        // After going DV01-flat the 10y offsets the 5y holdings, so the note is true only when the 10y ends short.
        const expected = r.id === 'goFlat' && tradesSomething && s.view.phase === 'pre' && after.ust10 < 0
          && Math.max(before.corp, before.ust5) > 0;
        assert.equal(Boolean(curveMatch), expected, reason);
        if (curveMatch) {
          curve += 1;
          assert.equal(curveMatch[1], before.corp >= before.ust5 ? 'the 5y corporate' : 'the client\'s 5y Treasuries', reason);
          if (before.ust5 > before.corp) treasuryNamed += 1;
        }
        const deltaClause = /your delta was offsetting the worst case/.test(reason);
        const onlyIndex = Object.keys(after).every((leg) => leg === 'index' || after[leg] === before[leg]);
        const rehedged = r.id === 'rehedge' || (r.id === 'squareUp' && s.view.phase === 'post' && onlyIndex);
        assert.equal(deltaClause, rehedged && stressAfter > stressBefore + 0.5, reason);
        if (deltaClause) delta += 1;
        if (deltaClause && r.id === 'squareUp') squareUps += 1;
      }
    }
  }
  assert.ok(curve > 50 && treasuryNamed > 0 && delta > 10 && squareUps > 0, `${curve} ${treasuryNamed} ${delta} ${squareUps}`);
});

test('labels: "1 index unit" is singular; cut-half says when the $1mm minimum overshoots flat', () => {
  let singular = 0;
  let trims = 0;
  for (const p of randomPlays) {
    for (const s of p.steps) {
      if (s.before.stoppedOut) continue;
      const dv01 = markBook(s.before).dv01;
      for (const c of s.view.choices) {
        assert.doesNotMatch(c.label, /\b1 index units\b/);
        if (/\b1 index unit\b/.test(c.label)) singular += 1;
        if (c.id !== 'cutHalf' || c.label.endsWith('(nothing to trade)')) continue;
        const r = decide(s.before, c.id);
        if (r.state.stoppedOut) continue;
        const tenYearDv01 = riskOf(p.day, s.before.market, s.before.positions).d.ust10;
        const traded = r.state.positions.ust10 - s.before.positions.ust10;
        const overshoots = Math.abs(dv01 + traded * tenYearDv01) > Math.abs(dv01);
        assert.equal(c.label.startsWith('Trim DV01 (smallest trade, overshoots flat): '), overshoots, c.label);
        assert.equal(c.label.startsWith('Cut DV01 by half: '), !overshoots, c.label);
        if (overshoots) trims += 1;
      }
    }
  }
  assert.ok(singular > 10 && trims > 5, `${singular} ${trims}`);
});

test('labels say "(nothing to trade)" exactly when a choice trades nothing', () => {
  let flagged = 0;
  for (const p of [...randomPlays, ...holdPlays.slice(0, 60)]) {
    for (const s of p.steps) {
      if (s.before.stoppedOut) continue;
      for (const r of tryAll(s.before, s.view)) {
        if (r.state.stoppedOut) continue;
        const label = s.view.choices.find((c) => c.id === r.id).label;
        const nothing = !['hold', 'decline'].includes(r.id) && r.feedback.cost === 0
          && JSON.stringify(r.state.positions) === JSON.stringify(s.before.positions);
        assert.equal(label.endsWith(' (nothing to trade)'), nothing, label);
        if (nothing) flagged += 1;
      }
    }
  }
  assert.ok(flagged > 20, `flagged ${flagged}`);
});

test('downgrade headline says the spread widens N bp', () => {
  for (const { steps } of holdPlays) {
    const s = steps.find((x) => x.view.kind === 'downgrade');
    assert.ok(s.view.headline.includes(`Its spread widens ${s.move.spreadBp} bp`), s.view.headline);
  }
});

test('DV01 quiz after going DV01-flat at 08:30: the small short DV01 is never asked', () => {
  let shortDays = 0;
  for (const seed of Array.from({ length: 300 }, (_, i) => i + 80000)) {
    const { day, state, steps } = play(seed, (st, view) => (view.index === 0 ? 'goFlat' : view.choices[0].id));
    const positions = steps[0].state.stoppedOut ? null : steps[0].state.positions;
    if (positions) {
      const dv01 = riskOf(day, steps[0].before.market, positions).dv01;
      if (dv01 < 0) shortDays += 1;
      assert.ok(Math.abs(dv01) < 1000, `DV01 after going flat ${dv01}`);
    }
    assert.doesNotMatch(buildQuiz(state)[0].question, /DV01/);
  }
  assert.ok(shortDays > 250, 'going DV01-flat at 08:30 leaves the book slightly short');
});

test('examResult: optionPnlByGreek, costs, quizCorrect, maxDecisionPoints', () => {
  const keys = ['delta', 'gamma', 'theta', 'vega', 'other'];
  let held = 0;
  for (const { day, state, steps } of [...randomPlays, ...holdPlays]) {
    const quiz = buildQuiz(state);
    const r = examResult(state, [quiz[0].answer, null, (quiz[2].answer + 1) % 4]);
    assert.equal(r.quizCorrect, 1);
    assert.equal(r.maxDecisionPoints, 16);
    assert.deepEqual(Object.keys(r.optionPnlByGreek), keys);
    // Bid/ask from each decision's feedback (client edge added back), plus closing costs after a stop-out.
    const decided = steps.reduce((a, s) => a + (['takeHold', 'takeHedge'].includes(s.choiceId) && !s.before.stoppedOut ? s.feedback.cost + 3125 : s.feedback.cost), 0);
    if (state.stoppedOut) assert.ok(r.costs > decided, `${r.costs} vs ${decided}`);
    else assertClose(r.costs, decided, 1e-6);
    if (!state.stoppedOut && steps.every((s) => ['hold', 'decline'].includes(s.choiceId))) {
      held += 1;
      assert.equal(r.costs, 0);
      // No trades: the five parts sum to the options desk P&L (no bid/ask), which is the calls' and hedge's value change.
      assertClose(keys.reduce((a, k) => a + r.optionPnlByGreek[k], 0), r.pnlByDesk.options, 1e-6);
      const open = { ...day.market, hour: 0 };
      const legs = { ust10: 0, ust5: 0, corp: 0, cdx: 0, index: day.book.indexUnits, calls: -day.book.calls.contracts };
      assertClose(r.pnlByDesk.options, valueOf(day, state.market, legs) - valueOf(day, open, legs), 1e-6);
    }
  }
  assert.ok(held > 100);
});

test('optionPnlByGreek sums to the options desk P&L plus its bid/ask on books that traded options', () => {
  // Days whose only trades are options-desk trades (calls and/or index units), so the options desk's bid/ask is the
  // sum of those decisions' costs; no stop-out (its closing costs fall on every desk).
  const optionsOnly = new Set(['rehedge', 'buyHalfCalls', 'buyAllCalls', 'sellMoreCalls']);
  const keys = ['delta', 'gamma', 'theta', 'vega', 'other'];
  let checked = 0;
  for (const seed of Array.from({ length: 600 }, (_, i) => i + 120000)) {
    const { state, steps } = play(seed, (st, view, rng) => {
      const ids = view.choices.map((c) => c.id).filter((id) => optionsOnly.has(id) || id === 'hold' || id === 'decline');
      return ids[Math.floor(rng.next() * ids.length)];
    });
    const traded = steps.filter((s) => optionsOnly.has(s.choiceId) && s.feedback.cost > 0);
    if (state.stoppedOut || traded.length === 0) continue;
    const r = examResult(state, [null, null, null]);
    const optionsCosts = traded.reduce((a, s) => a + s.feedback.cost, 0);
    assertClose(r.costs, optionsCosts, 1e-6);
    assertClose(keys.reduce((a, k) => a + r.optionPnlByGreek[k], 0), r.pnlByDesk.options + optionsCosts, 1e-6);
    checked += 1;
  }
  assert.ok(checked > 200, `checked ${checked}`);
});
