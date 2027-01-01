import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  OFFICE, TILES, getFloor, isWalkable, step, findPath, thingNear, searchTarget, spotNearby, floorAccess,
  elevatorFloors, levelOpen,
} from '../src/game/office.js';

const FLOOR_IDS = ['lobby', 'bonds', 'options', 'executive', 'basement', 'roof'];
const NOBODY = { searched: [], flags: [] };
const BADGE = { searched: [], flags: ['badge'] };
const START = { unlocked: [1], best: {} };
const ALL_PASSED = { unlocked: [1, 2, 3, 4, 5, 6, 7, 8], best: { 8: 1 } };
const STRUCTURE = '#we';
const AROUND = [[0, -1], [1, 0], [0, 1], [-1, 0]];

/** A small floor for hand-checked cases. P = a person standing on a floor tile. */
function miniFloor(rows) {
  const things = [];
  const plain = rows.map((row, y) => [...row].map((char, x) => {
    if (char !== 'P') return char;
    things.push({ id: `person-${x}-${y}`, kind: 'person', x, y, role: 'colleague', level: null });
    return '.';
  }).join(''));
  return { id: 'mini', rows: plain, spawn: { x: 1, y: 1 }, things, spots: [] };
}

/** Independent check of path length: steps from `from` to every walkable tile, by repeated relaxation. */
function distances(floor, from) {
  const far = Infinity;
  const grid = floor.rows.map((row) => [...row].map(() => far));
  grid[from.y][from.x] = 0;
  for (let changed = true; changed;) {
    changed = false;
    for (let y = 0; y < grid.length; y += 1) {
      for (let x = 0; x < grid[y].length; x += 1) {
        if (!isWalkable(floor, x, y)) continue;
        const near = Math.min(...AROUND.map(([dx, dy]) => grid[y + dy]?.[x + dx] ?? far));
        if (near + 1 < grid[y][x]) { grid[y][x] = near + 1; changed = true; }
      }
    }
  }
  return grid;
}

function assertValidWalk(floor, from, path) {
  let at = from;
  for (const tile of path) {
    assert.equal(Math.abs(tile.x - at.x) + Math.abs(tile.y - at.y), 1, 'each step moves one tile');
    assert.ok(isWalkable(floor, tile.x, tile.y), `(${tile.x}, ${tile.y}) is walkable`);
    at = tile;
  }
  return at;
}

test('the building is six floors, each 20 x 14 tiles: floors 1-4, then the hidden basement and roof', () => {
  assert.equal(OFFICE.width, 20);
  assert.equal(OFFICE.height, 14);
  assert.deepEqual(OFFICE.floors.map((floor) => floor.id), FLOOR_IDS);
  assert.deepEqual(OFFICE.floors.map((floor) => floor.number), [1, 2, 3, 4, 0, 5]);
  assert.deepEqual(OFFICE.floors.map((floor) => floor.label), ['1', '2', '3', '4', 'B', 'R']);
  assert.deepEqual(OFFICE.floors.map((floor) => floor.hidden), [false, false, false, false, true, true]);
  for (const floor of OFFICE.floors) {
    assert.equal(typeof floor.name, 'string');
    assert.equal(floor.rows.length, 14, floor.id);
    for (const row of floor.rows) assert.equal(row.length, 20, `${floor.id}: "${row}"`);
    assert.equal(floor.pickups, undefined, 'cash is in furniture now');
  }
});

test('TILES has exactly the contract characters; only floor, carpet, chair and paving are walkable', () => {
  assert.deepEqual(Object.keys(TILES).sort(), [...'#w.,dcptskfbreong'].sort());
  const walkable = Object.keys(TILES).filter((char) => TILES[char].walkable);
  assert.deepEqual(walkable.sort(), ['.', ',', 'c', 'o'].sort());
  for (const tile of Object.values(TILES)) assert.equal(typeof tile.name, 'string');
  assert.deepEqual([TILES.o.name, TILES.n.name, TILES.g.name], ['paving', 'bench', 'planter']);
});

test('the roof is outdoors: paving, benches and planters appear there and nowhere else', () => {
  for (const floor of OFFICE.floors) {
    const chars = floor.rows.join('');
    if (floor.id === 'roof') {
      for (const char of 'ong') assert.ok(chars.includes(char), `roof has "${char}"`);
      assert.ok(!chars.includes('.') && !chars.includes(','), 'no indoor flooring on the roof');
    } else {
      for (const char of 'ong') assert.ok(!chars.includes(char), `${floor.id} has no "${char}"`);
    }
  }
});

test('maps use only TILES characters and the outer ring is wall, window or elevator door', () => {
  for (const floor of OFFICE.floors) {
    floor.rows.forEach((row, y) => [...row].forEach((char, x) => {
      assert.ok(Object.keys(TILES).includes(char), `${floor.id} (${x}, ${y}): "${char}"`);
      const onRing = x === 0 || y === 0 || x === 19 || y === 13;
      if (onRing) assert.ok('#we'.includes(char), `${floor.id} ring (${x}, ${y}): "${char}"`);
    }));
  }
});

