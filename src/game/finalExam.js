/**
 * Final exam: one simulated trading day on a mixed rates, credit and equity-options book.
 * The numbers, moves, choices, grading, score and quiz rules follow docs/spec/final-exam.md (calibrated
 * design), which is part of the contract; section numbers below refer to it.
 *
 * Units: yields, spreads and CDX in bp; faces and CDX notional in $mm; index level in points; ATM vol as a decimal;
 * money in dollars. Session time `hour` runs 0 (08:00) to 8 (16:00); the calls have (30 − hour/8) calendar days left.
 * The market path is drawn when the day is created and never depends on the player's choices (section 5).
 * The draws and the event order are kept in a module-private WeakMap keyed by the Day, so the UI cannot read
 * future moves; Day and State objects are frozen and every function returns new objects.
 */
import { createRng, randomInt, shuffle } from '../sim/random.js';
import { auctionCouponRate } from '../sim/yields.js';
import { formatLevel, INDEX } from '../sim/index.js';
import { bondPrice, dv01, modifiedDuration } from '../engine/bonds.js';
import { bsPrice, bsGreeks, skewVol } from '../engine/options.js';
import { BP, BP_PER_UNIT, DAYS_PER_YEAR, VOL_POINT } from '../engine/units.js';

export const FINAL_EXAM = Object.freeze({
  events: 8,
  quizQuestions: 3,
  stopLoss: 350000,
  gradeCutoffs: Object.freeze({ A: 8500, B: 7000, C: 5500, D: 4000 }),
});

// ---- Section 1–4: market, book, limits, bid/ask ---------------------------------------------------------------
const TENOR_KEYS = [2, 5, 10, 30];
const DOLLARS_PER_MM = 1e6;
const PRICE_TO_DOLLARS_PER_MM = DOLLARS_PER_MM / 100;   // bond prices are per 100 face
const OPEN = {
  twoYearBp: [325, 475], slopeBp: [-30, 80], fiveYearSlopeShare: 0.55, thirtyOverTenBp: [10, 40],
  spreadBp: [120, 170], cdxBp: [50, 70], spot: [4800, 5200], atmVolPct: [15, 22],
};
const SKEW = 0.5;
const DIV_YIELD = 0.015;
const STRIKE_STEP = 25;
const OPTION_DAYS = 30;
const SESSION_HOURS = 8;
const MIN_ATM_VOL = 0.08;                // guard so skewVol stays valid after many vol-down events
const TEN_YEAR_FACES = [6, 8, 10, 12, 14];
const CORPORATE_FACE = 5;
const CONTRACT_CHOICES = [15, 20, 24];
const CDX_RPV01 = 4.5;
const CDX_DOLLARS_PER_BP_PER_MM = DOLLARS_PER_MM * CDX_RPV01 * BP;   // $450
const MULTIPLIER = INDEX.multiplier;

const LIMITS = Object.freeze({
  dv01: 12000, cs01: 3000, delta: 5, vega: 15000, loss: FINAL_EXAM.stopLoss, singleNameIG: 5, singleNameHY: 2,
});
const HIGH_YIELD = 'BB+';

const COST = {
  treasuryPoints: 1 / 128,
  corporateHalfSpreadBp: { BBB: 2.5, 'BBB-': 5, 'BB+': 10 },
  cdxBp: 0.25,
  indexPoints: 0.5,
  callVolPoints: 0.25,
  callVolPointsStressed: 0.5,
  stressedVolRisePoints: 3,
  clientEdgePoints: 1 / 32,
};
const CLIENT_FACE = 10;
const CLIENT_EDGE = CLIENT_FACE * COST.clientEdgePoints * (DOLLARS_PER_MM / 100);   // $3,125
const ADD_TEN_YEAR_FACE = 5;
const EXTRA_CALLS = 10;
const SQUARE_UP_DV01_SHARE = 0.75;

// ---- Section 5: timeline ----------------------------------------------------------------------------------------
const SLOT_TIMES = ['08:30', '09:45', '10:30', '11:30', '12:30', '14:00', '14:45', '15:30'];
const SLOT_HOURS = [0.5, 1.75, 2.5, 3.5, 4.5, 6, 6.75, 7.5];
const UNSCHEDULED = ['downgrade', 'equityShock', 'geopolitics', 'client'];
const SCHEDULED_KINDS = new Set(['cpi', 'payrolls', 'fomc', 'fedChair']);
const FED_KINDS = new Set(['fomc', 'fedChair']);

// ---- Section 8: grading -----------------------------------------------------------------------------------------
const GRADING = {
  softShare: 0.5, softWeight: 0.10, hardWeight: 0.50, increaseWeight: 0.05, breachPenalty: 50000,
  okTolerance: 2500, okShare: 0.2, tieTolerance: 1e-6,
};
const POINTS = { best: 2, ok: 1, poor: 0 };
const GENERIC_SCENARIOS = Object.freeze([
  { name: 'rates up', yieldsBp: { 2: 12, 5: 12, 10: 12, 30: 10 }, spreadBp: 5, cdxBp: 2, indexPct: -1, volPts: 1 },
  { name: 'rates down', yieldsBp: { 2: -12, 5: -12, 10: -12, 30: -10 }, spreadBp: 0, cdxBp: 0, indexPct: 1, volPts: -1 },
  { name: 'risk-off', yieldsBp: { 2: 0, 5: 0, 10: 0, 30: 0 }, spreadBp: 25, cdxBp: 8, indexPct: -3, volPts: 5 },
  { name: 'risk-on', yieldsBp: { 2: 8, 5: 8, 10: 8, 30: 8 }, spreadBp: -10, cdxBp: -5, indexPct: 2.5, volPts: -2 },
]);

// ---- Section 9: score -------------------------------------------------------------------------------------------
const SCORE = { max: 9999, weights: { D: 0.45, R: 0.20, P: 0.15, Q: 0.20 }, maxPoints: 16, breachDivisor: 4, pnlScale: 700000 };

const privateDays = new WeakMap();
const gradeCache = new WeakMap();

// ---- small helpers ----------------------------------------------------------------------------------------------
const signOf = (value) => (value > 0 ? 1 : value < 0 ? -1 : 0);
const roundTo = (value, step) => Math.round(value / step) * step;
const between = (u, low, high) => low + (high - low) * u;
const dollars = (value) => `${value < 0 ? '−' : ''}$${formatLevel(Math.round(Math.abs(value)))}`;
const signed = (value, digits) => `${value < 0 ? '−' : '+'}${Math.abs(value).toFixed(digits)}`;

function deepFreeze(value) {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}

/** A move with every field present, rounded as displayed (section 5): whole bp, index 0.01%, vol 0.1 point. */
function makeMove({ yieldsBp = {}, spreadBp = 0, cdxBp = 0, indexPct = 0, volPts = 0, ...rest }) {
  const yields = {};
  for (const tenor of TENOR_KEYS) yields[tenor] = Math.round(yieldsBp[tenor] ?? 0) + 0;
  return {
    yieldsBp: yields,
    spreadBp: Math.round(spreadBp) + 0,
    cdxBp: Math.round(cdxBp) + 0,
    indexPct: Math.round(indexPct * 100) / 100 + 0,
    volPts: Math.round(volPts * 10) / 10 + 0,
    ...rest,
  };
}

/** Y(a; f2, f5, f30) of section 6: the 10y moves a bp, the 2y f2·a, the 5y f5·a, the 30y f30·a. */
const curveMove = (a, f2, f5, f30) => ({ 2: f2 * a, 5: f5 * a, 10: a, 30: f30 * a });
/** FOMC-style moves led by the 2y: 5y, 10y and 30y as fractions of the 2y move. */
const frontLed = (twoYear, f5, f10, f30) => ({ 2: twoYear, 5: f5 * twoYear, 10: f10 * twoYear, 30: f30 * twoYear });

// ---- Section 6: scheduled outcomes (u in [0, 1)) ------------------------------------------------------------------
const CPI_F = [1.3, 1.15, 0.7];
const PAYROLLS_F = [1.2, 1.15, 0.75];
const HAWKISH_F = [0.9, 0.6, 0.4];
const SURPRISE_F = [0.75, 0.5, 0.3];
const FED_CHAIR_SHARE = 0.5;

