/**
 * People, drawn in code as pixel art (fillRect only; no image files). One art pixel is one unit of the canvas
 * context, so the caller scales the context by a whole number first. A person fits a 16-unit-wide box whose
 * feet stand on row 18; hair and hats may rise a few rows above row 0.
 *
 * A look is { body, skin, hair, hairColor, outfit, accessory, headwear } with option ids from AVATAR (the
 * player) or the extra staff-only ids used in cast.js; `tint` recolours the outfit's main piece and `cap` the
 * cap. body changes the silhouette only (shoulders, waist, hem); every hair, outfit and item fits every body.
 */

const OUTLINE = '#10151d';
const EYE = '#1b1f27';
const SHOE = '#1d2129';
const WHITE = '#eef2f7';

const WREN_GREEN = '#1f6b4f';
const WREN_GOLD = '#e0b040';
/** [base, shade] */
const SKIN = {
  'skin-1': ['#f6d9c0', '#dfb596'],
  'skin-2': ['#eac19b', '#cd9d74'],
  'skin-3': ['#cf9b6c', '#ad7a4e'],
  'skin-4': ['#a66d44', '#855230'],
  'skin-5': ['#74492d', '#593620'],
};

/** [base, highlight] */
const HAIR = {
  black: ['#262630', '#45455a'],
  brown: ['#5e3d24', '#835a36'],
  blonde: ['#e0ba58', '#f4dc93'],
  auburn: ['#a84a2b', '#cf6c41'],
  silver: ['#b4bdc9', '#e1e7ee'],
  teal: ['#1f9d9a', '#5fd6cc'],
};

/**
 * top: the main piece. legs: trousers. Optional: short (short sleeves), front (shirt showing between lapels),
 * vest + zip, stripes, apron, badge + belt (uniform), collar, hem.
 */
const OUTFITS = {
  shirt: { top: WHITE, legs: '#2b3a55', collar: true },
  blouse: { top: '#d9577a', legs: '#3a3f4b', short: true },
  sweater: { top: '#3f8f6b', legs: '#6b5a45', hem: true, collar: true },
  vest: { top: WHITE, legs: '#59616e', vest: '#24344d', zip: '#3d5478' },
  blazer: { top: '#3b4a6b', legs: '#2a3347', front: WHITE },
  'suit-grey': { top: '#7c8794', legs: '#7c8794', front: WHITE },
  'suit-navy': { top: '#1f3a68', legs: '#1f3a68', front: WHITE },
  pinstripe: { top: '#1b2540', legs: '#1b2540', front: WHITE, stripes: '#7f8fb5' },
  uniform: { top: '#1e2a44', legs: '#1e2a44', badge: '#e0b040', belt: '#0f1626' },
  apron: { top: WHITE, legs: '#3a3f4b', apron: '#2f7f5f' },
  'tw-hoodie': { top: WREN_GREEN, legs: '#3a3f4b', hood: true, wren: true },
  'tw-fleece': { top: WHITE, legs: '#59616e', vest: WREN_GREEN, zip: WREN_GOLD, wren: true },
};

/**
 * How each body stands, facing the viewer. rows: the torso's six rows (art rows 9 to 14) as [x, width], so each
 * body has its own outline: narrow shoulders, a waist and a flared hem; broad shoulders tapering to the hips; or
 * straight up and down. arms: [left x, right x] and the row they start on. legs: [left x, right x, width] (the
 * stance). And side on: torso [x, width] and hem [x, width].
 */
const BODIES = {
  woman: {
    rows: [[5, 6], [5, 6], [5, 6], [6, 4], [5, 6], [4, 8]],
    arms: [4, 11], armTop: 10, legs: [6, 8, 2], side: [6, 5], sideHem: [5, 6],
  },
  man: {
    rows: [[2, 12], [2, 12], [4, 8], [4, 8], [5, 6], [5, 6]],
    arms: [2, 13], armTop: 11, legs: [4, 9, 3], side: [4, 7], sideHem: [5, 6],
  },
  nonbinary: {
    rows: [[4, 8], [4, 8], [4, 8], [4, 8], [4, 8], [4, 8]],
    arms: [3, 12], armTop: 10, legs: [5, 8, 3], side: [5, 6], sideHem: [5, 6],
  },
};