test('the elevator door and the spawn below it are in the same place on every floor', () => {
  for (const floor of OFFICE.floors) {
    const elevators = floor.things.filter((thing) => thing.kind === 'elevator');
    assert.deepEqual(elevators.map((thing) => thing.id), [`elevator-${floor.id}`]);
    assert.deepEqual({ x: elevators[0].x, y: elevators[0].y }, { x: 9, y: 0 });
    assert.equal(floor.rows[0][9], 'e');
    assert.equal(floor.rows.join('').split('e').length - 1, 1, 'one elevator door tile');
    assert.deepEqual(floor.spawn, { x: 9, y: 1 });
    assert.ok(isWalkable(floor, floor.spawn.x, floor.spawn.y), `${floor.id} spawn`);
    assert.equal(thingNear(floor, floor.spawn, 'up'), elevators[0]);
  }
});

test('the entrance is a free lobby tile just inside the street doors, reachable from the elevator', () => {
  const { floorId, x, y } = OFFICE.entrance;
  assert.deepEqual(Object.keys(OFFICE.entrance), ['floorId', 'x', 'y']);
  assert.equal(floorId, 'lobby');
  const lobby = getFloor(floorId);
  assert.ok(isWalkable(lobby, x, y), 'walkable and not a Thing tile');
  assert.equal(y, 12, 'the row above the street wall');
  assert.equal(lobby.rows[13][x], '#', 'the doors are the solid section of the window wall');
  assert.ok('w'.includes(lobby.rows[13][x - 1]), 'with glass beside them');
  const path = findPath(lobby, lobby.spawn, OFFICE.entrance);
  assert.notEqual(path, null);
  assert.deepEqual(assertValidWalk(lobby, lobby.spawn, path), { x, y });
});

test('Things have valid shapes, unique ids, their own tile each, and stand on the right kind of tile', () => {
  const ids = OFFICE.floors.flatMap((floor) => floor.things.map((thing) => thing.id));
  assert.equal(new Set(ids).size, ids.length, 'ids unique in the building');
  const roles = ['recruiter', 'security', 'mentor', 'head', 'colleague', 'shopkeeper', 'coach', null];
  for (const floor of OFFICE.floors) {
    const tiles = floor.things.map((thing) => `${thing.x},${thing.y}`);
    assert.equal(new Set(tiles).size, tiles.length, `${floor.id}: one Thing per tile`);
    for (const thing of floor.things) {
      assert.deepEqual(Object.keys(thing), ['id', 'kind', 'x', 'y', 'role', 'level', 'stall'], thing.id);
      assert.ok(['person', 'elevator', 'shop', 'mirror'].includes(thing.kind), thing.id);
      assert.equal(thing.stall !== null, thing.kind === 'shop', `${thing.id}: only a shop has a stall`);
      assert.ok(roles.includes(thing.role), thing.id);
      const char = floor.rows[thing.y][thing.x];
      if (thing.kind === 'elevator') assert.equal(char, 'e', thing.id);
      else if (thing.kind === 'mirror') assert.equal(char, '#', `${thing.id} hangs on a wall`);
      else assert.ok(TILES[char].walkable, `${thing.id} stands on "${char}"`);
      assert.equal(isWalkable(floor, thing.x, thing.y), false, `${thing.id} blocks its tile`);
      if (thing.role === 'mentor') assert.ok(thing.level >= 1 && thing.level <= 8, thing.id);
      else assert.equal(thing.level, thing.role === 'head' ? 9 : null, thing.id);
    }
  }
});

