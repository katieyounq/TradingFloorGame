/**
 * The notebook, in two tabs. "Interview": one page for each side quest the player has finished (the interview
 * question it stands for, what a good answer shows, how to structure one, and what the player chose) and Mo's
 * page of mental math tricks. "Terms": a dictionary of the glossary terms the levels played so far have taught.
 * Pages and terms not found yet are counted but never named.
 */
import { QUESTS, questVariant } from '../../contracts.js';
import { el, button } from '../dom.js';
import { panelHead } from './panelHost.js';
import { QUEST_TEXT, NOTEBOOK, PAGE_HEADINGS, GRADE_NAMES, choiceLabels } from './questText.js';
import { TRICKS, FAMILY_NAMES } from '../drill/drillText.js';
import { GLOSSARY } from '../glossary.js';
import { termExplanation } from '../termHelp.js';
import { learnedByLevel, TERMS_TOTAL } from './termsLearned.js';

const MATH_PAGE = 'mental-math';
/** The words of the Terms tab. */
const TERMS = {
  empty: 'Terms you meet at the desks are collected here.',
  byDesk: 'By desk',
  byName: 'A to Z',
  filter: 'Filter terms',
};
/** Every quest has a page, and the coach gives one more. */
export const PAGES_TOTAL = QUESTS.length + 1;

function section(title, children) {
  return el('section', { className: 'page__section' }, [
    el('h4', { className: 'page__heading', text: title }), ...children,
  ]);
}

function mathPage() {
  return [
    el('p', { className: 'muted', text: NOTEBOOK.mathLead }),
    el('dl', { className: 'tricks' }, Object.keys(TRICKS).flatMap((family) => [
      el('dt', { text: FAMILY_NAMES[family] }), el('dd', { text: TRICKS[family] }),
    ])),
  ];
}

function questPage(progress, player, questId) {
  const text = QUEST_TEXT[questId];
  const quest = QUESTS.find((candidate) => candidate.id === questId);
  const labels = choiceLabels(questId, questVariant(progress, questId));
  const chosen = player.quests[questId].choice;
  const gradeOf = (key) => quest.choices.find((choice) => choice.key === key).grade;
  const strong = quest.choices.find((choice) => choice.grade === 'strong').key;
  const mine = [
    el('p', {}, [
      el('span', { className: `tag tag--${gradeOf(chosen)}`, text: `You chose ${GRADE_NAMES[gradeOf(chosen)]}` }),
    ]),
    el('p', { className: 'page__answer', text: `"${labels[chosen]}"` }),
  ];
  if (chosen !== strong) {
    mine.push(
      el('p', { text: `Why it is weaker: ${text.why[chosen]}` }),
      el('p', { className: 'page__label', text: 'The strong answer' }),
      el('p', { className: 'page__answer', text: `"${labels[strong]}"` }),
    );
  }
  return [
    section(PAGE_HEADINGS.question, [el('p', { className: 'page__question', text: text.page.question })]),
    section(PAGE_HEADINGS.shows, [el('p', { text: text.page.shows })]),
    section(PAGE_HEADINGS.how, [el('p', { text: text.page.how })]),
    section(PAGE_HEADINGS.chose, mine),
  ];
}

/** The "Interview" tab: the quest pages and Mo's page, one at a time. */
function interviewTab(progress, player) {
  const pages = player.pages;
  const titleOf = (id) => (id === MATH_PAGE ? NOTEBOOK.mathTitle : QUEST_TEXT[id].title);
  const page = el('article', { className: 'page', attrs: { 'aria-live': 'polite' } });
  const picks = pages.map((id) => el('button', {
    className: 'btn btn--ghost page-tab', text: titleOf(id), attrs: { type: 'button', 'aria-pressed': 'false' },
    onClick: () => show(id),
  }));

  function show(id) {
    picks.forEach((pick, index) => pick.setAttribute('aria-pressed', String(pages[index] === id)));
    page.replaceChildren(
      el('h3', { className: 'page__title', text: titleOf(id) }),
      ...(id === MATH_PAGE ? mathPage() : questPage(progress, player, id)),
    );
  }

  if (pages.length > 0) show(pages[pages.length - 1]);
  return [
    el('p', { className: 'panel__lead', text: NOTEBOOK.lead }),
    el('p', { className: 'notebook__count', text: `${pages.length} of ${PAGES_TOTAL} pages found` }),
    pages.length > 0 ? el('div', { className: 'page-tabs', attrs: { role: 'group', 'aria-label': 'Pages' } }, picks)
      : el('p', { className: 'muted', text: NOTEBOOK.empty }),
    pages.length > 0 ? page : null,
  ];
}

/** One dictionary entry: the term, its explanation and worked example, and where it was learned. */
function termEntry(id, learnedOn) {
  return el('li', {}, [
    el('article', { className: 'terms__term' }, [
      el('h4', { className: 'terms__title', text: GLOSSARY[id].title }),
      ...termExplanation(id),
      el('p', { className: 'terms__source', text: `Learned on: ${learnedOn}` }),
    ]),
  ]);
}