const OUTCOMES = {
  cpi: [
    { name: 'hot', label: 'Hot', prob: 0.35, move: (u) => ({ yieldsBp: curveMove(8 + 10 * u, ...CPI_F), spreadBp: 2 * u, cdxBp: 1, indexPct: -(0.8 + u), volPts: 1 + 1.5 * u }) },
    { name: 'inLine', label: 'In line', prob: 0.30, move: (u) => ({ yieldsBp: curveMove(-3 + 6 * u, ...CPI_F), indexPct: -0.3 + 0.6 * u, volPts: -1 }) },
    { name: 'cool', label: 'Cool', prob: 0.35, move: (u) => ({ yieldsBp: curveMove(-(8 + 10 * u), ...CPI_F), spreadBp: -2 * u, cdxBp: -1, indexPct: 0.8 + u, volPts: -(1 + u) }) },
  ],
  payrolls: [
    { name: 'strong', label: 'Strong', prob: 0.35, move: (u) => ({ yieldsBp: curveMove(6 + 9 * u, ...PAYROLLS_F), spreadBp: -1, cdxBp: -1, indexPct: -0.6 + u, volPts: -0.5 + 1.5 * u }) },
    { name: 'inLine', label: 'In line', prob: 0.30, move: (u) => ({ yieldsBp: curveMove(-3 + 6 * u, ...PAYROLLS_F), indexPct: -0.3 + 0.6 * u, volPts: -1 }) },
    { name: 'weak', label: 'Weak', prob: 0.35, move: (u) => ({ yieldsBp: curveMove(-(6 + 9 * u), ...PAYROLLS_F), spreadBp: 2 + 3 * u, cdxBp: 1 + 2 * u, indexPct: -(0.5 + u), volPts: 1 + u }) },
  ],
  fomc: [
    { name: 'hawkishHold', label: 'Hawkish hold', prob: 0.40, move: (u) => ({ yieldsBp: frontLed(5 + 7 * u, ...HAWKISH_F), spreadBp: 2 * u, cdxBp: 1, indexPct: -(0.5 + u), volPts: 0.5 + u }) },
    { name: 'dovishHold', label: 'Dovish hold', prob: 0.40, move: (u) => ({ yieldsBp: frontLed(-(5 + 7 * u), ...HAWKISH_F), spreadBp: -1, cdxBp: -1, indexPct: 0.5 + u, volPts: -(1 + u) }) },
    { name: 'surpriseHike', label: 'Surprise hike', prob: 0.10, move: (u) => ({ yieldsBp: frontLed(15 + 10 * u, ...SURPRISE_F), spreadBp: 5, cdxBp: 3, indexPct: -(1.5 + u), volPts: 2 + 2 * u }) },
    { name: 'surpriseCut', label: 'Surprise cut', prob: 0.10, move: (u) => ({ yieldsBp: frontLed(-(15 + 10 * u), ...SURPRISE_F), spreadBp: -2, cdxBp: -2, indexPct: 1 + u, volPts: 2 + 2 * u }) },
  ],
  fedChair: [
    { name: 'hawkish', label: 'Hawkish', prob: 0.5, move: (u) => ({ yieldsBp: frontLed(FED_CHAIR_SHARE * (5 + 7 * u), ...HAWKISH_F), spreadBp: 1, indexPct: -(0.25 + 0.5 * u), volPts: 0.5 }) },
    { name: 'dovish', label: 'Dovish', prob: 0.5, move: (u) => ({ yieldsBp: frontLed(-FED_CHAIR_SHARE * (5 + 7 * u), ...HAWKISH_F), spreadBp: -1, indexPct: 0.25 + 0.5 * u, volPts: -0.5 }) },
  ],
};

/** The outcome picked by the event's d draw: cumulative probabilities in table order. */
function pickOutcome(kind, d) {
  const list = OUTCOMES[kind];
  let cumulative = 0;
  for (const outcome of list) {
    cumulative += outcome.prob;
    if (d < cumulative) return outcome;
  }
  return list[list.length - 1];
}

// ---- Section 6: unscheduled moves --------------------------------------------------------------------------------
function downgradeMove({ u, d }) {
  const fallen = d < 0.5;
  return makeMove({
    yieldsBp: curveMove(-u, 1, 1, 1), spreadBp: fallen ? between(u, 45, 80) : between(u, 15, 30), cdxBp: 1,
    indexPct: -0.2 * u, rating: fallen ? 'BB+' : 'BBB-', outcome: fallen ? 'fallenAngel' : 'oneNotch',
  });
}

function equityShockMove({ u, d, x }) {
  if (x >= 0.3) {
    const indexPct = -(2 + 2 * u);
    return makeMove({
      yieldsBp: curveMove(-(3 + 5 * u), 1.2, 1.1, 0.8), spreadBp: between(u, 8, 20), cdxBp: between(u, 5, 12),
      indexPct, volPts: 1.8 * Math.abs(indexPct) + (d - 0.5) * 2, outcome: 'sellOff',
    });
  }
  return makeMove({
    yieldsBp: curveMove(between(u, 2, 5), 1, 1, 1), spreadBp: -between(u, 3, 7), cdxBp: -between(u, 2, 4),
    indexPct: between(u, 1.5, 2.5), volPts: -between(u, 1, 2), outcome: 'squeeze',
  });
}

function geopoliticsMove({ u, x }) {
  if (x >= 0.35) {
    return makeMove({
      yieldsBp: curveMove(-(8 + 7 * u), 0.9, 1.0, 0.85), spreadBp: between(u, 3, 10), cdxBp: between(u, 2, 6),
      indexPct: -between(u, 0.5, 1.5), volPts: between(u, 1, 3), outcome: 'flightToQuality',
    });
  }
  return makeMove({
    yieldsBp: curveMove(between(u, 5, 10), 0.9, 1.0, 0.85), spreadBp: -between(u, 3, 7), cdxBp: -between(u, 2, 4),
    indexPct: between(u, 0.5, 1.5), volPts: -between(u, 1, 2), outcome: 'deEscalation',
  });
}

function quietMove({ u, d }) {
  return makeMove({ yieldsBp: curveMove((u - 0.5) * 4, 1, 1, 1), indexPct: (d - 0.5) * 0.6, volPts: -0.5 * u, outcome: 'quiet' });
}

function clientMove({ d }) {
  return makeMove({ outcome: d < 0.5 ? 'clientSells' : 'clientBuys' });
}

/** Section 6 late-day move: −f × the day's cumulative move so far; issuer spread moves with CDX. */
function lateDayMove({ u, d, x }, market, open) {
  const f = (x < 0.5 ? 1 : -1) * (0.3 + 0.3 * u);
  const dayIndexPct = (market.spot / open.spot - 1) * 100;
  const indexPct = Math.abs(dayIndexPct) < 1 ? (d < 0.5 ? 1 : -1) * (0.5 + 0.5 * u) : -f * dayIndexPct;
  const cdxBp = -f * (market.cdxBp - open.cdxBp);
  return makeMove({
    yieldsBp: curveMove(-f * (market.curve[10] - open.curve[10]), 1, 1, 1),
    spreadBp: cdxBp, cdxBp, indexPct, volPts: -f * (market.atmVol - open.atmVol) * VOL_POINT,
    outcome: f > 0 ? 'reversal' : 'acceleration',
  });
}

const UNSCHEDULED_MOVES = { downgrade: downgradeMove, equityShock: equityShockMove, geopolitics: geopoliticsMove, quiet: quietMove, client: clientMove };

/** The market after a move (no time passing). */
function moved(market, move) {
  const curve = {};
  for (const tenor of TENOR_KEYS) curve[tenor] = market.curve[tenor] + move.yieldsBp[tenor];
  return {
    ...market,
    curve,
    spreadBp: market.spreadBp + move.spreadBp,
    cdxBp: market.cdxBp + move.cdxBp,
    spot: market.spot * (1 + move.indexPct / 100),
    atmVol: Math.max(MIN_ATM_VOL, market.atmVol + move.volPts / VOL_POINT),
    rating: move.rating ?? market.rating,
  };
}

// ---- pricing and risk --------------------------------------------------------------------------------------------
const tenYear = (terms, market) => ({ couponRate: terms.coupon10, yieldRate: market.curve[10] * BP, years: 10 });
const fiveYear = (terms, market) => ({ couponRate: terms.coupon5, yieldRate: market.curve[5] * BP, years: 5 });
const corporate = (terms, market) => ({ couponRate: terms.couponCorp, yieldRate: (market.curve[5] + market.spreadBp) * BP, years: 5 });
const callSpec = (terms, market) => ({ type: 'call', strike: terms.strike, years: (OPTION_DAYS - market.hour / SESSION_HOURS) / DAYS_PER_YEAR });
const callMarket = (terms, market) => ({
  spot: market.spot, rate: market.curve[2] * BP, divYield: DIV_YIELD,
  vol: skewVol({ atmVol: market.atmVol, skew: SKEW, spot: market.spot, strike: terms.strike }),
});

/** Unit prices in dollars: per $1mm face (bonds), per $1mm CDX protection, per index unit, per call contract. */
function unitPrices(terms, market) {
  return {
    ust10: bondPrice(tenYear(terms, market)) * PRICE_TO_DOLLARS_PER_MM,
    ust5: bondPrice(fiveYear(terms, market)) * PRICE_TO_DOLLARS_PER_MM,
    corp: bondPrice(corporate(terms, market)) * PRICE_TO_DOLLARS_PER_MM,
    cdx: CDX_DOLLARS_PER_BP_PER_MM * (market.cdxBp - terms.openCdxBp),
    index: market.spot * MULTIPLIER,
    calls: bsPrice(callSpec(terms, market), callMarket(terms, market)) * MULTIPLIER,
  };
}

function bookValue(terms, market, positions) {
  const prices = unitPrices(terms, market);
  return Object.keys(positions).reduce((sum, leg) => sum + positions[leg] * prices[leg], 0);
}

const pnlOf = (ws) => bookValue(ws.terms, ws.market, ws.positions) + ws.cash - ws.terms.value0 - ws.costs;

/** Which desk each leg belongs to (examResult.pnlByDesk). */
const DESKS = { rates: ['ust10', 'ust5'], credit: ['corp', 'cdx'], options: ['calls', 'index'] };
const DESK_OF = Object.fromEntries(Object.entries(DESKS).flatMap(([desk, legs]) => legs.map((leg) => [leg, desk])));
const legsOf = (positions, legs) => Object.fromEntries(legs.map((leg) => [leg, positions[leg]]));

/** P&L per desk: its legs' value change + its own trades' cash − its costs; the three sum to pnlOf. */
function pnlByDeskOf(ws) {
  const result = {};
  for (const [desk, legs] of Object.entries(DESKS)) {
    result[desk] = bookValue(ws.terms, ws.market, legsOf(ws.positions, legs)) + ws.deskCash[desk]
      - bookValue(ws.terms, ws.terms.openMarket, legsOf(ws.terms.openPositions, legs)) - ws.deskCosts[desk];
  }
  return result;
}