function bodyOf(look) {
  return BODIES[look.body] || BODIES.nonbinary;
}


const ACCESSORY = {
  strap: '#c0392b', card: '#f4f1e6', cup: '#f1ece2', lid: '#7a4b2a', cap: '#2d6cdf', frame: '#20262e',
  lens: '#bfe3ff', scarf: '#d1a23a', tie: '#c0392b', headset: '#1b1f27',
  speaker: '#2a2f38', cone: '#58a6ff', canvas: '#e8dfc8',
};

/** Headwear colours: [main, dark, accent]. */
const HEADWEAR = {
  bow: ['#f0609a', '#c23f75', '#ffd0e4'],
  'ribbon-band': ['#e0475a', '#a82c3d', '#ffc2c9'],
  'flower-clip': ['#ff9ec4', '#e0609a', '#f5c451'],
  'top-hat': ['#20242c', '#0e1116', '#c0392b'],
  beanie: ['#e0762a', '#b4561a', '#f7f1e3'],
  earmuffs: ['#f7f1e3', '#d9cfba', '#3f8f8a'],
  headphones: ['#2a2f38', '#14171c', '#e0475a'],
  'tw-cap': [WREN_GREEN, '#154a37', WREN_GOLD],
};

/** A darker shade of a #rrggbb colour (factor 0–1: share of the brightness kept). */
function darken(hex, factor) {
  const channel = (start) => Math.round(parseInt(hex.slice(start, start + 2), 16) * factor)
    .toString(16).padStart(2, '0');
  return `#${channel(1)}${channel(3)}${channel(5)}`;
}

function outfitOf(look) {
  const base = OUTFITS[look.outfit] || OUTFITS.shirt;
  const top = look.tint || base.top;
  return { ...base, top, shade: darken(top, 0.8) };
}

/* ---------- Facing the viewer, or away (back = true) ---------- */

/** Marks forehead pixels a style leaves bare; replaced with the skin colour when drawn. */
const SKIN_PLACEHOLDER = 'skin';

function hairFront(put, style, [base, light], back) {
  if (style === 'bald') return;
  if (style === 'crop') {
    put(5, 1, 6, 1, base);
    put(4, 2, 8, back ? 3 : 1, base);
    if (!back) { put(4, 3, 1, 1, base); put(11, 3, 1, 1, base); }
    return;
  }
  // The cap of hair every other style shares.
  put(5, 0, 6, 1, base);
  put(4, 1, 8, 2, base);
  if (back) put(4, 3, 8, 4, base);
  else { put(4, 3, 8, 1, base); put(4, 4, 1, 1, base); put(11, 4, 1, 1, base); }
  put(6, 1, 3, 1, light);

  if (style === 'bob' || style === 'long') {
    put(3, 2, 1, 7, base);
    put(12, 2, 1, 7, base);
    if (!back) { put(4, 4, 1, 4, base); put(11, 4, 1, 4, base); } else put(4, 7, 8, 2, base);
  }
  if (style === 'long') {
    put(3, 9, 2, 3, base);
    put(11, 9, 2, 3, base);
    if (back) put(5, 9, 6, 2, base);
  }
  if (style === 'curly') {
    put(3, 1, 10, 3, base);
    put(4, 0, 8, 1, base);
    put(5, -1, 2, 1, base);
    put(9, -1, 2, 1, base);
    put(3, 4, 1, 2, base);
    put(12, 4, 1, 2, base);
    put(5, 0, 1, 1, light);
    put(8, 1, 1, 1, light);
    put(10, 0, 1, 1, light);
    if (!back) put(7, 3, 2, 1, SKIN_PLACEHOLDER);
  }
  if (style === 'ponytail') {
    if (back) {
      put(7, 6, 2, 5, base);
      put(7, 6, 2, 1, light);
    } else {
      put(12, 3, 2, 2, base);
      put(13, 5, 1, 4, base);
    }
  }
  if (style === 'bun') {
    put(6, -2, 4, 2, base);
    put(7, -2, 1, 1, light);
  }
  if (style === 'quiff') {
    put(5, -1, 6, 1, base);
    put(6, -2, 5, 1, base);
    put(7, -1, 3, 1, light);
    if (!back) put(7, 3, 4, 1, SKIN_PLACEHOLDER);
  }
}

