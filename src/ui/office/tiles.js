/**
 * The office itself, drawn in code as pixel art (fillRect only): floors, walls, windows and every piece of
 * furniture in TILES. paintFloor draws one whole floor once; the renderer keeps the picture and draws people on
 * top. One art pixel is one unit of the context; a tile is 16 × 16 art pixels.
 *
 * Every painter takes the Scene first (see createScene): the floor, its palette and the drawing helpers.
 *
 * Seen from above and slightly from the front: a wall shows its top, and a front face wherever the tile south of
 * it is open. Each floor has its own palette (PALETTES) so going up changes the mood: marble and daylight in the
 * lobby, cool carpet tiles on the bond desk, a sunset on the options desk, wood and the city at night upstairs,
 * dim dusty concrete in the basement and open sky on the roof.
 */
import { OFFICE } from '../../contracts.js';

export const TILE = 16;

const WALL_LIKE = '#we';
const SCREEN_BEZEL = '#11161d';
const SCREEN_GLASS = '#0c1f2c';
const CHART_GAIN = '#3ccf7a';
const CHART_LOSS = '#ff6b6b';
const CHART_AMBER = '#f5c451';
const CHART_BLUE = '#58a6ff';
const PAPER = '#f4f1e6';
const STEEL = '#aab4c0';
const POT = ['#cf7a48', '#b5653a', '#8f4c2a'];
const LEAF = ['#1f6b3a', '#2f8f4e', '#58b96b'];
const BOOKS = ['#c0392b', '#2d6cdf', '#e0b040', '#2f8f4e', '#8e5bb5', '#e8e2d0', '#d9577a', '#3a8fa0'];

const PALETTES = {
  lobby: {
    floorStyle: 'marble',
    floor: ['#d3c8b2', '#c8bca5', '#b7aa92'],
    carpet: ['#2f6f73', '#d8b55a', '#3a8185'],
    wallTop: '#1d2a3a', wallTopLight: '#33475e', wallFace: '#3b5269', wallTrim: '#d8b55a', baseboard: '#223142',
    desk: ['#9a7350', '#6f5138'], table: ['#9a7350', '#6f5138'], chair: ['#4a6fa5', '#6b90c4', '#2c456b'],
    sofa: ['#b5533c', '#8a3c2b', '#cf6d55'], shelf: ['#6f5138', '#3e2d20', '#9a7350'],
    counter: ['#e6dcc6', '#7a5a3e', '#d8b55a'],
    sky: ['#9fd0ee', '#c3e3f5', '#dff0f8'], skyline: ['#b59c84', '#94806c'], street: true, lit: false,
    light: 'rgba(255, 244, 200, 0.16)', frame: '#d8b55a',
  },
  bonds: {
    floorStyle: 'tiles',
    floor: ['#465a70', '#4c6178', '#3d5065'],
    carpet: ['#34506b', '#6f8fb0', '#3c5b79'],
    wallTop: '#1b2633', wallTopLight: '#334558', wallFace: '#52687f', wallTrim: '#8fa6bd', baseboard: '#2a3848',
    desk: ['#c2a57c', '#8d744f'], table: ['#c2a57c', '#8d744f'], chair: ['#2f9486', '#4fb8a8', '#1d5f57'],
    sofa: ['#4f78a8', '#385a82', '#6b94c4'], shelf: ['#7a6348', '#3b3024', '#a38663'],
    counter: ['#dfe4ea', '#7d8794', '#aab4c0'],
    sky: ['#6fb3e8', '#9dcdf2', '#cbe5f7'], skyline: ['#7d97b3', '#5d7896'], street: false, lit: false,
    light: 'rgba(210, 235, 255, 0.13)', frame: '#8fa6bd',
  },
  options: {
    floorStyle: 'fleck',
    floor: ['#3a3547', '#443e54', '#322d3e'],
    carpet: ['#6b3f5f', '#e08a4f', '#7a4a6d'],
    wallTop: '#191624', wallTopLight: '#342e48', wallFace: '#4a4163', wallTrim: '#e08a4f', baseboard: '#262035',
    desk: ['#5b5470', '#3d3850'], table: ['#7a5a4a', '#573f33'], chair: ['#b0507a', '#cf7398', '#6e2d4a'],
    sofa: ['#3f9aa0', '#2a6f74', '#62bcc2'], shelf: ['#5a4336', '#2c211b', '#7e604e'],
    counter: ['#d6cfe0', '#6a6280', '#e08a4f'],
    sky: ['#f2a65a', '#ef7f5f', '#c9577a'], skyline: ['#5a3a66', '#3d2749'], street: false, lit: true,
    light: 'rgba(255, 170, 110, 0.15)', frame: '#e08a4f',
  },
  executive: {
    floorStyle: 'wood',
    floor: ['#7a5638', '#86603f', '#5f422b'],
    carpet: ['#1f4d3f', '#d8b55a', '#27604f'],
    wallTop: '#1a1410', wallTopLight: '#3a2c20', wallFace: '#4f382a', wallTrim: '#d8b55a', baseboard: '#2b1f17',
    desk: ['#6b3a26', '#472417'], table: ['#6b3a26', '#472417'], chair: ['#b07f52', '#cf9f70', '#6e4a2c'],
    sofa: ['#7a2f3a', '#56202a', '#9a4552'], shelf: ['#472417', '#22120b', '#6b3a26'],
    counter: ['#e6dcc6', '#6b3a26', '#d8b55a'],
    sky: ['#0d1430', '#141d44', '#22295a'], skyline: ['#1b2248', '#0b1026'], street: false, lit: true,
    light: 'rgba(150, 170, 255, 0.08)', frame: '#d8b55a',
  },
  basement: {
    floorStyle: 'concrete',
    floor: ['#56534e', '#5e5b55', '#45423e'],
    carpet: ['#4a4038', '#7a6a55', '#56493f'],
    wallTop: '#1c1b1a', wallTopLight: '#3a3835', wallFace: '#4b4843', wallTrim: '#8a8172', baseboard: '#2a2826',
    desk: ['#7d6a52', '#55473a'], table: ['#7d6a52', '#55473a'], chair: ['#6f7a4f', '#8f9a68', '#454d30'],
    sofa: ['#7a6a4a', '#574a33', '#968561'], shelf: ['#5a5040', '#2a251d', '#7a6d57'],
    counter: ['#b9b2a2', '#5d564a', '#8a8172'],
    sky: ['#1c1b1a', '#1c1b1a', '#1c1b1a'], skyline: ['#1c1b1a', '#1c1b1a'], street: false, lit: false,
    light: 'rgba(0, 0, 0, 0)', frame: '#8a8172',
  },
  roof: {
    floorStyle: 'paving',
    floor: ['#b9b4a8', '#c4bfb3', '#9b968b'],
    carpet: ['#b9b4a8', '#c4bfb3', '#9b968b'],
    wallTop: '#6f6a62', wallTopLight: '#8f8a80', wallFace: '#8a8378', wallTrim: '#d9d3c4', baseboard: '#5a554e',
    desk: ['#8a6a48', '#5f4830'], table: ['#e9e4d8', '#aaa499'], chair: ['#3f8f8a', '#62b5ae', '#2a615e'],
    sofa: ['#8a6a48', '#5f4830', '#a98560'], shelf: ['#5a5040', '#2a251d', '#7a6d57'],
    counter: ['#d9d3c4', '#8a8378', '#b9b4a8'],
    sky: ['#6db7ee', '#9fd2f5', '#d6edfa'], skyline: ['#8fa4ba', '#74899f'], street: false, lit: false,
    light: 'rgba(255, 250, 220, 0.12)', frame: '#d9d3c4',
  },
};