/** Books a cash flow and a cost to the total and to a desk (mutates the working state). */
function book(ws, desk, cash, cost) {
  ws.cash += cash;
  ws.costs += cost;
  ws.deskCash = { ...ws.deskCash, [desk]: ws.deskCash[desk] + cash };
  ws.deskCosts = { ...ws.deskCosts, [desk]: ws.deskCosts[desk] + cost };
}

/** Risk in $ per bp (DV01, CS01), index units (delta, gamma per point), $ per vol point (vega), $ per day (theta). */
function riskOf(terms, market, positions) {
  const perMm = (bond) => dv01(bond) * PRICE_TO_DOLLARS_PER_MM;
  const d10 = perMm(tenYear(terms, market));
  const d5 = perMm(fiveYear(terms, market));
  const dCorp = perMm(corporate(terms, market));
  const greeks = bsGreeks(callSpec(terms, market), callMarket(terms, market));
  return {
    dv01: positions.ust10 * d10 + positions.ust5 * d5 + positions.corp * dCorp,
    cs01: positions.corp * dCorp - positions.cdx * CDX_DOLLARS_PER_BP_PER_MM,
    delta: positions.index + positions.calls * greeks.delta,
    gamma: positions.calls * greeks.gamma,
    vega: positions.calls * greeks.vega * MULTIPLIER,
    theta: positions.calls * greeks.theta * MULTIPLIER,
    singleName: positions.corp,
    d10, d5, dCorp, greeks,
  };
}

const singleNameLimit = (rating) => (rating === HIGH_YIELD ? LIMITS.singleNameHY : LIMITS.singleNameIG);

function breachesOf(risk, rating) {
  return {
    dv01: Math.abs(risk.dv01) > LIMITS.dv01,
    cs01: Math.abs(risk.cs01) > LIMITS.cs01,
    delta: Math.abs(risk.delta) > LIMITS.delta,
    vega: Math.abs(risk.vega) > LIMITS.vega,
    singleName: risk.singleName > singleNameLimit(rating) + 1e-9,
  };
}

const breachList = (breaches) => Object.keys(breaches).filter((key) => breaches[key]);

/**
 * Worst P&L over the scenarios, fully repriced with no time passing.
 * @returns {{ loss: number, scenario: string|null }} loss as a positive number (0 if no scenario loses) and the name
 *   of the scenario that produces it (null if none loses)
 */
function worstCaseOf(terms, market, positions, scenarios) {
  const base = bookValue(terms, market, positions);
  let worst = { loss: 0, scenario: null };
  for (const scenario of scenarios) {
    const loss = base - bookValue(terms, moved(market, scenario), positions);
    if (loss > worst.loss) worst = { loss, scenario: scenario.name };
  }
  return worst;
}

const stressLossOf = (terms, market, positions, scenarios) => worstCaseOf(terms, market, positions, scenarios).loss;

// ---- trades (section 4) ------------------------------------------------------------------------------------------
/** Trades qty (signed, + = buy) of a leg at mid, paying the half-spread; mutates the working state. */
function trade(ws, leg, qty) {
  if (qty === 0) return;
  const { terms, market } = ws;
  const prices = unitPrices(terms, market);
  let cost;
  if (leg === 'ust10' || leg === 'ust5') cost = COST.treasuryPoints * PRICE_TO_DOLLARS_PER_MM;
  else if (leg === 'corp') {
    cost = DOLLARS_PER_MM * COST.corporateHalfSpreadBp[market.rating] * BP * modifiedDuration(corporate(terms, market));
  } else if (leg === 'cdx') cost = COST.cdxBp * CDX_DOLLARS_PER_BP_PER_MM;
  else if (leg === 'index') cost = COST.indexPoints * MULTIPLIER;
  else {
    const stressed = (market.atmVol - terms.openAtmVol) * VOL_POINT >= COST.stressedVolRisePoints - 1e-9;
    const vega = bsGreeks(callSpec(terms, market), callMarket(terms, market)).vega;
    cost = vega * (stressed ? COST.callVolPointsStressed : COST.callVolPoints) * MULTIPLIER;
  }
  ws.positions = { ...ws.positions, [leg]: ws.positions[leg] + qty };
  book(ws, DESK_OF[leg], -qty * prices[leg], Math.abs(qty) * cost);
  ws.bidAsk += Math.abs(qty) * cost;
}

function rehedge(ws) {
  trade(ws, 'index', -Math.round(riskOf(ws.terms, ws.market, ws.positions).delta));
}

function flattenAll(ws) {
  for (const leg of ['ust10', 'ust5', 'corp', 'cdx', 'calls', 'index']) trade(ws, leg, -ws.positions[leg]);
}

/** $mm of 10y that carries `dv01Dollars` of DV01, as a whole number. */
const tenYearFor = (risk, dv01Dollars) => Math.round(dv01Dollars / risk.d10);
const buySell = (qty) => (qty >= 0 ? 'buy' : 'sell');
const mm = (face) => `$${formatLevel(Math.abs(face))}mm`;
const tradeText = (qty, what) => `${buySell(qty)} ${mm(qty)} ${what}`;

// ---- Section 7: choices ------------------------------------------------------------------------------------------
/**
 * The choices for an event, sized from the state at decision time. Each has id, label and act(ws) (the trades).
 */
function choicesFor(ws, event, unscheduledMove) {
  const { positions, market } = ws;
  const risk = riskOf(ws.terms, market, positions);
  const hold = { id: 'hold', label: 'Hold', act: () => {} };
  const cutQty = risk.dv01 === 0 ? 0 : -signOf(risk.dv01) * Math.max(1, Math.abs(tenYearFor(risk, risk.dv01 / 2)));
  const cutHalf = { id: 'cutHalf', label: `Cut DV01 by half: ${tradeText(cutQty, '10y')}`, act: (s) => trade(s, 'ust10', cutQty) };
  const flatQty = -tenYearFor(risk, risk.dv01);
  const sellCorp = { id: 'sellCorp', label: `Sell all the corporate (${mm(positions.corp)} Northwind)`, act: (s) => trade(s, 'corp', -s.positions.corp) };
  const hedgeUnits = -Math.round(risk.delta);
  const reHedge = { id: 'rehedge', label: `Re-hedge delta: ${buySell(hedgeUnits)} ${Math.abs(hedgeUnits)} index units`, act: rehedge };
  const addTen = { id: 'addTenYear', label: `Add ${mm(ADD_TEN_YEAR_FACE)} 10y`, act: (s) => trade(s, 'ust10', ADD_TEN_YEAR_FACE) };
  const buyCalls = (qty, id, label) => ({ id, label, act: (s) => { trade(s, 'calls', qty); rehedge(s); } });
  const shortCalls = -positions.calls;
  switch (event.kind) {
    case 'cpi':
    case 'payrolls':
    case 'fomc':
    case 'fedChair':
      return [
        hold,
        cutHalf,
        { id: 'goFlat', label: `Go DV01-flat with the 10y: ${tradeText(flatQty, '10y')}`, act: (s) => trade(s, 'ust10', flatQty) },
        FED_KINDS.has(event.kind)
          ? buyCalls(shortCalls, 'buyAllCalls', `Buy back all ${shortCalls} calls and re-hedge delta`)
          : sellCorp,
      ];
    case 'downgrade': {
      const fallen = unscheduledMove.outcome === 'fallenAngel';
      const limit = singleNameLimit(market.rating);
      const sellQty = fallen ? -Math.max(0, positions.corp - limit) : -positions.corp / 2;
      const cdxQty = Math.round(Math.max(0, risk.cs01) / CDX_DOLLARS_PER_BP_PER_MM);
      return [
        hold,
        fallen
          ? { id: 'sellToLimit', label: `Sell down to the ${mm(limit)} single-name limit`, act: (s) => trade(s, 'corp', sellQty) }
          : { id: 'sellHalf', label: `Sell half the Northwind bonds (${mm(-sellQty)})`, act: (s) => trade(s, 'corp', sellQty) },
        { id: 'sellAll', label: `Sell all ${mm(positions.corp)} Northwind`, act: (s) => trade(s, 'corp', -s.positions.corp) },
        { id: 'buyCdx', label: `Buy ${mm(cdxQty)} CDX IG protection (CS01-matched)`, act: (s) => trade(s, 'cdx', cdxQty) },
      ];
    }
    case 'equityShock':
      return [
        hold,
        reHedge,
        buyCalls(Math.round(shortCalls / 2), 'buyHalfCalls', `Buy back half the calls (${Math.round(shortCalls / 2)}) and re-hedge`),
        buyCalls(shortCalls, 'buyAllCalls', `Buy back all ${shortCalls} calls and re-hedge`),
      ];
    case 'geopolitics':
      return [hold, cutHalf, addTen, sellCorp];
    case 'quiet':
      return [
        hold,
        reHedge,
        buyCalls(-EXTRA_CALLS, 'sellMoreCalls', `Sell ${EXTRA_CALLS} more calls and hedge them`),
        { id: 'flattenAll', label: 'Flatten everything', act: flattenAll },
      ];
    case 'client': {
      const clientSells = unscheduledMove.outcome === 'clientSells';
      const take = (s) => takeClientTrade(s, clientSells);
      const hedgeQty = (clientSells ? -1 : 1) * Math.round((CLIENT_FACE * risk.d5) / risk.d10);
      return [
        { id: 'decline', label: 'Decline the trade', act: () => {} },
        { id: 'takeHold', label: `Take it (${clientSells ? 'buy' : 'sell'} ${mm(CLIENT_FACE)} 5y) and hold`, act: take },
        {
          id: 'takeHedge',
          label: `Take it and hedge: ${tradeText(hedgeQty, '10y')} (DV01-matched)`,
          act: (s) => { take(s); trade(s, 'ust10', hedgeQty); },
        },
      ];
    }
    default: {
      const target = SQUARE_UP_DV01_SHARE * LIMITS.dv01;
      return [
        hold,
        reHedge,
        {
          id: 'squareUp',
          label: 'Square up for the close (re-hedge delta, DV01 to 75% of the limit)',
          act: (s) => {
            rehedge(s);
            const after = riskOf(s.terms, s.market, s.positions);
            if (Math.abs(after.dv01) > target) trade(s, 'ust10', -signOf(after.dv01) * tenYearFor(after, Math.abs(after.dv01) - target));
          },
        },
        addTen,
      ];
    }
  }
}

