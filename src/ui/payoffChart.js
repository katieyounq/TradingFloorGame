/**
 * Option payoff diagram: hand-drawn SVG line of value at expiry against the index level, with a zero line, a dashed
 * marker at each strike, axis labels and one clear title by mode: "Payoff at expiry" or "Profit including premium"
 * (never both on one chart). A table of sampled points, inside a <details>, is the chart's text alternative.
 * Built with createElementNS and textContent only; colours come from classes in styles/base.css.
 * The only arithmetic here is chart geometry (scaling to pixels and choosing tick marks); values are shown as given.
 */
import { el } from './dom.js';
import { svg, axisTicks } from './svg.js';
import { formatIndexLevel, formatIndexPoints, formatTick } from './format.js';
import { dataTable } from './table.js';

const WIDTH = 340;
const HEIGHT = 220;
const MARGIN = { top: 30, right: 14, bottom: 40, left: 50 };
const MAX_TABLE_ROWS = 9;
const LABEL_EDGE = 26; // half a strike label's width, so labels near the ends stay inside the frame
const BE_LABEL_EDGE = 40; // half a breakeven label's width ("BE 5,401.63")
/** Chart titles by mode; levels import them so prompts and charts use the same words. */
export const PAYOFF_TITLES = { payoff: 'Payoff at expiry', profit: 'Profit including premium' };
const Y_LABELS = { payoff: 'Payoff (index points)', profit: 'Profit (index points)' };
let chartCount = 0;

/** Indexes of the rows for the text table: every point if few, else evenly spaced points plus each strike. */
function tableRows(spots, strikes) {
  if (spots.length <= MAX_TABLE_ROWS) return spots.map((_, i) => i);
  const picks = new Set();
  for (let k = 0; k < MAX_TABLE_ROWS; k += 1) picks.add(Math.round((k * (spots.length - 1)) / (MAX_TABLE_ROWS - 1)));
  strikes.forEach((strike) => {
    const i = spots.indexOf(strike);
    if (i >= 0) picks.add(i);
  });
  return [...picks].sort((a, b) => a - b);
}

/**
 * mode: 'payoff' | 'profit'; spots: index levels (ascending); values: payoff or profit in index points at each spot;
 * strikes: strike levels to mark; xLabel: x-axis title (e.g. "TFX 500 at expiry"); breakevens: index levels to mark
 * on the zero line (profit mode, shown after the answer; from the contract). Returns a <figure>.
 */