function accessoryFront(put, look, back) {
  const a = ACCESSORY;
  switch (look.accessory) {
    case 'lanyard':
      if (back) { put(6, 9, 4, 1, a.strap); break; }
      put(6, 9, 1, 2, a.strap);
      put(9, 9, 1, 2, a.strap);
      put(7, 11, 2, 1, a.strap);
      put(7, 12, 2, 2, a.card);
      break;
    case 'coffee':
      put(12, 11, 2, 3, a.cup);
      put(12, 11, 2, 1, a.lid);
      break;
    case 'glasses':
      if (back) break;
      put(5, 5, 3, 1, a.frame);
      put(8, 5, 3, 1, a.frame);
      put(6, 5, 1, 1, a.lens);
      put(9, 5, 1, 1, a.lens);
      break;
    case 'scarf':
      put(5, 9, 6, 1, a.scarf);
      if (!back) { put(9, 10, 2, 3, a.scarf); put(9, 12, 2, 1, darken(a.scarf, 0.75)); }
      break;
    case 'tie':
      if (back) break;
      put(7, 10, 2, 4, a.tie);
      put(7, 10, 2, 1, darken(a.tie, 0.7));
      break;
    case 'headset':
      put(4, -1, 8, 1, a.headset);
      put(3, 0, 1, 4, a.headset);
      put(12, 0, 1, 4, a.headset);
      put(2, 4, 2, 3, a.headset);
      put(12, 4, 2, 3, a.headset);
      if (!back) { put(12, 7, 1, 1, a.headset); put(10, 8, 2, 1, a.headset); }
      break;
    case 'speaker':
      // A little boombox carried by its handle.
      put(13, 10, 2, 1, a.headset);
      put(12, 11, 4, 4, a.speaker);
      put(13, 12, 2, 2, a.cone);
      put(13, 12, 1, 1, WHITE);
      put(12, 14, 4, 1, a.headset);
      break;
    case 'tw-tote':
      put(1, 11, 1, 2, a.canvas);
      put(3, 11, 1, 2, a.canvas);
      put(0, 13, 5, 4, a.canvas);
      put(0, 16, 5, 1, darken(a.canvas, 0.8));
      if (!back) { put(1, 14, 2, 1, WREN_GOLD); put(3, 14, 1, 1, WREN_GREEN); }
      break;
    case 'tw-mug':
      put(12, 10, 3, 4, WREN_GREEN);
      put(12, 10, 3, 1, WHITE);
      put(12, 12, 3, 1, WREN_GOLD);
      break;
    case 'tw-umbrella':
      put(13, 8, 2, 1, WREN_GOLD);
      put(14, 9, 1, 1, WREN_GOLD);
      put(13, 9, 1, 8, WREN_GREEN);
      put(13, 11, 1, 1, WREN_GOLD);
      put(13, 17, 1, 1, a.headset);
      break;
    case 'tw-lanyard':
      if (back) { put(6, 9, 4, 1, WREN_GREEN); break; }
      put(6, 9, 1, 2, WREN_GREEN);
      put(9, 9, 1, 2, WREN_GREEN);
      put(7, 11, 2, 1, WREN_GREEN);
      put(7, 12, 2, 2, WREN_GOLD);
      break;
    default:
  }
}