/** 3 × 5 pixel letters for the signs on the walls: 15 bits per glyph, row by row. */
const GLYPHS = {
  T: '111010010010010', A: '010101111101101', L: '100100100100111', G: '011100101101011', R: '110101110101101',
  S: '011100010001110', '&': '010101010101011', W: '101101101111101', E: '111100110100111', N: '110101101101101',
  H: '101101111101101', O: '010101101101010', P: '110101110100100', ' ': '000000000000000',
  1: '010110010010111', 2: '110001010100111', 3: '110001010001110', 4: '101101111001001',
  B: '110101110101110', I: '111010010010111', M: '101111111101101', C: '011100100100011',
};

/** A small repeatable number for a tile, so decoration varies but never changes between draws. */
function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) >>> 0;
  h = ((h ^ (h >>> 13)) * 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/* ---------- The scene: one floor, its palette and the helpers every painter uses ---------- */

/**
 * The furniture of each lobby stall, by tile ("x,y"): the tailor's shelves, the barber's mirror wall and chair,
 * the accessories stand's display cases and the merch tables. Each is drawn as that stall's own furniture.
 */
const STALL_TILES = {
  '14,1': 'tailor', '15,1': 'tailor', '16,1': 'tailor', '17,1': 'tailor',
  '1,5': 'barber', '1,6': 'barber', '2,6': 'barber',
  '17,6': 'accessories', '18,6': 'accessories',
  '5,12': 'merch', '6,12': 'merch',
};
const WREN_GREEN = '#1f6b4f';
const WREN_GOLD = '#e0b040';

/** The firm's mark, a small gold wren: 4 × 3 art pixels with its top-left corner at (x, y). */
function wren(p, x, y) {
  p(x + 1, y, 2, 1, WREN_GOLD);
  p(x, y + 1, 3, 1, WREN_GOLD);
  p(x + 3, y, 1, 1, WREN_GOLD);
  p(x + 1, y + 2, 1, 1, WREN_GOLD);
}

/**
 * What lies under each tile: 'floor', 'carpet' or null (walls). Furniture takes after the open tiles around it,
 * so a table on a rug stands on the rug.
 */
function groundUnder(floor, eachTile) {
  const kindOf = (c) => (c === '.' || c === 'o' ? 'floor' : c === ',' ? 'carpet' : null);
  const under = floor.rows.map((row) => [...row].map(kindOf));
  for (let round = 0; round < 6; round += 1) {
    const next = under.map((row) => [...row]);
    eachTile((x, y, c) => {
      if (under[y][x] || WALL_LIKE.includes(c)) return;
      const near = [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]) => under[y + dy] && under[y + dy][x + dx]);
      const carpets = near.filter((kind) => kind === 'carpet').length;
      const floors = near.filter((kind) => kind === 'floor').length;
      if (carpets + floors > 0) next[y][x] = carpets > floors ? 'carpet' : 'floor';
    });
    next.forEach((row, y) => { under[y] = row; });
  }
  return under;
}

/**
 * @returns {object} the Scene: { floor, pal, width, height, under, at(x, y) (the map character; wall outside the
 *   grid), wallLike(x, y), onRing(x, y) (on the outer wall), isCarpet(x, y), stallAt(x, y), specialAt(x, y),
 *   fill(x, y, w, h, color) in art pixels, tile(tx, ty) (a painter p(x, y, w, h, color) in that tile's own
 *   16 × 16 pixels), eachTile(fn(x, y, character)) }
 */
function createScene(ctx, floor) {
  const { width, height } = OFFICE;
  const at = (x, y) => (floor.rows[y] && floor.rows[y][x]) || '#';
  const fill = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const eachTile = (fn) => {
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) fn(x, y, at(x, y));
  };
  const under = groundUnder(floor, eachTile);
  return {
    floor,
    pal: PALETTES[floor.id],
    width,
    height,
    under,
    at,
    fill,
    eachTile,
    wallLike: (x, y) => WALL_LIKE.includes(at(x, y)),
    onRing: (x, y) => x === 0 || y === 0 || x === width - 1 || y === height - 1,
    isCarpet: (x, y) => Boolean(under[y]) && under[y][x] === 'carpet',
    /** The lobby stall a tile belongs to ('tailor' | 'barber' | 'accessories' | 'merch'), or null. */
    stallAt: (x, y) => (floor.id === 'lobby' ? STALL_TILES[`${x},${y}`] || null : null),
    /** The special spot on a tile ('printer' | 'roof-door'), or null. */
    specialAt: (x, y) => (floor.spots.find((spot) => spot.x === x && spot.y === y) || { special: null }).special,
    tile: (tx, ty) => (x, y, w, h, color) => fill(tx * TILE + x, ty * TILE + y, w, h, color),
  };
}

/* ---------- Ground, light and shadow ---------- */

function paintFloorTile(s, x, y) {
  const { pal, tile } = s;
  const p = tile(x, y);
  const [a, b, line] = pal.floor;
  const h = hash(x, y);
  if (pal.floorStyle === 'marble') {
    p(0, 0, 16, 16, (x + y) % 2 ? a : b);
    p(0, 15, 16, 1, line);
    p(15, 0, 1, 16, line);
    p(3 + (h % 8), 4 + ((h >> 4) % 8), 3, 1, line);
  } else if (pal.floorStyle === 'tiles') {
    p(0, 0, 16, 16, (x + y) % 2 ? a : b);
    p(0, 15, 16, 1, line);
    p(15, 0, 1, 16, line);
  } else if (pal.floorStyle === 'concrete') {
    // Poured concrete: one slab to a tile, hairline cracks, old stains and dust in the corners.
    p(0, 0, 16, 16, h % 5 === 0 ? b : a);
    p(0, 15, 16, 1, 'rgba(0, 0, 0, 0.12)');
    if (h % 4 === 0) {
      p(2 + (h % 7), 3 + ((h >> 3) % 6), 4, 1, line);
      p(5 + (h % 7), 4 + ((h >> 3) % 6), 1, 3, line);
    }
    if ((h >> 6) % 6 === 0) p(6 + ((h >> 9) % 6), 8 + ((h >> 12) % 5), 4, 3, 'rgba(0, 0, 0, 0.1)');
    for (let i = 0; i < 2; i += 1) {
      p((h >> (i * 5 + 2)) % 15, (h >> (i * 5 + 7)) % 15, 1, 1, 'rgba(255, 255, 255, 0.1)');
    }
  } else if (pal.floorStyle === 'paving') {
    // Large paving slabs, two tiles by two, with gravel in the joints and the odd weed.
    p(0, 0, 16, 16, ((x >> 1) + (y >> 1)) % 2 ? a : b);
    if (x % 2) p(15, 0, 1, 16, line);
    if (y % 2) p(0, 15, 16, 1, line);
    if (h % 9 === 0) p(3 + (h % 9), 5 + ((h >> 4) % 8), 2, 1, 'rgba(0, 0, 0, 0.1)');
    if (h % 23 === 0 && x % 2) {
      p(14, 6 + ((h >> 5) % 6), 1, 2, LEAF[1]);
      p(13, 7 + ((h >> 5) % 6), 1, 1, LEAF[2]);
    }
  } else if (pal.floorStyle === 'fleck') {
    p(0, 0, 16, 16, a);
    for (let i = 0; i < 4; i += 1) p((h >> (i * 4)) % 15, (h >> (i * 4 + 2)) % 15, 2, 1, i % 2 ? b : line);
  } else {
    p(0, 0, 16, 16, a);
    for (let row = 0; row < 4; row += 1) {
      const seam = hash(x + row * 7, y * 4 + row) % 16;
      if ((seam + row) % 3 === 0) p(0, row * 4, 16, 3, b);
      p(0, row * 4 + 3, 16, 1, line);
      p(seam, row * 4, 1, 3, line);
    }
  }
}

