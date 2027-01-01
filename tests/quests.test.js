import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  QUESTS, RUMOURS, MATH_PAGE, questState, questsAt, advanceQuest, choiceOrder, chooseQuest, questVariant, sideGoal,
  rumourFor, meetCoach,
} from '../src/game/quests.js';
import { OFFICE, getFloor, elevatorFloors, floorAccess, searchTarget } from '../src/game/office.js';
import { newPlayer, createCharacter, setFlag, search, loadPlayer, savePlayer, PRESETS } from '../src/game/career.js';

const KEYS = ['A', 'B', 'C'];
const START = { unlocked: [1], best: {}, examScores: [] };
/** Every level passed: floors 2–4 open to a player with the badge. */
const ALL_PASSED = {
  unlocked: [1, 2, 3, 4, 5, 6, 7, 8], best: { 1: 9, 2: 9, 3: 3, 4: 3, 5: 9, 6: 9, 7: 9, 8: 9 }, examScores: [],
};

function passedUpTo(level) {
  const unlocked = [1, 2, 3, 4, 5, 6, 7, 8].filter((candidate) => candidate <= Math.min(level + 1, 8));
  return { unlocked, best: level >= 8 ? { 8: 1 } : {}, examScores: [] };
}

function candidate(seed = 0) {
  return setFlag(createCharacter(newPlayer(seed), PRESETS.woman), 'badge');
}

function questOf(id) {
  return QUESTS.find((quest) => quest.id === id);
}

function targetOf(step) {
  return step.thingId !== null ? { thingId: step.thingId } : { spotId: step.spotId };
}

/**
 * Plays the next step of a quest the way the UI does: ask what is at the step's person or spot, then finish it.
 * Returns what advanceQuest or chooseQuest returned, plus the step played.
 */
function playNext(progress, player, questId, key) {
  const { step } = questState(progress, player, questId);
  const data = questOf(questId).steps[step - 1];
  const offered = questsAt(progress, player, targetOf(data));
  assert.deepEqual(offered.filter((item) => item.questId === questId && item.step === step),
    [{ questId, step, kind: data.kind }], `${questId} step ${step} is offered at its target`);
  const result = data.kind === 'decide'
    ? chooseQuest(progress, player, questId, key)
    : advanceQuest(progress, player, questId, step);
  return { ...result, step, kind: data.kind };
}

/** Plays a whole quest with the given choice; returns the final player and the total paid. */
function playQuest(progress, player, questId, key) {
  let current = player;
  let paid = 0;
  const played = [];
  while (questState(progress, current, questId).status !== 'done') {
    const result = playNext(progress, current, questId, key);
    current = result.player;
    paid += result.pay;
    played.push(result.step);
  }
  return { player: current, paid, played };
}

test('QUESTS: the six quests of spec B.9, in order, each with one strong choice and pay 40 / 15 / 0', () => {
  // id, opening condition, grades of A, B, C, floors of the steps in order.
  const table = [
    ['page-on-the-printer', { kind: 'floor', floorId: 'bonds' }, ['strong', 'weak', 'breach'], ['bonds', 'bonds', 'basement']],
    ['read-it-back', { kind: 'level', level: 1 }, ['strong', 'weak', 'breach'], ['lobby', 'bonds', 'bonds']],
    ['the-tip', { kind: 'floor', floorId: 'executive' }, ['strong', 'breach', 'weak'], ['lobby', 'lobby', 'executive']],
    ['missing-before-the-number', { kind: 'floor', floorId: 'options' }, ['strong', 'breach', 'weak'], ['options', 'options', 'roof', 'roof']],
    ['at-mid-or-nothing', { kind: 'level', level: 6 }, ['strong', 'weak', 'weak'], ['options', 'options']],
    ['bonds-or-options', { kind: 'floor', floorId: 'executive' }, ['strong', 'weak', 'weak'], ['executive', 'bonds', 'options', 'executive']],
  ];
  assert.deepEqual(QUESTS.map((quest) => quest.id), table.map(([id]) => id));
  for (const [id, opens, grades, floors] of table) {
    const quest = questOf(id);
    assert.deepEqual(quest.opens, opens, id);
    assert.deepEqual(quest.choices, KEYS.map((key, index) => ({ key, grade: grades[index] })), id);
    assert.equal(quest.choices.filter((choice) => choice.grade === 'strong').length, 1, `${id}: one strong choice`);
    assert.deepEqual(quest.pay, { strong: 40, weak: 15, breach: 0 }, id);
    assert.deepEqual(quest.steps.map((step) => step.floorId), floors, id);
    assert.equal(quest.steps.filter((step) => step.kind === 'decide').length, 1, `${id}: one final choice`);
  }
});

