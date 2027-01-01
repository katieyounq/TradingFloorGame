/**
 * Where the player stands and how they walk: one tile at a time from the keys or the arrow pad, or along a path
 * to a tapped tile or Thing. The rules (what can be walked on, the shortest path) are the contract's.
 */
import { step, findPath } from '../../contracts.js';

/** Time to walk one tile, in ms. */
const STEP_MS = 130;

/** The direction from one tile towards another. */
export function facingTowards(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'left' : 'right';
  return dy < 0 ? 'up' : 'down';
}

/**
 * @param {object} options
 *   nextDirection(now): the direction the player is asking to step in, or null (input.next)
 *   isBusy(): true while a dialogue, panel or ride is open; no new step starts
 *   onStep(): a step has begun      onArrive(tile): the player now stands on `tile`
 *   onTurn(): the player turned without moving      onReach(thing): a walk to a Thing has ended next to it
 * @returns {object} { place, update, walkTo, walkToTile, stop, face, standing, isMoving, view, floor, pos, facing }
 */
export function createWalker({ nextDirection, isBusy, onStep, onArrive, onTurn, onReach }) {
  let floor = null;
  let pos = null;
  let facing = 'down';
  let moving = null; // { from, to, start }
  let path = [];
  let target = null; // the Thing to use when the walk ends
  let steps = 0;

  function stop() {
    path = [];
    target = null;
  }

  function begin(to, now) {
    facing = facingTowards(pos, to);
    moving = { from: pos, to, start: now };
    steps += 1;
    onStep();
  }

  function arrive() {
    pos = moving.to;
    moving = null;
    onArrive(pos);
  }

  /** The tile the player is on, or is stepping onto. */
  const standing = () => (moving ? moving.to : pos);

  return {
    /** Puts the player on `tile` of `nextFloor`, standing still. */
    place(nextFloor, tile, nextFacing = 'down') {
      floor = nextFloor;
      pos = { x: tile.x, y: tile.y };
      facing = nextFacing;
      moving = null;
      stop();
    },
    /** One frame: finish a step that is due, then start the next one if anything asks for it. */
    update(now) {
      if (moving && now - moving.start >= STEP_MS) arrive();
      if (moving || isBusy()) return;
      if (path.length) {
        begin(path.shift(), now);
      } else if (target) {
        const thing = target;
        target = null;
        onReach(thing);
      } else {
        const direction = nextDirection(now);
        if (!direction) return;
        const to = step(floor, pos, direction);
        if (to.x === pos.x && to.y === pos.y) {
          facing = direction;
          onTurn();
        } else begin(to, now);
      }
    },
    /** Starts a walk to the tile next to `thing`, then onReach. Returns false if there is no way there. */
    walkTo(thing) {
      const route = findPath(floor, standing(), thing);
      if (route === null) return false;
      path = route;
      target = thing;
      return true;
    },
    /** Starts a walk to `tile` (or as near as the player can stand), if there is a way. */
    walkToTile(tile) {
      const route = findPath(floor, standing(), tile);
      if (route !== null) {
        path = route;
        target = null;
      }
    },
    stop,
    face(tile) {
      facing = facingTowards(pos, tile);
    },
    standing,
    isMoving: () => moving !== null,
    /** Where to draw the player at `now`: { x, y (tiles, between two mid-step), facing, frame }. */
    view(now, still) {
      if (!moving) return { x: pos.x, y: pos.y, facing, frame: 0 };
      if (still) return { x: moving.to.x, y: moving.to.y, facing, frame: 0 };
      const t = Math.min(1, (now - moving.start) / STEP_MS);
      const { from, to } = moving;
      return { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, facing, frame: 1 + (steps % 2) };
    },
    get floor() { return floor; },
    get pos() { return pos; },
    get facing() { return facing; },
  };
}
