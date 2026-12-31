/**
 * Combined book dashboard for the final exam: the desk's risk report in one panel. P&L, stress loss, the
 * headroom to the stop and theta as stats, then one risk meter per limit (DV01, CS01, delta, vega, single name).
 * Every number comes from the contract's markBook and the day's limits; whether a limit is breached comes from
 * markBook's breaches, never from a comparison here.
 */
import { el } from './dom.js';
import { statItem, toneOf } from './stats.js';
import { createRiskMeter } from './riskMeter.js';
import { termHelp } from './termHelp.js';
import {
  formatSignedDollars, formatDollars, formatMm, formatPerBp, formatIndexUnits, formatPerVolPoint, formatPerDay,
} from './format.js';

const perBpLimit = (limit) => `±${formatDollars(limit)}/bp`;
const unitsLimit = (limit) => `±${limit} units`;
const vegaLimit = (limit) => `±${formatDollars(limit)}/vol pt`;

/** The five limit meters, in risk-report order. */
const METERS = [
  { key: 'dv01', label: 'DV01 (rates risk)', term: 'dv01', format: formatPerBp, limitFormat: perBpLimit },
  { key: 'cs01', label: 'CS01 (credit spread risk)', term: 'cs01', format: formatPerBp, limitFormat: perBpLimit },
  { key: 'delta', label: 'Delta (index units)', term: 'delta', format: formatIndexUnits, limitFormat: unitsLimit },
  { key: 'vega', label: 'Vega (vol risk)', term: 'vega', format: formatPerVolPoint, limitFormat: vegaLimit },
  {
    key: 'singleName', label: 'Single name (Northwind)', term: 'single-name-limit', format: formatMm,
    limitFormat: formatMm,
  },
];

/**
 * The risk report for one mark: bookDashboard({ caption, mark }) -> <section>. mark = markBook(state) or decide's
 * markAfterMove; the limits come from mark.limitsInForce (the single-name limit drops once Northwind is high yield).
 */
export function bookDashboard({ caption, mark }) {
  const limits = mark.limitsInForce;
  const stats = el('dl', { className: 'stats' }, [
    statItem({ label: 'P&L today', value: formatSignedDollars(mark.pnl), tone: toneOf(mark.pnl), term: 'pnl' }),
    statItem({ label: 'Stress loss (worst scenario)', value: formatDollars(mark.stressLoss), term: 'stress-loss' }),
    statItem({
      label: 'Headroom to the stop', value: formatDollars(mark.headroom), tone: mark.stoppedOut ? 'loss' : undefined,
      term: ['headroom', 'stop-loss'],
    }),
    statItem({ label: 'Theta (time decay)', value: formatPerDay(mark.theta), term: 'theta' }),
  ]);
  const meters = el('div', { className: 'book__meters' }, METERS.map(({
    key, label, term, format, limitFormat,
  }) => {
    const meter = createRiskMeter({ label, limit: limits[key], format, limitFormat, term });
    meter.update(mark[key], Boolean(mark.breaches[key]));
    return meter.node;
  }));
  return el('section', { className: 'book panel', attrs: { 'aria-label': 'Risk report' } }, [
    el('p', { className: 'book__caption' }, [caption, termHelp('risk-report')]),
    stats,
    meters,
  ]);
}
