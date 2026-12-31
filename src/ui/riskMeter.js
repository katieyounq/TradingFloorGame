/**
 * Risk meter: a native <meter> showing a risk number (e.g. DV01) against its limit, with a text readout.
 * The meter's scale runs to SCALE × the limit so a breach is visible; the limit mark is an SVG line placed from the
 * same SCALE, so the two can't drift apart. Whether the value is over the limit comes from the caller (the
 * contract's rule), not from a comparison here. The readout text carries the same information as the colours.
 */
import { el } from './dom.js';
import { svg } from './svg.js';
import { termHelp } from './termHelp.js';

const SCALE = 1.25; // meter max as a multiple of the limit (display only)

/** The limit mark: a vertical line at limit / max of the track width. */
function limitMark() {
  const at = `${(100 / SCALE).toFixed(2)}%`;
  const mark = svg('svg', { class: 'risk-meter__limit', 'aria-hidden': 'true', focusable: 'false' });
  mark.append(svg('line', { x1: at, x2: at, y1: '0', y2: '100%' }));
  return mark;
}

/**
 * label: what is measured ("Portfolio DV01"); limit: positive number; format(value) -> text;
 * limitLabel: name of the limit ("DV01 limit"); limitFormat(limit) -> text (defaults to format, e.g. "±$12,000/bp"
 * for a two-sided limit); term: optional glossary id for a "?" after the label.
 * Returns { node, update(value, over) }.
 */
export function createRiskMeter({ label, limit, format, limitLabel = 'Limit', limitFormat = format, term = null }) {
  const max = limit * SCALE;
  const meter = el('meter', {
    className: 'risk-meter__bar',
    attrs: {
      min: '0',
      max: String(max),
      low: String(limit * 0.75),
      high: String(limit),
      optimum: '0',
      value: '0',
      'aria-label': `${label} against ${limitLabel.toLowerCase()}`,
    },
  });
  const value = el('span', { className: 'risk-meter__value' });
  const status = el('span', { className: 'risk-meter__status' });
  const node = el('div', { className: 'risk-meter' }, [
    el('div', { className: 'risk-meter__head' }, [
      el('span', { className: 'risk-meter__label' }, [label, term ? termHelp(term) : null]),
      value,
    ]),
    el('div', { className: 'risk-meter__track' }, [meter, limitMark()]),
    el('div', { className: 'risk-meter__foot' }, [
      status,
      el('span', { className: 'muted', text: `${limitLabel} ${limitFormat(limit)}` }),
    ]),
  ]);

  /**
   * current: the risk number (may be signed, e.g. a short DV01 or delta; the bar shows its size, the readout keeps the
   * sign); over: true when it breaks the limit (from the contract).
   */
  function update(current, over) {
    meter.value = Math.min(Math.abs(current), max);
    meter.setAttribute('aria-valuetext', `${format(current)}, ${limitLabel.toLowerCase()} ${limitFormat(limit)}`);
    value.textContent = format(current);
    status.textContent = over ? '✗ Over limit' : '✓ Within limit';
    node.classList.toggle('risk-meter--over', over);
  }

  update(0, false);
  return { node, update };
}
