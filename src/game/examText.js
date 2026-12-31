/**
 * Final exam text: money and move formatting, headlines, outcome labels and the plain-words grade reasons
 * (docs/spec/final-exam.md sections 5, 6 and 8). Pure string builders: every number comes from finalExam.js.
 *
 * Units: money in dollars; yields, spreads and CDX in bp; index moves in %; vol moves in vol points; faces in $mm.
 */
import { formatLevel } from '../sim/index.js';

/** Dollars, rounded to whole dollars with thousands separators and a true minus: −$57,639. */
export const dollars = (value) => `${value < 0 ? '−' : ''}$${formatLevel(Math.round(Math.abs(value)))}`;
/** A number with an explicit sign and `digits` decimals: +12, −0.80. */
export const signed = (value, digits) => `${value < 0 ? '−' : '+'}${Math.abs(value).toFixed(digits)}`;
/** A face in $mm, unsigned: $10mm. */
export const mm = (face) => `$${formatLevel(Math.abs(face))}mm`;

const buySell = (qty) => (qty >= 0 ? 'buy' : 'sell');
/** "buy $5mm 10y" / "sell $5mm 10y" for a signed face qty ($mm). */
export const tradeText = (qty, what) => `${buySell(qty)} ${mm(qty)} ${what}`;
/** "buy 3 index units" / "sell 3 index units" for a signed number of units. */
export const unitsText = (qty) => `${buySell(qty)} ${Math.abs(qty)} index unit${Math.abs(qty) === 1 ? '' : 's'}`;

// ---- headlines and labels (sections 5–6) ------------------------------------------------------------------------
/**
 * A scheduled outcome's range from its u = 0 and u = 1 moves (rounded as displayed).
 * @param {object} low  move at u = 0: { yieldsBp: { 2, 10 } (bp), indexPct (%), volPts (vol points) }
 * @param {object} high move at u = 1, same shape
 * @returns {string} e.g. "2y +10 to +23 bp, 10y +8 to +18 bp, index −0.80 to −1.80%, vol +1.0 to +2.5 pts"
 */
export function rangeText(low, high) {
  const span = (a, b, digits, unit) => (a === b ? `${signed(a, digits)}${unit}` : `${signed(a, digits)} to ${signed(b, digits)}${unit}`);
  return `2y ${span(low.yieldsBp[2], high.yieldsBp[2], 0, ' bp')}, 10y ${span(low.yieldsBp[10], high.yieldsBp[10], 0, ' bp')}, `
    + `index ${span(low.indexPct, high.indexPct, 2, '%')}, vol ${span(low.volPts, high.volPts, 1, ' pts')}`;
}

export const SCHEDULED_HEADLINES = Object.freeze({
  cpi: 'CPI at 08:30: consensus +0.3% m/m. A hot print hits the front end hardest.',
  payrolls: 'Payrolls at 08:30: consensus +180k jobs, unemployment 4.1%.',
  fomc: 'FOMC decision at 14:00: the market expects rates on hold; the statement sets the tone.',
  fedChair: 'The Fed Chair speaks at 14:00 on the outlook for rates.',
});

/**
 * The headline of an unscheduled event, after its move.
 * @param {object} move  the applied move: { yieldsBp, spreadBp, cdxBp, indexPct, volPts, outcome }
 * @param {number} clientFace  the client trade's face ($mm)
 * @returns {string}
 */
export function unscheduledHeadline(move, clientFace) {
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
    case 'clientSells': return `A client wants to sell you ${mm(clientFace)} of an off-the-run 5y Treasury, 1/32 under mid.`;
    case 'clientBuys': return `A client wants to buy ${mm(clientFace)} of an off-the-run 5y Treasury from you, 1/32 over mid.`;
    case 'reversal': return `Into the close: the day's move reverses. ${index}, ${tenYearText}, ${vol}.`;
    default: return `Into the close: the day's move accelerates. ${index}, ${tenYearText}, ${vol}.`;
  }
}

export const UNSCHEDULED_LABELS = Object.freeze({
  fallenAngel: 'Fallen angel (BB+)', oneNotch: 'One-notch downgrade (BBB−)', sellOff: 'Equity sell-off',
  squeeze: 'Short squeeze', flightToQuality: 'Flight to quality', deEscalation: 'De-escalation', quiet: 'Quiet hour',
  clientSells: 'Client sells', clientBuys: 'Client buys', reversal: 'Late-day reversal',
  acceleration: 'Late-day acceleration',
});