/** The "Terms" tab: a dictionary of the glossary terms met so far, by desk or A to Z, with a filter. */
function termsTab(progress) {
  const groups = learnedByLevel(progress);
  const learned = groups.reduce((count, group) => count + group.ids.length, 0);
  const count = el('p', { className: 'notebook__count', text: `Terms learned: ${learned} of ${TERMS_TOTAL}` });
  if (learned === 0) return [count, el('p', { className: 'muted', text: TERMS.empty })];

  let sorted = false;
  let query = '';
  const list = el('div', { className: 'terms__list' });
  const shown = el('p', { className: 'muted terms__shown', attrs: { role: 'status', 'aria-live': 'polite' } });
  const matches = (id) => {
    const { title, body } = GLOSSARY[id];
    return `${title} ${body.join(' ')}`.toLowerCase().includes(query);
  };
  const entries = (items) => el('ul', { className: 'terms__entries' },
    items.map(({ id, learnedOn }) => termEntry(id, learnedOn)));

  function render() {
    const itemsOf = ({ ids, learnedOn }) => ids.filter(matches).map((id) => ({ id, learnedOn }));
    const found = groups.map((group) => ({ ...group, items: itemsOf(group) }))
      .filter((group) => group.items.length > 0);
    const all = found.flatMap((group) => group.items);
    if (sorted) {
      all.sort((a, b) => GLOSSARY[a.id].title.localeCompare(GLOSSARY[b.id].title, 'en', { sensitivity: 'base' }));
      list.replaceChildren(entries(all));
    } else {
      list.replaceChildren(...found.map((group) => el('section', { className: 'terms__group' }, [
        el('h3', { className: 'terms__heading', text: group.heading }), entries(group.items),
      ])));
    }
    shown.textContent = query === '' ? '' : `${all.length} of ${learned} terms match "${query}".`;
  }

  const orders = [[false, TERMS.byDesk], [true, TERMS.byName]].map(([value, label]) => el('button', {
    className: 'btn btn--ghost page-tab', text: label, attrs: { type: 'button' },
    onClick: () => {
      sorted = value;
      refreshOrders();
      render();
    },
  }));
  const refreshOrders = () => orders.forEach((node, index) => {
    node.setAttribute('aria-pressed', String((index === 1) === sorted));
  });
  const filter = el('input', {
    className: 'terms__filter',
    attrs: { type: 'search', id: 'terms-filter', autocomplete: 'off', spellcheck: 'false' },
  });
  filter.addEventListener('input', () => {
    query = filter.value.trim().toLowerCase();
    render();
  });
  refreshOrders();
  render();
  return [
    count,
    el('div', { className: 'terms__controls' }, [
      el('div', { className: 'page-tabs', attrs: { role: 'group', 'aria-label': 'Order' } }, orders),
      el('label', { className: 'terms__label', text: TERMS.filter, attrs: { for: 'terms-filter' } }),
      filter,
    ]),
    shown,
    list,
  ];
}

const TABS = [{ id: 'interview', label: 'Interview' }, { id: 'terms', label: 'Terms' }];

/**
 * The notebook: two tabs, "Interview" (quest pages and Mo's tricks) and "Terms" (the dictionary). Left and
 * Right (and Home and End) move between the tabs, as in any tab list.
 * @param {object} options progress, player, onClose()
 * @returns {HTMLElement}
 */
export function notebookPanel({ progress, player, onClose }) {
  const content = { interview: interviewTab(progress, player), terms: termsTab(progress) };
  const tabs = TABS.map(({ id, label }) => el('button', {
    className: 'notebook__tab',
    text: label,
    attrs: { type: 'button', role: 'tab', id: `notebook-tab-${id}`, 'aria-controls': `notebook-panel-${id}` },
    onClick: () => select(id),
  }));
  const panels = TABS.map(({ id }) => el('div', {
    className: 'notebook__panel',
    attrs: { role: 'tabpanel', id: `notebook-panel-${id}`, 'aria-labelledby': `notebook-tab-${id}`, tabindex: '0' },
  }, content[id]));

  function select(id) {
    TABS.forEach((tab, index) => {
      const on = tab.id === id;
      tabs[index].setAttribute('aria-selected', String(on));
      tabs[index].tabIndex = on ? 0 : -1;
      panels[index].hidden = !on;
    });
  }

  const tablist = el('div', {
    className: 'notebook__tabs', attrs: { role: 'tablist', 'aria-label': 'Notebook' },
  }, tabs);
  tablist.addEventListener('keydown', (event) => {
    const at = tabs.indexOf(event.target);
    const last = tabs.length - 1;
    const to = {
      ArrowRight: at === last ? 0 : at + 1, ArrowLeft: at === 0 ? last : at - 1, Home: 0, End: last,
    }[event.key];
    if (at < 0 || to === undefined) return;
    event.preventDefault();
    select(TABS[to].id);
    tabs[to].focus();
  });

  select(TABS[0].id);
  return el('div', { className: 'panel' }, [
    panelHead(NOTEBOOK.title),
    tablist,
    ...panels,
    button('Close the notebook', onClose, 'btn btn--primary'),
  ]);
}