test('each floor has the Things the story needs', () => {
  const count = (floor, role) => floor.things.filter((thing) => thing.role === role).length;
  const mentorLevels = (floor) => floor.things.filter((thing) => thing.role === 'mentor')
    .map((thing) => thing.level).sort();
  const ids = (floor) => floor.things.map((thing) => thing.id);
  const [lobby, bonds, options, executive, basement, roof] = OFFICE.floors;

  assert.equal(count(lobby, 'recruiter'), 1);
  assert.equal(count(lobby, 'security'), 1);
  assert.equal(lobby.things.filter((thing) => thing.kind === 'mirror').length, 1);
  assert.ok(count(lobby, 'colleague') >= 1);
  const coach = lobby.things.find((thing) => thing.id === 'coach');
  assert.deepEqual([coach.kind, coach.role], ['person', 'coach']);
  assert.equal(count(lobby, 'coach'), 1);

  // The four stalls (spec D): Rosa keeps the id 'shop' and is the tailor.
  const stalls = lobby.things.filter((thing) => thing.kind === 'shop');
  assert.deepEqual(stalls.map((thing) => [thing.id, thing.stall]).sort(), [
    ['accessories', 'accessories'], ['barber', 'barber'], ['merch', 'merch'], ['shop', 'tailor'],
  ]);
  for (const thing of stalls) assert.equal(thing.role, 'shopkeeper', thing.id);
  for (const floor of [bonds, options, executive, basement, roof]) {
    assert.equal(floor.things.filter((thing) => thing.kind === 'shop').length, 0, `${floor.id} has no stall`);
  }

  assert.deepEqual(mentorLevels(bonds), [1, 2, 3, 4]);
  assert.ok(count(bonds, 'colleague') >= 2);
  assert.deepEqual(mentorLevels(options), [5, 6, 7, 8]);
  assert.ok(count(options, 'colleague') >= 2);

  const heads = executive.things.filter((thing) => thing.role === 'head');
  assert.equal(heads.length, 1);
  assert.equal(heads[0].level, 9);
  assert.ok(count(executive, 'colleague') >= 1);
  for (const floor of [lobby, executive, basement, roof]) assert.deepEqual(mentorLevels(floor), [], floor.id);

  // The new people (spec B.1), each a colleague on the stated floor.
  for (const [floor, id] of [[executive, 'compliance'], [basement, 'mailroom'], [roof, 'analyst-roof']]) {
    const found = floor.things.find((thing) => thing.id === id);
    assert.ok(found, `${id} is on ${floor.id}`);
    assert.deepEqual([found.kind, found.role, found.level], ['person', 'colleague', null], id);
  }
  // Compliance sits in the boardroom: the carpeted room top-left, columns 1-6, rows 1-6.
  const compliance = executive.things.find((thing) => thing.id === 'compliance');
  assert.ok(compliance.x >= 1 && compliance.x <= 6 && compliance.y >= 1 && compliance.y <= 6);
  assert.deepEqual(ids(basement), ['elevator-basement', 'mailroom']);
  assert.deepEqual(ids(roof), ['elevator-roof', 'analyst-roof']);

  for (const floor of OFFICE.floors) {
    for (const thing of floor.things.filter((candidate) => candidate.role !== null && candidate.kind !== 'shop')) {
      assert.equal(thing.kind, 'person', thing.id);
    }
  }
});

test('mentors on a floor are spread out: no two share a row or a column', () => {
  for (const floor of [getFloor('bonds'), getFloor('options')]) {
    const mentors = floor.things.filter((thing) => thing.role === 'mentor');
    assert.equal(new Set(mentors.map((thing) => thing.x)).size, 4, `${floor.id} columns`);
    assert.equal(new Set(mentors.map((thing) => thing.y)).size, 4, `${floor.id} rows`);
  }
});

/** The legacy pickups: the same ids must hold the same amounts, so a legacy save keeps what it found. */
const LEGACY_CASH = {
  'cash-lobby-1': 5, 'cash-lobby-2': 20, 'cash-lobby-3': 10, 'cash-lobby-4': 5,
  'cash-bonds-1': 10, 'cash-bonds-2': 20, 'cash-bonds-3': 20, 'cash-bonds-4': 10,
  'cash-options-1': 20, 'cash-options-2': 20, 'cash-options-3': 20, 'cash-options-4': 10,
  'cash-executive-1': 20, 'cash-executive-2': 10, 'cash-executive-3': 20, 'cash-executive-4': 50,
};

/** Spec C, "Where the cash is": id -> [floor, room, furniture, dollars]. */
const SPEC_SPOTS = {
  'cash-lobby-1': ['lobby', 'reception', 'plant', 5],
  'cash-lobby-2': ['lobby', 'tailor', 'bookshelf', 20],
  'cash-lobby-3': ['lobby', 'window-corner', 'plant', 10],
  'cash-lobby-4': ['lobby', 'seating-right', 'sofa', 5],
  'cash-bonds-1': ['bonds', 'kitchen', 'kitchen counter', 10],
  'cash-bonds-2': ['bonds', 'meeting-room', 'table', 20],
  'cash-bonds-3': ['bonds', 'printer-corner', 'filing cabinet', 20],
  'cash-bonds-4': ['bonds', 'window', 'plant', 10],
  'cash-options-1': ['options', 'shelves-left', 'bookshelf', 20],
  'cash-options-2': ['options', 'quiet-room', 'sofa', 20],
  'cash-options-3': ['options', 'left-wall', 'plant', 20],
  'cash-options-4': ['options', 'window', 'plant', 10],
  'cash-executive-1': ['executive', 'boardroom', 'table', 20],
  'cash-executive-2': ['executive', 'assistant-office', 'filing cabinet', 10],
  'cash-executive-3': ['executive', 'waiting-area', 'sofa', 20],
  'cash-executive-4': ['executive', 'corner-office', 'sofa', 50],
  'cash-basement-1': ['basement', 'archive', 'filing cabinet', 30],
  'cash-basement-2': ['basement', 'mail-room', 'bookshelf', 20],
  'cash-roof-1': ['roof', 'terrace', 'planter', 20],
  'cash-roof-2': ['roof', 'stair-nook', 'bench', 30],
};

