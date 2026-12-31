import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RATE_SHOCK, createRateShockRound, portfolioStats, evaluateRateShock } from '../src/game/rateShock.js';
import { bondPrice, modifiedDuration, convexity, dv01, shockPnl } from '../src/engine/bonds.js';
import { assertClose } from './helpers.js';

const SEEDS = Array.from({ length: 300 }, (_, i) => i * 6007 + 11);
const rounds = SEEDS.map((seed) => createRateShockRound(seed));
const IDS = ['cash', '2y', '5y', '10y', '30y'];

/** Every whole-$mm allocation of the $10mm budget across the five instruments (1,001 of them). */
function allAllocations(count = 5, total = 10) {
  if (count === 1) return [[total]];
  const result = [];
  for (let first = 0; first <= total; first += 1) {
    for (const rest of allAllocations(count - 1, total - first)) result.push([first, ...rest]);
  }
  return result;
}

function toAllocation(amounts) {
  return Object.fromEntries(IDS.map((id, i) => [id, amounts[i]]));
}

test('RATE_SHOCK constants match the contract', () => {
  assert.deepEqual({ ...RATE_SHOCK },
    { budgetMm: 10, scenarioCount: 4, scenariosToPass: 3, dv01Buckets: ['cash', 2, 5, 10, 30] });
  assert.ok(Object.isFrozen(RATE_SHOCK) && Object.isFrozen(RATE_SHOCK.dv01Buckets));
});

test('deterministic per seed; different seeds differ', () => {
  assert.deepEqual(createRateShockRound(4), createRateShockRound(4));
  assert.notDeepEqual(createRateShockRound(4), createRateShockRound(5));
  assert.throws(() => createRateShockRound('x'), TypeError);
});

const parallel = (bp) => ({ 0.25: bp, 2: bp, 5: bp, 10: bp, 30: bp });

test('round shape: cash plus par 2/5/10/30y; scenarios bear steepener, +50, -50 and a 100-150 bp stress', () => {
  for (const round of rounds) {
    assert.deepEqual(round.instruments.map((i) => i.id), IDS);
    assert.equal(round.scenarios.length, RATE_SHOCK.scenarioCount);
    assert.deepEqual(round.scenarios.map((sc) => sc.id), ['bearSteepener', 'up50', 'down50', 'stress']);
    for (const sc of round.scenarios) assert.deepEqual(Object.keys(sc).sort(), ['id', 'label', 'shiftsBp']);
    // Feb–Mar 2021 shape (contract): 3m 0, 2y +5, 5y +50, 10y +65, 30y +60.
    assert.deepEqual(round.scenarios[0].shiftsBp, { 0.25: 0, 2: 5, 5: 50, 10: 65, 30: 60 });
    assert.deepEqual(round.scenarios[1].shiftsBp, parallel(50));
    assert.deepEqual(round.scenarios[2].shiftsBp, parallel(-50));
    const stress = round.scenarios[3].shiftsBp[10];
    assert.ok(Number.isInteger(stress) && stress >= 100 && stress <= 150);
    assert.deepEqual(round.scenarios[3].shiftsBp, parallel(stress));
    assert.equal(round.scenarios[3].label, `Stress +${stress} bp parallel`);
    assert.ok(round.lossLimit > 0 && round.dv01Limit > 0);
    assert.equal(round.yieldTarget, Math.round(round.yieldTarget * 10000) / 10000, 'target in whole bp');
    for (const instrument of round.instruments.slice(1)) {
      const bond = { couponRate: instrument.couponRate, yieldRate: instrument.ytm, years: instrument.years };
      assert.equal(instrument.ytm, round.curve.yields[instrument.years]);
      assert.equal(instrument.couponRate, instrument.ytm, 'par bond');
      assertClose(instrument.price, 100, 1e-9);
      assert.equal(instrument.modDuration, modifiedDuration(bond));
      assert.equal(instrument.convexity, convexity(bond));
      assert.equal(instrument.dv01PerMm, dv01(bond) * 10000);
    }
  }
});