function paintCarpetTile(s, x, y) {
  const { pal, tile, isCarpet } = s;
  const p = tile(x, y);
  const [base, trim, fleck] = pal.carpet;
  const h = hash(x, y);
  p(0, 0, 16, 16, base);
  for (let i = 0; i < 3; i += 1) p(2 + ((h >> (i * 5)) % 12), 2 + ((h >> (i * 5 + 3)) % 12), 1, 1, fleck);
  if (!isCarpet(x, y - 1)) p(0, 1, 16, 1, trim);
  if (!isCarpet(x, y + 1)) p(0, 14, 16, 1, trim);
  if (!isCarpet(x - 1, y)) p(1, 0, 1, 16, trim);
  if (!isCarpet(x + 1, y)) p(14, 0, 1, 16, trim);
}

/** Light from the outside windows on the tiles next to them, and shadows under walls and furniture. */
function paintLightAndShadow(s) {
  const { pal, at, wallLike, onRing, tile, eachTile, width, height } = s;
  eachTile((x, y, c) => {
    if (c !== 'w' || !onRing(x, y)) return;
    if (y === height - 1 && !wallLike(x, y - 1)) {
      const p = tile(x, y - 1);
      p(1, 4, 14, 12, pal.light);
      p(0, 10, 16, 6, pal.light);
    } else if (x === width - 1 && !wallLike(x - 1, y)) {
      const p = tile(x - 1, y);
      p(4, 1, 12, 14, pal.light);
      p(10, 0, 6, 16, pal.light);
    }
  });
  eachTile((x, y, c) => {
    if (WALL_LIKE.includes(c) || y === 0) return;
    const above = at(x, y - 1);
    const p = tile(x, y);
    if (WALL_LIKE.includes(above)) {
      p(0, 0, 16, 2, 'rgba(0, 0, 0, 0.28)');
      p(0, 2, 16, 1, 'rgba(0, 0, 0, 0.14)');
    } else if (!'.,co'.includes(above)) {
      p(0, 0, 16, 2, 'rgba(0, 0, 0, 0.2)');
    }
  });
}

/* ---------- Walls, windows, the elevator ---------- */

function glyphs(s, x, y, text, color) {
  const { fill } = s;
  [...text].forEach((letter, i) => {
    const bits = GLYPHS[letter];
    for (let b = 0; b < 15; b += 1) {
      if (bits[b] === '1') fill(x + i * 4 + (b % 3), y + Math.floor(b / 3), 1, 1, color);
    }
  });
}

const STONE_LIGHT = 'rgba(255, 255, 255, 0.07)';
const STONE_JOINT = 'rgba(0, 0, 0, 0.3)';

/**
 * The top of a wall: capstones laid along the wall's run (two to a tile, so the outer walls read as masonry
 * and not as an empty margin), and a darker outer edge where the building ends.
 */
function paintWallTop(s, x, y) {
  const { pal, wallLike, tile, width, height } = s;
  const p = tile(x, y);
  p(0, 0, 16, 16, pal.wallTop);
  const upright = (wallLike(x, y - 1) || wallLike(x, y + 1)) && !(wallLike(x - 1, y) && wallLike(x + 1, y));
  if (upright) {
    const shift = x % 2 ? 4 : 0;
    [shift, shift + 8].forEach((top) => {
      p(2, top % 16, 12, 1, STONE_LIGHT);
      p(2, (top + 7) % 16, 12, 1, STONE_JOINT);
    });
    p(2, 0, 1, 16, STONE_LIGHT);
    p(13, 0, 1, 16, STONE_JOINT);
  } else {
    const shift = y % 2 ? 4 : 0;
    [shift, shift + 8].forEach((left) => {
      p(left % 16, 2, 1, 12, STONE_LIGHT);
      p((left + 7) % 16, 2, 1, 12, STONE_JOINT);
    });
    p(0, 2, 16, 1, STONE_LIGHT);
    p(0, 13, 16, 1, STONE_JOINT);
  }
  if (x === 0) p(0, 0, 2, 16, STONE_JOINT);
  if (x === width - 1) p(14, 0, 2, 16, STONE_JOINT);
  if (y === 0) p(0, 0, 16, 2, STONE_JOINT);
  if (y === height - 1) p(0, 14, 16, 2, STONE_JOINT);
  if (!wallLike(x, y - 1) && y > 0) p(0, 0, 16, 1, pal.wallTopLight);
  if (!wallLike(x - 1, y) && x > 0) p(0, 0, 1, 16, pal.wallTopLight);
  if (!wallLike(x + 1, y) && x < width - 1) p(15, 0, 1, 16, pal.wallTopLight);
}

function paintWall(s, x, y) {
  const { pal, wallLike, tile, height } = s;
  const p = tile(x, y);
  paintWallTop(s, x, y);
  if (y === height - 1 || wallLike(x, y + 1)) return;
  // The front face: trim under the capstones, a panel seam at each tile, a baseboard.
  p(0, 5, 16, 11, pal.wallFace);
  p(0, 5, 16, 1, pal.wallTrim);
  p(0, 6, 16, 1, 'rgba(0, 0, 0, 0.14)');
  p(15, 7, 1, 7, 'rgba(0, 0, 0, 0.12)');
  p(0, 7, 1, 7, 'rgba(255, 255, 255, 0.05)');
  p(0, 14, 16, 2, pal.baseboard);
}

/** The view through an outside window: sky, then buildings (or the street at lobby level). */
function paintView(s, p, x, y) {
  const { pal } = s;
  const [top, mid, low] = pal.sky;
  p(1, 2, 15, 4, top);
  p(1, 6, 15, 4, mid);
  p(1, 10, 15, 4, low);
  const [far, near] = pal.skyline;
  for (let i = 0; i < 3; i += 1) {
    const h = hash(x * 3 + i, y + 50);
    const tall = pal.street ? 7 + (h % 3) : 3 + (h % 8);
    const left = 1 + i * 5;
    const color = (h >> 3) % 2 ? far : near;
    p(left, 14 - tall, 5, tall, color);
    for (let w = 0; w < 3; w += 1) {
      const wy = 14 - tall + 1 + w * 2;
      if (wy < 13 && ((h >> (w + 5)) & 1)) {
        p(left + 1 + (w % 2) * 2, wy, 1, 1, pal.lit ? '#ffd36e' : 'rgba(255, 255, 255, 0.35)');
      }
    }
  }
  if (pal.street) {
    p(1, 11, 15, 3, '#9aa3a8');
    p(1, 11, 15, 1, '#7f888d');
    if (hash(x, y + 9) % 3 === 0) {
      p(6, 6, 5, 4, LEAF[1]);
      p(7, 5, 3, 1, LEAF[2]);
      p(8, 10, 1, 2, '#6f5138');
    }
  }
  p(3, 3, 1, 3, 'rgba(255, 255, 255, 0.25)');
  p(4, 2, 1, 2, 'rgba(255, 255, 255, 0.25)');
}