test('spots: valid shapes, unique ids, each on its own piece of furniture with no Thing on it', () => {
  const ids = OFFICE.floors.flatMap((floor) => floor.spots.map((spot) => spot.id));
  assert.equal(new Set(ids).size, ids.length);
  for (const floor of OFFICE.floors) {
    const tiles = floor.spots.map((spot) => `${spot.x},${spot.y}`);
    assert.equal(new Set(tiles).size, tiles.length, `${floor.id}: one spot per tile`);
    for (const spot of floor.spots) {
      assert.deepEqual(Object.keys(spot).sort(), ['amount', 'furniture', 'id', 'room', 'special', 'x', 'y'], spot.id);
      const char = floor.rows[spot.y][spot.x];
      assert.ok(!TILES[char].walkable && !STRUCTURE.includes(char), `${spot.id} is on furniture, not "${char}"`);
      assert.equal(spot.furniture, TILES[char].name, spot.id);
      assert.equal(floor.things.find((thing) => thing.x === spot.x && thing.y === spot.y), undefined, spot.id);
      assert.ok(typeof spot.room === 'string' && spot.room.length > 0, spot.id);
      assert.ok(Number.isInteger(spot.amount) && spot.amount >= 0 && spot.amount <= 100, spot.id);
      assert.equal(spot.special === null, spot.amount > 0, `${spot.id}: a special spot holds no cash`);
    }
    const cash = floor.spots.filter((spot) => spot.amount > 0);
    assert.ok(cash.length >= 3 && cash.length <= 5, `${floor.id}: 3-5 cash spots`);
  }
});

test('the 16 legacy cash ids keep their amounts, and the spec C table is matched spot for spot', () => {
  const spots = OFFICE.floors.flatMap((floor) => floor.spots.map((spot) => ({ ...spot, floorId: floor.id })));
  for (const id of Object.keys(LEGACY_CASH)) {
    assert.equal(spots.find((spot) => spot.id === id).amount, LEGACY_CASH[id], id);
  }
  for (const id of Object.keys(SPEC_SPOTS)) {
    const spot = spots.find((candidate) => candidate.id === id);
    assert.deepEqual([spot.floorId, spot.room, spot.furniture, spot.amount], SPEC_SPOTS[id], id);
  }
  // Found cash added in the two hidden places to re-balance the economy.
  const extra = spots.filter((spot) => spot.amount > 0 && SPEC_SPOTS[spot.id] === undefined);
  assert.deepEqual(extra.map((spot) => [spot.id, spot.floorId, spot.room, spot.furniture, spot.amount]), [
    ['cash-basement-3', 'basement', 'archive', 'bookshelf', 30],
    ['cash-basement-4', 'basement', 'break-room', 'sofa', 20],
    ['cash-roof-3', 'roof', 'view-corner', 'planter', 20],
    ['cash-roof-4', 'roof', 'terrace', 'bench', 30],
  ]);
});

test('the two special spots: the floor 2 printer and the right-hand end of the floor 3 bookshelf wall', () => {
  const special = OFFICE.floors.flatMap((floor) => floor.spots.filter((spot) => spot.special !== null)
    .map((spot) => [floor.id, spot.id, spot.special, spot.room, spot.furniture, spot.amount]));
  assert.deepEqual(special, [
    ['bonds', 'printer', 'printer', 'printer-corner', 'filing cabinet', 0],
    ['options', 'roof-door', 'roof-door', 'shelves-right', 'bookshelf', 0],
  ]);
  const options = getFloor('options');
  const door = options.spots.find((spot) => spot.id === 'roof-door');
  const shelves = [...options.rows[door.y]].map((char, x) => (char === 'b' ? x : -1)).filter((x) => x >= 0);
  assert.equal(door.y, 1, 'on the elevator wall');
  assert.equal(door.x, Math.max(...shelves), 'the last bookshelf on the right');
  const left = options.spots.find((spot) => spot.id === 'cash-options-1');
  assert.ok(left.y === 1 && left.x < 9, 'the cash bookshelf is left of the elevator');
  // The printer and the cash cabinet are different cabinets in the same corner.
  const bonds = getFloor('bonds');
  const printer = bonds.spots.find((spot) => spot.id === 'printer');
  const cabinet = bonds.spots.find((spot) => spot.id === 'cash-bonds-3');
  assert.notDeepEqual([printer.x, printer.y], [cabinet.x, cabinet.y]);
});