test('cash is a 3-month bill at the curve: P = 100 / (1 + y/2)^0.5, duration ~0.25', () => {
  for (const round of rounds.slice(0, 50)) {
    const cash = round.instruments[0];
    const y = round.curve.yields[0.25];
    assert.equal(cash.ytm, y);
    assert.equal(cash.years, 0.25);
    assert.equal(cash.couponRate, 0);
    assertClose(cash.price, 100 / Math.sqrt(1 + y / 2), 1e-12);
    // Independent finite differences on the closed-form price.
    const price = (rate) => 100 / Math.sqrt(1 + rate / 2);
    const h = 1e-4;
    assertClose(cash.modDuration, (price(y - h) - price(y + h)) / (2 * h * cash.price), 1e-6, 'Dmod');
    assertClose(cash.convexity, (price(y + h) + price(y - h) - 2 * cash.price) / (h * h * cash.price), 1e-3, 'C');
    assertClose(cash.dv01PerMm, ((price(y - 1e-4) - price(y + 1e-4)) / 2) * 10000, 1e-9, 'DV01');
    assert.ok(cash.modDuration < 0.25 && cash.modDuration > 0.24);
  }
  // Example: at 2%, 100 / 1.01^0.5 = 99.5037.
  assertClose(100 / Math.sqrt(1.01), 99.5037, 1e-4);
});

test('calibration (300 seeds): all-cash misses the yield target; some allocation passes all three conditions', () => {
  for (const round of rounds) {
    const cash = evaluateRateShock(round, { cash: 10 });
    assert.equal(cash.meetsYieldTarget, false);
    assert.equal(cash.passed, false);
    assert.ok(round.yieldTarget > round.instruments[0].ytm);
    // Scenario P&L is linear in the amounts, so combine the five single-instrument portfolios to search all 1,001.
    const single = IDS.map((id) => evaluateRateShock(round, { [id]: 10 }));
    const passing = allAllocations().find((amounts) => {
      const yieldValue = amounts.reduce((sum, mm, i) => sum + mm * round.instruments[i].ytm, 0) / 10;
      const within = round.scenarios.filter((_, s) => {
        const pnl = amounts.reduce((sum, mm, i) => sum + (mm / 10) * single[i].scenarios[s].fullReprice, 0);
        return pnl >= -round.lossLimit;
      }).length;
      const dv01Value = amounts.reduce((sum, mm, i) => sum + (mm / 10) * single[i].stats.dv01, 0);
      return yieldValue >= round.yieldTarget - 1e-12 && dv01Value <= round.dv01Limit && within >= 3;
    });
    assert.ok(passing, 'some allocation passes');
    const result = evaluateRateShock(round, toAllocation(passing));
    assert.equal(result.passed, true);
    assert.equal(result.withinDv01Limit, true);
    assert.ok(result.score >= 3);
  }
});

test('calibration (300 seeds): the "obvious" all-30y portfolio fails the stress and the round', () => {
  for (const round of rounds) {
    const result = evaluateRateShock(round, { '30y': 10 });
    assert.equal(result.scenarios[3].withinLimit, false, 'stress');
    assert.equal(result.scenarios[0].withinLimit, false, 'steepener');
    assert.equal(result.withinDv01Limit, false);
    assert.equal(result.score, 0);
    assert.equal(result.passed, false);
  }
});

test('limits per round: dv01Limit $3,500-6,000 in whole $100, lossLimit = 40 x dv01Limit, and they vary', () => {
  for (const round of rounds) {
    assert.ok(round.dv01Limit >= 3500 && round.dv01Limit <= 6000 && round.dv01Limit % 100 === 0, `${round.dv01Limit}`);
    assert.equal(round.lossLimit, 40 * round.dv01Limit);
  }
  assert.ok(new Set(rounds.map((r) => r.dv01Limit)).size > 10);
});

test('curves slope upward at every tenor', () => {
  for (const round of rounds) {
    const { yields } = round.curve;
    assert.ok(yields[0.25] < yields[2] && yields[2] < yields[5] && yields[5] < yields[10] && yields[10] < yields[30],
      JSON.stringify(yields));
  }
});

/** Pass/fail of every allocation in one round, combining the five single-instrument portfolios (P&L is linear). */
function passingAllocations(round) {
  const single = IDS.map((id) => evaluateRateShock(round, { [id]: 10 }));
  const combine = (amounts, pick) => amounts.reduce((sum, mm, i) => sum + (mm / 10) * pick(single[i]), 0);
  return allAllocations().map((amounts) => {
    const yieldValue = amounts.reduce((sum, mm, i) => sum + mm * round.instruments[i].ytm, 0) / 10;
    const dv01Value = combine(amounts, (r) => r.stats.dv01);
    const withinBy = round.scenarios
      .map((_, s) => combine(amounts, (r) => r.scenarios[s].fullReprice) >= -round.lossLimit);
    const within = withinBy.filter(Boolean).length;
    const meets = yieldValue >= round.yieldTarget - 1e-12;
    return { amounts, yieldValue, insideDv01: dv01Value <= round.dv01Limit, meets, within, withinBy,
      passed: meets && dv01Value <= round.dv01Limit && within >= 3 };
  });
}

