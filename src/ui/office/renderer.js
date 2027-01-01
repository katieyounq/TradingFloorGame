/**
 * The office canvas: the floor picture from tiles.js (kept in an off-screen canvas), and on top of it the
 * people, the player and the markers over people's heads and over furniture a quest points at. Everything is
 * drawn at a whole number of device pixels per art pixel, so the pixel art stays crisp at any size.
 */
import { OFFICE } from '../../contracts.js';
import { TILE, paintFloor } from './tiles.js';
import { drawPerson } from './sprites.js';

const ART_WIDTH = OFFICE.width * TILE;
const ART_HEIGHT = OFFICE.height * TILE;
const MAX_UNIT = 8;
/** A person's box starts this many art pixels above their tile, so their feet stand near its bottom edge. */
const RISE = 4;
const BUBBLE = '#f7f9fb';
const BUBBLE_EDGE = '#10151d';

/** Marker pictures, 6 × 5 art pixels inside the bubble: rows of '1' = ink. */
const MARKS = {
  goal: { ink: '#d9620f', rows: ['001100', '001100', '001100', '000000', '001100'] },
  done: { ink: '#1f9d55', rows: ['000001', '000011', '100110', '111100', '011000'] },
  shop: { ink: '#b8860b', rows: ['011110', '110011', '110000', '110011', '011110'] },
  // Someone with something to say that is not the main story: three quiet dots.
  quest: { ink: '#3f6fb0', rows: ['000000', '000000', '101010', '000000', '000000'] },
};
const QUEST_GLINT = '#9fc4f5';

/**
 * @param {HTMLCanvasElement} canvas
 * @returns {{ fit, setFloor, draw }}
 */
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const layer = document.createElement('canvas');
  let unit = 0;
  let floor = null;

  function repaintLayer() {
    if (!floor || !unit) return;
    layer.width = ART_WIDTH * unit;
    layer.height = ART_HEIGHT * unit;
    const layerCtx = layer.getContext('2d');
    layerCtx.setTransform(unit, 0, 0, unit, 0, 0);
    paintFloor(layerCtx, floor);
  }

  /**
   * Sizes the canvas to the largest crisp size that fits availWidth × availHeight CSS pixels.
   * @returns {number} the canvas's CSS width in pixels
   */
  function fit(availWidth, availHeight) {
    const density = window.devicePixelRatio || 1;
    const byWidth = Math.floor((availWidth * density) / ART_WIDTH);
    const byHeight = Math.floor((availHeight * density) / ART_HEIGHT);
    const next = Math.max(1, Math.min(MAX_UNIT, byWidth, byHeight));
    const cssWidth = (ART_WIDTH * next) / density;
    if (next !== unit) {
      unit = next;
      canvas.width = ART_WIDTH * unit;
      canvas.height = ART_HEIGHT * unit;
      repaintLayer();
    }
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${(ART_HEIGHT * unit) / density}px`;
    return cssWidth;
  }

  function setFloor(next) {
    floor = next;
    repaintLayer();
  }

  /** Art pixels snapped to whole device pixels. */
  const snap = (value) => Math.round(value * unit) / unit;

  function drawMark(kind, x, y, lift) {
    const { ink, rows } = MARKS[kind];
    const left = x * TILE + 4;
    const top = Math.max(0, y * TILE - RISE - 11) - lift;
    ctx.fillStyle = BUBBLE_EDGE;
    ctx.fillRect(left, top - 1, 8, 9);
    ctx.fillRect(left - 1, top, 10, 7);
    ctx.fillRect(left + 2, top + 8, 4, 1);
    ctx.fillStyle = BUBBLE;
    ctx.fillRect(left, top, 8, 7);
    ctx.fillRect(left + 3, top + 7, 2, 1);
    ctx.fillStyle = ink;
    rows.forEach((row, r) => [...row].forEach((bit, c) => {
      if (bit === '1') ctx.fillRect(left + 1 + c, top + 1 + r, 1, 1);
    }));
  }

  function drawMirror(x, y) {
    const left = x * TILE;
    const top = y * TILE;
    ctx.fillStyle = '#c9a24a';
    ctx.fillRect(left + 2, top, 12, 16);
    ctx.fillStyle = '#bfe6f2';
    ctx.fillRect(left + 3, top + 1, 10, 14);
    ctx.fillStyle = '#e9f8fc';
    ctx.fillRect(left + 4, top + 2, 2, 6);
    ctx.fillRect(left + 6, top + 2, 1, 3);
    ctx.fillStyle = '#8fc4d6';
    ctx.fillRect(left + 9, top + 8, 3, 6);
  }

  /** A small four-point glint over a piece of furniture that a side quest starts or carries on at. */
  function drawGlint({ x, y }, bright) {
    const left = x * TILE + 11;
    const top = y * TILE + 1;
    ctx.fillStyle = bright ? '#ffffff' : QUEST_GLINT;
    ctx.fillRect(left + 1, top, 1, 3);
    ctx.fillRect(left, top + 1, 3, 1);
  }

  /**
   * Draws one frame.
   * @param {object} scene
   *   people: [{ thing, look, facing }]   mirror: Thing | null
   *   player: { x, y (tiles, may be between two), facing, frame, look }
   *   marks: { [thingId]: 'goal' | 'done' | 'shop' | 'quest' }   glints: [{ x, y }] furniture tiles to mark
   *   time: ms   still: true to hold markers and glints still
   */
  function draw({ people, mirror, player, marks, glints, time, still }) {
    if (!unit || !floor) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(layer, 0, 0);
    ctx.setTransform(unit, 0, 0, unit, 0, 0);

    if (mirror) drawMirror(mirror.x, mirror.y);

    const figures = people.map(({ thing, look, facing }) => ({ x: thing.x, y: thing.y, look, facing, frame: 0 }));
    figures.push(player);
    figures.sort((a, b) => a.y - b.y);
    for (const figure of figures) {
      drawPerson(ctx, snap(figure.x * TILE), snap(figure.y * TILE - RISE), figure.look,
        { facing: figure.facing, frame: figure.frame });
    }

    const lift = still ? 0 : Math.floor(time / 400) % 2;
    for (const thing of floor.things) {
      if (marks[thing.id]) drawMark(marks[thing.id], thing.x, thing.y, marks[thing.id] === 'quest' ? 0 : lift);
    }
    const bright = !still && Math.floor(time / 450) % 3 === 0;
    glints.forEach((tile) => drawGlint(tile, bright));
  }

  return { fit, setFloor, draw };
}