function headwearFront(put, look, back) {
  const kind = look.headwear;
  if (kind === 'cap' || kind === 'tw-cap') {
    const cap = kind === 'cap' ? (look.cap || ACCESSORY.cap) : WREN_GREEN;
    put(5, -1, 6, 1, cap);
    put(4, 0, 8, 3, cap);
    if (!back) {
      put(3, 3, 10, 1, kind === 'cap' ? darken(cap, 0.7) : WREN_GOLD);
      if (kind === 'tw-cap') { put(7, 1, 2, 1, WREN_GOLD); put(9, 0, 1, 1, WREN_GOLD); }
    }
    return;
  }
  const [main, dark, accent] = HEADWEAR[kind] || [];
  // From behind, what sits on one side of the head is seen on the other.
  const flip = (x, w) => (back ? 16 - x - w : x);
  switch (kind) {
    case 'bow':
      put(flip(7, 3), -3, 3, 4, main);
      put(flip(12, 3), -3, 3, 4, main);
      put(flip(8, 1), -2, 1, 2, accent);
      put(flip(13, 1), -2, 1, 2, accent);
      put(flip(10, 2), -2, 2, 2, dark);
      break;
    case 'ribbon-band':
      put(4, 1, 8, 1, main);
      put(3, 2, 1, 2, main);
      put(12, 2, 1, 2, main);
      put(flip(10, 2), -1, 2, 2, main);
      put(flip(12, 2), -1, 2, 2, main);
      put(flip(11, 2), 0, 2, 1, dark);
      put(flip(10, 1), -1, 1, 1, accent);
      break;
    case 'flower-clip':
      put(flip(10, 1), 0, 1, 3, main);
      put(flip(9, 3), 1, 3, 1, main);
      put(flip(9, 1), 0, 1, 1, dark);
      put(flip(11, 1), 2, 1, 1, dark);
      put(flip(10, 1), 1, 1, 1, accent);
      put(flip(12, 1), 3, 1, 1, '#3f9a5a');
      break;
    case 'top-hat':
      put(4, -6, 8, 6, main);
      put(4, -6, 1, 6, dark);
      put(4, -1, 8, 1, accent);
      put(2, 0, 12, 1, main);
      put(10, -5, 1, 3, 'rgba(255, 255, 255, 0.18)');
      break;
    case 'beanie':
      put(7, -4, 2, 2, accent);
      put(5, -2, 6, 1, main);
      put(4, -1, 8, 2, main);
      put(3, 1, 10, 2, dark);
      [4, 6, 8, 10].forEach((x) => put(x, 1, 1, 2, main));
      if (back) put(3, 3, 10, 1, main);
      break;
    case 'earmuffs':
      put(4, -1, 8, 1, accent);
      put(3, 0, 1, 3, accent);
      put(12, 0, 1, 3, accent);
      put(2, 3, 2, 4, main);
      put(12, 3, 2, 4, main);
      put(2, 6, 2, 1, dark);
      put(12, 6, 2, 1, dark);
      break;
    case 'headphones':
      put(4, -2, 8, 1, main);
      put(3, -1, 1, 4, main);
      put(12, -1, 1, 4, main);
      put(1, 3, 3, 5, main);
      put(12, 3, 3, 5, main);
      put(1, 4, 1, 3, accent);
      put(14, 4, 1, 3, accent);
      break;
    default:
  }
}

function front(put, look, back, frame) {
  const [skin, skinShade] = SKIN[look.skin] || SKIN['skin-1'];
  const o = outfitOf(look);
  const liftLeft = frame === 1 ? 1 : 0;
  const liftRight = frame === 2 ? 1 : 0;

  const shape = bodyOf(look);
  const [legLeft, legRight, legWidth] = shape.legs;
  put(legLeft, 15, legWidth, 3 - liftLeft, o.legs);
  put(legLeft - 1, 18 - liftLeft, legWidth + 1, 1, SHOE);
  put(legRight, 15, legWidth, 3 - liftRight, o.legs);
  put(legRight, 18 - liftRight, legWidth + 1, 1, SHOE);
  if (o.stripes) {
    put(legLeft + legWidth - 2, 15, 1, 3 - liftLeft, o.stripes);
    put(legRight + 1, 15, 1, 3 - liftRight, o.stripes);
  }

  // Torso, arms and hands, in the body's own silhouette.
  const [hx, hw] = shape.rows[5];
  const [armLeft, armRight] = shape.arms;
  const torso = (color) => shape.rows.forEach(([x, width], row) => put(x, 9 + row, width, 1, color));
  torso(o.top);
  put(hx, 14, hw, 1, o.shade);
  put(armLeft, shape.armTop, 1, 14 - shape.armTop, o.top);
  put(armRight, shape.armTop, 1, 14 - shape.armTop, o.top);
  put(armLeft, o.short ? 12 : 13, 1, o.short ? 2 : 1, skin);
  put(armRight, o.short ? 12 : 13, 1, o.short ? 2 : 1, skin);
  if (o.vest) { torso(o.vest); if (!back) put(7, 10, 2, 5, o.zip); }
  if (o.stripes) { put(5, 9, 1, 6, o.stripes); put(10, 9, 1, 6, o.stripes); }
  if (o.belt) put(hx, 14, hw, 1, o.belt);
  if (o.hood) {
    if (back) { put(5, 8, 6, 4, o.shade); put(6, 12, 4, 1, o.shade); } else {
      put(5, 9, 2, 1, o.shade);
      put(9, 9, 2, 1, o.shade);
      put(6, 10, 1, 2, WHITE);
      put(9, 10, 1, 2, WHITE);
      put(6, 13, 4, 1, o.shade);
    }
  }
  if (!back) {
    if (o.front) put(7, 9, 2, 4, o.front);
    if (o.collar) { put(6, 9, 1, 1, o.shade); put(9, 9, 1, 1, o.shade); }
    if (o.apron) { put(5, 10, 6, 5, o.apron); put(5, 9, 1, 1, o.apron); put(10, 9, 1, 1, o.apron); }
    if (o.badge) put(10, 10, 1, 2, o.badge);
    if (o.wren) { put(9, 11, 2, 1, WREN_GOLD); put(10, 10, 1, 1, WREN_GOLD); }
    put(7, 9, 2, 1, skin);
  }

  // Head: ears, face.
  put(4, 2, 8, 6, skin);
  put(5, 1, 6, 1, skin);
  put(5, 8, 6, 1, skin);
  put(3, 5, 1, 2, skin);
  put(12, 5, 1, 2, skin);
  if (!back) {
    put(6, 5, 1, 2, EYE);
    put(9, 5, 1, 2, EYE);
    put(7, 7, 2, 1, skinShade);
  }
  hairFront((x, y, w, h, c) => put(x, y, w, h, c === SKIN_PLACEHOLDER ? skin : c),
    look.hair, HAIR[look.hairColor] || HAIR.black, back);
  headwearFront(put, look, back);
  accessoryFront(put, look, back);
}

