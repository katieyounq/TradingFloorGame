/**
 * Choosing a look: one group of buttons per avatar slot (body, skin tone, hair, hair colour, outfit, accessory,
 * headwear), each button a small picture of the player wearing that option, with its name. Used by the
 * character creator and the lobby mirror; the stalls use the names.
 */
import { AVATAR } from '../../contracts.js';
import { el } from '../dom.js';
import { spriteCanvas } from './sprites.js';

/** The avatar's slots, in the contract's order. */
export const SLOTS = Object.keys(AVATAR);

export const SLOT_NAMES = {
  body: 'Body', skin: 'Skin tone', hair: 'Hair', hairColor: 'Hair colour', outfit: 'Outfit',
  accessory: 'Accessory', headwear: 'Headwear',
};

export const OPTION_NAMES = {
  'skin-1': 'Tone 1', 'skin-2': 'Tone 2', 'skin-3': 'Tone 3', 'skin-4': 'Tone 4', 'skin-5': 'Tone 5',
  short: 'Short', bob: 'Bob', curly: 'Curly', ponytail: 'Ponytail', bun: 'Bun', quiff: 'Quiff',
  black: 'Black', brown: 'Brown', blonde: 'Blonde', auburn: 'Auburn', silver: 'Silver', teal: 'Teal',
  woman: 'Woman', man: 'Man', nonbinary: 'Non-binary',
  shirt: 'Shirt', blouse: 'Blouse', sweater: 'Sweater', vest: 'Quilted vest', blazer: 'Blazer',
  'suit-grey': 'Grey suit', 'suit-navy': 'Navy suit', pinstripe: 'Pinstripe suit',
  none: 'None', lanyard: 'Lanyard', coffee: 'Coffee cup', cap: 'Cap', glasses: 'Glasses', scarf: 'Scarf',
  tie: 'Tie', headset: 'Headset', speaker: 'Portable speaker',
  bow: 'Hair bow', 'ribbon-band': 'Ribbon headband', 'flower-clip': 'Flower clip', 'top-hat': 'Top hat',
  beanie: 'Beanie', earmuffs: 'Earmuffs', headphones: 'Headphones',
  'tw-hoodie': 'Tallgrass & Wren hoodie', 'tw-fleece': 'Trading-floor fleece vest', 'tw-cap': 'Wren cap',
  'tw-tote': 'Canvas tote bag', 'tw-mug': 'Wren travel mug', 'tw-umbrella': 'Firm umbrella',
  'tw-lanyard': 'Green-and-gold lanyard',
};

/** Bodies, outfits and things that are carried are shown full length; everything else as head and shoulders. */
export const cropFor = (slot) => (['body', 'outfit', 'accessory'].includes(slot) ? 'full' : 'bust');

/**
 * @param {object} options
 *   avatar: the look to start from
 *   allowed(slot, option): which of AVATAR's options to offer
 *   onPick(slot, optionId): called when an option is chosen; the caller then calls refresh with the new avatar
 * @returns {{ node: HTMLElement, refresh: (avatar: object) => void }}
 */
export function avatarPicker({ avatar, allowed, onPick }) {
  const entries = []; // { slot, id, node, picture }
  // A slot with nothing to choose between (only "None" so far) is left out.
  const choosable = SLOTS.filter((slot) => AVATAR[slot].filter((option) => allowed(slot, option)).length > 1);
  const groups = choosable.map((slot) => {
    const labelId = `picker-${slot}`;
    const buttons = AVATAR[slot].filter((option) => allowed(slot, option)).map(({ id }) => {
      const picture = spriteCanvas({ ...avatar, [slot]: id }, { crop: cropFor(slot), scale: 2 });
      const node = el('button', {
        className: 'swatch',
        attrs: { type: 'button', 'aria-pressed': 'false' },
        onClick: () => onPick(slot, id),
      }, [picture.node, el('span', { className: 'swatch__name', text: OPTION_NAMES[id] })]);
      entries.push({ slot, id, node, picture });
      return node;
    });
    return el('div', { className: 'picker__group', attrs: { role: 'group', 'aria-labelledby': labelId } }, [
      el('h2', { className: 'picker__label', text: SLOT_NAMES[slot], attrs: { id: labelId } }),
      el('div', { className: 'picker__options' }, buttons),
    ]);
  });

  function refresh(next) {
    for (const { slot, id, node, picture } of entries) {
      node.setAttribute('aria-pressed', String(next[slot] === id));
      picture.paint({ ...next, [slot]: id });
    }
  }
  refresh(avatar);

  return { node: el('div', { className: 'picker' }, groups), refresh };
}
