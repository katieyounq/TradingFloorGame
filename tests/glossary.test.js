import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { GLOSSARY } from '../src/ui/glossary.js';
import { createPayoffRound } from '../src/game/payoffPuzzle.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

/**
 * The spec's entries: "### id: x", then "Title: …", "Body: …" and an optional "Example: …", each field possibly
 * wrapped over several lines; an entry ends at a blank line. Italic links (*term*) are plain text in the game.
 */
function specEntries() {
  const entries = new Map();
  let current = null;
  let field = null;
  for (const line of read('docs/spec/glossary.md').split('\n')) {
    const id = /^### id: (\S+)\s*$/.exec(line);
    if (id) {
      assert.ok(!entries.has(id[1]), `duplicate id ${id[1]}`);
      current = {};
      entries.set(id[1], current);
      field = null;
      continue;
    }
    if (!current) continue;
    if (line.trim() === '' || /^(#|---)/.test(line)) {
      current = null;
      continue;
    }
    const start = /^(Title|Body|Example): (.*)$/.exec(line);
    if (start) {
      field = start[1].toLowerCase();
      current[field] = start[2].trim();
    } else {
      assert.ok(field, `text before a field: ${line}`);
      current[field] = `${current[field]} ${line.trim()}`;
    }
  }
  for (const entry of entries.values()) {
    for (const key of Object.keys(entry)) entry[key] = entry[key].replace(/\*([^*]+)\*/g, '$1');
  }
  return entries;
}

test('glossary.js matches docs/spec/glossary.md: same ids in order, titles, bodies and examples (124 entries)', () => {
  const spec = specEntries();
  assert.equal(spec.size, 124);
  assert.deepEqual(Object.keys(GLOSSARY), [...spec.keys()]);
  for (const [id, entry] of spec) {
    const game = GLOSSARY[id];
    assert.ok(entry.title && entry.body, `spec entry ${id} has a title and a body`);
    assert.equal(game.title, entry.title, id);
    assert.deepEqual([...game.body], [entry.body], id);
    if (entry.example) assert.deepEqual([...game.example], [entry.example], id);
    else assert.equal(game.example, undefined, id);
  }
});

/** Source files of the UI and the levels. */
function uiSources() {
  return ['src/ui', 'src/levels'].flatMap((dir) => readdirSync(new URL(`../${dir}`, import.meta.url))
    .filter((name) => name.endsWith('.js')).map((name) => ({ path: `${dir}/${name}`, text: read(`${dir}/${name}`) })));
}

/** The text of a call's argument list, from `open` (index of the "(") to its matching ")". */
function argumentsAt(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '(') depth += 1;
    else if (text[i] === ')') {
      depth -= 1;
      if (depth === 0) return text.slice(open + 1, i);
    }
  }
  throw new Error('unbalanced call');
}

const quotedIds = (text) => [...text.matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1]);
const arrayIds = (text) => [...text.matchAll(/\[([^[\]]*)\]/g)].flatMap((m) => quotedIds(m[1]));

/**
 * Every term id the UI names literally: termHelp('id'), the arrays passed to termRow(…) and to the exam's
 * limits list item(…), term/terms properties (stat items, lesson points, meters, tables), and [pattern, 'id']
 * tables (payoff shapes, exam text terms).
 */
function referencedIds() {
  const found = [];
  for (const { path, text } of uiSources()) {
    const add = (id, how) => found.push({ id, where: `${path} (${how})` });
    for (const m of text.matchAll(/\btermHelp\(\s*'([a-z0-9-]+)'/g)) add(m[1], 'termHelp');
    for (const m of text.matchAll(/\b(termRow|item)\(/g)) {
      for (const id of arrayIds(argumentsAt(text, m.index + m[0].length - 1))) add(id, m[1]);
    }
    for (const m of text.matchAll(/\bterms?:\s*('[a-z0-9-]+'|\[[^\]]*\])/g)) {
      for (const id of quotedIds(m[1])) add(id, 'term property');
    }
    for (const m of text.matchAll(/\/[a-z]*,\s*'([a-z0-9-]+)'\]/g)) add(m[1], 'pattern table');
  }
  return found;
}

test('every term id referenced in src/ui and src/levels exists in the glossary', () => {
  const found = referencedIds();
  for (const { id, where } of found) assert.ok(id in GLOSSARY, `unknown term id "${id}" in ${where}`);
  const ids = new Set(found.map((f) => f.id));
  // The scan must see each kind of reference (guards against a regex that silently matches nothing).
  for (const how of ['termHelp', 'termRow', 'item', 'term property', 'pattern table']) {
    assert.ok(found.some((f) => f.where.endsWith(`(${how})`)), `no ${how} references found`);
  }
  assert.ok(ids.size > 80, `distinct ids ${ids.size}`);
});

test('payoff legs name glossary terms: Payoff Puzzle passes each leg kind as a term id', () => {
  const kinds = new Set();
  for (let seed = 1; seed <= 50; seed += 1) {
    for (const question of createPayoffRound(seed)) {
      for (const choice of question.choices) for (const leg of choice.legs) kinds.add(leg.kind);
    }
  }
  assert.deepEqual([...kinds].sort(), ['call', 'put']);
  for (const kind of kinds) assert.ok(kind in GLOSSARY, kind);
});
