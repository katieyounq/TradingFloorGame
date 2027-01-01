/**
 * What happens the moment the office opens: where the player stands, which way they face and which scene (if
 * any) plays first. A pure choice from the saved game and the screen's params; the office screen acts on it.
 */
import { getFloor, isWalkable, findPath, setFlag, examOffer } from '../../contracts.js';
import { facingTowards } from './walker.js';
import { offerPending } from './state.js';
import { introScript, arrivalScript, afterExamScript } from './story.js';

/** The story flag that records the first visit to each floor above the lobby. */
export const VISIT_FLAGS = { bonds: 'visited-bonds', options: 'visited-options', executive: 'visited-executive' };

const headOfTrading = () => getFloor('executive').things.find((thing) => thing.role === 'head');

/** The tile to hear the offer on: in front of the head of trading's chair if it is free, else the nearest. */
function offerTile(executive, head) {
  const front = { x: head.x, y: head.y + 1 };
  if (isWalkable(executive, front.x, front.y)) return front;
  const route = findPath(executive, executive.spawn, head) || [];
  return route.length ? route[route.length - 1] : executive.spawn;
}

/**
 * @param {object} player the saved Player
 * @param {{ intro?: boolean, exam?: { score: number, grade: string, stoppedOut: boolean } }} params
 *   intro: the character was just made; exam: the exam day just finished
 * @returns {{ player: object, floorId: string, tile: { x, y }, facing: string, script: object|null }}
 *   player: the Player with any flag this opening sets; script: a Script from story.js, or null
 */
export function openingScene(player, params) {
  const head = headOfTrading();
  if (offerPending(player)) {
    // The offer is made in the head of trading's office, wherever the player last stood. It quotes the day
    // just finished only if that day earned it (the offer may date from an earlier day).
    const tile = offerTile(getFloor('executive'), head);
    const day = params.exam && examOffer(params.exam) ? params.exam : null;
    return {
      player: setFlag(player, VISIT_FLAGS.executive),
      floorId: 'executive',
      tile,
      facing: facingTowards(tile, head),
      script: afterExamScript(day, { offer: true, player }),
    };
  }
  const at = player.at || { floorId: 'lobby', ...getFloor('lobby').spawn };
  const here = { player, floorId: at.floorId, tile: { x: at.x, y: at.y } };
  if (params.exam) {
    const facing = at.floorId === 'executive' ? facingTowards(at, head) : 'down';
    return { ...here, facing, script: afterExamScript(params.exam, { offer: false, player }) };
  }
  if (params.intro) {
    return { ...here, facing: 'up', script: introScript() };
  }
  const flag = VISIT_FLAGS[at.floorId];
  const firstVisit = Boolean(flag) && !player.flags.includes(flag);
  return { ...here, facing: 'down', script: firstVisit ? arrivalScript(at.floorId) : null };
}
