/**
 * The office building: six floors as tile maps (four on the elevator panel from the start, a basement
 * and a roof terrace that stay hidden until found), and the rules for moving around and searching them.
 * No DOM and no storage. Coordinates are in tiles: x to the right, y down, (0, 0) is the top-left tile.
 * Directions are 'up' | 'down' | 'left' | 'right'. Cash amounts are whole dollars.
 */

import { isDeskUnlocked } from './progress.js';

/** What each map character is. Only floor, carpet, chairs and outdoor paving can be walked on. */
export const TILES = Object.freeze({
  '#': Object.freeze({ name: 'wall', walkable: false }),
  w: Object.freeze({ name: 'window', walkable: false }),
  '.': Object.freeze({ name: 'floor', walkable: true }),
  ',': Object.freeze({ name: 'carpet', walkable: true }),
  d: Object.freeze({ name: 'desk', walkable: false }),
  c: Object.freeze({ name: 'chair', walkable: true }),
  p: Object.freeze({ name: 'plant', walkable: false }),
  t: Object.freeze({ name: 'table', walkable: false }),
  s: Object.freeze({ name: 'sofa', walkable: false }),
  k: Object.freeze({ name: 'kitchen counter', walkable: false }),
  f: Object.freeze({ name: 'filing cabinet', walkable: false }),
  b: Object.freeze({ name: 'bookshelf', walkable: false }),
  r: Object.freeze({ name: 'reception counter', walkable: false }),
  e: Object.freeze({ name: 'elevator door', walkable: false }),
  o: Object.freeze({ name: 'paving', walkable: true }),
  n: Object.freeze({ name: 'bench', walkable: false }),
  g: Object.freeze({ name: 'planter', walkable: false }),
});

/** The elevator door is on the same tile of the top wall on every floor; you step out onto the tile below it. */
const ELEVATOR = Object.freeze({ x: 9, y: 0 });
const SPAWN = Object.freeze({ x: 9, y: 1 });

/** Tiles that are part of the building, not furniture, so they cannot be searched. */
const STRUCTURE = Object.freeze(['#', 'w', 'e']);

/** How close (|dx| + |dy|, in tiles) unsearched cash must be for spotNearby. */
const NEARBY_TILES = 2;

/** Offsets in the fixed order used by thingNear and findPath: up, right, down, left. */
const DIRECTIONS = Object.freeze({
  up: Object.freeze({ dx: 0, dy: -1 }),
  right: Object.freeze({ dx: 1, dy: 0 }),
  down: Object.freeze({ dx: 0, dy: 1 }),
  left: Object.freeze({ dx: -1, dy: 0 }),
});

function person(id, role, x, y, level = null) {
  return Object.freeze({ id, kind: 'person', x, y, role, level, stall: null });
}

function object(id, kind, x, y) {
  return Object.freeze({ id, kind, x, y, role: null, level: null, stall: null });
}

function stall(id, stallId, x, y) {
  return Object.freeze({ id, kind: 'shop', x, y, role: 'shopkeeper', level: null, stall: stallId });
}

function spot(id, x, y, room, amount, special = null) {
  return { id, x, y, room, amount, special };
}

function floor({ id, number, label, name, hidden = false }, rows, things, spots) {
  return Object.freeze({
    id,
    number,
    label,
    name,
    hidden,
    rows: Object.freeze(rows),
    spawn: SPAWN,
    things: Object.freeze([object(`elevator-${id}`, 'elevator', ELEVATOR.x, ELEVATOR.y), ...things]),
    spots: Object.freeze(spots.map((item) => Object.freeze({ ...item, furniture: TILES[rows[item.y][item.x]].name }))),
  });
}

/**
 * Floor 1. Reception (security sits in the counter) top-left; the tailor's nook with the mirror top-right; the
 * barber's chair on the left wall; the math coach at a table right of the elevator; the accessories stand on
 * the right wall; a rug with sofas where the recruiter waits; a second seating group by the right-hand windows;
 * the merch tables beside the street doors.
 */
