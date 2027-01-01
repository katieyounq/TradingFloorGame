/**
 * The place under the map where one panel at a time opens (elevator, floor directory, shop, mirror), and the
 * heading every panel starts with. Opening a panel moves focus to that heading.
 */
import { el } from '../dom.js';

/** A panel's heading: focusable, so the host can move focus to it when the panel opens. */
export function panelHead(title) {
  return el('h2', { className: 'panel__title', text: title, attrs: { tabindex: '-1' } });
}

/**
 * @param {(open: boolean, cover: boolean) => void} onToggle called after a panel opens or closes; cover: the
 *   panel wants the map hidden while it is open (the shop and the mirror)
 * @returns {{ node: HTMLElement, open, close, isOpen }}
 *   open(panel, { cover? }): panel is an element whose first child is a panelHead
 */
export function createPanelHost(onToggle) {
  const node = el('div', { className: 'office__panel' });
  node.hidden = true;
  let current = null;

  function open(panel, { cover = false } = {}) {
    current = panel;
    node.replaceChildren(panel);
    node.hidden = false;
    onToggle(true, cover);
    panel.firstElementChild.focus();
  }

  function close() {
    if (!current) return;
    current = null;
    node.hidden = true;
    node.replaceChildren();
    onToggle(false, false);
  }

  return { node, open, close, isOpen: () => current !== null };
}