test('the loss limit decides: in most rounds some allocation meets the target inside the DV01 limit but fails on loss', () => {
  const sample = rounds.slice(0, 60);
  const decided = sample.filter((round) => passingAllocations(round).some((a) => a.meets && a.insideDv01 && a.within < 3));
  assert.ok(decided.length >= 0.8 * sample.length, `${decided.length} of ${sample.length}`);
});

test('calibration (300 seeds): in >= 25% of rounds some allocation meeting the target inside the DV01 limit passes +50 but fails the steepener', () => {
  const decided = rounds.filter((round) => passingAllocations(round)
    .some((a) => a.meets && a.insideDv01 && a.withinBy[1] && !a.withinBy[0])).length;
  assert.ok(decided >= 0.25 * rounds.length, `${decided} of ${rounds.length}`);
});

test('calibration (300 seeds): no fixed allocation of the 1,001 passes in more than 60% of rounds', () => {
  const passes = new Array(allAllocations().length).fill(0);
  for (const round of rounds) {
    passingAllocations(round).forEach((a, k) => { if (a.passed) passes[k] += 1; });
  }
  const worst = Math.max(...passes);
  assert.ok(worst <= 0.6 * rounds.length, `best fixed allocation passes ${worst} of ${rounds.length}`);
});

test('no fixed allocation passes every round: all-5y, all-10y, 50/50 2y/10y, seed 0 best', () => {
  // Best-yield passing allocation of seed 0, found by brute force, then applied to the other rounds.
  const seedZero = passingAllocations(createRateShockRound(0)).filter((a) => a.passed)
    .reduce((best, a) => (a.yieldValue > best.yieldValue ? a : best));
  const candidates = {
    'all 5y': { '5y': 10 },
    'all 10y': { '10y': 10 },
    '50/50 2y/10y': { '2y': 5, '10y': 5 },
    'seed 0 best': toAllocation(seedZero.amounts),
  };
  for (const [name, allocation] of Object.entries(candidates)) {
    const passRate = rounds.filter((round) => evaluateRateShock(round, allocation).passed).length / rounds.length;
    assert.ok(passRate < 0.6, `${name} passes ${passRate}`);
  }
});

test('scenario P&L = sum of shockPnl per holding, each shocked at its own tenor; convexity beats duration', () => {
  const round = rounds[0];
  const holdings = [['2y', 3], ['5y', 2], ['10y', 2], ['30y', 3]];
  const result = evaluateRateShock(round, Object.fromEntries(holdings));
  result.scenarios.forEach((scenario, s) => {
    assert.deepEqual(
      { id: scenario.id, label: scenario.label, shiftsBp: scenario.shiftsBp },
      round.scenarios[s],
    );
    for (const key of ['durationEst', 'convexityEst', 'fullReprice']) {
      const expected = holdings.reduce((sum, [id, mm]) => {
        const instrument = round.instruments.find((i) => i.id === id);
        const face = (mm * 1e6 * 100) / instrument.price;
        const bond = { couponRate: instrument.couponRate, yieldRate: instrument.ytm, years: instrument.years };
        return sum + shockPnl({ ...bond, face, shiftBp: scenario.shiftsBp[instrument.years] })[key];
      }, 0);
      assertClose(scenario[key], expected, 1e-6, `${key} ${scenario.id}`);
    }
    assert.ok(scenario.convexityEst > scenario.durationEst, 'long bonds have positive convexity');
    assert.equal(scenario.withinLimit, scenario.fullReprice >= -round.lossLimit);
  });
  assert.equal(result.scenariosPassed, result.scenarios.filter((s) => s.withinLimit).length);
});

test('cash scenario P&L is the bill reprice: tiny, and the duration estimate is close', () => {
  const round = rounds[0];
  const { scenarios } = evaluateRateShock(round, { cash: 10 });
  const cash = round.instruments[0];
  const face = (10e6 * 100) / cash.price;
  const reprice = (100 / Math.sqrt(1 + (cash.ytm + 0.005) / 2) - cash.price) * face / 100;
  assertClose(scenarios[1].fullReprice, reprice, 1e-6);
  assert.ok(Math.abs(scenarios[1].fullReprice) < 15000, '$10mm of 3-month bills loses about $12k on +50 bp');
  assertClose(scenarios[1].durationEst, scenarios[1].fullReprice, 50);
});