const LOBBY = floor({ id: 'lobby', number: 1, label: '1', name: 'Lobby' }, [
  '#########e##########',
  '#p...........#bbbb.#',
  '#............#.....#',
  '#.prrcrr...........#',
  '#..................#',
  '#b.........t.......#',
  '#bc..............tt#',
  '#............p.....#',
  '#..,,,,,,..........#',
  '#.s,,tt,,s.....ss..#',
  '#.s,,tt,,s.....t...#',
  '#..,,,,,,......ss..#',
  '#p...tt...........p#',
  '#wwwwwwww##wwwwwwww#',
], [
  person('security', 'security', 5, 3),
  person('recruiter', 'recruiter', 8, 8),
  person('coach', 'coach', 12, 5),
  stall('shop', 'tailor', 15, 2),
  stall('barber', 'barber', 2, 5),
  stall('accessories', 'accessories', 16, 6),
  stall('merch', 'merch', 7, 12),
  object('mirror', 'mirror', 19, 3),
  person('colleague-lobby-1', 'colleague', 16, 10),
  person('colleague-lobby-2', 'colleague', 11, 12),
], [
  spot('cash-lobby-1', 2, 3, 'reception', 5),
  spot('cash-lobby-2', 17, 1, 'tailor', 20),
  spot('cash-lobby-3', 1, 12, 'window-corner', 10),
  spot('cash-lobby-4', 16, 11, 'seating-right', 5),
]);

/**
 * Floor 2. Three double rows of trading desks, a kitchen top-left, a glass meeting room top-right, a senior
 * desk below it and the printer corner bottom-right (the printer is the cabinet at the end of the aisle).
 */
const BONDS = floor({ id: 'bonds', number: 2, label: '2', name: 'Bond desk' }, [
  '#########e##########',
  '#kkkk#p.....p#,,,,,#',
  '#....#.......w,tt,,#',
  '#k.t.........w,tt,,#',
  '#............w,,,,,#',
  '#..dddd..dddd#ww.ww#',
  '#..cccc..cccc......#',
  '#..................#',
  '#..cccc..cccc..dd..#',
  '#..dddd..dddd..cc..#',
  '#.................f#',
  '#p.dddd..dddd..p..f#',
  '#..cccc..cccc...fff#',
  '#wwwwwwwwwwwwwwwwww#',
], [
  person('mentor-1', 'mentor', 4, 6, 1),
  person('mentor-2', 'mentor', 11, 8, 2),
  person('mentor-3', 'mentor', 5, 12, 3),
  person('mentor-4', 'mentor', 16, 9, 4),
  person('colleague-bonds-1', 'colleague', 3, 2),
  person('colleague-bonds-2', 'colleague', 10, 12),
  person('colleague-bonds-3', 'colleague', 9, 6),
], [
  spot('cash-bonds-1', 1, 3, 'kitchen', 10),
  spot('cash-bonds-2', 16, 2, 'meeting-room', 20),
  spot('cash-bonds-3', 16, 12, 'printer-corner', 20),
  spot('cash-bonds-4', 1, 11, 'window', 10),
  spot('printer', 18, 10, 'printer-corner', 0, 'printer'),
]);

/**
 * Floor 3. Four desk pods (two by two desks ringed by chairs), a bookshelf wall either side of the elevator
 * (its right-hand end hides the roof stairs) and a walled quiet room with a sofa bottom-right.
 */
const OPTIONS = floor({ id: 'options', number: 3, label: '3', name: 'Options desk' }, [
  '#########e##########',
  '#bbbbbb......bbbbbb#',
  '#..................#',
  '#..cc........cc....#',
  '#.cddc......cddc..p#',
  '#.cddc......cddc...#',
  '#..cc...cc...cc....#',
  '#......cddc........#',
  '#......cddc..#######',
  '#p......cc...#,,,,,#',
  '#..cc........#,s,t,#',
  '#.cddc.......,,s,,,#',
  '#.cddc.p.....#p,,,b#',
  '#wwwwwwwwwwwwwwwwww#',
], [
  person('mentor-5', 'mentor', 2, 5, 5),
  person('mentor-6', 'mentor', 15, 4, 6),
  person('mentor-7', 'mentor', 10, 8, 7),
  person('mentor-8', 'mentor', 3, 10, 8),
  person('colleague-options-1', 'colleague', 16, 10),
  person('colleague-options-2', 'colleague', 13, 3),
  person('colleague-options-3', 'colleague', 7, 7),
], [
  spot('cash-options-1', 2, 1, 'shelves-left', 20),
  spot('cash-options-2', 15, 11, 'quiet-room', 20),
  spot('cash-options-3', 1, 9, 'left-wall', 20),
  spot('cash-options-4', 7, 12, 'window', 10),
  spot('roof-door', 18, 1, 'shelves-right', 0, 'roof-door'),
]);

