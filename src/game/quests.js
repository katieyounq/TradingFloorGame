/**
 * The six behavioural side quests, the two hidden places they open, the colleagues' rumours and the interview
 * notebook's pages (content in docs/spec/lobby-drills-and-quests.md, sections B and C).
 * Only rules and ids live here: every line of dialogue is UI text keyed by quest id, step number, choice key and
 * rumour id. Nothing here reads or changes a level score, the exam or the offer rule. No function mutates its
 * inputs. Cash is the player's own, in whole dollars.
 */

import { floorAccess } from './office.js';
import { levelPassed } from './progress.js';
import { createRng, shuffle } from '../sim/random.js';
import { addCash } from './cash.js';
import { isPlainObject } from './untrusted.js';

/** The notebook page the math coach gives on the first talk (the quest pages use the quest ids). */
export const MATH_PAGE = 'mental-math';

const COACH_FLAG = 'coach-met';
const CHOICE_KEYS = Object.freeze(['A', 'B', 'C']);
const BOND_LEVELS = Object.freeze([1, 2, 3, 4]);
const OPTION_LEVELS = Object.freeze([5, 6, 7, 8]);

/** Cash for a finished quest by the grade of the choice made, in whole dollars (spec B.1). */
const QUEST_PAY = Object.freeze({ strong: 40, weak: 15, breach: 0 });

function onFloor(floorId) {
  return Object.freeze({ kind: 'floor', floorId });
}

function afterLevel(level) {
  return Object.freeze({ kind: 'level', level });
}

function questStarted(questId) {
  return Object.freeze({ kind: 'quest-started', questId });
}

function questDone(questId) {
  return Object.freeze({ kind: 'quest-done', questId });
}

function step(kind, target, floorId, { needs = null, grants = null } = {}) {
  return { kind, thingId: null, spotId: null, ...target, floorId, needs, grants };
}

function talk(thingId, floorId, extra) {
  return step('talk', { thingId }, floorId, extra);
}

/** Every step needs the one before it unless it says otherwise; step numbers start at 1. */
function quest(id, opens, steps, grades) {
  return Object.freeze({
    id,
    opens,
    steps: Object.freeze(steps.map((item, index) => Object.freeze({
      ...item, needs: Object.freeze(item.needs ?? (index === 0 ? [] : [index])),
    }))),
    choices: Object.freeze(CHOICE_KEYS.map((key, index) => Object.freeze({ key, grade: grades[index] }))),
    pay: QUEST_PAY,
  });
}

/**
 * The quests, in the order of spec B.9.
 * Quest = { id, opens: Condition, steps: Step[], choices: Array<{ key: 'A'|'B'|'C', grade: 'strong'|'weak'|
 *   'breach' }>, pay: { strong, weak, breach } (whole dollars) }
 * Step = { kind, thingId, spotId, floorId, needs, grants }. Steps are numbered from 1 in array order.
 *   kind: 'talk' (a scene with a person), 'ask' (one extra question in a mentor's talk), 'search' (searching a
 *   spot), 'decide' (the quest's one final choice of three, presented at that person or spot).
 *   thingId / spotId: who to talk to or what to search (exactly one is set, the other is null); floorId: where.
 *   needs: the step numbers that must be finished first. grants: a story flag set when the step is finished, or
 *   null.
 * Condition = { kind: 'floor', floorId } (the elevator goes there; floor 'bonds' means "has the badge") |
 *   { kind: 'level', level } (has the badge and has passed the level) | { kind: 'quest-started', questId } |
 *   { kind: 'quest-done', questId }.
 * Cash is paid when the last step is finished, by the grade of the choice.
 */