/** The client trade at mid ∓ 1/32 in your favour: no bid/ask cost, the edge counts as a negative cost. */
function takeClientTrade(ws, clientSells) {
  const qty = clientSells ? CLIENT_FACE : -CLIENT_FACE;
  const price = unitPrices(ws.terms, ws.market).ust5;
  ws.positions = { ...ws.positions, ust5: ws.positions.ust5 + qty };
  book(ws, 'rates', -qty * price, -CLIENT_EDGE);
}

// ---- working state -----------------------------------------------------------------------------------------------
function privateOf(day) {
  const hidden = privateDays.get(day);
  if (!hidden) throw new TypeError('finalExam: unknown day (use the object createExamDay returned)');
  return hidden;
}

function working(state) {
  return {
    ...state,
    positions: { ...state.positions },
    decisions: [...state.decisions],
    history: { ...state.history, events: [...state.history.events] },
    attribution: { ...state.attribution },
  };
}

const eventAt = (state, index) => privateOf(state.day).events[index];
const isScheduled = (kind) => SCHEDULED_KINDS.has(kind);

/** Scenarios for grading and stress: a scheduled event's outcomes at u = 1, otherwise the four generic moves. */
function scenariosFor(event) {
  if (event && isScheduled(event.kind)) {
    return OUTCOMES[event.kind].map((outcome) => makeMove({ ...outcome.move(1), name: outcome.label }));
  }
  return GENERIC_SCENARIOS;
}

/**
 * Moves the market (and/or the clock), recording the option book's P&L (calls + index units) and its attribution
 * with the Greeks at the start of the change: Δ·ΔS, ½Γ·ΔS², θ·Δt, vega·Δσ (Δσ of the calls' own vol).
 */
function advance(ws, { move = null, hour = ws.market.hour }) {
  const before = ws.market;
  const after = { ...(move ? moved(before, move) : before), hour };
  const { terms, positions } = ws;
  const risk = riskOf(terms, before, positions);
  const spotMove = after.spot - before.spot;
  const volMovePoints = (callMarket(terms, after).vol - callMarket(terms, before).vol) * VOL_POINT;
  const days = (hour - before.hour) / SESSION_HOURS;
  const optionBook = (market) => {
    const prices = unitPrices(terms, market);
    return positions.calls * prices.calls + positions.index * prices.index;
  };
  ws.attribution = {
    actual: ws.attribution.actual + optionBook(after) - optionBook(before),
    delta: ws.attribution.delta + risk.delta * spotMove * MULTIPLIER,
    gamma: ws.attribution.gamma + 0.5 * risk.gamma * spotMove ** 2 * MULTIPLIER,
    theta: ws.attribution.theta + risk.theta * days,
    vega: ws.attribution.vega + risk.vega * volMovePoints,
  };
  ws.market = after;
}

/** Updates the day's peak |exposure| / limit for DV01, CS01, delta and vega with the current mark. */
function notePeak(ws) {
  const risk = riskOf(ws.terms, ws.market, ws.positions);
  const peak = { ...ws.peakLimitUse };
  for (const key of Object.keys(peak)) peak[key] = Math.max(peak[key], Math.abs(risk[key]) / LIMITS[key]);
  ws.peakLimitUse = peak;
}

/** Section 3 stop: below −$350k the book is flattened at bid/ask; later decisions score 0. */
function applyStop(ws) {
  if (ws.stoppedOut || pnlOf(ws) >= -LIMITS.loss) return;
  flattenAll(ws);
  ws.stoppedOut = true;
}

/** Moves the clock to event `index` (or the close), applying an unscheduled event's move first. */
function enterEvent(ws, index) {
  ws.index = index;
  if (index >= FINAL_EXAM.events) {
    advance(ws, { hour: SESSION_HOURS });
    applyStop(ws);
    notePeak(ws);
    ws.lastMove = null;
    return;
  }
  const event = eventAt(ws, index);
  advance(ws, { hour: event.hour });
  if (isScheduled(event.kind)) {
    ws.lastMove = null;
    notePeak(ws);
    return;
  }
  const move = event.kind === 'lateDay'
    ? lateDayMove(event, ws.market, ws.terms.openMarket)
    : UNSCHEDULED_MOVES[event.kind](event);
  const corpPriceBefore = unitPrices(ws.terms, ws.market).corp;
  const corpHeld = ws.positions.corp;
  advance(ws, { move });
  ws.lastMove = move;
  ws.history.events[index] = { kind: event.kind, outcome: move.outcome, move };
  if (event.kind === 'downgrade') {
    ws.history.downgrade = { corpHeld, corpPnl: corpHeld * (unitPrices(ws.terms, ws.market).corp - corpPriceBefore) };
  }
  applyStop(ws);
  notePeak(ws);
}

// ---- grading (section 8) -----------------------------------------------------------------------------------------
function gradeChoices(state) {
  const cached = gradeCache.get(state);
  if (cached) return cached;
  const event = eventAt(state, state.index);
  const scenarios = scenariosFor(event);
  const { terms } = state;
  const worstBefore = worstCaseOf(terms, state.market, state.positions, scenarios);
  const stressBefore = worstBefore.loss;
  const headroom = Math.max(0, LIMITS.loss + pnlOf(state));
  const results = choicesFor(state, event, state.lastMove).map((choice) => {
    const ws = working(state);
    choice.act(ws);
    const cost = ws.costs - state.costs;
    const worstAfter = worstCaseOf(terms, ws.market, ws.positions, scenarios);
    const stressAfter = worstAfter.loss;
    const breachesAfter = breachList(breachesOf(riskOf(terms, ws.market, ws.positions), ws.market.rating));
    const terms3 = {
      soft: GRADING.softWeight * Math.max(0, stressAfter - GRADING.softShare * headroom),
      hard: GRADING.hardWeight * Math.max(0, stressAfter - headroom),
      increase: GRADING.increaseWeight * Math.max(0, stressAfter - stressBefore),
    };
    const utility = -cost - terms3.soft - terms3.hard - terms3.increase - GRADING.breachPenalty * breachesAfter.length;
    const tradesNothing = choice.id !== 'hold' && choice.id !== 'decline' && cost === 0
      && Object.keys(ws.positions).every((leg) => ws.positions[leg] === state.positions[leg]);
    return {
      id: choice.id, label: tradesNothing ? `${choice.label} (nothing to trade)` : choice.label,
      ws, cost, stressAfter, worstAfter, breachesAfter, utility,
      stressPenalty: terms3.soft + terms3.hard + terms3.increase, tradesNothing,
    };
  });
  const best = Math.max(...results.map((r) => r.utility));
  const fewestBreaches = Math.min(...results.map((r) => r.breachesAfter.length));
  const tolerance = Math.max(GRADING.okTolerance, GRADING.okShare * Math.abs(best));
  for (const r of results) {
    if (r.utility >= best - GRADING.tieTolerance) r.quality = 'best';
    else if (r.breachesAfter.length === fewestBreaches && r.utility >= best - tolerance) r.quality = 'ok';
    else r.quality = 'poor';
  }
  const graded = { event, state, stressBefore, worstBefore, headroom, results };
  gradeCache.set(state, graded);
  return graded;
}

const LIMIT_NAMES = { dv01: 'DV01', cs01: 'CS01', delta: 'delta', vega: 'vega', singleName: 'single-name' };
const CDX_BASIS_NOTE = 'CDX IG hedges market-wide spreads, not Northwind\'s own risk';

const QUALITY_WORDS = { best: 'Best', ok: 'OK', poor: 'Poor' };
const CURVE_NOTE = 'DV01-flat is not curve-flat: long the 5y corporate, short the 10y';
const DELTA_NOTE = 'Re-hedging made it worse: your delta was offsetting the worst case';
const STRESS_SAME = 0.5;   // dollars: stress changes smaller than this read as unchanged

/** "−$57,639 (Surprise hike)", or "$0" when no scenario loses. */
const worstText = (worst) => (worst.loss > 0 ? `${dollars(-worst.loss)} (${worst.scenario})` : '$0 (no scenario loses)');

/** How a choice moved the worst case. */
function stressChange(before, after) {
  if (Math.abs(after.loss - before.loss) < STRESS_SAME) return `leaves the worst case at ${worstText(after)}`;
  if (before.loss > 0 && after.loss > 0 && before.scenario === after.scenario) {
    return `takes the worst case (${after.scenario}) from ${dollars(-before.loss)} to ${dollars(-after.loss)}`;
  }
  return `takes the worst case from ${worstText(before)} to ${worstText(after)}`;
}