test('portfolioStats: weighted yield and duration, summed DV01, validity', () => {
  const round = rounds[0];
  const [, two, , ten] = round.instruments;
  const stats = portfolioStats(round, { '2y': 5, '10y': 5 });
  assert.equal(stats.valid, true);
  assert.equal(stats.totalMm, 10);
  assertClose(stats.yield, (two.ytm + ten.ytm) / 2, 1e-15);
  assertClose(stats.duration, (two.modDuration + ten.modDuration) / 2, 1e-12);
  assertClose(stats.dv01, 5 * two.dv01PerMm + 5 * ten.dv01PerMm, 1e-6);
  assert.deepEqual(Object.keys(stats.dv01ByTenor).sort(), ['10', '2', '30', '5', 'cash']);
  assertClose(stats.dv01ByTenor[2], 5 * two.dv01PerMm, 1e-6);
  assertClose(stats.dv01ByTenor[10], 5 * ten.dv01PerMm, 1e-6);
  assert.equal(stats.dv01ByTenor.cash, 0);
  assert.equal(stats.dv01ByTenor[5], 0);
  assert.equal(stats.dv01ByTenor[30], 0);

  const partial = portfolioStats(round, { '5y': 3 });
  assert.equal(partial.valid, false, 'not fully invested');
  assert.equal(partial.totalMm, 3);
  assert.ok(partial.dv01 > 0);
  assert.deepEqual(portfolioStats(round, {}), {
    valid: false, totalMm: 0, yield: 0, dv01: 0, duration: 0, meetsYieldTarget: false, withinDv01Limit: true,
    dv01ByTenor: { cash: 0, 2: 0, 5: 0, 10: 0, 30: 0 },
  });

  const invalid = {
    valid: false, totalMm: null, yield: null, dv01: null, duration: null, meetsYieldTarget: null, withinDv01Limit: null,
    dv01ByTenor: null,
  };
  assert.deepEqual(portfolioStats(round, { '2y': 11, cash: -1 }), invalid, 'negative');
  assert.deepEqual(portfolioStats(round, { '2y': 9.5, cash: 0.5 }), invalid, 'not whole $mm');
  assert.deepEqual(portfolioStats(round, { '7y': 10 }), invalid, 'unknown id');
});

test('evaluateRateShock: RangeError unless fully invested; passed needs target and 3 scenarios', () => {
  const round = rounds[0];
  assert.throws(() => evaluateRateShock(round, { '5y': 9 }), RangeError);
  for (const amounts of allAllocations().filter((_, i) => i % 13 === 0)) {
    const result = evaluateRateShock(round, toAllocation(amounts));
    assert.equal(result.meetsYieldTarget, result.stats.yield >= round.yieldTarget - 1e-12);
    assert.equal(result.withinDv01Limit, result.stats.dv01 <= round.dv01Limit);
    const eligible = result.meetsYieldTarget && result.withinDv01Limit;
    assert.equal(result.score, eligible ? result.scenariosPassed : 0);
    assert.equal(result.passed, eligible && result.scenariosPassed >= 3);
  }
});

test('over the DV01 limit: passes the yield target and scenarios but fails the level, score 0', () => {
  // Same round with an easy target and loss limit, then a DV01 limit just below the portfolio's DV01.
  const round = rounds[0];
  const allocation = { '5y': 10 };
  const easy = { ...round, yieldTarget: round.instruments[2].ytm, lossLimit: 1e9 };
  const loose = evaluateRateShock(easy, allocation);
  assert.equal(loose.meetsYieldTarget, true);
  assert.ok(loose.scenariosPassed >= 3, 'scenarios pass');
  const tight = { ...easy, dv01Limit: loose.stats.dv01 - 1 };
  const result = evaluateRateShock(tight, allocation);
  assert.equal(result.scenariosPassed, loose.scenariosPassed);
  assert.equal(result.withinDv01Limit, false);
  assert.equal(result.score, 0);
  assert.equal(result.passed, false);
});

test('score is 0 when the yield target is missed, even with every scenario within the loss limit', () => {
  for (const round of rounds.slice(0, 50)) {
    const result = evaluateRateShock(round, { cash: 10 });
    assert.equal(result.scenariosPassed, 4);
    assert.equal(result.withinDv01Limit, true);
    assert.equal(result.score, 0);
  }
});