/* ---------- Side on, facing right (mirrored by the caller for left) ---------- */

function hairSide(put, style, [base, light]) {
  if (style === 'bald') return;
  if (style === 'crop') {
    put(5, 1, 6, 1, base);
    put(4, 2, 7, 1, base);
    put(4, 3, 3, 2, base);
    return;
  }
  put(5, 0, 6, 1, base);
  put(4, 1, 8, 2, base);
  put(4, 3, 4, 4, base);
  put(8, 3, 4, 1, base);
  put(6, 1, 3, 1, light);
  if (style === 'bob' || style === 'long') { put(3, 2, 2, 7, base); put(5, 7, 2, 2, base); }
  if (style === 'long') put(3, 9, 3, 3, base);
  if (style === 'curly') {
    put(3, 1, 10, 3, base);
    put(4, 0, 8, 1, base);
    put(5, -1, 2, 1, base);
    put(9, -1, 2, 1, base);
    put(3, 4, 2, 2, base);
    put(5, 0, 1, 1, light);
    put(9, 1, 1, 1, light);
  }
  if (style === 'ponytail') { put(2, 3, 2, 2, base); put(1, 5, 2, 4, base); }
  if (style === 'bun') { put(2, 0, 3, 3, base); put(3, 0, 1, 1, light); }
  if (style === 'quiff') { put(7, -1, 5, 1, base); put(8, -2, 5, 1, base); put(9, -1, 3, 1, light); }
}