export const QUESTS = Object.freeze([
  quest('page-on-the-printer', onFloor('bonds'), [
    step('search', { spotId: 'printer' }, 'bonds'),
    step('decide', { spotId: 'printer' }, 'bonds', { grants: 'basement-open' }),
    talk('mailroom', 'basement'),
  ], ['strong', 'weak', 'breach']),
  quest('read-it-back', afterLevel(1), [
    talk('colleague-lobby-1', 'lobby'),
    talk('colleague-bonds-3', 'bonds'),
    step('decide', { thingId: 'colleague-bonds-3' }, 'bonds'),
  ], ['strong', 'weak', 'breach']),
  quest('the-tip', onFloor('executive'), [
    talk('colleague-lobby-2', 'lobby'),
    step('decide', { thingId: 'colleague-lobby-2' }, 'lobby'),
    talk('compliance', 'executive'),
  ], ['strong', 'breach', 'weak']),
  quest('missing-before-the-number', onFloor('options'), [
    talk('colleague-options-1', 'options', { grants: 'roof-told' }),
    step('search', { spotId: 'roof-door' }, 'options', { grants: 'roof-open' }),
    talk('analyst-roof', 'roof'),
    step('decide', { thingId: 'analyst-roof' }, 'roof'),
  ], ['strong', 'breach', 'weak']),
  quest('at-mid-or-nothing', afterLevel(6), [
    talk('colleague-options-2', 'options'),
    step('decide', { thingId: 'colleague-options-2' }, 'options'),
  ], ['strong', 'weak', 'weak']),
  quest('bonds-or-options', onFloor('executive'), [
    talk('colleague-executive-1', 'executive'),
    step('ask', { thingId: 'mentor-4' }, 'bonds', { needs: [1] }),
    step('ask', { thingId: 'mentor-8' }, 'options', { needs: [1] }),
    step('decide', { thingId: 'colleague-executive-1' }, 'executive', { needs: [2, 3] }),
  ], ['strong', 'weak', 'weak']),
]);

function cashRumour(id, speaker, when, spotId) {
  return Object.freeze({ id, speaker, when, target: Object.freeze({ kind: 'cash', spotId }) });
}

function questRumour(id, speaker, when, questId) {
  return Object.freeze({ id, speaker, when, target: Object.freeze({ kind: 'quest', questId }) });
}

/**
 * The rumours, in the order of the spec C table (the rows that are a quest's own first step are quest steps,
 * not rumours). Rumour = { id, speaker: Thing id, when: Condition, target }.
 * target: { kind: 'cash', spotId } (said until that spot is searched) | { kind: 'quest', questId } (said until
 * that quest is started).
 */
export const RUMOURS = Object.freeze([
  cashRumour('hugo-reception-plant', 'colleague-lobby-2', onFloor('bonds'), 'cash-lobby-1'),
  cashRumour('bea-tailor-shelves', 'colleague-lobby-1', onFloor('bonds'), 'cash-lobby-2'),
  cashRumour('otis-window-sofa', 'security', onFloor('bonds'), 'cash-lobby-4'),
  cashRumour('joon-kitchen-cupboard', 'colleague-bonds-1', onFloor('bonds'), 'cash-bonds-1'),
  cashRumour('leo-meeting-table', 'colleague-bonds-3', onFloor('bonds'), 'cash-bonds-2'),
  questRumour('farah-printer', 'colleague-bonds-2', onFloor('bonds'), 'page-on-the-printer'),
  cashRumour('farah-printer-cabinet', 'colleague-bonds-2', questDone('page-on-the-printer'), 'cash-bonds-3'),
  questRumour('bea-basement', 'colleague-lobby-1', afterLevel(2), 'page-on-the-printer'),
  questRumour('tess-pilar', 'colleague-options-3', onFloor('options'), 'missing-before-the-number'),
  cashRumour('tess-quiet-sofa', 'colleague-options-3', questStarted('missing-before-the-number'), 'cash-options-2'),
  cashRumour('dmitri-left-shelves', 'colleague-options-2', questDone('at-mid-or-nothing'), 'cash-options-1'),
  cashRumour('mateo-planters', 'analyst-roof', questDone('missing-before-the-number'), 'cash-roof-1'),
  cashRumour('walt-archive-cabinet', 'mailroom', onFloor('basement'), 'cash-basement-1'),
  cashRumour('vikram-boardroom-table', 'colleague-executive-2', onFloor('executive'), 'cash-executive-1'),
  cashRumour('emil-office-sofa', 'colleague-executive-1', questDone('bonds-or-options'), 'cash-executive-4'),
]);

function findQuest(questId) {
  const found = QUESTS.find((candidate) => candidate.id === questId);
  if (!found) throw new RangeError(`unknown quest "${questId}"`);
  return found;
}