/**
 * Floor 4. A corridor from the elevator; the boardroom top-left (compliance sits at the head of the table); the
 * assistant's office top-right; a waiting area bottom-left; the head of trading's corner office (windows on
 * two sides) bottom-right.
 */
const EXECUTIVE = floor({ id: 'executive', number: 4, label: '4', name: 'Executive floor' }, [
  '#########e##########',
  '#,,,,,,#....#bb..fp#',
  '#,cccc,#....#......#',
  '#,tttt,,....#.dd...#',
  '#,tttt,#.......c...#',
  '#,cccc,#....#......#',
  '#,,,,,p#....########',
  '########....#p,,,,b#',
  '#p..........#,,t,,bw',
  '#.ss........,,,tc,,w',
  '#.t.........#,,t,,,w',
  '#.ss..p.....#,,,,s,w',
  '#..........p#p,,,s,#',
  '#wwwwwwwwww##wwwwww#',
], [
  person('head', 'head', 16, 9, 9),
  person('colleague-executive-1', 'colleague', 15, 4),
  person('colleague-executive-2', 'colleague', 5, 9),
  person('compliance', 'colleague', 1, 3),
], [
  spot('cash-executive-1', 3, 4, 'boardroom', 20),
  spot('cash-executive-2', 17, 1, 'assistant-office', 10),
  spot('cash-executive-3', 3, 11, 'waiting-area', 20),
  spot('cash-executive-4', 17, 12, 'corner-office', 50),
]);

/**
 * The basement (hidden until quest 1 opens it). The mail room top-left with its hatch onto the corridor (the
 * mail clerk sits in it), parcel shelves and a sorting table; a staff break room bottom-left; the archive on
 * the right, rows of filing cabinets with a shelf of old ledgers in the far corner.
 */
const BASEMENT = floor({ id: 'basement', number: 0, label: 'B', name: 'Basement', hidden: true }, [
  '#########e##########',
  '#bbbb.#....#fffffff#',
  '#.....r....#.......#',
  '#b....c....#.ff.ff.#',
  '#b.tt.r....#.ff.ff.#',
  '#..........#.......#',
  '#..................#',
  '#######....#.ff.ff.#',
  '#kk...#....#.ff.ff.#',
  '#.....#....#.......#',
  '#s..t......#.ff.ffb#',
  '#s....#....#.ff.ffb#',
  '#...bb#....#.......#',
  '####################',
], [
  person('mailroom', 'colleague', 6, 3),
], [
  spot('cash-basement-1', 14, 1, 'archive', 30),
  spot('cash-basement-2', 2, 1, 'mail-room', 20),
  spot('cash-basement-3', 18, 11, 'archive', 30),
  spot('cash-basement-4', 1, 11, 'break-room', 20),
]);

/**
 * The roof terrace (hidden until the stairs behind the floor 3 bookshelf are found). Paving, two planter beds,
 * benches facing the view, a table with two chairs, a bench tucked behind the stair housing; glass along the
 * view sides (right and bottom).
 */
const ROOF = floor({ id: 'roof', number: 5, label: 'R', name: 'Roof terrace', hidden: true }, [
  '#########e##########',
  '#gnooo#ooooo#oooogg#',
  '#ooooo#ooooo#ooooogw',
  '#oooooooooooooooooow',
  '#ooggggooooooggggoow',
  '#oooooooooooooooooow',
  '#oooooooctcoooooooow',
  '#oooooooooooooooooow',
  '#gooooooooooooooooow',
  '#gooonnooooooonnooow',
  '#oooooooooooooooooow',
  '#oooooooooooooooongw',
  '#ggoooooooooooooooow',
  '#wwwwwwwwwwwwwwwwww#',
], [
  person('analyst-roof', 'colleague', 12, 12),
], [
  spot('cash-roof-1', 14, 4, 'terrace', 20),
  spot('cash-roof-2', 2, 1, 'stair-nook', 30),
  spot('cash-roof-3', 18, 11, 'view-corner', 20),
  spot('cash-roof-4', 5, 9, 'terrace', 30),
]);

/**
 * The building: every floor is `width` × `height` tiles. `floors` holds floors 1–4 in order, then the two
 * hidden floors (basement, roof). `entrance` is the lobby tile just inside the street doors, where a new
 * character first stands.
 */