function accessorySide(put, look) {
  const a = ACCESSORY;
  switch (look.accessory) {
    case 'lanyard':
      put(9, 9, 1, 3, a.strap);
      put(9, 12, 2, 2, a.card);
      break;
    case 'coffee':
      put(11, 11, 2, 3, a.cup);
      put(11, 11, 2, 1, a.lid);
      break;
    case 'glasses':
      put(7, 5, 5, 1, a.frame);
      put(10, 5, 1, 1, a.lens);
      break;
    case 'scarf':
      put(5, 9, 6, 1, a.scarf);
      put(5, 10, 2, 3, a.scarf);
      break;
    case 'tie':
      put(10, 10, 1, 4, a.tie);
      break;
    case 'headset':
      put(7, -1, 2, 4, a.headset);
      put(6, 3, 3, 4, a.headset);
      put(9, 7, 3, 1, a.headset);
      break;
    case 'speaker':
      put(11, 10, 2, 1, a.headset);
      put(10, 11, 4, 4, a.speaker);
      put(11, 12, 2, 2, a.cone);
      put(11, 12, 1, 1, WHITE);
      put(10, 14, 4, 1, a.headset);
      break;
    case 'tw-tote':
      put(8, 11, 1, 2, a.canvas);
      put(10, 11, 1, 2, a.canvas);
      put(7, 13, 5, 4, a.canvas);
      put(7, 16, 5, 1, darken(a.canvas, 0.8));
      put(8, 14, 2, 1, WREN_GOLD);
      put(10, 14, 1, 1, WREN_GREEN);
      break;
    case 'tw-mug':
      put(11, 10, 3, 4, WREN_GREEN);
      put(11, 10, 3, 1, WHITE);
      put(11, 12, 3, 1, WREN_GOLD);
      break;
    case 'tw-umbrella':
      put(11, 8, 2, 1, WREN_GOLD);
      put(12, 9, 1, 1, WREN_GOLD);
      put(11, 9, 1, 8, WREN_GREEN);
      put(11, 11, 1, 1, WREN_GOLD);
      put(11, 17, 1, 1, a.headset);
      break;
    case 'tw-lanyard':
      put(9, 9, 1, 3, WREN_GREEN);
      put(9, 12, 2, 2, WREN_GOLD);
      break;
    default:
  }
}

function headwearSide(put, look) {
  const kind = look.headwear;
  if (kind === 'cap' || kind === 'tw-cap') {
    const cap = kind === 'cap' ? (look.cap || ACCESSORY.cap) : WREN_GREEN;
    put(5, -1, 6, 1, cap);
    put(4, 0, 8, 3, cap);
    put(10, 3, 4, 1, kind === 'cap' ? darken(cap, 0.7) : WREN_GOLD);
    if (kind === 'tw-cap') put(9, 1, 2, 1, WREN_GOLD);
    return;
  }
  const [main, dark, accent] = HEADWEAR[kind] || [];
  switch (kind) {
    case 'bow':
      put(3, -3, 3, 4, main);
      put(8, -3, 3, 4, main);
      put(4, -2, 1, 2, accent);
      put(9, -2, 1, 2, accent);
      put(6, -2, 2, 2, dark);
      break;
    case 'ribbon-band':
      put(7, 0, 2, 4, main);
      put(5, -1, 2, 2, main);
      put(9, -1, 2, 2, main);
      put(7, -1, 2, 1, dark);
      put(5, -1, 1, 1, accent);
      break;
    case 'flower-clip':
      put(7, 1, 1, 3, main);
      put(6, 2, 3, 1, main);
      put(6, 1, 1, 1, dark);
      put(8, 3, 1, 1, dark);
      put(7, 2, 1, 1, accent);
      break;
    case 'top-hat':
      put(4, -6, 8, 6, main);
      put(4, -6, 1, 6, dark);
      put(4, -1, 8, 1, accent);
      put(2, 0, 12, 1, main);
      put(10, -5, 1, 3, 'rgba(255, 255, 255, 0.18)');
      break;
    case 'beanie':
      put(6, -4, 2, 2, accent);
      put(5, -2, 6, 1, main);
      put(4, -1, 8, 2, main);
      put(3, 1, 9, 2, dark);
      [4, 6, 8, 10].forEach((x) => put(x, 1, 1, 2, main));
      break;
    case 'earmuffs':
      put(7, -1, 2, 4, accent);
      put(6, 3, 4, 4, main);
      put(6, 6, 4, 1, dark);
      break;
    case 'headphones':
      put(7, -2, 2, 5, main);
      put(5, 3, 5, 5, main);
      put(6, 4, 3, 3, accent);
      put(7, 5, 1, 1, dark);
      break;
    default:
  }
}