test('every Thing and every spot can be reached from the spawn, by a shortest valid walk', () => {
  for (const floor of OFFICE.floors) {
    const steps = distances(floor, floor.spawn);
    for (const target of [...floor.things, ...floor.spots]) {
      const path = findPath(floor, floor.spawn, target);
      assert.notEqual(path, null, `${target.id} is reachable`);
      const end = assertValidWalk(floor, floor.spawn, path);
      assert.equal(Math.abs(end.x - target.x) + Math.abs(end.y - target.y), 1, `${target.id}: ends next to it`);
      const best = Math.min(...AROUND.map(([dx, dy]) => steps[target.y + dy]?.[target.x + dx] ?? Infinity));
      assert.equal(path.length, best, `${target.id}: shortest`);
    }
    // Standing on the tile the walk ends on and facing the spot, the search finds it.
    for (const spot of floor.spots) {
      const path = findPath(floor, floor.spawn, spot);
      const end = path.length > 0 ? path[path.length - 1] : floor.spawn;
      const facing = ['up', 'right', 'down', 'left'][AROUND.findIndex(([dx, dy]) => end.x + dx === spot.x && end.y + dy === spot.y)];
      assert.equal(searchTarget(floor, end, facing).spot, spot, spot.id);
    }
  }
});

test('every walkable tile on every floor can be reached from the spawn (no sealed pockets)', () => {
  for (const floor of OFFICE.floors) {
    const steps = distances(floor, floor.spawn);
    floor.rows.forEach((row, y) => [...row].forEach((_, x) => {
      if (isWalkable(floor, x, y)) assert.ok(Number.isFinite(steps[y][x]), `${floor.id} (${x}, ${y})`);
    }));
  }
});

test('getFloor returns the floor and throws RangeError for an unknown id', () => {
  for (const id of FLOOR_IDS) assert.equal(getFloor(id).id, id);
  assert.throws(() => getFloor('attic'), RangeError);
  assert.throws(() => getFloor(undefined), RangeError);
});

test('isWalkable: floor, carpet and chairs only; not furniture, walls, Things or outside the grid', () => {
  const lobby = getFloor('lobby');
  assert.equal(isWalkable(lobby, 9, 1), true);    // floor
  assert.equal(isWalkable(lobby, 3, 8), true);    // carpet
  assert.equal(isWalkable(getFloor('bonds'), 3, 6), true); // an empty chair
  assert.equal(isWalkable(lobby, 3, 3), false);   // reception counter
  assert.equal(isWalkable(lobby, 1, 1), false);   // plant
  assert.equal(isWalkable(lobby, 0, 5), false);   // wall
  assert.equal(isWalkable(lobby, 9, 0), false);   // elevator door
  assert.equal(isWalkable(lobby, 8, 8), false);   // the recruiter stands here
  assert.equal(isWalkable(getFloor('roof'), 3, 3), true);   // paving
  assert.equal(isWalkable(getFloor('roof'), 3, 4), false);  // planter
  assert.equal(isWalkable(getFloor('roof'), 5, 9), false);  // bench
  assert.equal(isWalkable(lobby, 5, 3), false);   // security sits on this chair
  for (const [x, y] of [[-1, 1], [20, 1], [9, -1], [9, 14], [0.5, 1], [NaN, 1]]) {
    assert.equal(isWalkable(lobby, x, y), false, `(${x}, ${y})`);
  }
});

test('step moves one tile, or stays put when the way is blocked', () => {
  const lobby = getFloor('lobby');
  assert.deepEqual(step(lobby, { x: 9, y: 1 }, 'down'), { x: 9, y: 2 });
  assert.deepEqual(step(lobby, { x: 9, y: 1 }, 'left'), { x: 8, y: 1 });
  assert.deepEqual(step(lobby, { x: 9, y: 1 }, 'right'), { x: 10, y: 1 });
  assert.deepEqual(step(lobby, { x: 9, y: 2 }, 'up'), { x: 9, y: 1 });
  assert.deepEqual(step(lobby, { x: 9, y: 1 }, 'up'), { x: 9, y: 1 });   // the elevator
  assert.deepEqual(step(lobby, { x: 8, y: 7 }, 'down'), { x: 8, y: 7 }); // the recruiter
  assert.deepEqual(step(lobby, { x: 1, y: 2 }, 'left'), { x: 1, y: 2 }); // the wall
  const position = { x: 9, y: 1 };
  step(lobby, position, 'down');
  assert.deepEqual(position, { x: 9, y: 1 }, 'input not mutated');
});

test('findPath: hand-checked routes on a small floor', () => {
  const mini = miniFloor([
    '#######',
    '#..#..#',
    '#.##.P#',
    '#.....#',
    '#######',
  ]);
  // Round the wall: down, down, right x3, up, up is the only shortest route from (1,1) to (4,1): 7 steps.
  assert.deepEqual(findPath(mini, { x: 1, y: 1 }, { x: 4, y: 1 }), [
    { x: 1, y: 2 }, { x: 1, y: 3 }, { x: 2, y: 3 }, { x: 3, y: 3 }, { x: 4, y: 3 }, { x: 4, y: 2 }, { x: 4, y: 1 },
  ]);
  assert.deepEqual(findPath(mini, { x: 1, y: 1 }, { x: 2, y: 1 }), [{ x: 2, y: 1 }]);
  assert.deepEqual(findPath(mini, { x: 1, y: 1 }, { x: 1, y: 1 }), [], 'already there');
});