/** What a choice did about cost: bid/ask paid, client edge earned or forgone. */
function costPhrase(result) {
  if (result.id === 'decline') return `forgoes ${dollars(CLIENT_EDGE)} of client edge`;
  if (result.cost === -CLIENT_EDGE) return `earns ${dollars(CLIENT_EDGE)} of client edge`;
  if (result.cost < 0) return `earns ${dollars(-result.cost)} net (client edge less bid/ask)`;
  return result.cost === 0 ? 'costs nothing' : `pays ${dollars(result.cost)} in bid/ask`;
}

const breachPhrase = (result) => {
  const names = result.breachesAfter.map((key) => LIMIT_NAMES[key]).join(', ');
  return `leaves the book over its ${names} limit${result.breachesAfter.length > 1 ? 's' : ''}`;
};

/**
 * Plain-words reason for the grade (section 8), led by the dominant term: a limit breach, the cost (or forgone
 * client edge), or the stress change. For a non-best choice the dominant term is the largest part of its utility
 * gap to the best choice, and the reason says what the best choice did better.
 */
function reasonFor(result, graded) {
  const best = graded.results.find((r) => r.quality === 'best');
  const stress = (r) => `${stressChange(graded.worstBefore, r.worstAfter)} against ${dollars(graded.headroom)} of headroom`;
  let text;
  if (result.quality === 'best') {
    let lead;
    if (result.breachesAfter.length > 0) {
      lead = `it ${breachPhrase(result)}, but every alternative breaches as much or more; it ${costPhrase(result)}`;
    }
    else if (Math.abs(result.cost) >= result.stressPenalty) lead = `it ${costPhrase(result)} and ${stress(result)}`;
    else lead = `it ${stress(result)} and ${costPhrase(result)}`;
    text = `Best: ${lead}.`;
  } else {
    const gaps = {
      breach: GRADING.breachPenalty * (result.breachesAfter.length - best.breachesAfter.length),
      cost: result.cost - best.cost,
      stress: result.stressPenalty - best.stressPenalty,
    };
    const dominant = ['breach', 'cost', 'stress'].reduce((a, b) => (gaps[b] > gaps[a] ? b : a));
    const word = QUALITY_WORDS[result.quality];
    const bestName = `the best choice, "${best.label}",`;
    if (dominant === 'breach') {
      const better = best.breachesAfter.length === 0 ? 'stays inside every limit' : `breaches fewer limits (${best.breachesAfter.length})`;
      text = `${word}: it ${breachPhrase(result)}; ${bestName} ${better}.`;
      if (result.id === 'decline') text = `${text} Declining also forgoes ${dollars(CLIENT_EDGE)} of client edge.`;
    } else if (dominant === 'cost') {
      text = `${word}: it ${costPhrase(result)}, ${dollars(gaps.cost)} worse than ${bestName} which ${costPhrase(best)}.`;
    } else {
      text = `${word}: it ${stress(result)}; ${bestName} brings the worst case to ${worstText(best.worstAfter)} `
        + `and ${costPhrase(best)}.`;
      if (result.id === 'decline') text = `${text} Declining also forgoes ${dollars(CLIENT_EDGE)} of client edge.`;
    }
  }
  if (result.tradesNothing) text = `Trades nothing here, so it counts as holding. ${text}`;
  if (result.id === 'buyCdx') text = `${text} ${CDX_BASIS_NOTE}.`;
  if (result.id === 'goFlat' && isScheduled(graded.event.kind) && graded.state.positions.corp > 0) {
    text = `${text} ${CURVE_NOTE}.`;
  }
  if (result.id === 'rehedge' && result.stressAfter > graded.stressBefore + STRESS_SAME) text = `${text} ${DELTA_NOTE}.`;
  return text;
}

// ---- exported API ------------------------------------------------------------------------------------------------
/**
 * Creates the trading day. Deterministic per seed.
 * @param {number} seed integer
 * @returns {object} frozen Day = {
 *   template: 'fomc' (CPI 08:30, FOMC 14:00) | 'payrolls' (payrolls 08:30, Fed Chair 14:00),
 *   market: { curve: { 2, 5, 10, 30 } (bp), spreadBp (Northwind 5y over the 5y), cdxBp, spot (index points),
 *     atmVol (decimal), rate (decimal, = 2y), divYield (0.015), rating: 'BBB' },
 *   book: { ust10: { face ($mm), coupon }, corporate: { name: 'Northwind', face: 5, coupon, years: 5 },
 *     calls: { contracts (number short), strike, days: 30 }, indexUnits },
 *   limits: { dv01 ($/bp), cs01 ($/bp), delta (units), vega ($/vol point), loss ($), singleNameIG ($mm),
 *     singleNameHY ($mm) },
 *   morningNote (string) }
 *   Event order, hidden draws (u, d, x) and moves stay private to this module.
 * @throws {TypeError} if seed is not an integer
 */
export function createExamDay(seed) {
  const rng = createRng(seed);
  const twoYear = randomInt(rng, ...OPEN.twoYearBp);
  const slope = randomInt(rng, ...OPEN.slopeBp);
  const curve = {
    2: twoYear, 5: twoYear + Math.round(OPEN.fiveYearSlopeShare * slope), 10: twoYear + slope,
    30: twoYear + slope + randomInt(rng, ...OPEN.thirtyOverTenBp),
  };
  const spreadBp = randomInt(rng, ...OPEN.spreadBp);
  const cdxBp = randomInt(rng, ...OPEN.cdxBp);
  const spot = randomInt(rng, ...OPEN.spot);
  const atmVol = randomInt(rng, ...OPEN.atmVolPct) / VOL_POINT;
  const face10 = TEN_YEAR_FACES[randomInt(rng, 0, TEN_YEAR_FACES.length - 1)];
  const contracts = CONTRACT_CHOICES[randomInt(rng, 0, CONTRACT_CHOICES.length - 1)];
  const template = rng.next() < 0.5 ? 'fomc' : 'payrolls';
  const unscheduled = shuffle(rng, UNSCHEDULED);
  const middle = unscheduled.slice(0, 3);
  middle.splice(rng.next() < 0.5 ? 2 : 3, 0, 'quiet');   // quiet hour at slot 4 or 5
  const kinds = [template === 'fomc' ? 'cpi' : 'payrolls', ...middle, template === 'fomc' ? 'fomc' : 'fedChair', unscheduled[3], 'lateDay'];
  const events = kinds.map((kind, i) => ({ kind, time: SLOT_TIMES[i], hour: SLOT_HOURS[i], u: rng.next(), d: rng.next(), x: rng.next() }));
  const quizSeed = randomInt(rng, 0, 2 ** 31 - 1);

  const market = { curve, spreadBp, cdxBp, spot, atmVol, rating: 'BBB', hour: 0 };
  const terms = {
    coupon10: auctionCouponRate(curve[10]), coupon5: auctionCouponRate(curve[5]),
    couponCorp: auctionCouponRate(curve[5] + spreadBp), strike: Math.ceil(spot / STRIKE_STEP) * STRIKE_STEP,
    openCdxBp: cdxBp, openAtmVol: atmVol, openMarket: market,
  };
  const delta = bsGreeks(callSpec(terms, market), callMarket(terms, market)).delta;
  const positions = { ust10: face10, ust5: 0, corp: CORPORATE_FACE, cdx: 0, index: Math.round(contracts * delta), calls: -contracts };
  terms.value0 = bookValue(terms, market, positions);
  terms.openPositions = positions;
  const overDv01 = breachesOf(riskOf(terms, market, positions), 'BBB').dv01;
  const [first, fed] = template === 'fomc' ? ['CPI at 08:30', 'the FOMC decision at 14:00'] : ['payrolls at 08:30', 'the Fed Chair at 14:00'];
  const morningNote = `Today: ${first} and ${fed}; anything else can happen in between. You run a long `
    + `${mm(face10)} 10y Treasury, a long ${mm(CORPORATE_FACE)} Northwind 5y (BBB) and ${contracts} short TFX calls `
    + `(strike ${formatLevel(terms.strike)}, ${OPTION_DAYS} days), delta-hedged with ${positions.index} index units.`
    + (overDv01 ? ' An overnight client trade left the desk over its DV01 limit: fix it.' : '');

  const day = deepFreeze({
    template,
    market: { curve: { ...curve }, spreadBp, cdxBp, spot, atmVol, rate: curve[2] / BP_PER_UNIT, divYield: DIV_YIELD, rating: 'BBB' },
    book: {
      ust10: { face: face10, coupon: terms.coupon10 },
      corporate: { name: 'Northwind', face: CORPORATE_FACE, coupon: terms.couponCorp, years: 5 },
      calls: { contracts, strike: terms.strike, days: OPTION_DAYS },
      indexUnits: positions.index,
    },
    limits: { ...LIMITS },
    morningNote,
  });
  privateDays.set(day, { events, quizSeed, terms: deepFreeze(terms), positions });
  return day;
}

/**
 * @param {object} day  from createExamDay
 * @returns {object} frozen State at the first event (08:30). Fields the UI may read: index (0–8; 8 = closed),
 *   market { curve, spreadBp, cdxBp, spot, atmVol, rating, hour }, positions { ust10, ust5, corp (face $mm), cdx
 *   ($mm protection bought), index (units), calls (contracts, negative = short) }, stoppedOut, decisions
 *   [{ index, choiceId, quality, points, breached }]. Use markBook for P&L and risk.
 * @throws {TypeError} if day did not come from createExamDay
 */