function paintWindow(s, x, y) {
  const { pal, wallLike, onRing, tile } = s;
  const p = tile(x, y);
  if (onRing(x, y)) {
    p(0, 0, 16, 16, pal.wallTop);
    paintView(s, p, x, y);
    p(0, 0, 16, 2, pal.frame);
    p(0, 14, 16, 2, pal.wallTop);
    p(0, 2, 1, 12, pal.frame);
    return;
  }
  // Inside the floor: a glass partition, with the room visible through it.
  paintFloorTile(s, x, y);
  const acrossWall = wallLike(x - 1, y) || wallLike(x + 1, y);
  if (acrossWall) {
    p(0, 0, 16, 16, 'rgba(170, 215, 240, 0.3)');
    p(0, 0, 16, 2, STEEL);
    p(0, 14, 16, 2, STEEL);
    p(0, 2, 1, 12, STEEL);
    p(4, 4, 1, 5, 'rgba(255, 255, 255, 0.4)');
    p(5, 3, 1, 3, 'rgba(255, 255, 255, 0.4)');
  } else {
    p(4, 0, 8, 16, 'rgba(170, 215, 240, 0.35)');
    p(4, 0, 2, 16, STEEL);
    p(10, 0, 2, 16, STEEL);
    p(4, 0, 8, 1, STEEL);
    p(7, 3, 1, 5, 'rgba(255, 255, 255, 0.45)');
  }
}

/** The elevator's doors: brushed steel, floor to lintel, the full width of the tile. */
function paintElevator(s, x, y) {
  const p = s.tile(x, y);
  p(0, 0, 16, 16, '#5d6773');
  p(0, 5, 8, 11, '#b7c1cc');
  p(8, 5, 8, 11, '#a7b2be');
  p(7, 5, 2, 11, '#3d4650');
  p(1, 6, 1, 9, '#d9e0e7');
  p(10, 6, 1, 9, '#c7d0d9');
  p(5, 6, 1, 9, 'rgba(0, 0, 0, 0.1)');
  p(14, 6, 1, 9, 'rgba(0, 0, 0, 0.1)');
  p(0, 15, 16, 1, '#3d4650');
}

/**
 * What makes the elevator unmistakable, drawn over the wall on both sides of its doors: a frame with pillars, a
 * lintel with one lamp for each of the four main floors (this floor's is lit), a call button with its light on,
 * a plate with the floor's label, and light from the doors on the floor in front.
 */
function paintElevatorSurround(s, x, y) {
  const { pal, floor, fill, tile } = s;
  const left = x * TILE;
  const top = y * TILE;
  const shade = 'rgba(0, 0, 0, 0.3)';
  // Pillars on the neighbouring wall tiles, and the lintel across all three.
  [left - 4, left + TILE].forEach((px) => {
    fill(px, top + 1, 4, 15, pal.frame);
    fill(px, top + 1, 1, 15, 'rgba(255, 255, 255, 0.3)');
    fill(px + 3, top + 1, 1, 15, shade);
  });
  fill(left - 5, top, TILE + 10, 5, pal.frame);
  fill(left - 5, top, TILE + 10, 1, 'rgba(255, 255, 255, 0.3)');
  fill(left - 5, top + 4, TILE + 10, 1, shade);
  fill(left - 1, top + 1, TILE + 2, 3, SCREEN_BEZEL);
  OFFICE.floors.filter((each) => !each.hidden).forEach((each, i) => {
    fill(left + 1 + i * 4, top + 2, 2, 1, each.id === floor.id ? CHART_AMBER : '#4a535e');
  });
  // The call button, lit.
  const panel = tile(x + 1, y);
  panel(5, 7, 4, 7, STEEL);
  panel(5, 7, 4, 1, '#d9e0e7');
  panel(6, 9, 2, 2, CHART_AMBER);
  panel(6, 12, 2, 1, '#5d6773');
  panel(4, 8, 6, 4, 'rgba(245, 196, 81, 0.18)');
  // The floor's number.
  panel(10, 7, 6, 7, pal.frame);
  panel(11, 8, 4, 5, SCREEN_BEZEL);
  glyphs(s, (x + 1) * TILE + 12, top + 8, floor.label, CHART_AMBER);
  // Light from the doors on the floor in front of them.
  const front = tile(x, y + 1);
  front(0, 0, 16, 1, '#8e99a6');
  front(1, 1, 14, 5, 'rgba(255, 236, 180, 0.16)');
  front(3, 6, 10, 3, 'rgba(255, 236, 180, 0.1)');
}

/* ---------- Furniture ---------- */

function chart(p, sx, sy, kind) {
  const ups = [4, 3, 3, 2, 3, 1, 1, 0];
  if (kind === 0) ups.forEach((v, i) => p(sx + i, sy + v, 1, 1, CHART_GAIN));
  else if (kind === 1) ups.forEach((v, i) => p(sx + i, sy + 4 - v, 1, 1, CHART_LOSS));
  else if (kind === 2) [2, 4, 3, 5, 1, 3, 4, 2].forEach((v, i) => p(sx + i, sy + 5 - v, 1, v, CHART_AMBER));
  else {
    ups.forEach((v, i) => p(sx + i, sy + v, 1, 1, CHART_BLUE));
    [1, 1, 2, 2, 3, 3, 4, 4].forEach((v, i) => p(sx + i, sy + v, 1, 1, CHART_AMBER));
  }
}

function paintDesk(s, x, y) {
  const { pal, at, tile } = s;
  const p = tile(x, y);
  const [top, edge] = pal.desk;
  const joined = at(x, y + 1) === 'd';
  const chairNorth = at(x, y + 1) !== 'c' && (at(x, y - 1) === 'c' || joined);
  p(0, 0, 16, 16, top);
  if (at(x - 1, y) !== 'd') p(0, 0, 1, 16, edge);
  if (at(x + 1, y) !== 'd') p(15, 0, 1, 16, edge);
  if (!joined) {
    p(0, 12, 16, 4, edge);
    p(0, 12, 16, 1, 'rgba(255, 255, 255, 0.18)');
  }
  const screenY = chairNorth ? (joined ? 8 : 4) : 1;
  const keysY = chairNorth ? (joined ? 4 : 1) : 9;
  p(3, screenY, 10, 7, SCREEN_BEZEL);
  p(4, screenY + 1, 8, 5, SCREEN_GLASS);
  chart(p, 4, screenY + 1, hash(x, y) % 4);
  p(7, screenY + 7, 2, 1, SCREEN_BEZEL);
  p(4, keysY, 8, 2, '#cfd6de');
  p(4, keysY + 1, 8, 1, '#a9b2bd');
  if (hash(x + 3, y) % 3 === 0) {
    p(13, keysY, 2, 2, PAPER);
    p(13, keysY, 2, 1, '#7a4b2a');
  }
}

/** The side a chair faces: towards the desk, table or counter next to it. */
function chairFacing(s, x, y) {
  const { at } = s;
  if (at(x - 1, y) === 'r' && at(x + 1, y) === 'r') return 'down';
  const sides = [['up', 0, -1], ['down', 0, 1], ['left', -1, 0], ['right', 1, 0]];
  const found = sides.find(([, dx, dy]) => 'dtr'.includes(at(x + dx, y + dy)));
  return found ? found[0] : 'down';
}

