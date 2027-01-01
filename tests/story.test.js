import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AVATAR, PRESETS, PAY, newPlayer, createCharacter, setFlag, buy, search, payForLevel, examOffer, acceptOffer,
  careerStage, nextGoal, loadPlayer, savePlayer,
} from '../src/game/career.js';
import { OFFICE, floorAccess, levelOpen, elevatorFloors } from '../src/game/office.js';
import { loadProgress, recordResult, recordExam } from '../src/game/progress.js';
import { DRILL, createDrillRound, checkDrillAnswer, drillResult, payForDrill } from '../src/game/drill.js';
import {
  QUESTS, questState, questsAt, advanceQuest, chooseQuest, sideGoal, rumourFor, meetCoach,
} from '../src/game/quests.js';
import { createPriceCheckRound, checkAnswer, roundResult } from '../src/game/priceCheck.js';
import { examResult } from '../src/game/finalExam.js';
import { play, holdPolicy } from './finalExamPlay.js';

const SHOP = Object.keys(AVATAR).flatMap((slot) => AVATAR[slot]).filter((item) => item.price > 0);
const SPOTS = OFFICE.floors.flatMap((floor) => floor.spots);
const sum = (amounts) => amounts.reduce((total, amount) => total + amount, 0);

function deepFreeze(value) {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }
  return value;
}

function fakeStorage() {
  const data = {};
  return { data, getItem: (key) => data[key] ?? null, setItem: (key, value) => { data[key] = String(value); } };
}

/** Plays a quest to the end with one choice, finishing whichever step is next. */
function finishQuest(progress, player, quest, key) {
  let current = player;
  while (questState(progress, current, quest.id).status !== 'done') {
    const { step } = questState(progress, current, quest.id);
    const result = quest.steps[step - 1].kind === 'decide'
      ? chooseQuest(progress, current, quest.id, key)
      : advanceQuest(progress, current, quest.id, step);
    current = result.player;
  }
  return current;
}

/** A passing run of a drill tier: every question answered as shown, with no time left on the clock. */
function passDrill(player, tier) {
  const given = createDrillRound(tier, 5).map((question) => {
    const typed = question.input === 'choice' ? question.options.indexOf(question.answerText) : question.answerText;
    return { ...checkDrillAnswer(question, typed), msLeft: 0 };
  });
  const result = drillResult(tier, given);
  assert.equal(result.passed, true);
  return payForDrill(player, tier, result).player;
}

/** Everything the lobby, the hidden floors and the quests offer, done by a player who already has the badge. */
function doEverythingOptional(progress, player, choose) {
  let current = meetCoach(player);
  for (const spot of SPOTS) current = search(current, spot).player;
  for (const tier of [1, 2]) current = passDrill(current, tier);
  for (const quest of QUESTS) current = finishQuest(progress, current, quest, choose(quest));
  return current;
}

test('a fresh player reaches the offer without a quest, a drill or a search', () => {
  let progress = loadProgress(null);
  let player = newPlayer(123);
  assert.equal(nextGoal(progress, player).kind, 'create');
  player = createCharacter(player, PRESETS.woman);
  assert.equal(nextGoal(progress, player).kind, 'recruiter');
  player = setFlag(player, 'badge');

  for (let level = 1; level <= 8; level += 1) {
    assert.deepEqual(nextGoal(progress, player), { kind: 'level', level, floorId: level <= 4 ? 'bonds' : 'options' });
    assert.equal(levelOpen(progress, player, level), true, `level ${level} is open when it is the goal`);
    assert.equal(sideGoal(progress, player), null, 'no side objective is ever forced on the player');
    progress = recordResult(progress, level, { correct: 7, passed: true });
    ({ player } = payForLevel(player, level, { correct: 7, passed: true }));
  }
  assert.equal(careerStage(progress, player), 'finalist');
  assert.deepEqual(nextGoal(progress, player), { kind: 'exam', level: 9, floorId: 'executive' });
  assert.equal(levelOpen(progress, player, 9), true);
  assert.deepEqual(elevatorFloors(progress, player).map((floor) => [floor.label, floor.open]),
    [['4', true], ['3', true], ['2', true], ['1', true]], 'the four story floors, and no hidden ones');

  progress = recordExam(progress, 6000);
  assert.equal(examOffer({ score: 6000, stoppedOut: false }), true);
  ({ player } = acceptOffer(player));
  assert.equal(careerStage(progress, player), 'intern');
  assert.equal(nextGoal(progress, player).kind, 'done');

  // Nothing optional was touched on the way.
  assert.deepEqual(player.searched, []);
  assert.deepEqual(player.quests, {});
  assert.deepEqual(player.pages, []);
  assert.deepEqual(player.drill, { best: {}, passed: [], paid: {}, bestPays: {} });
  assert.deepEqual(player.owned, []);
  assert.equal(player.cash, 8 * PAY.firstPass + PAY.offer);
  assert.deepEqual([floorAccess(progress, player).basement, floorAccess(progress, player).roof], [false, false]);
});

