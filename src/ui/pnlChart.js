/**
 * Live P&L chart: hand-drawn SVG line of P&L per step so far, a zero line, a dashed risk-limit line (the loss at
 * which you breach) and day labels on the x-axis. One series, so no legend; the limit line is labelled in text.
 * A one-line text summary is the text alternative (the caller also shows P&L and the limit as stats).
 * The only arithmetic here is chart geometry.
 */
import { el } from './dom.js';
import { svg, axisTicks } from './svg.js';
import { formatSignedDollars, formatDollars, formatCompactDollars } from './format.js';

const WIDTH = 340;
const HEIGHT = 190;
const MARGIN = { top: 12, right: 12, bottom: 30, left: 56 };
// Display range: always show the limit line with some room below it, and a little room above zero.
const ROOM_BELOW_LIMIT = 1.15;
const ROOM_ABOVE_ZERO = 0.4;
let chartCount = 0;

/**
 * values: P&L in $ at steps 0..k (k <= totalSteps); totalSteps: last step index; stepsPerDay: for day labels;
 * riskLimit: positive $ (the line is drawn at −riskLimit). Returns a <figure>.
 */
export function pnlChart({ values, totalSteps, stepsPerDay, riskLimit }) {
  chartCount += 1;
  const titleId = `pnl-chart-title-${chartCount}`;
  const plotW = WIDTH - MARGIN.left - MARGIN.right;
  const plotH = HEIGHT - MARGIN.top - MARGIN.bottom;
  const yAxis = axisTicks(Math.min(-riskLimit * ROOM_BELOW_LIMIT, ...values),
    Math.max(riskLimit * ROOM_ABOVE_ZERO, ...values), 4);
  const x = (i) => MARGIN.left + (plotW * i) / totalSteps;
  const y = (v) => MARGIN.top + plotH * (1 - (v - yAxis.min) / (yAxis.max - yAxis.min));
  const last = values[values.length - 1];

  const root = svg('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: 'chart-frame', role: 'img',
    'aria-labelledby': titleId });
  root.append(svg('title', { id: titleId }, `P&L so far: ${formatSignedDollars(last)}; risk limit `
    + `${formatSignedDollars(-riskLimit)}; lowest ${formatSignedDollars(Math.min(...values))}.`));
  for (const tick of yAxis.ticks) {
    root.append(
      svg('line', { class: tick === 0 ? 'chart__zero' : 'chart__grid', x1: MARGIN.left,
        x2: WIDTH - MARGIN.right, y1: y(tick), y2: y(tick) }),
      svg('text', { class: 'chart__tick', x: MARGIN.left - 6, y: y(tick) + 4, 'text-anchor': 'end' },
        formatCompactDollars(tick)),
    );
  }
  for (let d = 0; d * stepsPerDay < totalSteps; d += 1) {
    root.append(svg('text', { class: 'chart__tick', x: x(d * stepsPerDay + stepsPerDay / 2),
      y: HEIGHT - MARGIN.bottom + 16, 'text-anchor': 'middle' }, `Day ${d + 1}`));
    if (d > 0) {
      root.append(svg('line', { class: 'chart__grid', x1: x(d * stepsPerDay), x2: x(d * stepsPerDay),
        y1: MARGIN.top, y2: HEIGHT - MARGIN.bottom }));
    }
  }
  root.append(
    svg('line', { class: 'pnl-chart__limit', x1: MARGIN.left, x2: WIDTH - MARGIN.right, y1: y(-riskLimit),
      y2: y(-riskLimit) }),
    svg('text', { class: 'pnl-chart__limit-label', x: WIDTH - MARGIN.right - 4, y: y(-riskLimit) - 5,
      'text-anchor': 'end' }, `Risk limit −${formatDollars(riskLimit)}`),
    svg('polyline', { class: 'pnl-chart__line', points: values.map((v, i) => `${x(i)},${y(v)}`).join(' ') }),
    svg('circle', { class: 'pnl-chart__dot', cx: x(values.length - 1), cy: y(last), r: 4 }),
  );
  return el('figure', { className: 'chart' }, [root]);
}