test('QUESTS: every step points at a real person or spot on its floor, and needs only earlier steps', () => {
  for (const quest of QUESTS) {
    quest.steps.forEach((step, index) => {
      assert.deepEqual(Object.keys(step).sort(), ['floorId', 'grants', 'kind', 'needs', 'spotId', 'thingId']);
      assert.ok(['talk', 'ask', 'search', 'decide'].includes(step.kind));
      assert.equal((step.thingId === null) !== (step.spotId === null), true, 'exactly one target');
      const floor = getFloor(step.floorId);
      if (step.thingId !== null) {
        const thing = floor.things.find((candidateThing) => candidateThing.id === step.thingId);
        assert.equal(thing?.kind, 'person', `${quest.id} step ${index + 1}: ${step.thingId} is a person on ${step.floorId}`);
      } else {
        assert.ok(floor.spots.some((spot) => spot.id === step.spotId), `${quest.id}: ${step.spotId} is on ${step.floorId}`);
      }
      if (step.kind === 'search') assert.notEqual(step.spotId, null);
      if (step.kind === 'talk' || step.kind === 'ask') assert.notEqual(step.thingId, null);
      for (const needed of step.needs) assert.ok(needed >= 1 && needed <= index, `${quest.id}: needs an earlier step`);
      if (index > 0) assert.ok(step.needs.length > 0, 'only the first step needs nothing');
    });
    assert.deepEqual(quest.steps[0].needs, []);
    // Quests start from a colleague or an object, never a mentor (spec B.1).
    const first = quest.steps[0];
    if (first.thingId !== null) {
      const starter = getFloor(first.floorId).things.find((thing) => thing.id === first.thingId);
      assert.equal(starter.role, 'colleague', `${quest.id} starts from a colleague`);
    }
  }
  // The only steps at a mentor are quest 6's two questions, and they are 'ask' steps.
  const mentorSteps = QUESTS.flatMap((quest) => quest.steps.filter((step) => (step.thingId ?? '').startsWith('mentor-')));
  assert.deepEqual(mentorSteps.map((step) => [step.thingId, step.kind]), [['mentor-4', 'ask'], ['mentor-8', 'ask']]);
  // The flags steps grant: the basement with quest 1's choice, the roof in two steps of quest 4.
  const grants = QUESTS.flatMap((quest) => quest.steps.map((step, index) => [quest.id, index + 1, step.grants]))
    .filter(([, , flag]) => flag !== null);
  assert.deepEqual(grants, [
    ['page-on-the-printer', 2, 'basement-open'],
    ['missing-before-the-number', 1, 'roof-told'],
    ['missing-before-the-number', 2, 'roof-open'],
  ]);
});

test('opening conditions: each quest is locked until its condition holds, then open at its first step', () => {
  const noBadge = createCharacter(newPlayer(), PRESETS.man);
  const badge = candidate();
  const statusOf = (progress, player, id) => questState(progress, player, id).status;
  for (const quest of QUESTS) {
    assert.deepEqual(questState(START, noBadge, quest.id), { status: 'locked', step: null, choice: null }, quest.id);
    assert.equal(statusOf(ALL_PASSED, noBadge, quest.id), 'locked', `${quest.id}: nothing opens without the badge`);
    assert.deepEqual(questState(ALL_PASSED, badge, quest.id), { status: 'open', step: 1, choice: null }, quest.id);
  }
  // Quest 1: the badge.
  assert.equal(statusOf(START, badge, 'page-on-the-printer'), 'open');
  // Quest 2: Level 1 passed.
  assert.equal(statusOf(START, badge, 'read-it-back'), 'locked');
  assert.equal(statusOf(passedUpTo(1), badge, 'read-it-back'), 'open');
  // Quest 4: floor 3 open (Level 4 passed).
  assert.equal(statusOf(passedUpTo(3), badge, 'missing-before-the-number'), 'locked');
  assert.equal(statusOf(passedUpTo(4), badge, 'missing-before-the-number'), 'open');
  // Quest 5: Level 6 passed.
  assert.equal(statusOf(passedUpTo(5), badge, 'at-mid-or-nothing'), 'locked');
  assert.equal(statusOf(passedUpTo(6), badge, 'at-mid-or-nothing'), 'open');
  // Quests 3 and 6: floor 4 open (Level 8 passed).
  for (const id of ['the-tip', 'bonds-or-options']) {
    assert.equal(statusOf(passedUpTo(7), badge, id), 'locked', id);
    assert.equal(statusOf(passedUpTo(8), badge, id), 'open', id);
  }
  assert.throws(() => questState(START, badge, 'made-up'), RangeError);
});

test('a locked quest offers nothing and cannot be advanced or chosen', () => {
  const badge = candidate();
  for (const quest of QUESTS.filter((candidateQuest) => candidateQuest.id !== 'page-on-the-printer')) {
    for (const step of quest.steps) assert.deepEqual(questsAt(START, badge, targetOf(step)).filter((item) => item.questId === quest.id), []);
    assert.throws(() => advanceQuest(START, badge, quest.id, 1), RangeError, quest.id);
    for (const key of KEYS) assert.throws(() => chooseQuest(START, badge, quest.id, key), RangeError, quest.id);
  }
  // Someone with no quest business offers nothing.
  for (const target of [{ thingId: 'recruiter' }, { thingId: 'head' }, { spotId: 'cash-lobby-1' }, { thingId: 'nobody' }, {}]) {
    assert.deepEqual(questsAt(ALL_PASSED, badge, target), []);
  }
});