export function startExam(day) {
  const hidden = privateOf(day);
  const ws = {
    day, terms: hidden.terms, index: 0, market: hidden.terms.openMarket, positions: { ...hidden.positions },
    cash: 0, costs: 0, bidAsk: 0, deskCash: { rates: 0, credit: 0, options: 0 }, deskCosts: { rates: 0, credit: 0, options: 0 },
    peakLimitUse: { dv01: 0, cs01: 0, delta: 0, vega: 0 }, stoppedOut: false, lastMove: null, decisions: [],
    history: { events: [], downgrade: null, cdxBoughtOnDowngrade: false, dv01AfterFirst: null, vegaAfterShock: null },
    attribution: { actual: 0, delta: 0, gamma: 0, theta: 0, vega: 0 },
  };
  notePeak(ws);
  enterEvent(ws, 0);
  return deepFreeze(ws);
}

function rangeText(outcome) {
  const low = makeMove(outcome.move(0));
  const high = makeMove(outcome.move(1));
  const span = (a, b, digits, unit) => (a === b ? `${signed(a, digits)}${unit}` : `${signed(a, digits)} to ${signed(b, digits)}${unit}`);
  return `2y ${span(low.yieldsBp[2], high.yieldsBp[2], 0, ' bp')}, 10y ${span(low.yieldsBp[10], high.yieldsBp[10], 0, ' bp')}, `
    + `index ${span(low.indexPct, high.indexPct, 2, '%')}, vol ${span(low.volPts, high.volPts, 1, ' pts')}`;
}

const SCHEDULED_HEADLINES = {
  cpi: 'CPI at 08:30: consensus +0.3% m/m. A hot print hits the front end hardest.',
  payrolls: 'Payrolls at 08:30: consensus +180k jobs, unemployment 4.1%.',
  fomc: 'FOMC decision at 14:00: the market expects rates on hold; the statement sets the tone.',
  fedChair: 'The Fed Chair speaks at 14:00 on the outlook for rates.',
};

function unscheduledHeadline(move) {
  const index = `TFX ${signed(move.indexPct, 2)}%`;
  const vol = `vol ${signed(move.volPts, 1)} pts`;
  const tenYearText = `10y ${signed(move.yieldsBp[10], 0)} bp`;
  switch (move.outcome) {
    case 'fallenAngel': return `Northwind cut to BB+: a fallen angel. Its spread widens ${move.spreadBp} bp; forced sellers are coming.`;
    case 'oneNotch': return `Northwind downgraded one notch to BBB−. Its spread widens ${move.spreadBp} bp.`;
    case 'sellOff': return `Equity sell-off: ${index}, ${vol}, ${tenYearText}, CDX ${signed(move.cdxBp, 0)} bp.`;
    case 'squeeze': return `Short squeeze in equities: ${index}, ${vol}.`;
    case 'flightToQuality': return `Geopolitical flare-up, flight to quality: ${tenYearText}, ${index}, ${vol}.`;
    case 'deEscalation': return `Tensions ease: ${tenYearText}, ${index}, ${vol}.`;
    case 'quiet': return 'Quiet hour: little news while time decay ticks in.';
    case 'clientSells': return `A client wants to sell you ${mm(CLIENT_FACE)} of an off-the-run 5y Treasury, 1/32 under mid.`;
    case 'clientBuys': return `A client wants to buy ${mm(CLIENT_FACE)} of an off-the-run 5y Treasury from you, 1/32 over mid.`;
    case 'reversal': return `Into the close: the day's move reverses. ${index}, ${tenYearText}, ${vol}.`;
    default: return `Into the close: the day's move accelerates. ${index}, ${tenYearText}, ${vol}.`;
  }
}

/**
 * The event the player faces now.
 * @param {object} state  from startExam or decide
 * @returns {object|null} null after the close; otherwise { index, time ('08:30'), kind ('cpi' | 'payrolls' | 'fomc'
 *   | 'fedChair' | 'downgrade' | 'equityShock' | 'geopolitics' | 'quiet' | 'client' | 'lateDay'), phase ('pre' for
 *   scheduled events: move not applied yet; 'post' for unscheduled: move already applied), headline, outcomes
 *   ([{ id, name, prob, rangeText, pnlAtExtreme ($, the current book's P&L at u = 1) }] for scheduled events, else
 *   null), choices [{ id, label }] (only 'hold' after a stop-out) }. Never exposes a future move.
 */
export function currentEvent(state) {
  if (state.index >= FINAL_EXAM.events) return null;
  const event = eventAt(state, state.index);
  const scheduled = isScheduled(event.kind);
  const base = bookValue(state.terms, state.market, state.positions);
  const outcomes = scheduled
    ? OUTCOMES[event.kind].map((outcome) => ({
      id: outcome.name,
      name: outcome.label,
      prob: outcome.prob,
      rangeText: rangeText(outcome),
      pnlAtExtreme: bookValue(state.terms, moved(state.market, makeMove(outcome.move(1))), state.positions) - base,
    }))
    : null;
  const choices = state.stoppedOut
    ? [{ id: 'hold', label: 'Stand aside: stopped out, the book is flat' }]
    : gradeChoices(state).results.map(({ id, label }) => ({ id, label }));
  return deepFreeze({
    index: state.index,
    time: event.time,
    kind: event.kind,
    phase: scheduled ? 'pre' : 'post',
    headline: scheduled ? SCHEDULED_HEADLINES[event.kind] : unscheduledHeadline(state.lastMove),
    outcomes,
    choices,
  });
}

const UNSCHEDULED_LABELS = {
  fallenAngel: 'Fallen angel (BB+)', oneNotch: 'One-notch downgrade (BBB−)', sellOff: 'Equity sell-off',
  squeeze: 'Short squeeze', flightToQuality: 'Flight to quality', deEscalation: 'De-escalation', quiet: 'Quiet hour',
  clientSells: 'Client sells', clientBuys: 'Client buys', reversal: 'Late-day reversal',
  acceleration: 'Late-day acceleration',
};

/** The move as the UI sees it (no internal fields). */
function publicMove(kind, move) {
  const { yieldsBp, spreadBp, cdxBp, indexPct, volPts, outcome } = move;
  const outcomeLabel = isScheduled(kind)
    ? OUTCOMES[kind].find((o) => o.name === outcome).label
    : UNSCHEDULED_LABELS[outcome];
  return { yieldsBp: { ...yieldsBp }, spreadBp, cdxBp, indexPct, volPts, outcome, outcomeLabel };
}

/**
 * Takes the player's decision on the current event.
 * @param {object} state  from startExam or decide, before the close
 * @param {string} choiceId  one of currentEvent(state).choices
 * @returns {{ state: object, feedback: { quality: 'best'|'ok'|'poor', reason: string, cost: number,
 *   stressBefore: number, stressAfter: number, headroom: number, breachesAfter: string[] }, move: object,
 *   markAfterMove: object }}
 *   The trade is graded at decision time (section 8), then for a scheduled event its move is applied. move =
 *   { yieldsBp: { 2, 5, 10, 30 }, spreadBp, cdxBp, indexPct, volPts, outcome, outcomeLabel } (applied in this call
 *   for a scheduled event; the one that preceded the decision for an unscheduled event). markAfterMove = markBook
 *   after the trade and this event's move, before the next event's move (stress over the generic scenarios).
 *   reason explains the grade in plain words (see reasonFor). Dollars for cost (negative =
 *   client edge), stress and headroom. After a stop-out every decision is 'poor' (scores 0) and trades nothing.
 * @throws {RangeError} after the close or on an unknown choiceId
 */
export function decide(state, choiceId) {
  if (state.index >= FINAL_EXAM.events) throw new RangeError('decide: the day is over');
  const event = eventAt(state, state.index);
  let ws;
  let feedback;
  let quality;
  if (state.stoppedOut) {
    if (choiceId !== 'hold') throw new RangeError(`decide: unknown choice ${choiceId}`);
    ws = working(state);
    quality = 'poor';
    feedback = {
      quality, reason: 'Stopped out: the book was flattened at the loss limit, so decisions no longer score.',
      cost: 0, stressBefore: 0, stressAfter: 0, headroom: Math.max(0, LIMITS.loss + pnlOf(state)), breachesAfter: [],
    };
  } else {
    const graded = gradeChoices(state);
    const result = graded.results.find((r) => r.id === choiceId);
    if (!result) throw new RangeError(`decide: unknown choice ${choiceId}`);
    ws = working(result.ws);
    quality = result.quality;
    feedback = {
      quality, reason: reasonFor(result, graded), cost: result.cost, stressBefore: graded.stressBefore,
      stressAfter: result.stressAfter, headroom: graded.headroom, breachesAfter: result.breachesAfter,
    };
  }
  const riskAfter = riskOf(ws.terms, ws.market, ws.positions);
  const breached = !ws.stoppedOut && breachList(breachesOf(riskAfter, ws.market.rating)).length > 0;
  ws.decisions.push({ index: state.index, choiceId, quality, points: POINTS[quality], breached });
  if (state.index === 0) ws.history.dv01AfterFirst = riskAfter.dv01;
  if (event.kind === 'equityShock') ws.history.vegaAfterShock = riskAfter.vega;
  if (event.kind === 'downgrade' && choiceId === 'buyCdx' && ws.positions.cdx > state.positions.cdx) {
    ws.history.cdxBoughtOnDowngrade = true;
  }
  let move = state.lastMove;
  if (isScheduled(event.kind)) {
    const outcome = pickOutcome(event.kind, event.d);
    move = makeMove({ ...outcome.move(event.u), outcome: outcome.name });
    advance(ws, { move });
    ws.history.events[state.index] = { kind: event.kind, outcome: outcome.name, move };
    applyStop(ws);
  }
  notePeak(ws);
  const markAfterMove = markOf(ws, GENERIC_SCENARIOS);
  enterEvent(ws, state.index + 1);
  return {
    state: deepFreeze(ws), feedback: deepFreeze(feedback), move: deepFreeze(publicMove(event.kind, move)),
    markAfterMove: deepFreeze(markAfterMove),
  };
}

