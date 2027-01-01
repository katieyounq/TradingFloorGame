/**
 * Mo, the floor trainer in the lobby: what he says when the player walks up, and the panel where a round of his
 * mental math drill is picked. The rounds, their rules and whether one is open are the contract's (DRILL,
 * drillTierOpen); Mo's words are in ../drill/drillText.js.
 */
import { DRILL, drillTierOpen } from '../../contracts.js';
import { el, button } from '../dom.js';
import { formatScore } from '../format.js';
import { panelHead } from './panelHost.js';
import { COACH, TIER_NAMES } from '../drill/drillText.js';

const WHO = 'coach';
const TIERS = Object.keys(DRILL.tiers).map(Number);

/**
 * Mo's greeting; the round panel opens when it ends (then: 'coach'). The first talk hands over the "Mental
 * math" notebook page (effect 'coach'); it opens with his after-the-offer line when the player is already hired.
 * Every later talk uses his ordinary "back for more" line, so the after-the-offer greeting is never repeated.
 */
export function coachScript({ player }) {
  const say = (text, effect) => ({ who: WHO, text, effect });
  if (player.flags.includes('coach-met')) {
    return { steps: [say(COACH.later)], then: 'coach' };
  }
  const lines = player.hired ? [COACH.firstHired, ...COACH.first] : COACH.first;
  return {
    steps: [
      ...lines.map((text, index) => say(text, index === lines.length - 1 ? 'coach' : undefined)),
      { who: null, text: 'A new page is in your interview notebook: "Mental math", with Mo\'s tricks.' },
    ],
    then: 'coach',
  };
}

/**
 * The panel of Mo's three rounds: his line for each, the best score, and Start (or why it is still closed).
 * @param {object} options player, onStart(tier), onClose()
 * @returns {HTMLElement}
 */
export function coachPanel({ player, onStart, onClose }) {
  const status = el('p', { className: 'panel__status', attrs: { role: 'status', 'aria-live': 'polite' } });
  const rounds = TIERS.map((tier) => {
    const open = drillTierOpen(player, tier);
    const best = player.drill.best[tier];
    const passed = player.drill.passed.includes(tier);
    const record = best === undefined ? 'Not played yet' : `Best: ${formatScore(best)}${passed ? ' · passed' : ''}`;
    const start = el('button', {
      className: 'btn btn--primary',
      text: open ? `Start: ${TIER_NAMES[tier]}` : 'Locked',
      attrs: { type: 'button', 'aria-disabled': String(!open) },
      onClick: () => {
        if (open) onStart(tier);
        else status.textContent = `Mo: "${COACH.locked}"`;
      },
    });
    return el('li', { className: open ? 'round' : 'round round--locked' }, [
      el('h3', { className: 'round__name', text: TIER_NAMES[tier] }),
      el('p', { className: 'round__line', text: `"${COACH.tier[tier]}"` }),
      el('p', { className: 'muted round__record', text: open ? record : 'Pass the round before it first.' }),
      start,
    ]);
  });
  return el('div', { className: 'panel' }, [
    panelHead('Mo\'s mental math rounds'),
    el('p', { className: 'panel__lead', text: 'Pick a round. None of them counts toward your offer.' }),
    el('ul', { className: 'rounds' }, rounds),
    status,
    button('Not now', onClose, 'btn btn--ghost'),
  ]);
}