export const OFFICE = Object.freeze({
  width: 20,
  height: 14,
  floors: Object.freeze([LOBBY, BONDS, OPTIONS, EXECUTIVE, BASEMENT, ROOF]),
  entrance: Object.freeze({ floorId: 'lobby', x: 9, y: 12 }),
});

/**
 * @param {'lobby'|'bonds'|'options'|'executive'|'basement'|'roof'} floorId
 * @returns {object} the Floor (see src/contracts.js)
 * @throws {RangeError} for an unknown id
 */
export function getFloor(floorId) {
  const found = OFFICE.floors.find((candidate) => candidate.id === floorId);
  if (!found) throw new RangeError(`getFloor: unknown floor "${floorId}"`);
  return found;
}

function thingAt(floor, x, y) {
  return floor.things.find((thing) => thing.x === x && thing.y === y) ?? null;
}

/**
 * @param {object} floor a Floor
 * @param {number} x tile column
 * @param {number} y tile row
 * @returns {boolean} false outside the grid, on a tile that cannot be walked on, or on a Thing's tile
 */
export function isWalkable(floor, x, y) {
  const tile = TILES[floor.rows[y]?.[x]];
  return tile !== undefined && tile.walkable && thingAt(floor, x, y) === null;
}

/**
 * @param {object} floor a Floor
 * @param {{ x: number, y: number }} position tile the player stands on
 * @param {'up'|'down'|'left'|'right'} direction
 * @returns {{ x: number, y: number }} the neighbouring tile, or the same position if that tile is not walkable
 */
export function step(floor, { x, y }, direction) {
  const { dx, dy } = DIRECTIONS[direction];
  return isWalkable(floor, x + dx, y + dy) ? { x: x + dx, y: y + dy } : { x, y };
}

function neighbours({ x, y }) {
  return Object.values(DIRECTIONS).map(({ dx, dy }) => ({ x: x + dx, y: y + dy }));
}

function inGrid(floor, { x, y }) {
  return floor.rows[y]?.[x] !== undefined;
}

function tileKey({ x, y }) {
  return `${x},${y}`;
}

/** The tiles a walk to `to` may end on: `to` itself if walkable, otherwise its walkable neighbours. */
function arrivalKeys(floor, to) {
  const ends = isWalkable(floor, to.x, to.y) ? [to] : neighbours(to).filter((tile) => isWalkable(floor, tile.x, tile.y));
  return new Set(ends.map(tileKey));
}

function pathTo(cameFrom, end) {
  const path = [];
  for (let tile = end; cameFrom.get(tileKey(tile)) !== null; tile = cameFrom.get(tileKey(tile))) path.unshift(tile);
  return path;
}

/**
 * Shortest walk in four directions (breadth-first search).
 * @param {object} floor a Floor
 * @param {{ x: number, y: number }} from tile the player stands on
 * @param {{ x: number, y: number }} to   tile to reach
 * @returns {Array<{ x: number, y: number }>|null} tiles to step through, without `from`, ending on `to`; if `to`
 *   is not walkable (a person, a desk, a wall), ending on the neighbour of `to` that is fewest steps away. [] if
 *   already there; null if `to` is outside the grid or cannot be reached.
 */
export function findPath(floor, from, to) {
  if (!inGrid(floor, to)) return null;
  const ends = arrivalKeys(floor, to);
  const cameFrom = new Map([[tileKey(from), null]]);
  const queue = [{ x: from.x, y: from.y }];
  for (let head = 0; head < queue.length; head += 1) {
    const tile = queue[head];
    if (ends.has(tileKey(tile))) return pathTo(cameFrom, tile);
    for (const next of neighbours(tile)) {
      if (isWalkable(floor, next.x, next.y) && !cameFrom.has(tileKey(next))) {
        cameFrom.set(tileKey(next), tile);
        queue.push(next);
      }
    }
  }
  return null;
}

/**
 * @param {object} floor a Floor
 * @param {{ x: number, y: number }} position tile the player stands on
 * @param {'up'|'down'|'left'|'right'} facing
 * @returns {object|null} the Thing on the tile the player faces; otherwise the first Thing on a neighbouring
 *   tile in the order up, right, down, left; otherwise null
 */
