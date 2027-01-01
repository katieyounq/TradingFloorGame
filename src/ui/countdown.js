/**
 * Countdown with a visible bar (a <progress> element, so no inline styles) and a seconds readout.
 * Both are aria-hidden: screen readers hear the outcome ("Time's up") from the reveal, not every tick.
 * start() always clears any previous timer first; the caller must call stop() when leaving the screen.
 */
import { el } from './dom.js';
import { closeTerm } from './termHelp.js';

const TICK_MS = 100;
const LOW_SECONDS = 3;

/** Returns { node, start(onExpire), stop() } for a countdown of `seconds`. */
export function createCountdown(seconds) {
  const bar = el('progress', {
    className: 'countdown__bar',
    attrs: { max: String(seconds), value: String(seconds) },
  });
  const label = el('span', { className: 'countdown__label' });
  const node = el('div', { className: 'countdown', attrs: { 'aria-hidden': 'true' } }, [bar, label]);
  let timer = null;

  function show(remainingMs) {
    const remaining = Math.max(0, remainingMs) / 1000;
    bar.value = remaining;
    label.textContent = `${Math.ceil(remaining)}s`;
    node.classList.toggle('countdown--low', remaining <= LOW_SECONDS);
  }

  function stop() {
    if (timer !== null) clearInterval(timer);
    timer = null;
  }

  /** Starts from full time; calls onExpire once when it reaches zero (unless stopped first). */
  function start(onExpire) {
    stop();
    const deadline = Date.now() + seconds * 1000;
    show(seconds * 1000);
    timer = setInterval(() => {
      const left = deadline - Date.now();
      show(left);
      if (left <= 0) {
        stop();
        closeTerm(); // the round moves on: don't leave an explanation open over it
        onExpire();
      }
    }, TICK_MS);
  }

  return { node, start, stop };
}
