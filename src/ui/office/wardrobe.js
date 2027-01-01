/**
 * The lobby's panels for the player's look. Each of the four stalls (tailor, barber, accessories, merchandise)
 * sells the avatar options that carry its name in Option.stall, paid for with the player's own cash; the mirror
 * changes into anything that is free or already bought, and is where the player's name can be changed.
 */
import { AVATAR, canBuy, buy, wear, setName } from '../../contracts.js';
import { el, button } from '../dom.js';
import { formatDollars } from '../format.js';
import { play } from '../sound.js';
import { spriteCanvas } from './sprites.js';
import { avatarPicker, cropFor, SLOTS, SLOT_NAMES, OPTION_NAMES } from './avatarPicker.js';
import { nameField } from './nameField.js';
import { panelHead } from './panelHost.js';
import { nameLine } from './story.js';
import { CAST } from './cast.js';
import { STALLS } from './lobbyText.js';
import { offerPending } from './state.js';

/** Items that suit the player's body come first; nothing is left out, and the order is otherwise AVATAR's. */
function suitsFirst(options, body) {
  return [...options].sort((a, b) => b.suits.includes(body) - a.suits.includes(body));
}

/**
 * A stall. thing: the stall's Thing (its `stall` says what it sells); getPlayer(): the current player;
 * onChange(player): a purchase or a change of clothes to save; onClose(): leave.
 * @returns {HTMLElement}
 */
export function stallPanel({ thing, getPlayer, onChange, onClose }) {
  const words = STALLS[thing.stall];
  const keeper = CAST[thing.id];
  const isIntern = getPlayer().hired && !offerPending(getPlayer());
  let trying = null; // { slot, id } being previewed, or null
  const preview = spriteCanvas(getPlayer().avatar, { scale: 5 });
  const caption = el('p', { className: 'muted shop__caption' });
  const cash = el('p', { className: 'shop__cash' });
  const status = el('p', { className: 'shop__status', attrs: { role: 'status', 'aria-live': 'polite' } });
  const rows = []; // { slot, id, price, picture, tryButton, action, state }

  function refresh() {
    const player = getPlayer();
    const shown = trying ? { ...player.avatar, [trying.slot]: trying.id } : player.avatar;
    preview.paint(shown);
    caption.textContent = trying ? `Trying on: ${OPTION_NAMES[trying.id]}` : 'What you are wearing now';
    cash.textContent = `Your cash: ${formatDollars(player.cash)}`;
    for (const row of rows) {
      const owned = player.owned.includes(row.id);
      const wearing = player.avatar[row.slot] === row.id;
      const short = row.price - player.cash;
      row.picture.paint({ ...player.avatar, [row.slot]: row.id });
      row.tryButton.setAttribute('aria-pressed', String(Boolean(trying) && trying.id === row.id));
      row.state.textContent = owned ? 'Owned' : formatDollars(row.price);
      row.state.classList.toggle('shop__state--owned', owned);
      const blocked = owned ? wearing : !canBuy(player, row.id).ok;
      row.action.setAttribute('aria-disabled', String(blocked));
      if (owned) row.action.textContent = wearing ? 'Wearing' : 'Wear';
      else row.action.textContent = short > 0 ? `Need ${formatDollars(short)} more` : 'Buy';
    }
  }

  function act(row) {
    const player = getPlayer();
    const name = OPTION_NAMES[row.id];
    if (player.owned.includes(row.id)) {
      if (player.avatar[row.slot] === row.id) return;
      onChange(wear(player, row.slot, row.id));
      trying = null;
      status.textContent = `You put on the ${name.toLowerCase()}.`;
    } else if (canBuy(player, row.id).ok) {
      const bought = buy(player, row.id);
      onChange(bought);
      play('buy');
      status.textContent = `Bought: ${name} for ${formatDollars(row.price)}. You have ${formatDollars(bought.cash)} `
        + 'left. Choose Wear to put it on.';
    } else {
      status.textContent = `${keeper.name}: "${words.cannotAfford}" The ${name.toLowerCase()} costs `
        + `${formatDollars(row.price)}. You have ${formatDollars(player.cash)}.`;
    }
    refresh();
  }

  const sells = (option) => option.stall === thing.stall;
  const groups = SLOTS.filter((slot) => AVATAR[slot].some(sells)).map((slot) => {
    const items = suitsFirst(AVATAR[slot].filter(sells), getPlayer().avatar.body).map(({ id, price }) => {
      const picture = spriteCanvas({ ...getPlayer().avatar, [slot]: id }, { crop: cropFor(slot), scale: 2 });
      const row = { slot, id, price, picture };
      row.tryButton = el('button', {
        className: 'swatch',
        attrs: { type: 'button', 'aria-pressed': 'false', 'aria-label': `Try on: ${OPTION_NAMES[id]}` },
        onClick: () => {
          trying = trying && trying.id === id ? null : { slot, id };
          refresh();
        },
      }, [picture.node, el('span', { className: 'swatch__name', text: OPTION_NAMES[id] })]);
      row.state = el('span', { className: 'shop__state' });
      row.action = el('button', {
        className: 'btn btn--primary shop__action', attrs: { type: 'button' }, onClick: () => act(row),
      });
      rows.push(row);
      return el('li', { className: 'shop__item' }, [row.tryButton, row.state, row.action]);
    });
    return el('section', { className: 'shop__group' }, [
      el('h3', { className: 'picker__label', text: SLOT_NAMES[slot] }),
      el('ul', { className: 'shop__items' }, items),
    ]);
  });

  refresh();
  return el('div', { className: 'panel' }, [
    panelHead(`${keeper.title} · ${words.kind}`),
    el('p', { className: 'panel__lead', text: `${nameLine(thing.id)}: "${isIntern ? words.after : words.before}"` }),
    el('div', { className: 'wardrobe__top' }, [
      el('div', { className: 'wardrobe__preview' }, [preview.node, caption]),
      el('div', { className: 'wardrobe__side' }, [
        cash,
        el('p', { className: 'muted', text: 'Tap a picture to try it on. Clothes never change a trading score.' }),
        status,
      ]),
    ]),
    ...groups,
    button(words.leave, onClose, 'btn btn--ghost'),
  ]);
}

/**
 * The mirror: change into anything free or owned, and change or clear the name. Same callbacks as the shop.
 * @returns {HTMLElement}
 */
export function mirrorPanel({ getPlayer, onChange, onClose }) {
  const preview = spriteCanvas(getPlayer().avatar, { scale: 5 });
  const picker = avatarPicker({
    avatar: getPlayer().avatar,
    allowed: (slot, option) => option.price === 0 || getPlayer().owned.includes(option.id),
    onPick: (slot, id) => {
      const changed = wear(getPlayer(), slot, id);
      onChange(changed);
      preview.paint(changed.avatar);
      picker.refresh(changed.avatar);
    },
  });
  const naming = nameField({
    name: getPlayer().name,
    onChange: (text) => onChange(setName(getPlayer(), text)),
  });
  return el('div', { className: 'panel' }, [
    panelHead('Mirror'),
    el('p', { className: 'panel__lead', text: 'Change your name, or change into anything you own. New things are '
      + 'at the four stalls around the lobby.' }),
    el('div', { className: 'wardrobe__top' }, [el('div', { className: 'wardrobe__preview' }, [preview.node])]),
    naming.node,
    picker.node,
    button('Done', onClose, 'btn btn--primary'),
  ]);
}