/**
 * The book now.
 * @param {object} state
 * @returns {{ pnl: number, dv01: number, cs01: number, delta: number, gamma: number, vega: number, theta: number,
 *   singleName: number, stressLoss: number, headroom: number, breaches: { dv01, cs01, delta, vega, singleName },
 *   limitsInForce: { dv01, cs01, delta, vega, singleName, stopLoss }, stoppedOut: boolean }}
 *   pnl $ since the open (after costs); dv01 and cs01 $ per bp (cs01 = corporate − CDX protection, long credit
 *   positive); delta and gamma index units (gamma per index point); vega $ per vol point; theta $ per calendar day;
 *   singleName = Northwind face ($mm); stressLoss $ (worst of the current event's scenarios, section 8; the generic
 *   set after the close); headroom = max(0, 350,000 + pnl); limitsInForce = the limits now ($/bp, units, $/vol point,
 *   singleName $mm: 5 while BBB or BBB−, 2 once BB+; stopLoss $).
 */
export function markBook(state) {
  const event = state.index < FINAL_EXAM.events ? eventAt(state, state.index) : null;
  return markOf(state, scenariosFor(event));
}

function markOf(state, scenarios) {
  const risk = riskOf(state.terms, state.market, state.positions);
  const pnl = pnlOf(state);
  return {
    pnl,
    dv01: risk.dv01,
    cs01: risk.cs01,
    delta: risk.delta,
    gamma: risk.gamma,
    vega: risk.vega,
    theta: risk.theta,
    singleName: risk.singleName,
    stressLoss: stressLossOf(state.terms, state.market, state.positions, scenarios),
    headroom: Math.max(0, LIMITS.loss + pnl),
    breaches: breachesOf(risk, state.market.rating),
    limitsInForce: {
      dv01: LIMITS.dv01, cs01: LIMITS.cs01, delta: LIMITS.delta, vega: LIMITS.vega,
      singleName: singleNameLimit(state.market.rating), stopLoss: LIMITS.loss,
    },
    stoppedOut: state.stoppedOut,
  };
}

// ---- Section 10: quiz --------------------------------------------------------------------------------------------
const TENOR_LABELS = ['2y', '5y', '10y', '30y'];
const EVENT_NAMES = {
  cpi: 'the CPI release', payrolls: 'payrolls', fomc: 'the FOMC decision', fedChair: "the Fed Chair's remarks",
  downgrade: 'the Northwind downgrade', equityShock: 'the equity shock', geopolitics: 'the geopolitical news',
  quiet: 'the quiet hour', client: 'the client trade', lateDay: 'the late-day move',
};

/** A number question: the answer and ×0.5, ×1.5, ×2, each rounded to `step`; null unless all four differ. */
function numberQuestion(question, value, step, format, explain) {
  const multiples = [1, 0.5, 1.5, 2].map((m) => roundTo(Math.abs(value) * m, step));
  if (new Set(multiples).size !== 4 || multiples[1] <= 0) return null;
  const ascending = [...multiples].sort((a, b) => a - b);
  return {
    question, choices: ascending.map(format), answer: ascending.indexOf(multiples[0]), explanation: explain(format(multiples[0])),
  };
}

/**
 * A "which tenor moved most" (or least, pick = Math.min) question from bp moves per tenor; null unless exactly one
 * tenor is the answer and something moved.
 */
function extremeTenor(question, yieldsBp, eventIndex, pick = Math.max) {
  const sizes = TENOR_KEYS.map((tenor) => Math.abs(yieldsBp[tenor]));
  const answer = pick(...sizes);
  if (Math.max(...sizes) === 0 || sizes.filter((size) => size === answer).length > 1) return null;
  const moves = TENOR_KEYS.map((tenor, i) => `${TENOR_LABELS[i]} ${signed(yieldsBp[tenor], 0)} bp`).join(', ');
  const index = sizes.indexOf(answer);
  const why = pick === Math.max && index === 0
    ? ' The front end moves most on news about the Fed\'s next steps.'
    : '';
  return {
    question, choices: [...TENOR_LABELS], answer: index, eventIndex,
    explanation: `The moves were ${moves}: the ${TENOR_LABELS[index]} moved ${pick === Math.max ? 'most' : 'least'}.${why}`,
  };
}

/** "Which tenor moved most on [event]?" from the realised (whole-bp) move. */
function tenorQuestion(history, index) {
  const record = history.events[index];
  return record
    ? extremeTenor(`Which Treasury yield moved most on ${EVENT_NAMES[record.kind]}?`, record.move.yieldsBp, index)
    : null;
}

function textQuestion(rng, question, answer, distractors, explanation) {
  const choices = shuffle(rng, [answer, ...distractors]);
  return { question, choices, answer: choices.indexOf(answer), explanation };
}

const MIN_DV01_QUESTION = 1000;   // $ per bp: below this the DV01 question only tests rounding
const pickOne = (rng, list) => list[randomInt(rng, 0, list.length - 1)];

function familyA(rng, state) {
  const { history, terms } = state;
  const open = terms.openMarket;
  const greeks = bsGreeks(callSpec(terms, open), callMarket(terms, open));
  const breakEven = Math.sqrt((2 * Math.abs(greeks.theta)) / Math.abs(greeks.gamma));
  const money = (value) => `$${formatLevel(value)}`;
  const vega = history.vegaAfterShock ?? 0;
  const dv01First = history.dv01AfterFirst ?? 0;
  const candidates = [
    Math.abs(dv01First) >= MIN_DV01_QUESTION && numberQuestion(
      `How much DV01 were you ${dv01First < 0 ? 'short' : 'long'} just after the 08:30 decision ($ per bp, nearest $100)?`,
      dv01First, 100, money,
      (answer) => `DV01 is what the book makes if yields fall 1 bp. After your 08:30 trade you were `
        + `${dv01First < 0 ? 'short' : 'long'} about ${answer} per bp, so the book ${dv01First < 0 ? 'loses' : 'makes'} `
        + 'that much for each 1 bp fall in yields: the 10y, the Northwind bond and any 5y Treasuries added together.'),
    numberQuestion(`How much vega were you ${vega < 0 ? 'short' : 'long'} just after the equity shock ($ per vol point, nearest $100)?`,
      vega, 100, money,
      (answer) => `Vega is the P&L for a 1-point rise in implied vol. After your equity-shock decision the calls left you `
        + `${vega < 0 ? 'short' : 'long'} about ${answer} per vol point.`),
    numberQuestion('At the open, how far did the index have to move in a day for the calls\' gamma loss to equal their '
      + 'theta (break-even move √(2|θ|/Γ), nearest 5 points)?', breakEven, 5, (value) => `${value} points`,
      (answer) => `A short option earns theta each day and loses ½·Γ·move² on the move; they balance at √(2|θ|/Γ) ≈ ${answer}, `
        + 'about one day\'s 1 s.d. move (spot × vol / √365). Bigger daily moves lose money; smaller ones make it.'),
  ].filter(Boolean);
  return pickOne(rng, candidates);
}

/**
 * Family B: which Greek explains most of the option book's P&L, asked when the largest component is at least 1.5×
 * the second; otherwise a tenor question. On the rare day with no tenor question either (about 1 in 20,000), the
 * Greek question is asked anyway as long as one component is strictly largest.
 */
function familyB(state) {
  const { attribution } = state;
  const sizes = ['delta', 'gamma', 'theta', 'vega'].map((key) => Math.abs(attribution[key]));
  const sorted = [...sizes].sort((a, b) => b - a);
  const made = attribution.actual >= 0 ? 'made' : 'lost';
  const names = ['Delta', 'Gamma', 'Theta', 'Vega'];
  const answer = sizes.indexOf(sorted[0]);
  const keys = ['delta', 'gamma', 'theta', 'vega'];
  const parts = keys.map((key, i) => `${names[i].toLowerCase()} ${dollars(roundTo(attribution[key], 100))}`);
  const other = attribution.actual - keys.reduce((sum, key) => sum + attribution[key], 0);
  const greek = {
    question: `Before bid/ask, your option book (the calls and their index hedge) ${made} `
      + `${dollars(Math.abs(roundTo(attribution.actual, 100)))} today. Which Greek explains most of it?`,
    choices: names,
    answer,
    explanation: `Using the Greeks at the start of each move (Δ·ΔS, ½Γ·ΔS², θ·Δt, vega·Δσ): ${parts.join(', ')}, `
      + `other (higher-order) ${dollars(roundTo(other, 100))}; together ${dollars(roundTo(attribution.actual, 100))}. `
      + `${names[answer]} was the largest part.`,
  };
  if (sorted[0] > 0 && sorted[0] >= 1.5 * sorted[1]) return greek;
  const tenor = tenorFallback(state);
  if (tenor) return tenor;
  if (sorted[0] > sorted[1]) return greek;
  throw new Error('buildQuiz: no valid family B question');
}

