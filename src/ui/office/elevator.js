/**
 * The elevator panel: one button per floor, top floor first, from the contract's elevatorFloors. A floor the
 * badge does not open says why; the two hidden places are not on the panel at all until they have been found.
 */
import { getFloor, elevatorFloors } from '../../contracts.js';
import { el, button } from '../dom.js';
import { panelHead } from './panelHost.js';
import { LOCK_REASONS, floorTitle } from './story.js';

/**
 * @param {object} options progress, player, currentId (the floor the player is on), onRide(floorId), onClose()
 * @returns {HTMLElement}
 */
export function elevatorPanel({ progress, player, currentId, onRide, onClose }) {
  const status = el('p', { className: 'panel__status', attrs: { role: 'status', 'aria-live': 'polite' } });
  const floors = elevatorFloors(progress, player).map(({ floorId, label, open, reason }) => {
    const floor = getFloor(floorId);
    const here = floorId === currentId;
    const why = open ? '' : LOCK_REASONS[reason];
    const note = here ? 'You are here' : why;
    const node = el('button', {
      className: 'lift__button',
      attrs: { type: 'button', 'aria-disabled': String(here || !open) },
      onClick: () => {
        if (here) status.textContent = `You are already here: ${floorTitle(floor)}.`;
        else if (!open) status.textContent = `Button ${label} stays dark. ${why}.`;
        else onRide(floorId);
      },
    }, [
      el('span', { className: 'lift__number', text: label }),
      el('span', { className: 'lift__name', text: floor.name }),
      note ? el('span', { className: here ? 'lift__note' : 'lift__note lift__note--locked', text: note }) : null,
    ]);
    return el('li', {}, [node]);
  });
  return el('div', { className: 'panel' }, [
    panelHead('Elevator'),
    el('ul', { className: 'lift' }, floors),
    status,
    button('Step back out', onClose, 'btn btn--ghost'),
    el('p', { className: 'muted office__hint', text: 'Walking away or pressing Escape also steps back out.' }),
  ]);
}