test('findPath: a blocked target ends on its nearest walkable neighbour', () => {
  const mini = miniFloor([
    '#######',
    '#..#..#',
    '#.##.P#',
    '#.....#',
    '#######',
  ]);
  // The person at (5,2) has neighbours (5,1), (4,2), (5,3); from (1,1), (4,2) is 6 steps away, (5,3) is 6 and
  // (5,1) is 8, so the walk is 6 steps and ends on one of the first two.
  const toPerson = findPath(mini, { x: 1, y: 1 }, { x: 5, y: 2 });
  assert.equal(toPerson.length, 6);
  assert.ok([{ x: 4, y: 2 }, { x: 5, y: 3 }].some((end) => end.x === toPerson[5].x && end.y === toPerson[5].y));
  assertValidWalk(mini, { x: 1, y: 1 }, toPerson);
  // A wall tile: (3,1) is touched by (2,1) and (4,1); (2,1) is 1 step away.
  assert.deepEqual(findPath(mini, { x: 1, y: 1 }, { x: 3, y: 1 }), [{ x: 2, y: 1 }]);
  // Already next to the blocked target.
  assert.deepEqual(findPath(mini, { x: 5, y: 1 }, { x: 5, y: 2 }), []);
  assert.deepEqual(findPath(mini, { x: 2, y: 1 }, { x: 3, y: 1 }), []);
});

test('findPath: null when the target cannot be reached or is outside the grid', () => {
  const sealed = miniFloor([
    '#######',
    '#..#..#',
    '#..#.P#',
    '#..##.#',
    '#######',
  ]);
  assert.equal(findPath(sealed, { x: 1, y: 1 }, { x: 4, y: 1 }), null, 'a walled-off tile');
  assert.equal(findPath(sealed, { x: 1, y: 1 }, { x: 5, y: 2 }), null, 'a person in a walled-off room');
  assert.equal(findPath(sealed, { x: 1, y: 1 }, { x: 0, y: 0 }), null, 'a corner wall with no walkable neighbour');
  assert.equal(findPath(sealed, { x: 4, y: 1 }, { x: 5, y: 3 }), null, 'a tile shut in by a person');
  assert.equal(findPath(sealed, { x: 1, y: 1 }, { x: -1, y: 1 }), null, 'outside the grid');
  assert.equal(findPath(sealed, { x: 1, y: 1 }, { x: 1, y: 9 }), null, 'outside the grid');
});

test('findPath does not mutate the floor or its arguments', () => {
  const lobby = getFloor('lobby');
  const from = { x: 9, y: 1 };
  const to = { x: 1, y: 12 };
  const before = JSON.stringify(lobby);
  findPath(lobby, from, to);
  assert.equal(JSON.stringify(lobby), before);
  assert.deepEqual([from, to], [{ x: 9, y: 1 }, { x: 1, y: 12 }]);
});

test('thingNear: the faced Thing first, then up, right, down, left, else null', () => {
  const mini = miniFloor([
    '#####',
    '#.P.#',
    '#P.P#',
    '#.P.#',
    '#####',
  ]);
  const centre = { x: 2, y: 2 };
  assert.equal(thingNear(mini, centre, 'up').id, 'person-2-1');
  assert.equal(thingNear(mini, centre, 'right').id, 'person-3-2');
  assert.equal(thingNear(mini, centre, 'down').id, 'person-2-3');
  assert.equal(thingNear(mini, centre, 'left').id, 'person-1-2');

  // Facing a wall: fall back in the fixed order. At (1,1): up and left are walls, right is (2,1), down is (1,2).
  assert.equal(thingNear(mini, { x: 1, y: 1 }, 'up').id, 'person-2-1', 'right comes before down');
  assert.equal(thingNear(mini, { x: 1, y: 1 }, 'down').id, 'person-1-2', 'the faced tile wins');
  // At (3,3): up is (3,2), left is (2,3); facing right (a wall), up comes first.
  assert.equal(thingNear(mini, { x: 3, y: 3 }, 'right').id, 'person-3-2');
  // At (1,3): up is (1,2), right is (2,3); facing down (a wall), up comes first.
  assert.equal(thingNear(mini, { x: 1, y: 3 }, 'down').id, 'person-1-2');
  // At (3,1): down is (3,2), left is (2,1); facing up (a wall), down comes first.
  assert.equal(thingNear(mini, { x: 3, y: 1 }, 'up').id, 'person-3-2');

  const lobby = getFloor('lobby');
  assert.equal(thingNear(lobby, { x: 9, y: 4 }, 'up'), null);
  assert.equal(thingNear(lobby, { x: 18, y: 3 }, 'down').id, 'mirror', 'a mirror on the wall beside you');
  assert.equal(thingNear(lobby, { x: 5, y: 4 }, 'left').id, 'security');
});