export function payoffChart({ mode, spots, values, strikes, xLabel, breakevens = [] }) {
  chartCount += 1;
  const titleId = `payoff-chart-title-${chartCount}`;
  const chartTitle = PAYOFF_TITLES[mode];
  const plotW = WIDTH - MARGIN.left - MARGIN.right;
  const plotH = HEIGHT - MARGIN.top - MARGIN.bottom;
  const xAxis = axisTicks(spots[0], spots[spots.length - 1], 4);
  xAxis.min = spots[0];
  xAxis.max = spots[spots.length - 1];
  xAxis.ticks = xAxis.ticks.filter((t) => t >= xAxis.min && t <= xAxis.max);
  const yAxis = axisTicks(Math.min(0, ...values), Math.max(0, ...values), 4);
  const x = (spot) => MARGIN.left + (plotW * (spot - xAxis.min)) / (xAxis.max - xAxis.min);
  const y = (value) => MARGIN.top + plotH * (1 - (value - yAxis.min) / (yAxis.max - yAxis.min));

  const strikeText = strikes.map(formatIndexLevel).join(' and ');
  const root = svg('svg', {
    viewBox: `0 0 ${WIDTH} ${HEIGHT}`,
    class: 'chart-frame',
    role: 'img',
    'aria-labelledby': titleId,
  });
  root.append(svg('title', { id: titleId },
    `${chartTitle}: ${Y_LABELS[mode]} against ${xLabel}, strike${strikes.length === 1 ? '' : 's'} ${strikeText}`
    + `${breakevens.length ? `, breakeven ${breakevens.map(formatIndexLevel).join(' and ')}` : ''}. `
    + 'Values are in the table below the chart.'));

  // Grid, y ticks and x ticks (recessive).
  for (const tick of yAxis.ticks) {
    root.append(
      svg('line', {
        class: tick === 0 ? 'chart__zero' : 'chart__grid',
        x1: MARGIN.left, x2: WIDTH - MARGIN.right, y1: y(tick), y2: y(tick),
      }),
      svg('text', { class: 'chart__tick', x: MARGIN.left - 6, y: y(tick) + 4, 'text-anchor': 'end' },
        formatTick(tick)),
    );
  }
  for (const tick of xAxis.ticks) {
    root.append(svg('text', {
      class: 'chart__tick', x: x(tick), y: HEIGHT - MARGIN.bottom + 16, 'text-anchor': 'middle',
    }, formatIndexLevel(tick)));
  }
  root.append(
    svg('line', {
      class: 'chart__axis',
      x1: MARGIN.left, x2: WIDTH - MARGIN.right, y1: HEIGHT - MARGIN.bottom, y2: HEIGHT - MARGIN.bottom,
    }),
    svg('text', {
      class: 'chart__axis-title', x: MARGIN.left + plotW / 2, y: HEIGHT - 6, 'text-anchor': 'middle',
    }, xLabel),
    svg('text', {
      class: 'chart__axis-title',
      x: -(MARGIN.top + plotH / 2),
      y: 12,
      'text-anchor': 'middle',
      transform: 'rotate(-90)',
    }, Y_LABELS[mode]),
  );

  // Strike markers: dashed verticals; labels alternate rows so close strikes don't collide.
  strikes.forEach((strike, i) => {
    const sx = x(strike);
    const labelX = Math.min(Math.max(sx, LABEL_EDGE), WIDTH - LABEL_EDGE); // keep the label inside the frame
    root.append(
      svg('line', { class: 'payoff-chart__strike', x1: sx, x2: sx, y1: MARGIN.top, y2: HEIGHT - MARGIN.bottom }),
      svg('text', {
        class: 'payoff-chart__strike-label', x: labelX, y: MARGIN.top - 6 - (i % 2) * 12, 'text-anchor': 'middle',
      }, `K ${formatIndexLevel(strike)}`),
    );
  });

  const points = spots.map((spot, i) => `${x(spot)},${y(values[i])}`).join(' ');
  root.append(svg('polyline', { class: 'payoff-chart__line', points, pathLength: 1 }));

  // Breakevens: ringed dots on the zero line with their level just below it.
  breakevens.forEach((level) => {
    const bx = x(level);
    const labelX = Math.min(Math.max(bx, BE_LABEL_EDGE), WIDTH - BE_LABEL_EDGE);
    const dot = svg('circle', { class: 'payoff-chart__breakeven', cx: bx, cy: y(0), r: 5 });
    dot.append(svg('title', {}, `Breakeven ${formatIndexLevel(level)}`));
    root.append(dot, svg('text', {
      class: 'payoff-chart__breakeven-label', x: labelX, y: y(0) + 16, 'text-anchor': 'middle',
    }, `BE ${formatIndexLevel(level)}`));
  });

  const rows = tableRows(spots, strikes).map((i) => [
    { text: formatIndexLevel(spots[i]) },
    { text: formatIndexPoints(values[i]) },
  ]);
  const table = dataTable({
    caption: `${chartTitle}: value by index level`,
    captionHidden: true,
    compact: true,
    label: `${chartTitle} table`,
    head: [xLabel, mode === 'payoff' ? 'Payoff' : 'Profit'],
    rows,
  });

  return el('figure', { className: 'chart' }, [
    el('figcaption', { className: `payoff-chart__title payoff-chart__title--${mode}`, text: chartTitle }),
    root,
    el('details', { className: 'payoff-chart__details' }, [
      el('summary', { text: 'Chart as a table' }),
      table,
    ]),
  ]);
}
