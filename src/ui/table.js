/**
 * Data table inside a scrollable, focusable region. With `stack: true` each row becomes a labelled card on narrow
 * screens (styles/base.css): cells carry their column name in data-label, and explicit ARIA table roles keep the
 * table semantics when CSS changes the display of its parts.
 */
import { el } from './dom.js';
import { termHelp } from './termHelp.js';

/**
 * caption: string; head: string[] (first entry labels the row-header column);
 * rows: Array<Array<{ text, className?, term? }>> (first cell of each row is its header; term: a glossary id for a
 * "?" after the text — for row headers, which stay visible when a stacked table hides its column headers);
 * label: accessible name of the scroll region; captionHidden: keep the caption for screen readers only;
 * wrap: let long text cells wrap (sentences, ranges) instead of widening the table.
 */
export function dataTable({
  caption, head, rows, label, stack = false, compact = false, captionHidden = false, wrap = false,
}) {
  const classes = ['data-table', stack ? 'data-table--stack' : '', compact ? 'data-table--compact' : '',
    wrap ? 'data-table--wrap' : ''];
  const role = (name) => (stack ? { role: name } : {});
  const table = el('table', { className: classes.filter(Boolean).join(' '), attrs: role('table') }, [
    el('caption', { className: captionHidden ? 'visually-hidden' : '', text: caption }),
    el('thead', { attrs: role('rowgroup') }, [el('tr', { attrs: role('row') }, head.map((text) => el('th', {
      text, attrs: { scope: 'col', ...role('columnheader') },
    })))]),
    el('tbody', { attrs: role('rowgroup') }, rows.map((cells) => el('tr', { attrs: role('row') }, cells.map(
      (cell, i) => el(i === 0 ? 'th' : 'td', {
        className: cell.className || '',
        attrs: i === 0
          ? { scope: 'row', ...role('rowheader') }
          : { 'data-label': head[i], ...role('cell') },
      }, [cell.text, cell.term ? termHelp(cell.term) : null]),
    )))),
  ]);
  return el('div', { className: 'table-wrap', attrs: { role: 'region', 'aria-label': label, tabindex: '0' } }, [table]);
}