test('each quest: steps in order, any of the three choices finishes it, pays by grade and grants the page', () => {
  for (const quest of QUESTS) {
    for (const { key, grade } of quest.choices) {
      const start = candidate();
      const before = JSON.stringify(start);
      const { player, paid, played } = playQuest(ALL_PASSED, start, quest.id, key);
      assert.equal(JSON.stringify(start), before, 'input not mutated');
      assert.deepEqual(questState(ALL_PASSED, player, quest.id), { status: 'done', step: null, choice: key });
      assert.equal(paid, { strong: 40, weak: 15, breach: 0 }[grade], `${quest.id} ${key} (${grade})`);
      assert.equal(player.cash, paid);
      assert.deepEqual(player.pages, [quest.id], `${quest.id} ${key}: the page is granted whatever is chosen`);
      assert.deepEqual(player.quests[quest.id], { steps: quest.steps.map((_, index) => index + 1), choice: key });
      assert.equal(played.length, quest.steps.length);
      assert.equal(sideGoal(ALL_PASSED, player), null, 'nothing left to do');
      // A finished quest offers nothing anywhere.
      for (const step of quest.steps) {
        assert.deepEqual(questsAt(ALL_PASSED, player, targetOf(step)).filter((item) => item.questId === quest.id), []);
      }
    }
  }
});

test('a step cannot be skipped, repeated or played out of order; a decide step only through chooseQuest', () => {
  for (const quest of QUESTS) {
    let player = candidate();
    const decide = quest.steps.findIndex((step) => step.kind === 'decide') + 1;
    while (questState(ALL_PASSED, player, quest.id).status !== 'done') {
      const { step } = questState(ALL_PASSED, player, quest.id);
      const offered = quest.steps.map((_, index) => index + 1)
        .filter((number) => questsAt(ALL_PASSED, player, targetOf(quest.steps[number - 1])).some((item) => item.questId === quest.id && item.step === number));
      for (let number = 0; number <= quest.steps.length + 1; number += 1) {
        const playable = offered.includes(number) && number !== decide;
        if (!playable) assert.throws(() => advanceQuest(ALL_PASSED, player, quest.id, number), RangeError, `${quest.id} ${number}`);
      }
      if (!offered.includes(decide)) {
        for (const key of KEYS) assert.throws(() => chooseQuest(ALL_PASSED, player, quest.id, key), RangeError);
      } else {
        for (const key of ['D', 'a', '', null, 0, undefined]) assert.throws(() => chooseQuest(ALL_PASSED, player, quest.id, key), RangeError);
      }
      ({ player } = playNext(ALL_PASSED, player, quest.id, 'A'));
      assert.ok(player.quests[quest.id].steps.includes(step));
    }
  }
  assert.throws(() => advanceQuest(ALL_PASSED, candidate(), 'made-up', 1), RangeError);
  assert.throws(() => chooseQuest(ALL_PASSED, candidate(), 'made-up', 'A'), RangeError);
});

/** Every state reachable by trying every call in every order; `visit` sees each one. */
function explore(questId, visit) {
  const quest = questOf(questId);
  const seen = new Set();
  const queue = [{ player: candidate(), paid: 0 }];
  while (queue.length > 0) {
    const state = queue.pop();
    const signature = JSON.stringify([state.player.quests, state.player.cash, state.paid]);
    if (seen.has(signature)) continue;
    seen.add(signature);
    visit(state);
    const calls = [
      ...quest.steps.map((_, index) => () => advanceQuest(ALL_PASSED, state.player, questId, index + 1)),
      ...KEYS.map((key) => () => chooseQuest(ALL_PASSED, state.player, questId, key)),
    ];
    for (const call of calls) {
      let result;
      try {
        result = call();
      } catch (error) {
        assert.ok(error instanceof RangeError, `only RangeError is thrown: ${error}`);
        continue;
      }
      queue.push({ player: result.player, paid: state.paid + result.pay });
    }
  }
  return seen.size;
}

test('quests cannot pay twice: in every order of calls a quest pays once, exactly when it is finished', () => {
  for (const quest of QUESTS) {
    let finished = 0;
    const states = explore(quest.id, ({ player, paid }) => {
      const { status, choice } = questState(ALL_PASSED, player, quest.id);
      assert.equal(player.cash, paid, 'cash only ever moves by the pay returned');
      if (status === 'done') {
        finished += 1;
        const { grade } = quest.choices.find((item) => item.key === choice);
        assert.equal(paid, quest.pay[grade], `${quest.id} ${choice}: paid once`);
      } else {
        assert.equal(paid, 0, `${quest.id}: nothing is paid before the last step`);
      }
      assert.ok(paid <= 40);
      assert.deepEqual(player.pages, choice === null ? [] : [quest.id], 'one page, from the choice on');
    });
    assert.equal(finished, 3, `${quest.id}: three ways to finish, one per choice`);
    assert.ok(states > quest.steps.length);
  }
  // All six quests with the strong answer pay $240 in all; with the lowest-paying answers $30.
  const total = (pick) => {
    let player = candidate();
    for (const quest of QUESTS) ({ player } = playQuest(ALL_PASSED, player, quest.id, pick(quest)));
    return player.cash;
  };
  assert.equal(total(() => 'A'), 240);
  assert.equal(total((quest) => [...quest.choices].sort((a, b) => quest.pay[a.grade] - quest.pay[b.grade])[0].key), 30);
});