function paintChair(s, x, y) {
  const { pal, tile } = s;
  const p = tile(x, y);
  const [seat, light, dark] = pal.chair;
  const facing = chairFacing(s, x, y);
  if (s.stallAt(x, y) === 'barber') {
    paintBarberChair(p);
    return;
  }
  p(4, 13, 8, 2, 'rgba(0, 0, 0, 0.25)');
  // A round seat cushion, then the backrest and armrests on the side away from the desk.
  p(5, 4, 6, 9, seat);
  p(4, 5, 8, 7, seat);
  p(6, 6, 4, 4, light);
  if (facing === 'up' || facing === 'down') {
    const back = facing === 'up' ? 11 : 2;
    p(4, back, 8, 3, dark);
    p(3, back + (facing === 'up' ? 0 : 1), 10, 2, dark);
    p(3, 6, 1, 5, dark);
    p(12, 6, 1, 5, dark);
  } else {
    const back = facing === 'left' ? 11 : 2;
    p(back, 4, 3, 9, dark);
    p(back + (facing === 'left' ? 0 : 1), 3, 2, 11, dark);
    p(6, 3, 5, 1, dark);
    p(6, 13, 5, 1, dark);
  }
}

/** The barber's chair: red leather on a chrome post, with a headrest and a footrest. */
function paintBarberChair(p) {
  p(3, 14, 10, 2, 'rgba(0, 0, 0, 0.25)');
  p(6, 12, 4, 2, STEEL);
  p(4, 14, 8, 1, '#7d8794');
  p(3, 3, 10, 9, '#b0303c');
  p(4, 4, 8, 6, '#d4505c');
  p(4, 4, 8, 1, 'rgba(255, 255, 255, 0.3)');
  p(5, 0, 6, 3, '#8a232d');
  p(6, 0, 4, 1, 'rgba(255, 255, 255, 0.25)');
  p(2, 5, 2, 5, STEEL);
  p(12, 5, 2, 5, STEEL);
  p(5, 11, 6, 1, '#8a232d');
}

function paintPlant(s, x, y) {
  const { tile } = s;
  const p = tile(x, y);
  p(4, 14, 9, 2, 'rgba(0, 0, 0, 0.22)');
  p(5, 10, 6, 5, POT[1]);
  p(4, 10, 8, 2, POT[0]);
  p(5, 14, 6, 1, POT[2]);
  if (hash(x, y) % 2) {
    p(5, 0, 6, 3, LEAF[1]);
    p(3, 2, 10, 7, LEAF[1]);
    p(2, 4, 12, 3, LEAF[1]);
    p(5, 2, 2, 2, LEAF[2]);
    p(9, 4, 3, 2, LEAF[2]);
    p(4, 6, 2, 1, LEAF[2]);
    p(8, 1, 2, 1, LEAF[2]);
    p(7, 5, 1, 3, LEAF[0]);
    p(3, 7, 3, 1, LEAF[0]);
    p(10, 7, 2, 1, LEAF[0]);
  } else {
    p(5, 1, 2, 9, LEAF[1]);
    p(8, 0, 2, 10, LEAF[2]);
    p(11, 3, 2, 7, LEAF[1]);
    p(3, 4, 2, 6, LEAF[2]);
    p(6, 2, 1, 8, LEAF[0]);
    p(12, 4, 1, 6, LEAF[0]);
  }
}

function paintTable(s, x, y) {
  const { pal, at, tile } = s;
  const p = tile(x, y);
  const stall = s.stallAt(x, y);
  if (stall === 'accessories') {
    paintDisplayCase(s, x, y);
    return;
  }
  const [top, edge] = stall === 'merch' ? [WREN_GREEN, '#154a37'] : pal.table;
  const left = at(x - 1, y) === 't' ? 0 : 1;
  const right = at(x + 1, y) === 't' ? 16 : 15;
  const north = at(x, y - 1) === 't' ? 0 : 1;
  const joined = at(x, y + 1) === 't';
  p(left, north, right - left, 16 - north, top);
  p(left, north, right - left, 1, 'rgba(255, 255, 255, 0.16)');
  if (!joined) {
    p(left, 12, right - left, 3, edge);
    p(left, 15, right - left, 1, 'rgba(0, 0, 0, 0.3)');
  }
  const h = hash(x, y);
  if (stall === 'merch') {
    paintMerch(p, at(x - 1, y) !== 't');
  } else if (h % 3 === 0) {
    p(4, 3, 5, 6, PAPER);
    p(5, 5, 3, 1, '#9aa3ad');
    p(5, 7, 3, 1, '#9aa3ad');
    p(11, 4, 2, 2, '#e8e2d0');
  } else if (h % 3 === 1) {
    p(3, 3, 8, 6, '#5d6773');
    p(4, 4, 6, 4, CHART_BLUE);
    p(12, 6, 2, 2, PAPER);
  } else {
    p(10, 3, 3, 3, PAPER);
    p(10, 3, 3, 1, '#7a4b2a');
    p(3, 5, 5, 4, BOOKS[h % BOOKS.length]);
  }
}

/** The merch stall's table: a green cloth with the wren on its front, and the stock laid out on top. */
function paintMerch(p, first) {
  p(0, 12, 16, 3, '#154a37');
  p(0, 11, 16, 1, WREN_GOLD);
  if (first) {
    // A folded hoodie and two mugs.
    p(2, 3, 7, 6, '#2a8a66');
    p(2, 3, 7, 1, 'rgba(255, 255, 255, 0.3)');
    wren(p, 4, 5);
    p(11, 4, 3, 4, PAPER);
    p(11, 4, 3, 1, WREN_GOLD);
    p(14, 5, 1, 2, PAPER);
    wren(p, 6, 12);
  } else {
    // A cap, a tote bag and a rolled umbrella.
    p(1, 5, 5, 3, WREN_GREEN);
    p(1, 4, 4, 1, '#2a8a66');
    p(0, 7, 3, 1, '#154a37');
    p(3, 5, 1, 1, WREN_GOLD);
    p(8, 3, 5, 6, '#e8dfc8');
    p(9, 2, 3, 1, '#c9bfa6');
    wren(p, 9, 5);
    p(14, 2, 1, 8, '#154a37');
    p(14, 2, 1, 1, WREN_GOLD);
  }
}

/** The accessories stand: a glass-topped display case with small bright things on dark velvet. */
function paintDisplayCase(s, x, y) {
  const { at, tile } = s;
  const p = tile(x, y);
  const h = hash(x, y);
  p(0, 14, 16, 2, 'rgba(0, 0, 0, 0.25)');
  p(0, 1, 16, 14, '#c9a24a');
  p(1, 2, 14, 9, '#2a1f3d');
  p(0, 11, 16, 4, '#8a6a2a');
  p(0, 11, 16, 1, '#e6c878');
  [[3, 4, '#d9577a'], [8, 3, '#58a6ff'], [12, 6, '#f5c451'], [5, 8, '#62d6a0'], [10, 8, '#f4f1e6']]
    .forEach(([sx, sy, color], i) => {
      p(sx, sy, 2, 2, color);
      if ((h >> i) & 1) p(sx, sy, 1, 1, 'rgba(255, 255, 255, 0.7)');
    });
  // The glass catches the light.
  p(2, 3, 1, 4, 'rgba(255, 255, 255, 0.25)');
  p(3, 2, 3, 1, 'rgba(255, 255, 255, 0.25)');
  if (at(x - 1, y) !== 't') p(0, 1, 1, 14, '#8a6a2a');
  if (at(x + 1, y) !== 't') p(15, 1, 1, 14, '#8a6a2a');
}

