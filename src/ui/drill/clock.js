/**
 * The drill's clock: a countdown bar (a <progress> element, styled like the levels' countdown) with a readout.
 * Time is read from performance.now(), a clock that only runs forward and that the player cannot set, so the
 * milliseconds left when an answer lands are the same whatever the page's timers were doing.
 * Both parts are aria-hidden: a screen reader hears the outcome ("Time's up"), not every tick.
 */
import { el } from '../dom.js';

const TICK_MS = 100;
const LOW_MS = 3000;
const LONG_MS = 60000; // from here up the readout is minutes and seconds

/**
 * @param {number} limitMs the whole time on the clock
 * @param {() => void} onExpire called once when a running clock reaches zero
 * @returns {{ node: HTMLElement, start: () => void, stop: () => void, msLeft: () => number }} start: runs from
 *   the full time; stop: freezes the clock where it is; msLeft: whole milliseconds left, 0 to limitMs. The caller
 *   must stop the clock when the screen is left.
 */
export function createDrillClock(limitMs, onExpire) {
  const bar = el('progress', { className: 'countdown__bar', attrs: { max: String(limitMs), value: String(limitMs) } });
  const label = el('span', { className: 'countdown__label drill-clock__label' });
  const node = el('div', { className: 'countdown', attrs: { 'aria-hidden': 'true' } }, [bar, label]);
  let timer = null;
  let startedAt = null;
  let frozenLeft = limitMs;

  function msLeft() {
    if (timer === null) return frozenLeft;
    const left = Math.floor(limitMs - (performance.now() - startedAt));
    return Math.min(Math.max(left, 0), limitMs);
  }

  function show() {
    const left = msLeft();
    const seconds = Math.ceil(left / 1000);
    bar.value = left;
    label.textContent = limitMs >= LONG_MS
      ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : `${seconds}s`;
    node.classList.toggle('countdown--low', left <= LOW_MS);
  }

  function stop() {
    if (timer === null) return;
    frozenLeft = msLeft();
    clearInterval(timer);
    timer = null;
    show();
  }

  function start() {
    stop();
    startedAt = performance.now();
    timer = setInterval(() => {
      show();
      if (msLeft() > 0) return;
      stop();
      onExpire();
    }, TICK_MS);
    show();
  }

  show();
  return { node, start, stop, msLeft };
}
