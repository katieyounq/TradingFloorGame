/**
 * Yield-curve chart: hand-drawn SVG line chart of one Curve across the tenors, with an optional second curve
 * overlaid (dashed), a legend and a small yields table (the chart's text alternative).
 * Built with createElementNS and textContent only. Colours come from classes in styles/base.css.
 * The only arithmetic here is chart geometry (scaling yields to pixels); yields are shown exactly as given.
 */
import { el } from './dom.js';
import { formatYield, formatTenor } from './format.js';
import { dataTable } from './table.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const WIDTH = 340;
const HEIGHT = 210;
const MARGIN = { top: 14, right: 16, bottom: 40, left: 46 };
const TICK_STEPS = [0.0025, 0.005, 0.01]; // y-axis tick spacing (decimal yields), smallest that gives <= 6 ticks
let chartCount = 0;

function svg(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Y-axis range and ticks that cover every yield shown, on round tick steps. */
function yScale(values) {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const step = TICK_STEPS.find((s) => (Math.ceil(hi / s) - Math.floor(lo / s)) <= 5) || 0.02;
  let min = Math.floor(lo / step) * step;
  let max = Math.ceil(hi / step) * step;
  if (max - min < step) max = min + step;
  if (lo - min < step / 4) min -= step / 2; // keep markers off the axis edges
  if (max - hi < step / 4) max += step / 2;
  const ticks = [];
  for (let t = Math.ceil(min / step) * step; t <= max + 1e-12; t += step) ticks.push(t);
  return { min, max, ticks, decimals: step < 0.005 ? 2 : 1 };
}

/**
 * tenors: number[] (years); series: [{ curve, label, variant: 'now' | 'next' }] (1 or 2 entries).
 * title: accessible name of the chart. Returns a <figure>.
 */
export function curveChart({ tenors, series, title }) {
  chartCount += 1;
  const titleId = `curve-chart-title-${chartCount}`;
  const plotW = WIDTH - MARGIN.left - MARGIN.right;
  const plotH = HEIGHT - MARGIN.top - MARGIN.bottom;
  const scale = yScale(series.flatMap(({ curve }) => tenors.map((t) => curve.yields[t])));
  const x = (i) => MARGIN.left + (plotW * i) / (tenors.length - 1);
  const y = (value) => MARGIN.top + plotH * (1 - (value - scale.min) / (scale.max - scale.min));

  const yieldsText = (curve) => tenors.map((t) => `${formatTenor(t)} ${formatYield(curve.yields[t])}`).join(', ');
  const describe = ({ curve, label }) => `${label}: ${yieldsText(curve)}`;
  const root = svg('svg', {
    viewBox: `0 0 ${WIDTH} ${HEIGHT}`,
    class: 'curve-chart__svg',
    role: 'img',
    'aria-labelledby': titleId,
  });
  root.append(svg('title', { id: titleId }, `${title}. ${series.map(describe).join('. ')}.`));

  // Grid and y-axis ticks (recessive).
  for (const tick of scale.ticks) {
    root.append(
      svg('line', {
        class: 'curve-chart__grid', x1: MARGIN.left, x2: WIDTH - MARGIN.right, y1: y(tick), y2: y(tick),
      }),
      svg('text', { class: 'curve-chart__tick', x: MARGIN.left - 6, y: y(tick) + 4, 'text-anchor': 'end' },
        (tick * 100).toFixed(scale.decimals)),
    );
  }
  // X-axis ticks (tenors, evenly spaced) and axis titles.
  tenors.forEach((t, i) => {
    root.append(svg('text', {
      class: 'curve-chart__tick', x: x(i), y: HEIGHT - MARGIN.bottom + 16, 'text-anchor': 'middle',
    }, formatTenor(t)));
  });
  root.append(
    svg('line', {
      class: 'curve-chart__axis',
      x1: MARGIN.left, x2: WIDTH - MARGIN.right, y1: HEIGHT - MARGIN.bottom, y2: HEIGHT - MARGIN.bottom,
    }),
    svg('text', {
      class: 'curve-chart__axis-title', x: MARGIN.left + plotW / 2, y: HEIGHT - 6, 'text-anchor': 'middle',
    }, 'Maturity'),
    svg('text', {
      class: 'curve-chart__axis-title',
      x: -(MARGIN.top + plotH / 2),
      y: 13,
      'text-anchor': 'middle',
      transform: 'rotate(-90)',
    }, 'Yield (%)'),
  );

  // Lines and markers; markers carry native tooltips.
  for (const { curve, label, variant } of series) {
    const points = tenors.map((t, i) => `${x(i)},${y(curve.yields[t])}`).join(' ');
    root.append(svg('polyline', { class: `curve-chart__line curve-chart__line--${variant}`, points }));
    tenors.forEach((t, i) => {
      const dot = svg('circle', {
        class: `curve-chart__dot curve-chart__dot--${variant}`, cx: x(i), cy: y(curve.yields[t]), r: 4,
      });
      dot.append(svg('title', {}, `${label}, ${formatTenor(t)}: ${formatYield(curve.yields[t])}`));
      root.append(dot);
    });
  }

  const legend = el('ul', { className: 'curve-chart__legend', attrs: { 'aria-hidden': 'true' } }, series.map(
    ({ label, variant }) => el('li', { className: `curve-chart__key curve-chart__key--${variant}`, text: label }),
  ));

  // Text alternative: one row per maturity, one column per date (fits a phone screen).
  const table = dataTable({
    caption: `${title}: yields by maturity`,
    captionHidden: true,
    compact: true,
    label: 'Yields table',
    head: ['Maturity', ...series.map(({ label }) => label)],
    rows: tenors.map((t) => [
      { text: formatTenor(t) },
      ...series.map(({ curve }) => ({ text: formatYield(curve.yields[t]) })),
    ]),
  });

  return el('figure', { className: 'curve-chart' }, [
    root,
    legend,
    table,
  ]);
}