test('quest 1: search the printer, decide there, then the cash comes from Walt in the basement', () => {
  const id = 'page-on-the-printer';
  const printer = getFloor('bonds').spots.find((spot) => spot.id === 'printer');
  for (const [key, cash] of [['A', 40], ['B', 15], ['C', 0]]) {
    let player = candidate();
    // The printer is found by searching it: standing at (17,10) facing right.
    assert.equal(searchTarget(getFloor('bonds'), { x: 17, y: 10 }, 'right').spot, printer);
    assert.deepEqual(questsAt(START, player, { spotId: 'printer' }), [{ questId: id, step: 1, kind: 'search' }]);
    assert.equal(search(player, printer).amount, 0, 'the printer itself holds no cash');

    ({ player } = advanceQuest(START, player, id, 1));
    assert.deepEqual(questState(START, player, id), { status: 'active', step: 2, choice: null });
    // The choice is made at the printer, and is still there if the scene was left before choosing.
    assert.deepEqual(questsAt(START, player, { spotId: 'printer' }), [{ questId: id, step: 2, kind: 'decide' }]);
    assert.equal(floorAccess(START, player).basement, false);
    assert.ok(!elevatorFloors(START, player).some((floor) => floor.floorId === 'basement'), 'no B button before the choice');
    assert.deepEqual(questsAt(START, player, { thingId: 'mailroom' }), [], 'Walt has nothing for you yet');

    const chosen = chooseQuest(START, player, id, key);
    assert.deepEqual([chosen.pay, chosen.done], [0, false], 'the cash comes with the last step');
    assert.equal(chosen.grade, { A: 'strong', B: 'weak', C: 'breach' }[key]);
    ({ player } = chosen);
    // The basement opens for all three choices, and the quest is now at step 3.
    assert.equal(floorAccess(START, player).basement, true, `choice ${key} opens the basement`);
    assert.deepEqual(elevatorFloors(START, player).map((floor) => floor.label), ['4', '3', '2', '1', 'B']);
    assert.deepEqual(questState(START, player, id), { status: 'active', step: 3, choice: key });
    assert.deepEqual(player.pages, [id]);
    assert.deepEqual(sideGoal(START, player), {
      questId: id, step: 3, kind: 'talk', thingId: 'mailroom', spotId: null, floorId: 'basement',
    });
    assert.deepEqual(questsAt(START, player, { spotId: 'printer' }), []);

    const last = advanceQuest(START, player, id, 3);
    assert.deepEqual([last.pay, last.done, last.player.cash], [cash, true, cash], `choice ${key}`);
  }
});

test('quest 4: the roof opens only after Pilar has spoken and then the bookshelf is searched, in that order', () => {
  const id = 'missing-before-the-number';
  const progress = passedUpTo(4);
  let player = candidate();
  const shelf = getFloor('options').spots.find((spot) => spot.id === 'roof-door');

  // Before Pilar's line the bookshelf can be searched (the UI shows "one section sits a little proud") but the
  // quest offers nothing there and the roof stays shut.
  assert.equal(searchTarget(getFloor('options'), { x: 18, y: 2 }, 'up').spot, shelf);
  assert.deepEqual(questsAt(progress, player, { spotId: 'roof-door' }), []);
  assert.throws(() => advanceQuest(progress, player, id, 2), RangeError);
  assert.equal(search(player, shelf).amount, 0);
  assert.deepEqual([floorAccess(progress, player).roof, player.flags.includes('roof-told')], [false, false]);

  assert.deepEqual(questsAt(progress, player, { thingId: 'colleague-options-1' }), [{ questId: id, step: 1, kind: 'talk' }]);
  ({ player } = advanceQuest(progress, player, id, 1));
  assert.ok(player.flags.includes('roof-told'));
  assert.equal(floorAccess(progress, player).roof, false, 'being told is not enough');
  assert.ok(!elevatorFloors(progress, player).some((floor) => floor.floorId === 'roof'));
  assert.deepEqual(sideGoal(progress, player), {
    questId: id, step: 2, kind: 'search', thingId: null, spotId: 'roof-door', floorId: 'options',
  });

  assert.deepEqual(questsAt(progress, player, { spotId: 'roof-door' }), [{ questId: id, step: 2, kind: 'search' }]);
  ({ player } = advanceQuest(progress, player, id, 2));
  assert.equal(floorAccess(progress, player).roof, true);
  assert.equal(elevatorFloors(progress, player)[0].label, 'R', 'the roof is the top button');
  assert.deepEqual(questsAt(progress, player, { spotId: 'roof-door' }), []);

  // Mateo on the roof, then the choice there.
  assert.deepEqual(questsAt(progress, player, { thingId: 'analyst-roof' }), [{ questId: id, step: 3, kind: 'talk' }]);
  ({ player } = advanceQuest(progress, player, id, 3));
  assert.deepEqual(questsAt(progress, player, { thingId: 'analyst-roof' }), [{ questId: id, step: 4, kind: 'decide' }]);
  const chosen = chooseQuest(progress, player, id, 'C');
  assert.deepEqual([chosen.pay, chosen.grade, chosen.done], [15, 'weak', true]);
  assert.equal(floorAccess(progress, chosen.player).roof, true, 'the roof stays open');
});