/**
 * Family B's fallback tenor question: the scheduled events first, then any event, then the whole day (open to
 * close). Rounded moves can tie (e.g. 2y +9 and 5y +8.6 -> +9), so an event is skipped unless one tenor moved most.
 * If every one ties (about 2% of days), which tenor moved least on an event, in the same order; null if none.
 */
function tenorFallback(state) {
  const order = [0, 5, 1, 2, 3, 4, 6, 7];
  for (const index of order) {
    const question = tenorQuestion(state.history, index);
    if (question) return question;
  }
  const dayMove = {};
  for (const tenor of TENOR_KEYS) dayMove[tenor] = state.market.curve[tenor] - state.terms.openMarket.curve[tenor];
  const wholeDay = extremeTenor('Which Treasury yield moved most over the whole day?', dayMove, -1);
  if (wholeDay) return wholeDay;
  for (const index of order) {
    const record = state.history.events[index];
    const least = extremeTenor(`Which Treasury yield moved least on ${EVENT_NAMES[record.kind]}?`, record.move.yieldsBp, index, Math.min);
    if (least) return least;
  }
  return null;
}

/** Why Northwind fell on the downgrade: with the player's own loss when the bonds were held. */
function downgradeQuestion(rng, corpPnl, spreadBp) {
  const question = corpPnl < 0
    ? `Your Northwind bonds fell ${dollars(-corpPnl)} on the downgrade while Treasuries barely moved. Why?`
    : 'Northwind bonds fell on the downgrade while Treasuries barely moved. Why?';
  return textQuestion(rng, question, 'Northwind\'s own credit spread jumped: the loss was issuer risk, not rates',
    ['The corporate has a longer duration than the 10y', 'The Treasury hedge was too small', 'Its coupon is lower than the 10y\'s'],
    `The downgrade widened Northwind's spread by ${spreadBp} bp while Treasury yields moved about 1 bp at most. A `
      + 'Treasury hedge only covers rates. The 5y corporate\'s duration (~4.4) is shorter than the 10y\'s (~8), not longer.');
}

/**
 * Family C, choosing only valid questions; a tenor question avoids the event family B asked about. If none is
 * valid, the downgrade question without the player's amount (the downgrade happens every day).
 */
function familyC(rng, state, excludeIndex) {
  const { history } = state;
  const candidates = [];
  const downgrade = history.downgrade;
  const downgradeSpread = history.events.find((record) => record?.kind === 'downgrade').move.spreadBp;
  if (downgrade && downgrade.corpHeld > 0 && downgrade.corpPnl < 0) {
    candidates.push(() => downgradeQuestion(rng, downgrade.corpPnl, downgradeSpread));
  }
  history.events.forEach((record, index) => {
    if (!record) return;
    const hawkish = (record.kind === 'cpi' && record.outcome === 'hot')
      || (FED_KINDS.has(record.kind) && ['hawkishHold', 'surpriseHike', 'hawkish'].includes(record.outcome));
    if (hawkish && index !== excludeIndex && tenorQuestion(history, index)) candidates.push(() => tenorQuestion(history, index));
    const premium = (record.outcome === 'inLine' && (record.kind === 'cpi' || record.kind === 'payrolls'))
      || (record.kind === 'fomc' && record.outcome === 'dovishHold');
    if (premium && record.move.volPts < 0) {
      const known = record.kind === 'fomc' ? 'decision' : 'number';
      candidates.push(() => textQuestion(rng, `Why did implied vol fall after ${EVENT_NAMES[record.kind]}?`,
        `The event premium came out once the ${known} was known`,
        ['Your calls lost value to theta', 'Your index hedge trades pushed it down', 'The Fed sold options'],
        `Before a scheduled event, options carry extra implied vol for the risk of a big move. Once the ${known} was out, `
          + `that premium came out and ATM vol fell ${Math.abs(record.move.volPts).toFixed(1)} points. Theta and hedge `
          + 'trades don\'t change implied vol.'));
    }
  });
  if (history.cdxBoughtOnDowngrade) {
    candidates.push(() => textQuestion(rng, 'You bought CDX IG protection after the Northwind downgrade. What does it protect you against?',
      'Market-wide credit spread moves, not Northwind\'s own news',
      ['A further Northwind downgrade', 'Rising Treasury yields', 'Only a default of the whole index'],
      `CDX IG is an index of 125 investment-grade names. On the downgrade it moved about 1 bp while Northwind's spread `
        + `moved ${downgradeSpread} bp: it hedges the market's credit moves (the CS01), not one issuer's own news, `
        + 'and it was bought after the jump, so it could never have offset that loss.'));
  }
  return candidates.length > 0 ? pickOne(rng, candidates)() : downgradeQuestion(rng, 0, downgradeSpread);
}

/**
 * The end-of-day quiz from the player's own numbers (section 10): one question from each family A, B, C.
 * @param {object} state  after the close (index 8)
 * @returns {Array<{ question: string, choices: string[], answer: number, explanation: string }>} 3 questions, 4
 *   choices each; answer is the index of the correct choice; explanation says why, with the player's numbers. Deterministic per day and decisions.
 * @throws {RangeError} before the close
 */
export function buildQuiz(state) {
  if (state.index < FINAL_EXAM.events) throw new RangeError('buildQuiz: only after the close');
  const rng = createRng(privateOf(state.day).quizSeed);
  const a = familyA(rng, state);
  const b = familyB(state);
  const c = familyC(rng, state, b.eventIndex ?? -1);
  return deepFreeze([a, b, c].map(({ question, choices, answer, explanation }) => ({ question, choices, answer, explanation })));
}

/** Letter grade for a score 0–9999 (FINAL_EXAM.gradeCutoffs). */
function gradeFor(score) {
  const { A, B, C, D } = FINAL_EXAM.gradeCutoffs;
  return score >= A ? 'A' : score >= B ? 'B' : score >= C ? 'C' : score >= D ? 'D' : 'F';
}

/**
 * Final score (section 9).
 * @param {object} state  after the close
 * @param {Array<number|null>} quizAnswers  3 entries: the chosen choice index (0–3) per buildQuiz question, or null
 * @returns {{ pnl: number, decisionPoints: number, breachedDecisions: number, stoppedOut: boolean,
 *   components: { D, R, P, Q }, score: number, grade: 'A'|'B'|'C'|'D'|'F', pnlByDesk: { rates, credit, options },
 *   peakLimitUse: { dv01, cs01, delta, vega }, optionPnlByGreek: { delta, gamma, theta, vega, other }, costs: number,
 *   quizCorrect: number, maxDecisionPoints: 16 }}
 *   D = decision points / 16 (best 2, ok 1, poor 0); R = max(0, 1 − breachedDecisions / 4), 0 after a stop-out;
 *   P = clamp(0.5 + pnl / 700,000, 0, 1); Q = correct / 3; score = round(9999 × (0.45 D + 0.20 R + 0.15 P + 0.20 Q)).
 *   pnlByDesk ($): rates = 10y and 5y Treasuries (incl. client edge), credit = Northwind and CDX, options = calls and
 *   index units; each is its legs' value change plus its trades' cash minus its costs, so they sum to pnl.
 *   peakLimitUse = the highest |exposure| / limit over the day's marks (the open, after each move and each trade).
 *   optionPnlByGreek ($): the options desk's P&L before bid/ask split with the Greeks at the start of each move
 *   (Δ·ΔS, ½Γ·ΔS², θ·Δt, vega·Δσ); other = the higher-order remainder, so the five sum to options P&L + its costs.
 *   costs = total bid/ask paid ($, positive; client edge excluded); quizCorrect = correct answers (0–3).
 * @throws {RangeError} before the close or on malformed answers
 */
export function examResult(state, quizAnswers) {
  if (state.index < FINAL_EXAM.events) throw new RangeError('examResult: only after the close');
  const valid = (a) => a === null || (Number.isInteger(a) && a >= 0 && a <= 3);
  if (!Array.isArray(quizAnswers) || quizAnswers.length !== FINAL_EXAM.quizQuestions || !quizAnswers.every(valid)) {
    throw new RangeError('examResult: need 3 answers, each a choice index 0–3 or null');
  }
  const quiz = buildQuiz(state);
  const correct = quiz.filter((q, i) => quizAnswers[i] === q.answer).length;
  const pnl = pnlOf(state);
  const decisionPoints = state.decisions.reduce((sum, d) => sum + d.points, 0);
  const breachedDecisions = state.decisions.filter((d) => d.breached).length;
  const components = {
    D: decisionPoints / SCORE.maxPoints,
    R: state.stoppedOut ? 0 : Math.max(0, 1 - breachedDecisions / SCORE.breachDivisor),
    P: Math.min(1, Math.max(0, 0.5 + pnl / SCORE.pnlScale)),
    Q: correct / FINAL_EXAM.quizQuestions,
  };
  const { weights } = SCORE;
  const score = Math.round(SCORE.max * (weights.D * components.D + weights.R * components.R + weights.P * components.P + weights.Q * components.Q));
  const { attribution } = state;
  const greeks = { delta: attribution.delta, gamma: attribution.gamma, theta: attribution.theta, vega: attribution.vega };
  const other = attribution.actual - greeks.delta - greeks.gamma - greeks.theta - greeks.vega;
  return {
    pnl, decisionPoints, breachedDecisions, stoppedOut: state.stoppedOut, components, score, grade: gradeFor(score),
    pnlByDesk: pnlByDeskOf(state), peakLimitUse: { ...state.peakLimitUse },
    optionPnlByGreek: { ...greeks, other }, costs: state.bidAsk, quizCorrect: correct, maxDecisionPoints: SCORE.maxPoints,
  };
}