const NOT_STARTED = Object.freeze({ steps: Object.freeze([]), choice: null });

/** What the player has done in a quest: { steps: finished step numbers, ascending; choice: 'A'|'B'|'C'|null }. */
function recordOf(player, questId) {
  return Object.prototype.hasOwnProperty.call(player.quests, questId) ? player.quests[questId] : NOT_STARTED;
}

function isFinished(foundQuest, record) {
  return record.steps.length === foundQuest.steps.length;
}

/** The numbers of the steps that can be played now: not finished, with everything they need finished. */
function availableSteps(foundQuest, record) {
  return foundQuest.steps
    .map((_, index) => index + 1)
    .filter((number) => !record.steps.includes(number)
      && foundQuest.steps[number - 1].needs.every((needed) => record.steps.includes(needed)));
}

function holds(progress, player, condition) {
  if (condition.kind === 'floor') return floorAccess(progress, player)[condition.floorId];
  if (condition.kind === 'level') return player.flags.includes('badge') && levelPassed(progress, condition.level);
  const foundQuest = findQuest(condition.questId);
  const record = recordOf(player, condition.questId);
  return condition.kind === 'quest-done' ? isFinished(foundQuest, record) : record.steps.length > 0;
}

function statusOf(progress, player, foundQuest) {
  const record = recordOf(player, foundQuest.id);
  if (isFinished(foundQuest, record)) return 'done';
  if (record.steps.length > 0) return 'active';
  return holds(progress, player, foundQuest.opens) ? 'open' : 'locked';
}

/** The step numbers of a quest the player could play now ([] while it is locked or once it is done). */
function playableSteps(progress, player, foundQuest) {
  const status = statusOf(progress, player, foundQuest);
  return status === 'open' || status === 'active' ? availableSteps(foundQuest, recordOf(player, foundQuest.id)) : [];
}

/**
 * @param {{ unlocked: number[], best: object }} progress
 * @param {object} player a Player
 * @param {string} questId
 * @returns {{ status: 'locked'|'open'|'active'|'done', step: number|null, choice: 'A'|'B'|'C'|null }}
 *   locked: its opening condition does not hold; open: it holds and no step is finished; active: at least one
 *   step is finished; done: every step is. step: the lowest-numbered step that can be played now (null when
 *   locked or done). choice: the final choice, once made.
 * @throws {RangeError} for an unknown quest id
 */
export function questState(progress, player, questId) {
  const foundQuest = findQuest(questId);
  const [next = null] = playableSteps(progress, player, foundQuest);
  return { status: statusOf(progress, player, foundQuest), step: next, choice: recordOf(player, questId).choice };
}

/**
 * The quest steps that talking to this person or searching this spot would play now.
 * @param {{ unlocked: number[], best: object }} progress
 * @param {object} player a Player
 * @param {{ thingId: string }|{ spotId: string }} target
 * @returns {Array<{ questId: string, step: number, kind: 'talk'|'ask'|'search'|'decide' }>} usually none or one.
 *   Play the scene for (questId, step); then call chooseQuest for a 'decide' step and advanceQuest for any
 *   other; then ask again, because the next step may be at the same person or spot.
 */
export function questsAt(progress, player, { thingId = null, spotId = null }) {
  return QUESTS.flatMap((foundQuest) => playableSteps(progress, player, foundQuest)
    .filter((number) => {
      const item = foundQuest.steps[number - 1];
      return (thingId !== null && item.thingId === thingId) || (spotId !== null && item.spotId === spotId);
    })
    .map((number) => ({ questId: foundQuest.id, step: number, kind: foundQuest.steps[number - 1].kind })));
}

function withFlag(flags, flag) {
  return flag === null || flags.includes(flag) ? flags : [...flags, flag];
}

function withPage(pages, page) {
  return pages.includes(page) ? pages : [...pages, page];
}

function gradeOf(foundQuest, key) {
  return foundQuest.choices.find((choice) => choice.key === key).grade;
}

