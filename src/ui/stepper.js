/**
 * Stepper: a labelled − value + control for a whole-number value (ticks, units), with one or more step sizes
 * (e.g. 1 tick and 20 ticks). Buttons use aria-disabled (not disabled) so a focused button keeps focus at a limit.
 * The value is UI state; what it means (a price on the tick, a quantity) is up to the caller's format().
 */
import { el } from './dom.js';
import { MINUS } from './format.js';
import { termHelp } from './termHelp.js';

/**
 * label: what is set ("Bid"); value: starting whole number; steps: whole-number step sizes, smallest first;
 * stepLabel(step) -> text for a step ("0.05"); format(value) -> text; limits() -> { min, max } (read on every
 * change, so limits can depend on other controls); onChange(value); labelHidden: keep the label for screen readers
 * only (when a visible name is next to it); term: optional glossary id for a "?" after a visible label. Returns { node, get(), set(value), refresh() }.
 */
export function createStepper({
  label, value, steps = [1], stepLabel = String, format = String, limits = () => ({}), onChange = () => {},
  labelHidden = false, term = null,
}) {
  let current = value;
  const output = el('output', { className: 'stepper__value', attrs: { 'aria-live': 'off' } });
  const buttons = [];

  function bounds() {
    const { min = -Infinity, max = Infinity } = limits();
    return { min, max };
  }

  function control(delta, size) {
    const verb = delta < 0 ? 'Lower' : 'Raise';
    const node = el('button', {
      className: 'btn btn--ghost stepper__step',
      attrs: { type: 'button', 'aria-label': `${verb} ${label} by ${stepLabel(size)}` },
    }, [el('span', { text: `${delta < 0 ? MINUS : '+'}${stepLabel(size)}`, attrs: { 'aria-hidden': 'true' } })]);
    node.addEventListener('click', () => {
      if (node.getAttribute('aria-disabled') === 'true') return;
      const { min, max } = bounds();
      set(Math.min(max, Math.max(min, current + delta)));
      onChange(current);
    });
    buttons.push({ node, delta });
    return node;
  }

  const minus = [...steps].reverse().map((size) => control(-size, size));
  const plus = steps.map((size) => control(size, size));
  const node = el('div', { className: 'stepper', attrs: { role: 'group', 'aria-label': label } }, [
    el('span', { className: labelHidden ? 'visually-hidden' : 'stepper__label' }, [
      label, term && !labelHidden ? termHelp(term) : null,
    ]),
    el('div', { className: 'stepper__controls' }, [...minus, output, ...plus]),
  ]);

  function refresh() {
    const { min, max } = bounds();
    output.textContent = format(current);
    for (const b of buttons) {
      const blocked = b.delta < 0 ? current <= min : current >= max;
      b.node.setAttribute('aria-disabled', String(blocked));
    }
  }

  function set(next) {
    current = next;
    refresh();
  }

  refresh();
  return { node, get: () => current, set, refresh };
}