test('quests 2, 3 and 5: the talks and the choice happen at the right people', () => {
  // Quest 2: Bea in the lobby, then Leo on floor 2, and the choice straight after in the same scene.
  let player = candidate();
  const one = passedUpTo(1);
  assert.deepEqual(questsAt(one, player, { thingId: 'colleague-lobby-1' }), [{ questId: 'read-it-back', step: 1, kind: 'talk' }]);
  assert.deepEqual(questsAt(one, player, { thingId: 'colleague-bonds-3' }), [], 'Leo has nothing until Bea has spoken');
  ({ player } = advanceQuest(one, player, 'read-it-back', 1));
  assert.deepEqual(questsAt(one, player, { thingId: 'colleague-lobby-1' }), []);
  assert.deepEqual(questsAt(one, player, { thingId: 'colleague-bonds-3' }), [{ questId: 'read-it-back', step: 2, kind: 'talk' }]);
  ({ player } = advanceQuest(one, player, 'read-it-back', 2));
  assert.deepEqual(questsAt(one, player, { thingId: 'colleague-bonds-3' }), [{ questId: 'read-it-back', step: 3, kind: 'decide' }]);
  assert.deepEqual(chooseQuest(one, player, 'read-it-back', 'C').pay, 0, 'changing the entry yourself is a breach');
  assert.deepEqual(chooseQuest(one, player, 'read-it-back', 'A').done, true);

  // Quest 3: Hugo's tip and the choice in the lobby, then Ines in the boardroom whatever was chosen.
  for (const [key, cash] of [['A', 40], ['B', 0], ['C', 15]]) {
    player = candidate();
    ({ player } = advanceQuest(ALL_PASSED, player, 'the-tip', 1));
    assert.deepEqual(questsAt(ALL_PASSED, player, { thingId: 'colleague-lobby-2' }), [{ questId: 'the-tip', step: 2, kind: 'decide' }]);
    assert.deepEqual(questsAt(ALL_PASSED, player, { thingId: 'compliance' }), []);
    const chosen = chooseQuest(ALL_PASSED, player, 'the-tip', key);
    assert.deepEqual([chosen.pay, chosen.done], [0, false]);
    assert.deepEqual(sideGoal(ALL_PASSED, chosen.player), {
      questId: 'the-tip', step: 3, kind: 'talk', thingId: 'compliance', spotId: null, floorId: 'executive',
    });
    const last = advanceQuest(ALL_PASSED, chosen.player, 'the-tip', 3);
    assert.deepEqual([last.pay, last.done], [cash, true], `choice ${key}`);
  }

  // Quest 5: Dmitri's scene, then the choice; both weak answers pay 15.
  player = candidate();
  ({ player } = advanceQuest(ALL_PASSED, player, 'at-mid-or-nothing', 1));
  assert.deepEqual(questsAt(ALL_PASSED, player, { thingId: 'colleague-options-2' }), [{ questId: 'at-mid-or-nothing', step: 2, kind: 'decide' }]);
  assert.deepEqual(KEYS.map((key) => chooseQuest(ALL_PASSED, player, 'at-mid-or-nothing', key).pay), [40, 15, 15]);
});

test('quest 6: Emil, then Tomasz and Kwame in either order, then back to Emil for the choice', () => {
  const id = 'bonds-or-options';
  const emil = { thingId: 'colleague-executive-1' };
  for (const order of [[2, 3], [3, 2]]) {
    let player = candidate();
    assert.deepEqual(questsAt(ALL_PASSED, player, { thingId: 'mentor-4' }), [], 'no extra question before Emil asks');
    ({ player } = advanceQuest(ALL_PASSED, player, id, 1));
    // Both mentors now have the extra question; Emil has nothing until both are asked.
    assert.deepEqual(questsAt(ALL_PASSED, player, { thingId: 'mentor-4' }), [{ questId: id, step: 2, kind: 'ask' }]);
    assert.deepEqual(questsAt(ALL_PASSED, player, { thingId: 'mentor-8' }), [{ questId: id, step: 3, kind: 'ask' }]);
    assert.deepEqual(questsAt(ALL_PASSED, player, emil), []);
    assert.throws(() => chooseQuest(ALL_PASSED, player, id, 'A'), RangeError);

    ({ player } = advanceQuest(ALL_PASSED, player, id, order[0]));
    const asked = order[0] === 2 ? 'mentor-4' : 'mentor-8';
    const other = order[0] === 2 ? 'mentor-8' : 'mentor-4';
    assert.deepEqual(questsAt(ALL_PASSED, player, { thingId: asked }), [], 'asked once');
    assert.deepEqual(questsAt(ALL_PASSED, player, { thingId: other }), [{ questId: id, step: order[1], kind: 'ask' }]);
    assert.deepEqual(questsAt(ALL_PASSED, player, emil), [], 'one desk is not enough');
    assert.throws(() => chooseQuest(ALL_PASSED, player, id, 'A'), RangeError);
    assert.equal(sideGoal(ALL_PASSED, player).thingId, other, 'the side objective points at the desk still to ask');
    // Half-way through, the save round-trips.
    const storage = { data: {}, getItem(key) { return this.data[key] ?? null; }, setItem(key, value) { this.data[key] = value; } };
    savePlayer(storage, player);
    assert.deepEqual(loadPlayer(storage), player);

    ({ player } = advanceQuest(ALL_PASSED, player, id, order[1]));
    assert.deepEqual(questsAt(ALL_PASSED, player, emil), [{ questId: id, step: 4, kind: 'decide' }]);
    assert.deepEqual(KEYS.map((key) => chooseQuest(ALL_PASSED, player, id, key).pay), [40, 15, 15]);
    assert.equal(chooseQuest(ALL_PASSED, player, id, 'B').done, true);
  }
});

