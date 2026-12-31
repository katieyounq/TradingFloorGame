/**
 * Tiny DOM helpers. Text is always set with textContent; never innerHTML.
 */

/**
 * el('p', { className: 'lead', text: 'Hello' }, [child, ...])
 * Supported props: className, text, attrs (set with setAttribute), onClick.
 */
export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  if (props.className) node.className = props.className;
  if (props.text !== undefined) node.textContent = props.text;
  if (props.attrs) {
    for (const [name, value] of Object.entries(props.attrs)) node.setAttribute(name, value);
  }
  if (props.onClick) node.addEventListener('click', props.onClick);
  for (const child of children) {
    if (child) node.append(child);
  }
  return node;
}

export function button(label, onClick, className = 'btn btn--primary') {
  return el('button', { className, text: label, attrs: { type: 'button' }, onClick });
}

export function backButton(onClick) {
  return button('← Back', onClick, 'btn btn--ghost btn--back');
}

/** Screen heading that receives focus when the screen changes. */
export function heading(level, text) {
  return el(`h${level}`, { text, attrs: { tabindex: '-1', 'data-screen-heading': '' } });
}
