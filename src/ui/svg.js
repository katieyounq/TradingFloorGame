/**
 * Shared SVG helpers for the hand-drawn charts: the namespace, an element builder (attributes and textContent only)
 * and round axis ticks. Chart geometry only; no finance values are computed here.
 */

export const SVG_NS = 'http://www.w3.org/2000/svg';

/** svg('line', { x1: 0, ... }, 'optional text') -> SVG element. Attribute values are set as strings. */
export function svg(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Round tick step (1, 2 or 5 × a power of ten) giving at most `count` intervals over the span. */
function niceStep(span, count) {
  const raw = span / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * power).find((step) => step >= raw);
}

/**
 * Axis range widened to whole ticks around [lo, hi], with at most `count` intervals.
 * Returns { min, max, ticks } (ticks rounded to the step, so no floating-point drift such as 0.30000000000000004).
 */
export function axisTicks(lo, hi, count) {
  const span = hi - lo || Math.abs(hi) || 1;
  const step = niceStep(span, count);
  const min = Math.floor(lo / step) * step;
  const max = Math.max(Math.ceil(hi / step) * step, min + step);
  const ticks = [];
  for (let k = 0; min + k * step <= max + step / 1e6; k += 1) ticks.push(Math.round((min + k * step) / step) * step);
  return { min, max, ticks };
}