test('score = scenarios passed when the target is met inside the DV01 limit', () => {
  const round = rounds[0];
  const result = evaluateRateShock({ ...round, yieldTarget: 0 }, { '2y': 10 });
  assert.equal(result.withinDv01Limit, true);
  assert.equal(result.score, result.scenariosPassed);
  assert.ok(result.score >= 3);
});

test('portfolioStats meetsYieldTarget / withinDv01Limit agree with evaluateRateShock on every allocation', () => {
  for (const round of rounds.slice(0, 20)) {
    for (const amounts of allAllocations().filter((_, i) => i % 11 === 0)) {
      const allocation = toAllocation(amounts);
      const stats = portfolioStats(round, allocation);
      const result = evaluateRateShock(round, allocation);
      assert.equal(stats.meetsYieldTarget, result.meetsYieldTarget);
      assert.equal(stats.withinDv01Limit, result.withinDv01Limit);
      assert.equal(stats.withinDv01Limit, stats.dv01 <= round.dv01Limit);
    }
  }
});

test('portfolio DV01 converts market value to face: $10mm of bills (priced below par)', () => {
  // Known answer computed here from the bill formula, independent of the module: P(y) = 100 / (1 + y/2)^0.5,
  // DV01 per $1mm face = (P(y - 1bp) - P(y + 1bp)) / 2 * 10,000, face = $10mm * 100 / P(y).
  // Worked example at y = 2.52%: P = 100 / 1.0126^0.5 = 99.3759; DV01 = $24.53 per $1mm face;
  // face = $10.0628mm; DV01 = 10.0628 * 24.53 = $246.89 per bp (vs $245.35 if market value were used as face).
  const billPrice = (rate) => 100 / Math.sqrt(1 + rate / 2);
  const worked = 10 * (100 / billPrice(0.0252)) * ((billPrice(0.0251) - billPrice(0.0253)) / 2) * 10000;
  assertClose(worked, 246.89, 0.01);
  const round = rounds[0];
  const y = round.instruments[0].ytm;
  const price = (rate) => 100 / Math.sqrt(1 + rate / 2);
  const perMmFace = ((price(y - 1e-4) - price(y + 1e-4)) / 2) * 10000;
  const expected = 10 * (100 / price(y)) * perMmFace;
  assertClose(portfolioStats(round, { cash: 10 }).dv01, expected, 1e-9);
  // A bill priced below par holds more face than its market value, so the conversion raises DV01.
  assert.ok(round.instruments[0].price < 100 && expected > 10 * perMmFace);
});

test('a broad seed range builds without hitting the redraw cap', () => {
  const seeds = [...Array.from({ length: 200 }, (_, i) => i * 21474836), 2 ** 31 - 1, 2 ** 32 - 1, -1, -987654321];
  for (const seed of seeds) assert.equal(createRateShockRound(seed).instruments.length, 5, `seed ${seed}`);
});

test('dv01ByTenor sums to dv01 for every allocation; each bucket is that holding converted to face', () => {
  for (const round of rounds.slice(0, 20)) {
    for (const amounts of allAllocations().filter((_, i) => i % 17 === 0)) {
      const stats = portfolioStats(round, toAllocation(amounts));
      const buckets = Object.values(stats.dv01ByTenor);
      assertClose(buckets.reduce((a, b) => a + b, 0), stats.dv01, 1e-9);
      round.instruments.forEach((instrument, i) => {
        const key = instrument.id === 'cash' ? 'cash' : instrument.years;
        assertClose(stats.dv01ByTenor[key], amounts[i] * (100 / instrument.price) * instrument.dv01PerMm, 1e-9);
      });
    }
  }
});

test('the steepener hurts a long-end portfolio more than +50 bp parallel, and a 2y portfolio less', () => {
  for (const round of rounds.slice(0, 50)) {
    const long = evaluateRateShock(round, { '10y': 5, '30y': 5 }).scenarios;
    assert.ok(long[0].fullReprice < long[1].fullReprice, 'long end: steepener worse');
    const short = evaluateRateShock(round, { '2y': 10 }).scenarios;
    assert.ok(short[0].fullReprice > short[1].fullReprice, '2y: steepener milder (+5 bp vs +50 bp)');
    assert.equal(evaluateRateShock(round, { cash: 10 }).scenarios[0].fullReprice, 0, 'bills unchanged (3m +0)');
  }
});