test('no quest, drill, search or purchase changes progress, a level score, the exam score or the offer rule', () => {
  // Progress is deep-frozen: any write to it by the optional systems would throw here.
  const progress = deepFreeze({
    unlocked: [1, 2, 3, 4, 5, 6, 7, 8], best: { 1: 9, 2: 9, 3: 3, 4: 3, 5: 9, 6: 9, 7: 9, 8: 9, 9: 6100 }, examScores: [6100],
  });
  const snapshot = JSON.stringify(progress);
  const fresh = setFlag(createCharacter(newPlayer(9), PRESETS.man), 'badge');

  // Scores of a level round and of an exam day, before anything optional is done.
  const round = createPriceCheckRound(11);
  const levelScore = () => roundResult(createPriceCheckRound(11).map((question) => checkAnswer(question, question.choices?.[0] ?? null)));
  const examScore = () => examResult(play(3, holdPolicy).state, [null, null, null]);
  const before = { level: levelScore(), exam: examScore(), round };

  let player = doEverythingOptional(progress, fresh, () => 'C');
  player = passDrill(player, 3);
  for (const item of SHOP.filter((candidate) => candidate.price <= player.cash).slice(0, 5)) player = buy(player, item.id);
  for (const person of OFFICE.floors.flatMap((floor) => floor.things)) {
    rumourFor(progress, player, person.id);
    questsAt(progress, player, { thingId: person.id });
  }

  assert.equal(JSON.stringify(progress), snapshot, 'progress is untouched');
  assert.deepEqual(createPriceCheckRound(11), before.round, 'the same seeded round');
  assert.deepEqual(levelScore(), before.level, 'the same level score');
  assert.deepEqual(examScore(), before.exam, 'the same exam result');

  // The offer rule reads the exam result only, and careers advance the same way for both players.
  for (const result of [{ score: 5499, stoppedOut: false }, { score: 5500, stoppedOut: false }, { score: 9000, stoppedOut: true }]) {
    assert.equal(examOffer(result), result.score >= 5500 && !result.stoppedOut);
  }
  assert.equal(examOffer.length, 1, 'examOffer takes the exam result and nothing about the player');
  assert.equal(careerStage(progress, player), careerStage(progress, fresh));
  assert.deepEqual(nextGoal(progress, player), nextGoal(progress, fresh));
  assert.deepEqual(floorAccess(progress, player).executive, floorAccess(progress, fresh).executive);
  for (let level = 1; level <= 9; level += 1) assert.equal(levelOpen(progress, player, level), levelOpen(progress, fresh, level));
  // Desk pay is the same for both: optional cash does not change what a level pays.
  assert.deepEqual(payForLevel(player, 1, { correct: 8, passed: true }).pay, payForLevel(fresh, 1, { correct: 8, passed: true }).pay);
  assert.deepEqual(acceptOffer(player).pay, acceptOffer(fresh).pay);
});

test('guaranteed cash buys the whole shop: every lowest-paying choice, drill tiers 1 and 2, no new bests', () => {
  let progress = loadProgress(null);
  let player = setFlag(createCharacter(newPlayer(77), PRESETS.nonbinary), 'badge');
  for (let level = 1; level <= 8; level += 1) {
    progress = recordResult(progress, level, { correct: 5, passed: true });
    ({ player } = payForLevel(player, level, { correct: 5, passed: true }));
  }
  ({ player } = acceptOffer(player));
  const lowest = (quest) => [...quest.choices].sort((a, b) => quest.pay[a.grade] - quest.pay[b.grade])[0].key;
  player = doEverythingOptional(progress, player, lowest);

  const found = sum(SPOTS.map((spot) => spot.amount));
  const drill = DRILL.tiers[1].firstPass + DRILL.tiers[2].firstPass;
  const quests = sum(QUESTS.map((quest) => Math.min(...quest.choices.map((choice) => quest.pay[choice.grade]))));
  assert.equal(player.cash, 8 * PAY.firstPass + PAY.offer + found + drill + quests);
  assert.equal(player.cash, 480 + 250 + 470 + 50 + 30, 'the numbers reported for $1,280 guaranteed');

  for (const item of SHOP) player = buy(player, item.id);
  assert.equal(player.owned.length, SHOP.length);
  assert.equal(player.cash, 1280 - 1240, 'everything bought with $40 to spare');
  assert.deepEqual(player.pages, ['mental-math', ...QUESTS.map((quest) => quest.id)], 'and the whole notebook');
  assert.deepEqual(elevatorFloors(progress, player).map((floor) => floor.label), ['R', '4', '3', '2', '1', 'B']);

  // The finished save round-trips.
  const storage = fakeStorage();
  savePlayer(storage, player);
  const loaded = loadPlayer(storage);
  assert.deepEqual({ ...loaded, flags: [...loaded.flags].sort() }, { ...player, flags: [...player.flags].sort() });
});

test('the most a player can earn without level new bests: strong answers, three drill tiers, every new best', () => {
  let progress = loadProgress(null);
  let player = setFlag(createCharacter(newPlayer(1), PRESETS.woman), 'badge');
  for (let level = 1; level <= 8; level += 1) {
    progress = recordResult(progress, level, { correct: 5, passed: true });
    ({ player } = payForLevel(player, level, { correct: 5, passed: true }));
  }
  ({ player } = acceptOffer(player));
  player = doEverythingOptional(progress, player, () => 'A');
  for (const tier of [1, 2, 3]) {
    for (let score = 6000; score <= 9000; score += 100) ({ player } = payForDrill(player, tier, { score, passed: true }));
  }
  // 480 levels + 250 offer + 470 found + 145 drill (spec A.6) + 240 quests.
  assert.equal(player.cash, 480 + 250 + 470 + 145 + 240);
});