test('questVariant: bonds if the best scores on levels 1-4 add up to at least those on levels 5-8', () => {
  const variant = (best) => questVariant({ best }, 'bonds-or-options');
  assert.equal(variant({}), 'bonds', 'a tie (0 and 0) is bonds');
  assert.equal(variant({ 1: 9, 2: 8, 3: 3, 4: 3, 5: 9, 6: 9, 7: 3, 8: 2 }), 'bonds', '23 and 23');
  assert.equal(variant({ 1: 9, 2: 8, 3: 3, 4: 3, 5: 9, 6: 9, 7: 3, 8: 3 }), 'options', '23 and 24');
  assert.equal(variant({ 1: 10, 5: 9 }), 'bonds');
  assert.equal(variant({ 5: 1 }), 'options');
  assert.equal(variant({ 1: 5, 9: 9000 }), 'bonds', 'the exam score does not count');
  for (const quest of QUESTS.filter((candidateQuest) => candidateQuest.id !== 'bonds-or-options')) {
    assert.equal(questVariant(ALL_PASSED, quest.id), null, `${quest.id} has one wording`);
  }
  assert.throws(() => questVariant(ALL_PASSED, 'made-up'), RangeError);
});

test('choiceOrder: a fixed order per save and quest, and the strong answer is not always first', () => {
  const firsts = new Set();
  const orders = new Set();
  for (let seed = 0; seed < 200; seed += 1) {
    const player = newPlayer(seed);
    for (const quest of QUESTS) {
      const order = choiceOrder(player, quest.id);
      assert.deepEqual([...order].sort(), KEYS, 'all three choices, once each');
      assert.deepEqual(choiceOrder(player, quest.id), order, 'the same every time');
      assert.deepEqual(choiceOrder({ shuffle: seed }, quest.id), order, 'it depends only on the save\'s seed');
      firsts.add(order[0]);
      orders.add(order.join(''));
    }
  }
  assert.deepEqual([...firsts].sort(), KEYS);
  assert.equal(orders.size, 6, 'every order turns up');
  // Within one save the quests do not all share an order.
  const oneSave = new Set(QUESTS.map((quest) => choiceOrder(newPlayer(7), quest.id).join('')));
  assert.ok(oneSave.size > 1);
  assert.deepEqual(choiceOrder(newPlayer(0xffffffff), 'the-tip').length, 3, 'the largest seed works');
  assert.throws(() => choiceOrder(newPlayer(1), 'made-up'), RangeError);
});

test('sideGoal: the next step of the most recently started unfinished quest', () => {
  let player = candidate();
  assert.equal(sideGoal(ALL_PASSED, player), null, 'open quests are hidden until started');
  ({ player } = advanceQuest(ALL_PASSED, player, 'read-it-back', 1));
  assert.deepEqual(sideGoal(ALL_PASSED, player), {
    questId: 'read-it-back', step: 2, kind: 'talk', thingId: 'colleague-bonds-3', spotId: null, floorId: 'bonds',
  });
  ({ player } = advanceQuest(ALL_PASSED, player, 'bonds-or-options', 1));
  assert.equal(sideGoal(ALL_PASSED, player).questId, 'bonds-or-options', 'the newer quest');
  assert.deepEqual([sideGoal(ALL_PASSED, player).step, sideGoal(ALL_PASSED, player).kind], [2, 'ask']);
  // Progress in the older quest does not change which one was started last.
  ({ player } = advanceQuest(ALL_PASSED, player, 'read-it-back', 2));
  assert.equal(sideGoal(ALL_PASSED, player).questId, 'bonds-or-options');
  // Finishing the newer one falls back to the older.
  ({ player } = playQuest(ALL_PASSED, player, 'bonds-or-options', 'A'));
  assert.deepEqual([sideGoal(ALL_PASSED, player).questId, sideGoal(ALL_PASSED, player).kind], ['read-it-back', 'decide']);
  ({ player } = playQuest(ALL_PASSED, player, 'read-it-back', 'B'));
  assert.equal(sideGoal(ALL_PASSED, player), null);
});

