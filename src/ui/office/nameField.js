/**
 * The box for the player's name, used by the character creator and the lobby mirror. The name is optional, is
 * shown on the badge at the top of the office, and stays in this browser with the rest of the save. What is
 * typed is only ever read as text (input.value) and shown with textContent.
 */
import { NAME_MAX } from '../../contracts.js';
import { el } from '../dom.js';

let fields = 0;

/**
 * @param {object} options
 *   name: the name to start from ('' for none)
 *   onChange(text): called with what is in the box each time it changes (the caller cleans it with setName)
 * @returns {{ node: HTMLElement, value: () => string }}
 */
export function nameField({ name, onChange = () => {} }) {
  fields += 1;
  const id = `name-field-${fields}`;
  const input = el('input', {
    className: 'name-field__input',
    attrs: {
      id, type: 'text', maxlength: String(NAME_MAX), autocomplete: 'off', autocapitalize: 'words',
      spellcheck: 'false', 'aria-describedby': `${id}-hint`,
    },
  });
  input.value = name;
  input.addEventListener('input', () => onChange(input.value));
  const node = el('div', { className: 'name-field' }, [
    el('label', { className: 'picker__label', text: 'Name', attrs: { for: id } }),
    input,
    el('p', {
      className: 'muted name-field__hint',
      text: `Optional, up to ${NAME_MAX} characters. It goes on your badge and is saved only in this browser.`,
      attrs: { id: `${id}-hint` },
    }),
  ]);
  return { node, value: () => input.value };
}