/** Which way a sofa faces: along the short side of its run, towards the nearest table. */
function sofaFacing(s, x, y) {
  const { at, eachTile } = s;
  const upright = at(x, y - 1) === 's' || at(x, y + 1) === 's';
  let nearest = null;
  eachTile((tx, ty, c) => {
    if (c !== 't') return;
    const distance = Math.abs(tx - x) + Math.abs(ty - y);
    if (!nearest || distance < nearest.distance) nearest = { distance, dx: tx - x, dy: ty - y };
  });
  if (!nearest) return 'down';
  if (upright) return nearest.dx < 0 ? 'left' : 'right';
  return nearest.dy < 0 ? 'up' : 'down';
}

function paintSofa(s, x, y) {
  const { pal, at, tile } = s;
  const p = tile(x, y);
  const [base, dark, light] = pal.sofa;
  const facing = sofaFacing(s, x, y);
  const open = (dx, dy) => at(x + dx, y + dy) !== 's';
  if (facing === 'down' || facing === 'up') {
    const backY = facing === 'down' ? 1 : 9;
    const seatY = facing === 'down' ? 6 : 2;
    p(0, 14, 16, 2, 'rgba(0, 0, 0, 0.22)');
    p(0, seatY, 16, 8, base);
    p(1, seatY + 1, 14, 4, light);
    p(0, backY, 16, 6, dark);
    p(0, backY, 16, 1, 'rgba(255, 255, 255, 0.16)');
    if (open(-1, 0)) p(0, 2, 3, 13, dark);
    if (open(1, 0)) p(13, 2, 3, 13, dark);
    if (!open(1, 0)) p(15, seatY + 1, 1, 6, dark);
  } else {
    paintSideSofa(s, x, y, facing);
  }
}

/**
 * One tile of a sofa seen from the side: a tall back along one edge, one seat cushion to a tile with a seam
 * between cushions, a padded arm at each end of the run and a throw pillow against the far arm.
 */
function paintSideSofa(s, x, y, facing) {
  const { pal, at, tile } = s;
  const [base, dark, light] = pal.sofa;
  const plain = tile(x, y);
  /** The painter mirrored for a sofa that faces left: drawn as if the back were on the left. */
  const p = facing === 'right' ? plain : (px, py, w, h, color) => plain(16 - px - w, py, w, h, color);
  const first = at(x, y - 1) !== 's';
  const last = at(x, y + 1) !== 's';
  const lit = 'rgba(255, 255, 255, 0.24)';
  const shade = 'rgba(0, 0, 0, 0.3)';
  // The seat, open to the room on its front edge, and the back along the other.
  p(5, 0, 11, 16, base);
  p(15, 0, 1, 16, dark);
  p(1, 0, 4, 16, dark);
  p(1, 0, 3, 16, base);
  p(1, 0, 1, 16, lit);
  p(5, 0, 1, 16, shade);
  // One plump cushion: lit along the top, with its own front face below.
  const from = first ? 6 : 1;
  const to = last ? 9 : 14;
  p(7, from, 7, to - from, light);
  p(6, from + 1, 9, to - from - 2, light);
  p(7, from, 7, 1, lit);
  p(7, to - 1, 7, 1, dark);
  // A padded arm at each end: a rounded top and the face that looks at the viewer.
  const arm = (top) => {
    p(1, top, 15, 5, dark);
    p(2, top, 13, 3, light);
    p(2, top, 13, 1, lit);
    p(1, top + 1, 15, 1, light);
  };
  if (first) {
    arm(0);
    p(8, 7, 4, 4, pal.carpet[1]);
    p(8, 7, 4, 1, lit);
    p(8, 10, 4, 1, shade);
  }
  if (last) {
    arm(10);
    plain(1, 15, 14, 1, 'rgba(0, 0, 0, 0.22)');
  }
}

function paintKitchen(s, x, y) {
  const { pal, at, tile } = s;
  const p = tile(x, y);
  const [top, frontColor, trim] = pal.counter;
  const joined = at(x, y + 1) === 'k';
  p(0, 0, 16, 16, top);
  if (!joined) {
    p(0, 11, 16, 5, frontColor);
    p(0, 11, 16, 1, trim);
    p(3, 13, 3, 1, top);
    p(10, 13, 3, 1, top);
  }
  const item = (x + y) % 4;
  if (item === 0) {
    p(3, 3, 3, 3, '#d9577a');
    p(7, 2, 3, 3, PAPER);
    p(10, 5, 3, 3, '#2d6cdf');
    p(4, 4, 1, 1, '#5b3a20');
    p(8, 3, 1, 1, '#5b3a20');
  } else if (item === 1) {
    p(2, 2, 12, 7, '#3a414d');
    p(3, 3, 7, 5, '#1b2733');
    p(11, 3, 2, 1, CHART_GAIN);
    p(11, 5, 2, 2, '#8e99a6');
  } else if (item === 2) {
    p(4, 1, 8, 8, '#2a2f38');
    p(5, 2, 6, 2, '#11161d');
    p(10, 2, 1, 1, CHART_LOSS);
    p(6, 6, 4, 3, PAPER);
    p(7, 6, 2, 1, '#5b3a20');
  } else {
    p(2, 2, 12, 7, '#8c97a4');
    p(3, 3, 10, 5, '#5f6b79');
    p(7, 1, 2, 3, STEEL);
    p(7, 5, 2, 2, '#3f4955');
  }
}

function paintCabinet(s, x, y) {
  const { tile } = s;
  const p = tile(x, y);
  p(1, 14, 14, 2, 'rgba(0, 0, 0, 0.25)');
  if (s.specialAt(x, y) === 'printer') {
    p(4, 0, 8, 5, '#ffffff');
    p(5, 2, 6, 1, '#c9d0d8');
    p(1, 4, 14, 10, '#e4e7ec');
    p(2, 5, 12, 3, '#3a414d');
    p(3, 11, 10, 2, '#c4c9d1');
    p(12, 9, 1, 1, CHART_GAIN);
    return;
  }
  p(1, 0, 14, 4, '#a9b3bf');
  p(1, 4, 14, 11, '#7d8794');
  p(1, 4, 14, 1, '#5f6975');
  p(1, 9, 14, 1, '#5f6975');
  p(6, 6, 4, 1, '#dfe4ea');
  p(6, 11, 4, 1, '#dfe4ea');
}