export function thingNear(floor, { x, y }, facing) {
  const order = [DIRECTIONS[facing], ...Object.values(DIRECTIONS)];
  for (const { dx, dy } of order) {
    const thing = thingAt(floor, x + dx, y + dy);
    if (thing) return thing;
  }
  return null;
}

/**
 * What the player would search by pressing the interact key here.
 * @param {object} floor a Floor
 * @param {{ x: number, y: number }} position tile the player stands on
 * @param {'up'|'down'|'left'|'right'} facing
 * @returns {{ x: number, y: number, furniture: string, spot: object|null }|null} the furniture tile the player
 *   faces (its TILES name, and the Spot on it if there is one); null if that tile is walkable, a wall, a window,
 *   the elevator, outside the grid or has a Thing on it
 */
export function searchTarget(floor, { x, y }, facing) {
  const target = { x: x + DIRECTIONS[facing].dx, y: y + DIRECTIONS[facing].dy };
  const char = floor.rows[target.y]?.[target.x];
  if (char === undefined || TILES[char].walkable || STRUCTURE.includes(char)) return null;
  if (thingAt(floor, target.x, target.y) !== null) return null;
  const found = floor.spots.find((item) => item.x === target.x && item.y === target.y) ?? null;
  return { ...target, furniture: TILES[char].name, spot: found };
}

/**
 * @param {object} floor a Floor
 * @param {{ x: number, y: number }} position tile the player stands on
 * @param {{ searched: string[] }} player
 * @returns {boolean} true if a spot that holds cash and has not been searched is within 2 tiles
 *   (|dx| + |dy| <= 2)
 */
export function spotNearby(floor, { x, y }, player) {
  return floor.spots.some((item) => item.amount > 0 && !player.searched.includes(item.id)
    && Math.abs(item.x - x) + Math.abs(item.y - y) <= NEARBY_TILES);
}

/**
 * Which floors the elevator will take the player to.
 * @param {{ unlocked: number[], best: object }} progress
 * @param {{ flags: string[] }} player
 * @returns {{ lobby: true, bonds: boolean, options: boolean, executive: boolean, basement: boolean,
 *   roof: boolean }} bonds: the player has the visitor badge; options: badge and level 4 passed; executive:
 *   badge and level 8 passed; basement: the flag 'basement-open'; roof: the flag 'roof-open'
 */
export function floorAccess(progress, player) {
  const bonds = player.flags.includes('badge');
  return {
    lobby: true,
    bonds,
    options: bonds && isDeskUnlocked(progress, 'options'),
    executive: bonds && isDeskUnlocked(progress, 'exam'),
    basement: player.flags.includes('basement-open'),
    roof: player.flags.includes('roof-open'),
  };
}

/** Why a floor that is on the panel is closed: what the player still has to get or pass. */
function closedReason(floorId, access) {
  if (!access.bonds) return 'badge';
  return floorId === 'options' ? 'bonds' : 'options';
}

/**
 * The elevator panel's buttons.
 * @param {{ unlocked: number[], best: object }} progress
 * @param {{ flags: string[] }} player
 * @returns {Array<{ floorId: string, label: string, open: boolean, reason: null|'badge'|'bonds'|'options' }>}
 *   top button first (roof, 4, 3, 2, 1, basement). A hidden floor is left out until it is open. reason says
 *   why a floor is closed: 'badge' (no visitor badge yet), 'bonds' (floor 3 needs the bond desk's four levels
 *   passed), 'options' (floor 4 needs the options desk's four levels passed); null when open.
 */
export function elevatorFloors(progress, player) {
  const access = floorAccess(progress, player);
  return [...OFFICE.floors]
    .sort((a, b) => b.number - a.number)
    .filter((candidate) => access[candidate.id] || !candidate.hidden)
    .map(({ id, label }) => ({
      floorId: id, label, open: access[id], reason: access[id] ? null : closedReason(id, access),
    }));
}

/**
 * @param {{ unlocked: number[], best: object }} progress
 * @param {{ flags: string[] }} player
 * @param {number} level 1–8 for a mentor's level, 9 for the final exam
 * @returns {boolean} 1–8: the player has the badge and the level is unlocked; 9: the executive floor is open;
 *   false for any other level
 */
export function levelOpen(progress, player, level) {
  if (level === 9) return floorAccess(progress, player).executive;
  return player.flags.includes('badge') && progress.unlocked.includes(level);
}
