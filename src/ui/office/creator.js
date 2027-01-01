/**
 * The character creator. First a choice of woman, man or non-binary, which loads a ready-made look (PRESETS);
 * then every part of that look can be changed from the free avatar options, with a large live preview. The
 * choice sets the body's shape and nothing else: no hair, outfit or item depends on it. A name can be typed
 * too; it is optional and is saved only in this browser, with the rest of the game.
 */
import {
  OFFICE, PRESETS, newPlayer, createCharacter, setName, moveTo, savePlayer,
} from '../../contracts.js';
import { el, button, backButton, heading } from '../dom.js';
import { newSeed } from '../../levels/shared.js';
import { spriteCanvas } from './sprites.js';
import { avatarPicker, OPTION_NAMES } from './avatarPicker.js';
import { nameField } from './nameField.js';
import { loadGame, hasProgress } from './state.js';
import { FIRM } from './story.js';

export function creatorScreen(nav) {
  const { storage, progress, player: saved } = loadGame();
  let name = saved.name; // kept while going back to choose another starting look
  const body = el('div');
  const title = heading(1, 'Who is applying?');
  const lead = el('p', { className: 'muted' });

  function walkIn(avatar) {
    // The seed fixes the order this save shows quest answers in; it is drawn once, here.
    const created = moveTo(setName(createCharacter(newPlayer(newSeed()), avatar), name), OFFICE.entrance);
    savePlayer(storage, created);
    nav.go('office', { intro: true });
  }

  function customise(start) {
    let avatar = { ...start };
    const preview = spriteCanvas(avatar, { scale: 7 });
    const picker = avatarPicker({
      avatar,
      allowed: (slot, option) => option.price === 0,
      onPick: (slot, id) => {
        avatar = { ...avatar, [slot]: id };
        preview.paint(avatar);
        picker.refresh(avatar);
      },
    });
    const naming = nameField({ name, onChange: (text) => { name = text; } });
    title.textContent = 'Make it yours';
    lead.textContent = 'Change anything you like: nothing here depends on anything else. Hats, accessories and '
      + 'more clothes are sold at the stalls in the lobby, and the mirror there changes your look at any time.';
    body.replaceChildren(
      el('div', { className: 'creator' }, [
        el('div', { className: 'creator__preview' }, [preview.node]),
        el('div', { className: 'creator__choices' }, [naming.node, picker.node]),
      ]),
      el('div', { className: 'actions' }, [
        button('Choose again', choose, 'btn btn--ghost'),
        button('Walk in', () => walkIn(avatar), 'btn btn--primary'),
      ]),
    );
    title.focus();
  }

  function choose() {
    title.textContent = 'Who is applying?';
    lead.textContent = hasProgress(progress)
      ? 'Pick a starting look. The levels you already passed stay passed.'
      : 'Pick a starting look. You can change every part of it on the next screen.';
    const cards = Object.keys(PRESETS).map((choice) => el('button', {
      className: 'preset',
      attrs: { type: 'button' },
      onClick: () => customise(PRESETS[choice]),
    }, [
      spriteCanvas(PRESETS[choice], { scale: 6 }).node,
      el('span', { text: OPTION_NAMES[choice] }),
    ]));
    body.replaceChildren(el('div', { className: 'presets' }, cards));
  }

  choose();
  return el('section', { className: 'screen' }, [
    backButton(() => nav.go('start')),
    el('header', { className: 'screen__header' }, [
      el('p', { className: 'eyebrow', text: `${FIRM} · Interview day` }),
      title,
      lead,
    ]),
    body,
  ]);
}