test('RUMOURS: the spec C table, every speaker a real person and every cash rumour a matching cash spot', () => {
  const people = OFFICE.floors.flatMap((floor) => floor.things.filter((thing) => thing.kind === 'person')
    .map((thing) => ({ ...thing, floorId: floor.id })));
  const spots = OFFICE.floors.flatMap((floor) => floor.spots.map((spot) => ({ ...spot, floorId: floor.id })));
  // Speaker (by the cast: Hugo, Bea, Otis, Joon, Leo, Farah, Tess, Dmitri, Mateo, Walt, Vikram, Emil), then what
  // the line points at: [floor, room, furniture] for cash, or the quest it starts.
  const table = [
    ['hugo-reception-plant', 'colleague-lobby-2', ['lobby', 'reception', 'plant']],
    ['bea-tailor-shelves', 'colleague-lobby-1', ['lobby', 'tailor', 'bookshelf']],
    ['otis-window-sofa', 'security', ['lobby', 'seating-right', 'sofa']],
    ['joon-kitchen-cupboard', 'colleague-bonds-1', ['bonds', 'kitchen', 'kitchen counter']],
    ['leo-meeting-table', 'colleague-bonds-3', ['bonds', 'meeting-room', 'table']],
    ['farah-printer', 'colleague-bonds-2', 'page-on-the-printer'],
    ['farah-printer-cabinet', 'colleague-bonds-2', ['bonds', 'printer-corner', 'filing cabinet']],
    ['bea-basement', 'colleague-lobby-1', 'page-on-the-printer'],
    ['tess-pilar', 'colleague-options-3', 'missing-before-the-number'],
    ['tess-quiet-sofa', 'colleague-options-3', ['options', 'quiet-room', 'sofa']],
    ['dmitri-left-shelves', 'colleague-options-2', ['options', 'shelves-left', 'bookshelf']],
    ['mateo-planters', 'analyst-roof', ['roof', 'terrace', 'planter']],
    ['walt-archive-cabinet', 'mailroom', ['basement', 'archive', 'filing cabinet']],
    ['vikram-boardroom-table', 'colleague-executive-2', ['executive', 'boardroom', 'table']],
    ['emil-office-sofa', 'colleague-executive-1', ['executive', 'corner-office', 'sofa']],
  ];
  assert.deepEqual(RUMOURS.map((rumour) => [rumour.id, rumour.speaker]), table.map(([id, speaker]) => [id, speaker]));
  for (const [id, , points] of table) {
    const rumour = RUMOURS.find((candidateRumour) => candidateRumour.id === id);
    assert.ok(people.some((person) => person.id === rumour.speaker), `${id}: ${rumour.speaker} is a person`);
    if (typeof points === 'string') {
      assert.deepEqual(rumour.target, { kind: 'quest', questId: points }, id);
    } else {
      assert.equal(rumour.target.kind, 'cash', id);
      const spot = spots.find((candidateSpot) => candidateSpot.id === rumour.target.spotId);
      assert.ok(spot && spot.amount > 0, `${id}: points at a spot that holds cash`);
      assert.deepEqual([spot.floorId, spot.room, spot.furniture], points, id);
    }
  }
  // Not every cash spot has a rumour: the unhinted ones reward searching everything.
  const hinted = RUMOURS.filter((rumour) => rumour.target.kind === 'cash').map((rumour) => rumour.target.spotId);
  assert.equal(new Set(hinted).size, hinted.length);
  assert.ok(spots.filter((spot) => spot.amount > 0).length > hinted.length);
});