test('searchTarget: the furniture tile the player faces, with its spot if it has one', () => {
  const lobby = getFloor('lobby');
  const plant = lobby.spots.find((spot) => spot.id === 'cash-lobby-1');
  assert.deepEqual([plant.x, plant.y], [2, 3]);
  // Facing the plant beside reception from each side it can be reached from.
  assert.deepEqual(searchTarget(lobby, { x: 2, y: 2 }, 'down'), { x: 2, y: 3, furniture: 'plant', spot: plant });
  assert.deepEqual(searchTarget(lobby, { x: 1, y: 3 }, 'right'), { x: 2, y: 3, furniture: 'plant', spot: plant });
  assert.equal(searchTarget(lobby, { x: 2, y: 4 }, 'up').spot, plant);
  // Only the faced tile counts: standing beside the plant but facing away finds nothing or something else.
  assert.equal(searchTarget(lobby, { x: 2, y: 2 }, 'up'), null, 'floor');
  assert.equal(searchTarget(lobby, { x: 1, y: 3 }, 'left'), null, 'wall');
  // Any furniture can be searched; most holds nothing.
  assert.deepEqual(searchTarget(lobby, { x: 1, y: 2 }, 'up'), { x: 1, y: 1, furniture: 'plant', spot: null });
  assert.deepEqual(searchTarget(lobby, { x: 4, y: 4 }, 'up'), { x: 4, y: 3, furniture: 'reception counter', spot: null });
  // Not furniture: a window, the elevator door, walkable floor, a chair, outside the grid.
  assert.equal(searchTarget(lobby, { x: 3, y: 12 }, 'down'), null, 'window');
  assert.equal(searchTarget(lobby, { x: 9, y: 1 }, 'up'), null, 'elevator');
  assert.equal(searchTarget(lobby, { x: 9, y: 4 }, 'down'), null, 'floor');
  assert.equal(searchTarget(lobby, { x: 2, y: 7 }, 'up'), null, 'an empty chair is walkable, not searched');
  assert.equal(searchTarget(lobby, { x: 0, y: 0 }, 'up'), null, 'outside the grid');
  // A person is talked to, not searched: security sits in the counter at (5,3), the mirror hangs at (19,3).
  assert.equal(searchTarget(lobby, { x: 5, y: 4 }, 'up'), null);
  assert.equal(searchTarget(lobby, { x: 18, y: 3 }, 'right'), null);
  // Special spots are returned like any other.
  const bonds = getFloor('bonds');
  assert.equal(searchTarget(bonds, { x: 17, y: 10 }, 'right').spot.special, 'printer');
  const position = { x: 2, y: 2 };
  searchTarget(lobby, position, 'down');
  assert.deepEqual(position, { x: 2, y: 2 }, 'input not mutated');
});

test('spotNearby is true within 2 tiles (|dx| + |dy| <= 2) of unsearched cash only', () => {
  const lobby = getFloor('lobby');
  const corner = lobby.spots.find((spot) => spot.id === 'cash-lobby-3');
  assert.deepEqual({ x: corner.x, y: corner.y }, { x: 1, y: 12 });
  assert.equal(spotNearby(lobby, { x: 1, y: 11 }, NOBODY), true);  // distance 1
  assert.equal(spotNearby(lobby, { x: 1, y: 10 }, NOBODY), true);  // 2
  assert.equal(spotNearby(lobby, { x: 2, y: 11 }, NOBODY), true);  // 1 + 1
  assert.equal(spotNearby(lobby, { x: 3, y: 12 }, NOBODY), true);  // 2
  assert.equal(spotNearby(lobby, { x: 1, y: 9 }, NOBODY), false);  // 3
  assert.equal(spotNearby(lobby, { x: 3, y: 11 }, NOBODY), false); // 2 + 1
  assert.equal(spotNearby(lobby, { x: 1, y: 10 }, { searched: [corner.id] }), false);
  assert.equal(spotNearby(lobby, { x: 9, y: 5 }, NOBODY), false);
  // A special spot holds no cash, so it never triggers the hint: (17,10) is next to the printer at (18,10) and
  // 3 tiles from the cash cabinet at (16,12).
  const bonds = getFloor('bonds');
  assert.equal(spotNearby(bonds, { x: 17, y: 10 }, NOBODY), false);
  assert.equal(spotNearby(bonds, { x: 16, y: 11 }, NOBODY), true, 'the cash cabinet');
});