/** Marks a playable step finished; pays once, when that was the quest's last step. */
function finishStep(player, foundQuest, number, choice) {
  const before = recordOf(player, foundQuest.id);
  const record = { steps: [...before.steps, number].sort((a, b) => a - b), choice: choice ?? before.choice };
  const done = isFinished(foundQuest, record);
  const pay = done ? foundQuest.pay[gradeOf(foundQuest, record.choice)] : 0;
  const updated = {
    ...addCash(player, pay),
    quests: { ...player.quests, [foundQuest.id]: record },
    flags: withFlag(player.flags, foundQuest.steps[number - 1].grants),
    pages: choice === null ? player.pages : withPage(player.pages, foundQuest.id),
  };
  return { player: updated, pay, done };
}

/**
 * Finishes a talk, ask or search step.
 * @param {{ unlocked: number[], best: object }} progress
 * @param {object} player a Player
 * @param {string} questId
 * @param {number} number the step number, as questsAt returned it
 * @returns {{ player: object, pay: number, done: boolean }} the Player with the step finished and any flag it
 *   grants set ('roof-told', 'roof-open'). done: that was the quest's last step; pay: the cash then paid for
 *   the choice made earlier (strong 40, weak 15, breach 0), otherwise 0.
 * @throws {RangeError} for an unknown quest, a step that cannot be played now, or a 'decide' step
 */
export function advanceQuest(progress, player, questId, number) {
  const foundQuest = findQuest(questId);
  if (!playableSteps(progress, player, foundQuest).includes(number) || foundQuest.steps[number - 1].kind === 'decide') {
    throw new RangeError(`advanceQuest: step ${number} of "${questId}" cannot be finished now`);
  }
  return finishStep(player, foundQuest, number, null);
}

/**
 * The on-screen order of a quest's three choices, so the first button is not always the strong answer.
 * @param {{ shuffle: number }} player a Player (shuffle is fixed per save)
 * @param {string} questId
 * @returns {Array<'A'|'B'|'C'>} the same order every time for this save and quest
 * @throws {RangeError} for an unknown quest id
 */
export function choiceOrder(player, questId) {
  const index = QUESTS.indexOf(findQuest(questId));
  return shuffle(createRng(player.shuffle + index), CHOICE_KEYS);
}

/**
 * The quest's 'decide' step: the one final choice.
 * @param {{ unlocked: number[], best: object }} progress
 * @param {object} player a Player
 * @param {string} questId
 * @param {'A'|'B'|'C'} key
 * @returns {{ player: object, pay: number, grade: 'strong'|'weak'|'breach', done: boolean }} the Player with
 *   the choice recorded, the quest's notebook page added and any flag the step grants set ('basement-open').
 *   done and pay as for advanceQuest: when a quest has a step after the choice, the cash comes with that step.
 * @throws {RangeError} for an unknown quest or key, or when the quest's decide step cannot be played now
 */
export function chooseQuest(progress, player, questId, key) {
  const foundQuest = findQuest(questId);
  if (!CHOICE_KEYS.includes(key)) throw new RangeError(`chooseQuest: unknown choice "${key}"`);
  const number = foundQuest.steps.findIndex((item) => item.kind === 'decide') + 1;
  if (!playableSteps(progress, player, foundQuest).includes(number)) {
    throw new RangeError(`chooseQuest: "${questId}" is not at its choice`);
  }
  return { ...finishStep(player, foundQuest, number, key), grade: gradeOf(foundQuest, key) };
}

function sumOfBest(progress, levels) {
  return levels.reduce((total, level) => total + (progress.best?.[level] ?? 0), 0);
}

/**
 * Which wording of the strong answer quest 'bonds-or-options' shows (spec B.8).
 * @param {{ best: object }} progress
 * @param {string} questId
 * @returns {'bonds'|'options'|null} 'bonds' if the best scores on levels 1–4 add up to at least those on levels
 *   5–8, otherwise 'options'; null for every other quest (they have one wording)
 * @throws {RangeError} for an unknown quest id
 */
export function questVariant(progress, questId) {
  if (findQuest(questId).id !== 'bonds-or-options') return null;
  return sumOfBest(progress, BOND_LEVELS) >= sumOfBest(progress, OPTION_LEVELS) ? 'bonds' : 'options';
}