test('rumourFor: said once its condition holds, until the cash is found or the quest is started', () => {
  const noBadge = createCharacter(newPlayer(), PRESETS.nonbinary);
  let player = candidate();
  const spotOf = (id) => OFFICE.floors.flatMap((floor) => floor.spots).find((spot) => spot.id === id);
  const find = (current, id) => search(current, spotOf(id)).player;

  // Lobby rumours need the badge.
  for (const speaker of ['colleague-lobby-2', 'colleague-lobby-1', 'security']) assert.equal(rumourFor(START, noBadge, speaker), null);
  assert.equal(rumourFor(START, player, 'colleague-lobby-2'), 'hugo-reception-plant');
  assert.equal(rumourFor(START, player, 'security'), 'otis-window-sofa');
  assert.equal(rumourFor(START, find(player, 'cash-lobby-1'), 'colleague-lobby-2'), null, 'the cash has been found');
  assert.equal(rumourFor(START, find(player, 'cash-lobby-4'), 'security'), null);

  // Bea has two: the shelves first (table order); the basement one only after Level 2 and until quest 1 starts.
  assert.equal(rumourFor(passedUpTo(2), player, 'colleague-lobby-1'), 'bea-tailor-shelves');
  const shelvesFound = find(player, 'cash-lobby-2');
  assert.equal(rumourFor(passedUpTo(1), shelvesFound, 'colleague-lobby-1'), null, 'Level 2 not passed yet');
  assert.equal(rumourFor(passedUpTo(2), shelvesFound, 'colleague-lobby-1'), 'bea-basement');
  const printerFound = advanceQuest(START, shelvesFound, 'page-on-the-printer', 1).player;
  assert.equal(rumourFor(passedUpTo(2), printerFound, 'colleague-lobby-1'), null, 'quest 1 has started');

  // Farah: the printer hint until quest 1 starts; the cabinet hint once it is done, until that cash is found.
  assert.equal(rumourFor(START, player, 'colleague-bonds-2'), 'farah-printer');
  assert.equal(rumourFor(START, printerFound, 'colleague-bonds-2'), null, 'started, not done');
  const questOneDone = playQuest(START, player, 'page-on-the-printer', 'B').player;
  assert.equal(rumourFor(START, questOneDone, 'colleague-bonds-2'), 'farah-printer-cabinet');
  assert.equal(rumourFor(START, find(questOneDone, 'cash-bonds-3'), 'colleague-bonds-2'), null);
  // Walt speaks once the basement is open.
  assert.equal(rumourFor(START, player, 'mailroom'), null);
  assert.equal(rumourFor(START, questOneDone, 'mailroom'), 'walt-archive-cabinet');
  assert.equal(rumourFor(START, find(questOneDone, 'cash-basement-1'), 'mailroom'), null);

  // Joon and Leo: floor 2 open.
  assert.equal(rumourFor(START, player, 'colleague-bonds-1'), 'joon-kitchen-cupboard');
  assert.equal(rumourFor(START, player, 'colleague-bonds-3'), 'leo-meeting-table');
  assert.equal(rumourFor(START, noBadge, 'colleague-bonds-1'), null);

  // Tess: points at Pilar until quest 4 starts, then at the quiet-room sofa.
  const four = passedUpTo(4);
  assert.equal(rumourFor(passedUpTo(3), player, 'colleague-options-3'), null, 'floor 3 not open');
  assert.equal(rumourFor(four, player, 'colleague-options-3'), 'tess-pilar');
  const told = advanceQuest(four, player, 'missing-before-the-number', 1).player;
  assert.equal(rumourFor(four, told, 'colleague-options-3'), 'tess-quiet-sofa');
  assert.equal(rumourFor(four, find(told, 'cash-options-2'), 'colleague-options-3'), null);
  // Mateo: after quest 4 is done.
  assert.equal(rumourFor(four, told, 'analyst-roof'), null);
  const questFourDone = playQuest(four, player, 'missing-before-the-number', 'A').player;
  assert.equal(rumourFor(four, questFourDone, 'analyst-roof'), 'mateo-planters');

  // Dmitri and Emil: after their own quests are done. Vikram: floor 4 open.
  assert.equal(rumourFor(ALL_PASSED, player, 'colleague-options-2'), null);
  player = playQuest(ALL_PASSED, player, 'at-mid-or-nothing', 'C').player;
  assert.equal(rumourFor(ALL_PASSED, player, 'colleague-options-2'), 'dmitri-left-shelves');
  assert.equal(rumourFor(ALL_PASSED, player, 'colleague-executive-1'), null);
  player = playQuest(ALL_PASSED, player, 'bonds-or-options', 'A').player;
  assert.equal(rumourFor(ALL_PASSED, player, 'colleague-executive-1'), 'emil-office-sofa');
  assert.equal(rumourFor(passedUpTo(7), player, 'colleague-executive-2'), null);
  assert.equal(rumourFor(ALL_PASSED, player, 'colleague-executive-2'), 'vikram-boardroom-table');

  // People with no rumour.
  for (const speaker of ['recruiter', 'head', 'coach', 'mentor-1', 'compliance', 'nobody']) {
    assert.equal(rumourFor(ALL_PASSED, player, speaker), null, speaker);
  }
});

test('meetCoach sets the flag and adds the mental math page, once', () => {
  const start = candidate();
  const met = meetCoach(start);
  assert.ok(met.flags.includes('coach-met'));
  assert.deepEqual(met.pages, [MATH_PAGE]);
  assert.equal(MATH_PAGE, 'mental-math');
  assert.deepEqual(start.pages, [], 'input not mutated');
  const again = meetCoach(met);
  assert.deepEqual([again.flags, again.pages], [met.flags, met.pages]);
  // Pages keep the order they were earned in.
  const withQuest = playQuest(ALL_PASSED, met, 'at-mid-or-nothing', 'A').player;
  assert.deepEqual(withQuest.pages, [MATH_PAGE, 'at-mid-or-nothing']);
});

test('every state a quest can be in survives a save and load unchanged', () => {
  for (const quest of QUESTS) {
    explore(quest.id, ({ player }) => {
      const storage = { data: {}, getItem(key) { return this.data[key] ?? null; }, setItem(key, value) { this.data[key] = value; } };
      assert.equal(savePlayer(storage, player), true);
      assert.deepEqual(loadPlayer(storage), player, `${quest.id}: ${JSON.stringify(player.quests)}`);
    });
  }
});