function side(put, look, frame) {
  const [skin, skinShade] = SKIN[look.skin] || SKIN['skin-1'];
  const o = outfitOf(look);
  if (frame === 1) {
    put(5, 15, 2, 3, o.legs);
    put(9, 15, 2, 3, o.legs);
    put(5, 18, 3, 1, SHOE);
    put(9, 18, 3, 1, SHOE);
  } else {
    put(6, 15, 4, 3, o.legs);
    put(6, 18, 5, 1, SHOE);
    if (o.stripes) put(8, 15, 1, 3, o.stripes);
  }

  const shape = bodyOf(look);
  const [tx, tw] = shape.side;
  const [hx, hw] = shape.sideHem;
  const torso = (color) => {
    put(tx, 9, tw, 6, color);
    put(hx, 14, hw, 1, color);
  };
  torso(o.top);
  put(hx, 14, hw, 1, o.shade);
  if (o.vest) torso(o.vest);
  if (o.stripes) { put(6, 9, 1, 6, o.stripes); put(9, 9, 1, 6, o.stripes); }
  if (o.front) put(10, 10, 1, 3, o.front);
  if (o.apron) put(9, 10, 2, 5, o.apron);
  if (o.belt) put(hx, 14, hw, 1, o.belt);
  if (o.hood) { put(tx - 1, 8, 3, 4, o.shade); put(7, 13, 3, 1, o.shade); }
  if (o.zip) put(10, 10, 1, 5, o.zip);
  if (o.wren) put(9, 11, 1, 1, WREN_GOLD);
  const swing = frame === 1 ? 1 : 0;
  put(7 + swing, 10, 2, 4, o.vest ? o.top : o.shade);
  put(7 + swing, o.short ? 12 : 13, 2, o.short ? 2 : 1, skin);

  put(4, 2, 8, 6, skin);
  put(5, 1, 6, 1, skin);
  put(5, 8, 6, 1, skin);
  put(12, 5, 1, 1, skin);
  put(10, 5, 1, 2, EYE);
  put(10, 7, 2, 1, skinShade);
  hairSide(put, look.hair, HAIR[look.hairColor] || HAIR.black);
  headwearSide(put, look);
  accessorySide(put, look);
}

/**
 * Draws a person with their box's top-left corner at (ox, oy) in art pixels.
 * facing: 'down' (towards the viewer) | 'up' | 'left' | 'right'. frame: 0 standing, 1 or 2 mid-step.
 * shadow: false leaves out the shadow on the floor (portraits).
 */
export function drawPerson(ctx, ox, oy, look, { facing = 'down', frame = 0, shadow = true } = {}) {
  const rects = [];
  const put = (x, y, w, h, color) => rects.push([x, y, w, h, color]);
  if (facing === 'left' || facing === 'right') side(put, look, frame);
  else front(put, look, facing === 'up', frame);

  ctx.save();
  ctx.translate(ox, oy);
  if (facing === 'left') {
    ctx.translate(16, 0);
    ctx.scale(-1, 1);
  }
  if (shadow) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.fillRect(3, 18, 10, 2);
    ctx.fillRect(2, 19, 12, 1);
  }
  ctx.fillStyle = OUTLINE;
  for (const [x, y, w, h] of rects) ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  for (const [x, y, w, h, color] of rects) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

/** The part of a person's box a picture shows, in art pixels: the whole figure, or head and shoulders. */
const CROPS = {
  full: { x: -2, y: -7, width: 20, height: 28 },
  bust: { x: 0, y: -7, width: 16, height: 20 },
};

/**
 * A small canvas showing one person: a portrait, a preview or a thumbnail. Decorative by default (aria-hidden);
 * the text next to it names the person or option.
 * @param {object} look
 * @param {{ crop?: 'full'|'bust', scale?: number }} options scale: CSS pixels per art pixel
 * @returns {{ node: HTMLCanvasElement, paint: (look: object) => void }} paint redraws it with another look
 */
export function spriteCanvas(look, { crop = 'full', scale = 4 } = {}) {
  const box = CROPS[crop];
  const density = Math.min(3, Math.max(1, Math.ceil(window.devicePixelRatio || 1)));
  const node = document.createElement('canvas');
  node.className = 'sprite';
  node.setAttribute('aria-hidden', 'true');
  node.width = box.width * scale * density;
  node.height = box.height * scale * density;
  node.style.width = `${box.width * scale}px`;
  node.style.height = `${box.height * scale}px`;
  const ctx = node.getContext('2d');
  function paint(next) {
    const unit = scale * density;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, node.width, node.height);
    ctx.setTransform(unit, 0, 0, unit, -box.x * unit, -box.y * unit);
    drawPerson(ctx, 0, 0, next, { shadow: crop === 'full' });
  }
  paint(look);
  return { node, paint };
}
