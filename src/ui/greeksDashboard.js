/**
 * Greeks dashboard: one row per Greek with its value, "target ± band", an in/out status from the contract's
 * bandCheck, and a small SVG band bar (shaded band, target tick, a marker for the value; an arrow at the edge when the
 * value is off the scale). Status is always in text too, so it never relies on colour.
 * The only arithmetic here is bar geometry (placing the value on a scale of target ± 3 bands).
 */
import { el } from './dom.js';
import { svg } from './svg.js';
import { termHelp } from './termHelp.js';

const WIDTH = 300;
const HEIGHT = 26;
const PAD = 10;
const SPAN_BANDS = 3; // the bar shows target ± 3 bands

/** One Greek's row. Returns { node, update(value, inBand) }. */
function greekRow({ label, term, target, band, format }) {
  const lo = target - SPAN_BANDS * band;
  const hi = target + SPAN_BANDS * band;
  const x = (v) => PAD + ((WIDTH - 2 * PAD) * (v - lo)) / (hi - lo);
  const marker = svg('path', { class: 'band-bar__marker' });
  const bar = svg('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: 'band-bar', 'aria-hidden': 'true',
    focusable: 'false' });
  bar.append(
    svg('line', { class: 'band-bar__track', x1: PAD, x2: WIDTH - PAD, y1: HEIGHT / 2, y2: HEIGHT / 2 }),
    svg('rect', { class: 'band-bar__band', x: x(target - band), y: 4, width: x(target + band) - x(target - band),
      height: HEIGHT - 8, rx: 3 }),
    svg('line', { class: 'band-bar__target', x1: x(target), x2: x(target), y1: 2, y2: HEIGHT - 2 }),
    marker,
  );
  const value = el('span', { className: 'greek__value' });
  const status = el('span', { className: 'greek__status' });
  const node = el('div', { className: 'greek' }, [
    el('div', { className: 'greek__head' }, [
      el('span', { className: 'greek__label' }, [label, term ? termHelp(term) : null]),
      value,
    ]),
    bar,
    el('div', { className: 'greek__foot' }, [
      status,
      el('span', { className: 'muted', text: `Target ${format(target)} ± ${format(band, true)}` }),
    ]),
  ]);

  function update(current, inBand) {
    value.textContent = format(current);
    status.textContent = inBand ? '✓ In band' : '✗ Out of band';
    node.classList.toggle('greek--out', !inBand);
    const y = HEIGHT / 2;
    if (current < lo) marker.setAttribute('d', `M${PAD - 6},${y} l8,-7 v14 z`);
    else if (current > hi) marker.setAttribute('d', `M${WIDTH - PAD + 6},${y} l-8,-7 v14 z`);
    else {
      const cx = x(current);
      marker.setAttribute('d', `M${cx},${y - 7} l6,7 l-6,7 l-6,-7 z`);
    }
  }

  return { node, update };
}

/**
 * greeks: [{ key, label, term?, format(value, unsigned?) }] (term: glossary id for a "?" after the label); targets and bands: { [key]: number } (from the round).
 * Returns { node, update(values, check, newCaption?) }: values from positionGreeks, check from bandCheck, and an
 * optional new caption (e.g. "after the move").
 */
export function createGreeksDashboard({ greeks, targets, bands, caption }) {
  const rows = greeks.map((g) => ({ key: g.key, row: greekRow({ ...g, target: targets[g.key], band: bands[g.key] }) }));
  const title = el('p', { className: 'greeks__caption', text: caption });
  const node = el('div', { className: 'greeks panel' }, [title, ...rows.map((r) => r.row.node)]);

  function update(values, check, newCaption) {
    if (newCaption) title.textContent = newCaption;
    rows.forEach(({ key, row }) => row.update(values[key], check[key]));
  }

  return { node, update };
}