function paintShelf(s, x, y) {
  const { pal, tile } = s;
  const p = tile(x, y);
  const [frame, back, board] = pal.shelf;
  const stall = s.stallAt(x, y);
  if (stall === 'barber') {
    paintBarberWall(s, x, y);
    return;
  }
  p(0, 0, 16, 16, frame);
  p(1, 1, 14, 14, back);
  p(1, 7, 14, 1, board);
  p(1, 14, 14, 1, board);
  if (stall === 'tailor') {
    const h = hash(x, y);
    // Hats on the top shelf, folded shirts below.
    [2, 9].forEach((sx, i) => {
      const color = BOOKS[(h + i * 3) % BOOKS.length];
      p(sx + 1, 3, 3, 2, color);
      p(sx, 5, 5, 2, color);
      p(sx, 6, 6, 1, 'rgba(0, 0, 0, 0.3)');
    });
    [2, 9].forEach((sx, i) => {
      const color = BOOKS[(h + 5 + i * 2) % BOOKS.length];
      p(sx, 10, 5, 4, color);
      p(sx + 2, 10, 1, 2, PAPER);
    });
    return;
  }
  [1, 8].forEach((shelfY, row) => {
    let sx = 1;
    let i = 0;
    while (sx < 14) {
      const h = hash(x * 9 + i, y * 5 + row);
      const w = 1 + (h % 2);
      const tall = 4 + ((h >> 2) % 3);
      if ((h >> 5) % 7 !== 0) p(sx, shelfY + 6 - tall, Math.min(w, 15 - sx), tall, BOOKS[(h >> 8) % BOOKS.length]);
      sx += w + ((h >> 11) % 3 === 0 ? 1 : 0);
      i += 1;
    }
  });
  if (s.specialAt(x, y) === 'roof-door') {
    // The faintest tell: this section sits a little proud of the rest, so its right edge catches the light
    // and it throws a sliver of shadow to its left.
    p(15, 0, 1, 16, 'rgba(255, 255, 255, 0.14)');
    p(0, 0, 1, 16, 'rgba(0, 0, 0, 0.28)');
    p(0, 15, 16, 1, 'rgba(0, 0, 0, 0.28)');
  }
}

/** The barber's wall: a mirror over a shelf of bottles and combs. */
function paintBarberWall(s, x, y) {
  const p = s.tile(x, y);
  const lower = s.stallAt(x, y - 1) === 'barber';
  p(0, 0, 16, 16, '#6f5138');
  if (!lower) {
    p(1, 1, 14, 13, '#c9a24a');
    p(2, 2, 12, 11, '#bfe6f2');
    p(3, 3, 2, 6, '#e9f8fc');
    p(5, 3, 1, 3, '#e9f8fc');
    p(9, 8, 4, 5, '#8fc4d6');
    return;
  }
  p(1, 1, 14, 14, '#3e2d20');
  p(1, 7, 14, 1, '#9a7350');
  p(1, 14, 14, 1, '#9a7350');
  [[2, '#58a6ff'], [5, '#d9577a'], [8, '#62d6a0'], [11, '#f5c451']].forEach(([sx, color]) => {
    p(sx, 3, 2, 4, color);
    p(sx, 2, 1, 1, PAPER);
  });
  p(2, 11, 6, 1, '#20262e');
  p(2, 12, 6, 1, '#4a535e');
  p(10, 10, 4, 4, PAPER);
  p(10, 10, 4, 1, '#c9d0d8');
}

/** A roof bench: slatted wood, facing the view. */
function paintBench(s, x, y) {
  const { pal, at, tile } = s;
  const p = tile(x, y);
  const [base, dark, light] = pal.sofa;
  const first = at(x - 1, y) !== 'n';
  const last = at(x + 1, y) !== 'n';
  p(first ? 1 : 0, 14, last ? 15 : 16, 2, 'rgba(0, 0, 0, 0.2)');
  p(0, 2, 16, 3, dark);
  p(0, 2, 16, 1, light);
  [6, 9, 12].forEach((sy) => {
    p(0, sy, 16, 2, base);
    p(0, sy, 16, 1, light);
  });
  p(0, 14, 16, 1, dark);
  if (first) p(0, 2, 2, 13, dark);
  if (last) p(14, 2, 2, 13, dark);
  if (first) p(3, 15, 2, 1, '#3a3530');
  if (last) p(11, 15, 2, 1, '#3a3530');
}

/** A roof planter: a stone trough of shrubs, grasses and a few flowers. */
function paintPlanter(s, x, y) {
  const { at, tile } = s;
  const p = tile(x, y);
  const h = hash(x, y);
  const joinLeft = at(x - 1, y) === 'g';
  const joinRight = at(x + 1, y) === 'g';
  const joinUp = at(x, y - 1) === 'g';
  const joinDown = at(x, y + 1) === 'g';
  p(0, 0, 16, 16, '#8f8a80');
  p(joinLeft ? 0 : 1, joinUp ? 0 : 1, 16 - (joinLeft ? 0 : 1) - (joinRight ? 0 : 1),
    (joinDown ? 16 : 12) - (joinUp ? 0 : 1), '#4a3a2a');
  if (!joinDown) {
    p(0, 12, 16, 4, '#7a756c');
    p(0, 12, 16, 1, '#a8a297');
    p(0, 15, 16, 1, 'rgba(0, 0, 0, 0.3)');
  }
  const bottom = joinDown ? 16 : 11;
  for (let i = 0; i < 5; i += 1) {
    const sx = 1 + ((h >> (i * 3)) % 12);
    const sy = 1 + ((h >> (i * 3 + 2)) % Math.max(1, bottom - 6));
    p(sx, sy, 4, 4, LEAF[i % 3]);
    p(sx + 1, sy - 1, 2, 1, LEAF[(i + 1) % 3]);
  }
  const flower = ['#f4d35e', '#e86a92', '#f4f1e6'][h % 3];
  p(3 + (h % 9), 3 + ((h >> 4) % 5), 1, 1, flower);
  p(9 - (h % 5), 6 + ((h >> 7) % 3), 1, 1, flower);
  if (h % 2) {
    p(12, 1, 1, 6, LEAF[2]);
    p(13, 2, 1, 4, LEAF[1]);
  }
}

function paintReception(s, x, y) {
  const { pal, at, tile } = s;
  const p = tile(x, y);
  const [top, frontColor, trim] = pal.counter;
  p(0, 14, 16, 2, 'rgba(0, 0, 0, 0.25)');
  p(0, 2, 16, 5, top);
  p(0, 2, 16, 1, 'rgba(255, 255, 255, 0.3)');
  p(0, 7, 16, 8, frontColor);
  p(0, 7, 16, 1, trim);
  p(3, 9, 10, 4, 'rgba(0, 0, 0, 0.16)');
  if (at(x - 1, y) !== 'r') p(0, 2, 1, 13, 'rgba(0, 0, 0, 0.25)');
  if (at(x + 1, y) !== 'r') p(15, 2, 1, 13, 'rgba(0, 0, 0, 0.25)');
  const h = hash(x, y) % 3;
  if (h === 0) {
    p(5, 3, 6, 3, PAPER);
    p(6, 4, 4, 1, '#9aa3ad');
  } else if (h === 1) {
    p(7, 3, 3, 2, trim);
    p(8, 2, 1, 1, trim);
  }
}

const PAINTERS = {
  '#': paintWall, w: paintWindow, e: paintElevator, d: paintDesk, c: paintChair, p: paintPlant, t: paintTable,
  s: paintSofa, k: paintKitchen, f: paintCabinet, b: paintShelf, r: paintReception, n: paintBench, g: paintPlanter,
};

/* ---------- Each floor's own touches on the top wall, and the lobby's street doors ---------- */

