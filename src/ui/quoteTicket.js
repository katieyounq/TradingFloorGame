/**
 * Quote ticket: bid and ask steppers on the tick grid, the two-way quote as text, and a Send button.
 * Prices are held as whole ticks (UI input state), so they are always on the tick; bid stays at least one tick and
 * always below the ask. The starting quote (model value ± uncertainty, snapped to the tick) is a neutral start for
 * the player to adjust, not a recommendation.
 */
import { el, button } from './dom.js';
import { createStepper } from './stepper.js';

const BIG_STEP_TICKS = 20; // 1.00 point with a 0.05 tick

/**
 * tick: price increment (points); modelValue, uncertainty: points; format(price) -> text;
 * onSubmit({ bid, ask }) with prices in points. Returns { node }; the caller hides it once the quote is sent.
 */
export function createQuoteTicket({ tick, modelValue, uncertainty, format, onSubmit }) {
  const toTicks = (price) => Math.round(price / tick);
  const toPrice = (ticks) => Number((ticks * tick).toFixed(10));
  const stepLabel = (ticks) => format(toPrice(ticks));
  const startBid = Math.max(1, toTicks(modelValue - uncertainty));
  const startAsk = Math.max(startBid + 1, toTicks(modelValue + uncertainty));

  let bidTicks = startBid;
  let askTicks = startAsk;
  const quote = el('p', { className: 'ticket__quote' });
  const bid = createStepper({
    label: 'Bid (you buy)',
    value: startBid,
    steps: [1, BIG_STEP_TICKS],
    stepLabel,
    format: (ticks) => format(toPrice(ticks)),
    limits: () => ({ min: 1, max: askTicks - 1 }),
    onChange: (ticks) => {
      bidTicks = ticks;
      update();
    },
  });
  const ask = createStepper({
    label: 'Ask (you sell)',
    value: startAsk,
    steps: [1, BIG_STEP_TICKS],
    stepLabel,
    format: (ticks) => format(toPrice(ticks)),
    limits: () => ({ min: bidTicks + 1 }),
    onChange: (ticks) => {
      askTicks = ticks;
      update();
    },
  });
  const send = button('Send quote', () => onSubmit({ bid: toPrice(bidTicks), ask: toPrice(askTicks) }),
    'btn btn--primary btn--wide');

  function update() {
    bid.refresh();
    ask.refresh();
    quote.textContent = `Your quote: ${format(toPrice(bidTicks))} bid / ${format(toPrice(askTicks))} ask`;
  }

  update();
  const node = el('div', { className: 'ticket panel' }, [bid.node, ask.node, quote, send]);
  return { node };
}
