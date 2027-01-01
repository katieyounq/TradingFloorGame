// Every id the game logic can hand to a screen has the words that screen looks up. The text modules below
// import nothing from the DOM, so they load in Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { QUESTS, RUMOURS } from '../src/game/quests.js';
import { OFFICE } from '../src/game/office.js';
import { QUEST_TEXT, choiceLabels, sceneLines, sideText } from '../src/ui/office/questText.js';
import { RUMOUR_LINES, STALLS } from '../src/ui/office/lobbyText.js';
import { CAST } from '../src/ui/office/cast.js';
import { LEVEL_TERMS } from '../src/ui/office/termsLearned.js';
import { GLOSSARY } from '../src/ui/glossary.js';

const KEYS = ['A', 'B', 'C'];
const THINGS = OFFICE.floors.flatMap((floor) => floor.things);
const EXAM_LEVEL = 9;

function isText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * A scene is a list of [speaker, text] lines, non-empty unless allowEmpty; a speaker is null (narration) or a
 * Thing in the cast.
 */
function assertLines(lines, where, allowEmpty = false) {
  assert.ok(Array.isArray(lines) && (allowEmpty || lines.length > 0), `${where}: no lines`);
  for (const [who, text] of lines) {
    assert.ok(who === null || CAST[who] !== undefined, `${where}: unknown speaker ${who}`);
    assert.ok(isText(text), `${where}: empty line`);
  }
}

/** The choices a scene can be played with: null before the quest's choice is made, a key after it. */
function choicesAt(quest, number) {
  const decide = quest.steps.findIndex((step) => step.kind === 'decide') + 1;
  return number > decide ? KEYS : [null];
}

/** The wordings a quest's choices can be shown in: 'bonds' or 'options' for the one quest with two, else null. */
function variantsOf(questId) {
  return questId === 'bonds-or-options' ? ['bonds', 'options'] : [null];
}

test('every quest has a title, a notebook page and the words for each of its three answers', () => {
  assert.deepEqual(Object.keys(QUEST_TEXT).sort(), QUESTS.map((quest) => quest.id).sort());
  for (const quest of QUESTS) {
    const text = QUEST_TEXT[quest.id];
    assert.ok(isText(text.title), `${quest.id}: title`);
    for (const part of ['question', 'shows', 'how']) assert.ok(isText(text.page[part]), `${quest.id}: page.${part}`);
    for (const variant of variantsOf(quest.id)) {
      const labels = choiceLabels(quest.id, variant);
      for (const key of KEYS) assert.ok(isText(labels[key]), `${quest.id}: choice ${key} (${variant})`);
    }
    // An answer's own outcome may be empty only when a later step tells how it turned out.
    const decidesLast = quest.steps.at(-1).kind === 'decide';
    for (const key of KEYS) assertLines(text.outcomes[key], `${quest.id}: outcome ${key}`, !decidesLast);
    if (text.after !== undefined) assertLines(text.after, `${quest.id}: after`);
    const weaker = quest.choices.filter((choice) => choice.grade !== 'strong').map((choice) => choice.key);
    for (const key of weaker) assert.ok(isText(text.why[key]), `${quest.id}: why ${key}`);
  }
});

test('every talk, ask and search step has a scene, and every decide step has lines to lead into it', () => {
  for (const quest of QUESTS) {
    const text = QUEST_TEXT[quest.id];
    assert.ok(Array.isArray(text.append), `${quest.id}: append`);
    quest.steps.forEach((step, index) => {
      const number = index + 1;
      if (step.kind === 'decide') {
        // Without its own lead, the decide step replays the scene of the step before it with no choice made.
        const lead = text.lead ?? sceneLines(quest.id, number - 1, null);
        assertLines(lead, `${quest.id}: lead into step ${number}`);
        return;
      }
      for (const choice of choicesAt(quest, number)) {
        assertLines(sceneLines(quest.id, number, choice), `${quest.id}: step ${number} (${choice})`);
      }
    });
  }
});

test('every step after the first has a side objective line for each choice it can follow', () => {
  for (const quest of QUESTS) {
    for (let number = 2; number <= quest.steps.length; number += 1) {
      for (const choice of choicesAt(quest, number)) {
        const text = QUEST_TEXT[quest.id].side[number];
        assert.ok(text !== undefined, `${quest.id}: side ${number}`);
        const line = sideText(quest.id, number, choice);
        assert.ok(isText(line.replace('Side quest:', '')) && !line.includes('undefined'),
          `${quest.id}: side ${number} (${choice})`);
      }
    }
  }
});

test('every rumour has a line, and no line is left without a rumour', () => {
  assert.deepEqual(Object.keys(RUMOUR_LINES).sort(), RUMOURS.map((rumour) => rumour.id).sort());
  for (const rumour of RUMOURS) assert.ok(isText(RUMOUR_LINES[rumour.id]), rumour.id);
});

test('every person and stall in the building has a cast entry, and every stall its words', () => {
  const people = THINGS.filter((thing) => thing.kind === 'person' || thing.kind === 'shop');
  assert.ok(people.length > 0);
  for (const thing of people) {
    const entry = CAST[thing.id];
    assert.ok(entry !== undefined, `${thing.id}: no cast entry`);
    assert.ok(isText(entry.name) && isText(entry.title), `${thing.id}: name and title`);
    assert.ok(entry.look !== null && typeof entry.look === 'object', `${thing.id}: look`);
  }
  for (const thing of THINGS.filter((candidate) => candidate.stall !== null)) {
    const words = STALLS[thing.stall];
    assert.ok(words !== undefined, `${thing.stall}: no stall words`);
    for (const part of ['kind', 'before', 'after', 'cannotAfford', 'leave']) {
      assert.ok(isText(words[part]), `${thing.stall}: ${part}`);
    }
  }
});

test('the terms each level teaches are all glossary ids, listed for levels 1–8 and the exam', () => {
  const levels = Object.keys(LEVEL_TERMS).map(Number).sort((a, b) => a - b);
  assert.deepEqual(levels, [1, 2, 3, 4, 5, 6, 7, 8, EXAM_LEVEL]);
  for (const level of levels) {
    assert.ok(LEVEL_TERMS[level].length > 0, `level ${level}: no terms`);
    for (const id of LEVEL_TERMS[level]) {
      assert.ok(Object.hasOwn(GLOSSARY, id), `level ${level}: "${id}" is not a glossary id`);
    }
  }
});