function decorateLobby(s) {
  const { pal, fill, tile, height } = s;
  glyphs(s, 2 * TILE + 8, 8, 'TALLGRASS & WREN', pal.wallTrim);
  fill(2 * TILE + 8, 14, 63, 1, 'rgba(216, 181, 90, 0.5)');
  glyphs(s, 14 * TILE + 4, 8, 'TAILOR', '#ffd36e');
  // The barber's pole on the left wall, beside his mirror.
  const pole = tile(0, 5);
  pole(6, 1, 4, 14, PAPER);
  [2, 6, 10].forEach((sy, i) => {
    pole(6, sy, 4, 2, i % 2 ? '#2d6cdf' : '#c0392b');
  });
  pole(5, 0, 6, 2, STEEL);
  pole(5, 14, 6, 2, STEEL);
  // The merch stall's banner on the window frame behind its tables.
  fill(5 * TILE + 2, (height - 1) * TILE, 28, 5, WREN_GREEN);
  fill(5 * TILE + 2, (height - 1) * TILE + 4, 28, 1, WREN_GOLD);
  wren(tile(6, height - 1), -2, 1);
  [9, 10].forEach((tx, i) => {
    const p = tile(tx, height - 1);
    p(0, 0, 16, 16, pal.frame);
    p(i ? 0 : 2, 2, 14, 12, '#cfe9f5');
    p(i ? 0 : 2, 2, 14, 4, '#e8f6fb');
    p(i ? 1 : 12, 6, 2, 4, pal.frame);
    const mat = tile(tx, height - 2);
    mat(i ? 0 : 3, 9, 13, 7, '#7a2f3a');
    mat(i ? 0 : 4, 10, 12, 5, '#9a4552');
  });
}

/** A ticker board (green and red marks on a dark strip) and a clock. */
function decorateBonds(s) {
  const { tile } = s;
  for (let tx = 2; tx <= 6; tx += 1) {
    const p = tile(tx, 0);
    p(0, 7, 16, 6, '#0d131a');
    for (let i = 0; i < 4; i += 1) {
      const h = hash(tx, i + 20);
      p(1 + i * 4, 9, 2, 1, '#9fb0c0');
      p(1 + i * 4, 11, 2, 1, h % 2 ? CHART_GAIN : CHART_LOSS);
    }
  }
  const clock = tile(15, 0);
  clock(5, 6, 6, 6, PAPER);
  clock(6, 5, 4, 8, PAPER);
  clock(8, 7, 1, 3, '#11161d');
  clock(8, 9, 2, 1, '#11161d');
}

/** A whiteboard with a call's payoff drawn on it: flat, then up. */
function decorateOptions(s) {
  const { fill } = s;
  const x0 = 11 * TILE;
  fill(x0 + 1, 6, 30, 8, '#eef2f7');
  fill(x0 + 1, 13, 30, 1, STEEL);
  fill(x0 + 4, 11, 12, 1, CHART_LOSS);
  for (let i = 0; i < 5; i += 1) fill(x0 + 16 + i * 2, 10 - i, 2, 1, CHART_LOSS);
  fill(x0 + 3, 7, 1, 6, '#9aa3ad');
  fill(x0 + 3, 12, 25, 1, '#9aa3ad');
}

/** Gold-framed pictures. */
function decorateExecutive(s) {
  const { pal, tile } = s;
  [3, 5, 14, 17].forEach((tx, i) => {
    const p = tile(tx, 0);
    p(3, 7, 10, 6, pal.frame);
    p(4, 8, 8, 4, ['#3a6ea5', '#2f7f5f', '#a23b62', '#c9843a'][i]);
    p(4, 10, 8, 2, 'rgba(0, 0, 0, 0.25)');
    p(9, 8, 2, 1, 'rgba(255, 255, 255, 0.4)');
  });
}

/** Pipes along the ceiling line, a fuse box, and pools of light from the few lamps that still work. */
function decorateBasement(s) {
  const { fill, tile, width, height } = s;
  for (let tx = 1; tx < width - 1; tx += 1) {
    if (tx >= 8 && tx <= 11) continue;
    const p = tile(tx, 0);
    p(0, 7, 16, 2, '#6b7078');
    p(0, 7, 16, 1, '#8a9098');
    p(0, 10, 16, 1, '#7a4b2a');
    if (tx % 3 === 0) p(6, 6, 3, 4, '#4f545b');
  }
  const box = tile(13, 0);
  box(3, 6, 8, 7, '#5d6773');
  box(4, 7, 6, 5, '#3d4650');
  box(5, 8, 1, 1, CHART_GAIN);
  box(7, 8, 1, 1, CHART_LOSS);
  // Dim everything, then let each lamp clear a soft pool.
  fill(0, TILE, width * TILE, (height - 1) * TILE, 'rgba(8, 8, 16, 0.22)');
  [[3, 3], [9, 5], [15, 2], [15, 9], [2, 10], [9, 10]].forEach(([tx, ty]) => {
    const cx = tx * TILE + 8;
    const cy = ty * TILE + 8;
    fill(cx - 20, cy - 12, 40, 24, 'rgba(255, 226, 160, 0.07)');
    fill(cx - 14, cy - 8, 28, 16, 'rgba(255, 226, 160, 0.08)');
    fill(cx - 7, cy - 4, 14, 8, 'rgba(255, 226, 160, 0.08)');
  });
}

/** The stair housing's door and vent on the top wall, and clouds drifting past the glass. */
function decorateRoof(s) {
  const { fill, tile, width, height } = s;
  const door = tile(7, 0);
  door(3, 6, 10, 10, '#5a6a78');
  door(4, 7, 8, 9, '#6f8090');
  door(10, 11, 1, 2, WREN_GOLD);
  door(5, 8, 3, 3, '#bfe6f2');
  const vent = tile(13, 0);
  vent(3, 7, 10, 6, '#6f6a62');
  [8, 10].forEach((sy) => vent(4, sy, 8, 1, '#4a4640'));
  // Clouds in the view along the right and the bottom.
  [[3, 0], [8, 1], [14, 0]].forEach(([tx, dy]) => {
    fill(tx * TILE + 2, (height - 1) * TILE + 3 + dy, 9, 2, 'rgba(255, 255, 255, 0.85)');
    fill(tx * TILE + 4, (height - 1) * TILE + 2 + dy, 5, 1, 'rgba(255, 255, 255, 0.85)');
  });
  [4, 9].forEach((ty) => {
    fill((width - 1) * TILE + 4, ty * TILE + 3, 8, 2, 'rgba(255, 255, 255, 0.85)');
    fill((width - 1) * TILE + 6, ty * TILE + 2, 4, 1, 'rgba(255, 255, 255, 0.85)');
  });
}

const DECORATORS = {
  lobby: decorateLobby, bonds: decorateBonds, options: decorateOptions, executive: decorateExecutive,
  basement: decorateBasement, roof: decorateRoof,
};

/**
 * Draws the whole floor: 20 × 14 tiles of 16 art pixels.
 * @param {CanvasRenderingContext2D} ctx scaled so that one unit is one art pixel
 * @param {object} floor a Floor from OFFICE
 */
export function paintFloor(ctx, floor) {
  const s = createScene(ctx, floor);
  s.eachTile((x, y) => {
    if (s.under[y][x] === 'carpet') paintCarpetTile(s, x, y);
    else if (s.under[y][x] === 'floor') paintFloorTile(s, x, y);
  });
  paintLightAndShadow(s);
  s.eachTile((x, y, c) => {
    if (PAINTERS[c]) PAINTERS[c](s, x, y);
  });
  s.eachTile((x, y, c) => {
    if (c === 'e') paintElevatorSurround(s, x, y);
  });
  DECORATORS[floor.id](s);
}