// ---- grade reasons (section 8) ----------------------------------------------------------------------------------
const LIMIT_NAMES = { dv01: 'DV01', cs01: 'CS01', delta: 'delta', vega: 'vega', singleName: 'single-name' };
const QUALITY_WORDS = { best: 'Best', ok: 'OK', poor: 'Poor' };
const NO_TRADE_NOTE = 'trades nothing here, so it counts as holding. ';
const CDX_BASIS_NOTE = 'CDX IG hedges market-wide spreads, not Northwind\'s own risk';
/** For DV01-flat with the 10y: the book is left long its larger 5y holding and short the 10y. */
const curveNote = (fiveYearLong) => `DV01-flat is not curve-flat: long ${fiveYearLong}, short the 10y`;
const DELTA_NOTE = 'Re-hedging made it worse: your delta was offsetting the worst case';
/** Dollars: stress changes smaller than this read as unchanged. */
const STRESS_SAME = 0.5;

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
function costPhrase(result, clientEdge) {
  if (result.id === 'decline') return `forgoes ${dollars(clientEdge)} of client edge`;
  if (result.cost === -clientEdge) return `earns ${dollars(clientEdge)} of client edge`;
  if (result.cost < 0) return `earns ${dollars(-result.cost)} net (client edge less bid/ask)`;
  return result.cost === 0 ? 'costs nothing' : `pays ${dollars(result.cost)} in bid/ask`;
}

function breachPhrase(result) {
  const names = result.breachesAfter.map((key) => LIMIT_NAMES[key]).join(', ');
  return `leaves the book over its ${names} limit${result.breachesAfter.length > 1 ? 's' : ''}`;
}

/**
 * Plain-words reason for the grade (section 8), led by the dominant term: a limit breach, the cost (or forgone
 * client edge), or the stress change. For a non-best choice the reason also says what the best choice did better.
 * @param {object} result  the graded choice: { id, label, quality, cost ($, negative = client edge), worstAfter
 *   { loss, scenario }, stressAfter, stressPenalty, breachesAfter: string[], tradesNothing, dominant ('breach' |
 *   'cost' | 'stress', non-best only), positionsAfter }
 * @param {object} graded  { results (all graded choices), worstBefore, stressBefore, headroom ($), scheduled,
 *   positions (before the choice: { ust10, ust5, corp } faces in $mm, cdx, index, calls) }
 * @param {number} clientEdge  $ earned by taking the client trade
 * @returns {string}
 */
export function reasonFor(result, graded, clientEdge) {
  const best = graded.results.find((r) => r.quality === 'best');
  const stress = (r) => `${stressChange(graded.worstBefore, r.worstAfter)} against ${dollars(graded.headroom)} of headroom`;
  const declineNote = ` Declining also forgoes ${dollars(clientEdge)} of client edge.`;
  let body;
  if (result.quality === 'best') {
    let lead;
    if (result.breachesAfter.length > 0) {
      lead = `it ${breachPhrase(result)}, but every alternative breaches as much or more; it ${costPhrase(result, clientEdge)} `
        + `and ${stress(result)}`;
    }
    else if (Math.abs(result.cost) >= result.stressPenalty) lead = `it ${costPhrase(result, clientEdge)} and ${stress(result)}`;
    else lead = `it ${stress(result)} and ${costPhrase(result, clientEdge)}`;
    body = `${lead}.`;
  } else {
    const bestName = `the best choice, "${best.label}",`;
    if (result.dominant === 'breach') {
      const better = best.breachesAfter.length === 0 ? 'stays inside every limit' : `breaches fewer limits (${best.breachesAfter.length})`;
      body = `it ${breachPhrase(result)}; ${bestName} ${better}.`;
      if (result.id === 'decline') body += declineNote;
    } else if (result.dominant === 'cost' && result.id === 'decline') {
      body = best.cost === -clientEdge
        ? `it forgoes ${dollars(clientEdge)} of client edge that ${bestName} earns.`
        : `it forgoes ${dollars(clientEdge)} of client edge; ${bestName} ${costPhrase(best, clientEdge)}.`;
    } else if (result.dominant === 'cost') {
      body = `it ${costPhrase(result, clientEdge)}, ${dollars(result.cost - best.cost)} worse than ${bestName} which ${costPhrase(best, clientEdge)}.`;
    } else {
      const edgeForgone = result.id === 'decline' && best.cost === -clientEdge;
      body = `it ${stress(result)}; ${bestName} brings the worst case to ${worstText(best.worstAfter)} `
        + `and ${costPhrase(best, clientEdge)}${edgeForgone ? ', which declining forgoes' : ''}.`;
      if (result.id === 'decline' && !edgeForgone) body += declineNote;
    }
  }
  const sentence = result.tradesNothing ? `${NO_TRADE_NOTE}${body[0].toUpperCase()}${body.slice(1)}` : body;
  let text = `${QUALITY_WORDS[result.quality]}: ${sentence}`;
  if (result.id === 'buyCdx') text = `${text} ${CDX_BASIS_NOTE}.`;
  const { corp, ust5 } = graded.positions;
  if (result.id === 'goFlat' && !result.tradesNothing && graded.scheduled && result.positionsAfter.ust10 < 0 && Math.max(corp, ust5) > 0) {
    text = `${text} ${curveNote(corp >= ust5 ? 'the 5y corporate' : 'the client\'s 5y Treasuries')}.`;
  }
  const onlyRehedges = Object.keys(result.positionsAfter).every((leg) => leg === 'index' || result.positionsAfter[leg] === graded.positions[leg]);
  const rehedged = result.id === 'rehedge' || (result.id === 'squareUp' && onlyRehedges);
  if (rehedged && result.stressAfter > graded.stressBefore + STRESS_SAME) text = `${text} ${DELTA_NOTE}.`;
  return text;
}