test('floorAccess: the badge opens floor 2, level 4 passed opens floor 3, level 8 passed opens floor 4', () => {
  const closed = { basement: false, roof: false };
  const bondsDone = { unlocked: [1, 2, 3, 4, 5], best: { 1: 8, 2: 8, 3: 3, 4: 3 } };

  assert.deepEqual(floorAccess(START, NOBODY), { lobby: true, bonds: false, options: false, executive: false, ...closed });
  assert.deepEqual(floorAccess(START, BADGE), { lobby: true, bonds: true, options: false, executive: false, ...closed });
  assert.deepEqual(floorAccess(bondsDone, BADGE), { lobby: true, bonds: true, options: true, executive: false, ...closed });
  assert.deepEqual(floorAccess(ALL_PASSED, BADGE), { lobby: true, bonds: true, options: true, executive: true, ...closed });
  // An old save with everything passed still needs the badge from the recruiter.
  assert.deepEqual(floorAccess(ALL_PASSED, NOBODY), { lobby: true, bonds: false, options: false, executive: false, ...closed });
  // Level 8 unlocked but not yet passed does not open floor 4.
  const eightOpen = { unlocked: [1, 2, 3, 4, 5, 6, 7, 8], best: { 8: 0 } };
  assert.equal(floorAccess(eightOpen, BADGE).executive, false);
});

test('floorAccess: the hidden floors open by their own flags and nothing else', () => {
  assert.deepEqual(floorAccess(ALL_PASSED, BADGE).basement, false, 'passing everything does not reveal them');
  assert.deepEqual(floorAccess(ALL_PASSED, BADGE).roof, false);
  const basement = floorAccess(START, { flags: ['badge', 'basement-open'] });
  assert.deepEqual([basement.basement, basement.roof], [true, false]);
  const roof = floorAccess(START, { flags: ['badge', 'roof-open'] });
  assert.deepEqual([roof.basement, roof.roof], [false, true]);
  assert.equal(floorAccess(START, { flags: ['badge', 'roof-told'] }).roof, false, 'hearing about the stairs is not enough');
});

test('elevatorFloors: panel order top to bottom, hidden floors left out until open, reasons for closed floors', () => {
  const row = (floorId, label, open, reason) => ({ floorId, label, open, reason });
  assert.deepEqual(elevatorFloors(START, NOBODY), [
    row('executive', '4', false, 'badge'), row('options', '3', false, 'badge'), row('bonds', '2', false, 'badge'),
    row('lobby', '1', true, null),
  ]);
  assert.deepEqual(elevatorFloors(START, BADGE), [
    row('executive', '4', false, 'options'), row('options', '3', false, 'bonds'), row('bonds', '2', true, null),
    row('lobby', '1', true, null),
  ]);
  const bondsDone = { unlocked: [1, 2, 3, 4, 5], best: {} };
  assert.deepEqual(elevatorFloors(bondsDone, BADGE).map((floor) => [floor.label, floor.open, floor.reason]), [
    ['4', false, 'options'], ['3', true, null], ['2', true, null], ['1', true, null],
  ]);
  assert.deepEqual(elevatorFloors(ALL_PASSED, BADGE).map((floor) => [floor.label, floor.open]), [
    ['4', true], ['3', true], ['2', true], ['1', true],
  ]);
  // Hidden floors appear only once open: the basement at the bottom, the roof at the top.
  const both = { flags: ['badge', 'basement-open', 'roof-open'] };
  assert.deepEqual(elevatorFloors(ALL_PASSED, both).map((floor) => floor.label), ['R', '4', '3', '2', '1', 'B']);
  assert.deepEqual(elevatorFloors(ALL_PASSED, both).map((floor) => floor.open), [true, true, true, true, true, true]);
  assert.deepEqual(elevatorFloors(START, { flags: ['badge', 'basement-open'] }).map((floor) => floor.label),
    ['4', '3', '2', '1', 'B']);
  assert.deepEqual(elevatorFloors(ALL_PASSED, { flags: ['badge', 'roof-open'] }).map((floor) => floor.label),
    ['R', '4', '3', '2', '1']);
  for (const floor of elevatorFloors(ALL_PASSED, both)) assert.equal(getFloor(floor.floorId).label, floor.label);
});

test('levelOpen: a mentor level needs the badge and the level unlocked; the exam needs floor 4', () => {
  const progress = { unlocked: [1, 2, 3], best: { 1: 9, 2: 9 } };
  assert.equal(levelOpen(progress, BADGE, 1), true);
  assert.equal(levelOpen(progress, BADGE, 3), true);
  assert.equal(levelOpen(progress, BADGE, 4), false);
  assert.equal(levelOpen(progress, NOBODY, 1), false, 'no badge');
  assert.equal(levelOpen(progress, BADGE, 9), false);
  assert.equal(levelOpen(progress, BADGE, 0), false);
  assert.equal(levelOpen(progress, BADGE, 10), false);

  const finished = { unlocked: [1, 2, 3, 4, 5, 6, 7, 8], best: { 8: 2 } };
  assert.equal(levelOpen(finished, BADGE, 9), true);
  assert.equal(levelOpen(finished, BADGE, 8), true);
  assert.equal(levelOpen(finished, NOBODY, 9), false, 'no badge');
});