/**
 * The side objective to show under the main one.
 * @param {{ unlocked: number[], best: object }} progress
 * @param {object} player a Player
 * @returns {{ questId: string, step: number, kind: string, thingId: string|null, spotId: string|null,
 *   floorId: string }|null} the next step (lowest number that can be played) of the most recently started
 *   quest that is not finished; null when no quest is under way
 */
export function sideGoal(progress, player) {
  const started = Object.keys(player.quests).reverse();
  const questId = started.find((id) => questState(progress, player, id).status === 'active');
  if (questId === undefined) return null;
  const number = questState(progress, player, questId).step;
  const { kind, thingId, spotId, floorId } = findQuest(questId).steps[number - 1];
  return { questId, step: number, kind, thingId, spotId, floorId };
}

function targetReached(player, target) {
  if (target.kind === 'cash') return player.searched.includes(target.spotId);
  return recordOf(player, target.questId).steps.length > 0;
}

/**
 * The extra line a colleague adds after their small talk.
 * @param {{ unlocked: number[], best: object }} progress
 * @param {object} player a Player
 * @param {string} thingId the speaker
 * @returns {string|null} the id of the first rumour in RUMOURS order that this person says, whose condition
 *   holds and whose cash has not been found (or whose quest has not been started); null if there is none
 */
export function rumourFor(progress, player, thingId) {
  const found = RUMOURS.find((rumour) => rumour.speaker === thingId
    && holds(progress, player, rumour.when) && !targetReached(player, rumour.target));
  return found ? found.id : null;
}

/**
 * The first talk with the math coach.
 * @param {object} player a Player
 * @returns {object} the Player with the flag 'coach-met' and the notebook page 'mental-math'
 */
export function meetCoach(player) {
  return { ...player, flags: withFlag(player.flags, COACH_FLAG), pages: withPage(player.pages, MATH_PAGE) };
}

/**
 * Cleans stored quest records (untrusted data). Used by loadPlayer.
 * @param {*} value what was stored as player.quests
 * @returns {{ [questId: string]: { steps: number[], choice: 'A'|'B'|'C'|null } }} only known quests that have
 *   been started, in their stored order; only steps whose needed steps are also finished; a finished 'decide'
 *   step only with a valid choice, and a choice only with its 'decide' step
 */
export function cleanQuests(value) {
  const quests = {};
  if (!isPlainObject(value)) return quests;
  for (const questId of Object.keys(value)) {
    const foundQuest = QUESTS.find((candidate) => candidate.id === questId);
    const stored = value[questId];
    if (!foundQuest || !isPlainObject(stored) || !Array.isArray(stored.steps)) continue;
    const hasChoice = CHOICE_KEYS.includes(stored.choice);
    const steps = [];
    foundQuest.steps.forEach((item, index) => {
      const number = index + 1;
      const allowed = item.kind !== 'decide' || hasChoice;
      if (allowed && stored.steps.includes(number) && item.needs.every((needed) => steps.includes(needed))) {
        steps.push(number);
      }
    });
    const decided = steps.some((number) => foundQuest.steps[number - 1].kind === 'decide');
    if (steps.length > 0) quests[questId] = { steps, choice: decided ? stored.choice : null };
  }
  return quests;
}

/** Every story flag a quest step can grant. */
export const QUEST_FLAGS = Object.freeze(QUESTS.flatMap((foundQuest) => foundQuest.steps)
  .map((item) => item.grants).filter((flag) => flag !== null));

/**
 * @param {{ [questId: string]: { steps: number[] } }} quests clean quest records
 * @returns {string[]} the flags granted by the steps finished so far, in QUEST_FLAGS order
 */
export function grantedFlags(quests) {
  return QUEST_FLAGS.filter((flag) => QUESTS.some((foundQuest) => {
    const number = foundQuest.steps.findIndex((item) => item.grants === flag) + 1;
    return number > 0 && recordOf({ quests }, foundQuest.id).steps.includes(number);
  }));
}

/**
 * @param {{ [questId: string]: { choice: string|null } }} quests clean quest records
 * @returns {string[]} the notebook pages earned: the id of every quest whose choice has been made, in QUESTS order
 */
export function earnedPages(quests) {
  return QUESTS.map((foundQuest) => foundQuest.id).filter((id) => recordOf({ quests }, id).choice !== null);
}
