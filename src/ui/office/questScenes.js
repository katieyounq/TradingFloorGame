/**
 * Turns the contract's quest steps into conversations. The contract says which step a person or a searched spot
 * would play now (questsAt); this file builds the Script for it from questText.js, and the office screen applies
 * the step when its last line is shown (advanceQuest) or when an answer is picked (chooseQuest).
 *
 * Scripts are as in story.js, with three additions used only here and by the coach:
 *   a step's effect may be { kind: 'quest', questId, step } (finish that talk, ask or search step) or
 *     { kind: 'paid', amount } (show cash that the answer just earned);
 *   a choice may be { go: 'choose', questId, key } (the quest's final answer) or { go: 'ask', questId, step };
 *   stacked: true lays the choices out as equal, full-width buttons, so none looks like the right one.
 */
import {
  QUESTS, questsAt, questState, choiceOrder, questVariant, sideGoal, getFloor,
} from '../../contracts.js';
import {
  QUEST_TEXT, ASK_LABEL, GRADE_NOTES, choiceLabels, sceneLines, sideText,
} from './questText.js';

const say = ([who, text], effect) => ({ who, text, effect });
const questOf = (questId) => QUESTS.find((quest) => quest.id === questId);
const sameTarget = (a, b) => a.thingId === b.thingId && a.spotId === b.spotId;

/** The lines of a scene, with the step finished when the last of them is shown. */
function sceneSteps(questId, step, choice) {
  const lines = sceneLines(questId, step, choice);
  const finish = { kind: 'quest', questId, step };
  return lines.map((line, index) => say(line, index === lines.length - 1 ? finish : undefined));
}

function answerChoices(progress, player, questId) {
  const labels = choiceLabels(questId, questVariant(progress, questId));
  return choiceOrder(player, questId).map((key) => ({ label: labels[key], go: 'choose', questId, key }));
}

/** What is said before the answers when the player comes (back) to the choice on its own. */
function leadSteps(questId, decideStep) {
  const text = QUEST_TEXT[questId];
  if (text.lead) return text.lead.map((line) => say(line));
  return sceneLines(questId, decideStep - 1, null).map((line) => say(line));
}

/**
 * The quest scene that talking to a person or searching a spot plays now.
 * @param {object} progress
 * @param {object} player
 * @param {{ thingId: string }|{ spotId: string }} target
 * @returns {{ script: object, append: boolean }|null} append: the scene is added to the end of the person's
 *   usual lines instead of replacing them. null when no quest has a scene here now (the extra question on a
 *   mentor is not a scene: see askChoice).
 */
export function questSceneAt(progress, player, target) {
  const entry = questsAt(progress, player, target).find((candidate) => candidate.kind !== 'ask');
  if (!entry) return null;
  const { questId, step } = entry;
  const quest = questOf(questId);
  if (entry.kind === 'decide') {
    return {
      script: { steps: leadSteps(questId, step), choices: answerChoices(progress, player, questId), stacked: true },
      append: false,
    };
  }
  const script = { steps: sceneSteps(questId, step, questState(progress, player, questId).choice) };
  const next = quest.steps[step]; // the step after this one, if any
  if (next && next.kind === 'decide' && sameTarget(next, quest.steps[step - 1])) {
    script.choices = answerChoices(progress, player, questId);
    script.stacked = true;
  }
  return { script, append: QUEST_TEXT[questId].append.includes(step) };
}

/** The extra choice in a mentor's talk while a quest wants them asked something, or null. */
export function askChoice(progress, player, thingId) {
  const entry = questsAt(progress, player, { thingId }).find((candidate) => candidate.kind === 'ask');
  return entry ? { label: ASK_LABEL, go: 'ask', questId: entry.questId, step: entry.step } : null;
}

/** What the mentor answers when asked. */
export function askScript(questId, step) {
  return { steps: sceneSteps(questId, step, null) };
}

/**
 * The scene after the final answer.
 * @param {string} questId
 * @param {'A'|'B'|'C'} key the answer picked
 * @param {{ pay: number, grade: string }} result from chooseQuest (pay is 0 when the cash comes with a later step)
 */
export function outcomeScript(questId, key, { pay, grade }) {
  const text = QUEST_TEXT[questId];
  const lines = [...text.outcomes[key], ...(text.after || [])].map((line) => say(line));
  const note = `${GRADE_NOTES[grade]} A new page is in your interview notebook: "${text.title}".`;
  return { steps: [...lines, say([null, note], pay > 0 ? { kind: 'paid', amount: pay } : undefined)] };
}

/** The second objective line, "Side quest: …", or '' when no quest is under way. */
export function sideLine(progress, player) {
  const goal = sideGoal(progress, player);
  if (!goal) return '';
  return sideText(goal.questId, goal.step, questState(progress, player, goal.questId).choice);
}

/**
 * Where a quest can be started or carried on, on one floor.
 * @returns {{ things: string[], spots: Array<{ x: number, y: number }> }} the people (Thing ids) and the
 *   furniture tiles that would play a quest step now
 */
export function questMarks(progress, player, floor) {
  return {
    things: floor.things.filter((thing) => questsAt(progress, player, { thingId: thing.id }).length > 0)
      .map((thing) => thing.id),
    spots: floor.spots.filter((spot) => questsAt(progress, player, { spotId: spot.id }).length > 0)
      .map(({ x, y }) => ({ x, y })),
  };
}

/**
 * The furniture the side objective sends the player to search, for the floor directory (which otherwise never
 * lists furniture): the spot of the active quest's next step, if it is on this floor.
 * @returns {{ x: number, y: number, questId: string }|null}
 */
export function sideSpot(progress, player, floor) {
  const goal = sideGoal(progress, player);
  if (!goal || goal.spotId === null || goal.floorId !== floor.id) return null;
  const { x, y } = getFloor(goal.floorId).spots.find((spot) => spot.id === goal.spotId);
  return { x, y, questId: goal.questId };
}
