/**
 * The player: name, avatar, personal cash, shop items, hidden cash found, drill and side-quest records, the
 * interview notebook's pages, story flags and career stage.
 * Cash is the player's own money in whole dollars; it is separate from trading P&L and never changes a score.
 * Saved in a Storage-like object (e.g. localStorage). Stored data is untrusted: it is parsed in
 * try/catch and only valid parts are kept. No function mutates its inputs.
 */

import { OFFICE, isWalkable, floorAccess } from './office.js';
import {
  STORAGE_KEY as PROGRESS_KEY, isLevel, isScore, levelPassed,
} from './progress.js';
import { FINAL_EXAM } from './finalExam.js';
import { CASH_MAX, addCash } from './cash.js';
import { newDrill, cleanDrill } from './drill.js';
import { MATH_PAGE, QUEST_FLAGS, cleanQuests, grantedFlags, earnedPages } from './quests.js';
import { isPlainObject, cleanIds } from './untrusted.js';

export { CASH_MAX };

const PLAYER_KEY = 'tradingFloor.player';
const OPTIONS_FIRST_LEVEL = 5;

/**
 * Story flags. 'badge': the recruiter has handed over the visitor badge. 'offer-seen': the offer scene has
 * played. 'visited-*': the floor's first-visit scene has played. 'coach-met': the math coach's first talk has
 * played. 'basement-open', 'roof-told' (a colleague has said where the roof stairs are) and 'roof-open' are set
 * by quest steps (quests.js), never by setFlag.
 */
export const FLAGS = Object.freeze([
  'badge', 'offer-seen', 'visited-bonds', 'visited-options', 'visited-executive', 'coach-met', 'basement-open',
  'roof-told', 'roof-open',
]);

const BODIES = Object.freeze(['woman', 'man', 'nonbinary']);

function free(id) {
  return Object.freeze({ id, price: 0, stall: null, suits: BODIES });
}

function sold(stall, id, price, suits = BODIES) {
  return Object.freeze({ id, price, stall, suits: Object.freeze(suits) });
}

const WOMAN_FIRST = ['woman', 'nonbinary'];
const MAN_FIRST = ['man', 'nonbinary'];

/**
 * Avatar options per slot. Option = { id, price, stall, suits }.
 * price: whole dollars; 0 = free from the start, above 0 = a shop item with this id (item ids are unique).
 * stall: the lobby stall that sells it ('tailor' | 'barber' | 'accessories' | 'merch'), null for a free option.
 * suits: the body choices a stall lists this item first for; a display hint only, anyone can buy and wear
 * anything.
 */
export const AVATAR = Object.freeze({
  body: Object.freeze(BODIES.map(free)),
  skin: Object.freeze(['skin-1', 'skin-2', 'skin-3', 'skin-4', 'skin-5'].map(free)),
  hair: Object.freeze([
    free('short'), free('bob'), free('curly'),
    sold('barber', 'ponytail', 40), sold('barber', 'bun', 40), sold('barber', 'quiff', 50),
  ]),
  hairColor: Object.freeze([
    free('black'), free('brown'), free('blonde'), free('auburn'),
    sold('barber', 'silver', 25), sold('barber', 'teal', 25),
  ]),
  outfit: Object.freeze([
    free('shirt'), free('blouse'), free('sweater'),
    sold('tailor', 'vest', 50), sold('tailor', 'blazer', 70), sold('tailor', 'suit-grey', 90),
    sold('tailor', 'suit-navy', 110), sold('tailor', 'pinstripe', 150),
    sold('merch', 'tw-hoodie', 45), sold('merch', 'tw-fleece', 55),
  ]),
  accessory: Object.freeze([
    free('none'),
    sold('accessories', 'lanyard', 15), sold('accessories', 'coffee', 20), sold('accessories', 'glasses', 30),
    sold('accessories', 'scarf', 30), sold('accessories', 'tie', 40), sold('accessories', 'headset', 40),
    sold('accessories', 'speaker', 30),
    sold('merch', 'tw-tote', 20), sold('merch', 'tw-mug', 15), sold('merch', 'tw-umbrella', 25),
    sold('merch', 'tw-lanyard', 20),
  ]),
  headwear: Object.freeze([
    free('none'),
    sold('accessories', 'cap', 25), sold('accessories', 'bow', 20, WOMAN_FIRST),
    sold('accessories', 'ribbon-band', 15, WOMAN_FIRST), sold('accessories', 'flower-clip', 15, WOMAN_FIRST),
    sold('accessories', 'top-hat', 40, MAN_FIRST), sold('accessories', 'beanie', 20),
    sold('accessories', 'earmuffs', 20), sold('accessories', 'headphones', 30),
    sold('merch', 'tw-cap', 20),
  ]),
});

function look(body, hair, hairColor, outfit) {
  return Object.freeze({ body, skin: 'skin-3', hair, hairColor, outfit, accessory: 'none', headwear: 'none' });
}

/**
 * The ready-made look the character creator starts from for each body choice: a complete avatar of free
 * options. Every option can then be changed, and no option depends on the body.
 */
export const PRESETS = Object.freeze({
  woman: look('woman', 'bob', 'brown', 'blouse'),
  man: look('man', 'short', 'black', 'shirt'),
  nonbinary: look('nonbinary', 'curly', 'auburn', 'sweater'),
});

/** Cash paid at a desk and with the offer, in whole dollars. */
export const PAY = Object.freeze({ firstPass: 60, newBest: 10, offer: 250 });

/** The exam score (0–9999) needed for the internship offer: the exam's C cut-off (5,500). */
export const OFFER_SCORE = FINAL_EXAM.gradeCutoffs.C;

const SLOTS = Object.freeze(Object.keys(AVATAR));
const SHOP_ITEMS = Object.freeze(SLOTS.flatMap((slot) => AVATAR[slot]).filter((item) => item.price > 0));
const CASH_SPOT_IDS = Object.freeze(OFFICE.floors.flatMap((floor) => floor.spots)
  .filter((spot) => spot.amount > 0).map((spot) => spot.id));
/** The flag a player needs to stand on each hidden floor. */
const HIDDEN_FLOOR_FLAGS = Object.freeze({ basement: 'basement-open', roof: 'roof-open' });
/** The body of a character made before there was a choice (a legacy save), and of a player not yet created. */
const DEFAULT_BODY = 'nonbinary';
/** 'cap' was an accessory in legacy saves; it is headwear now. */
const LEGACY_CAP = 'cap';
const MAX_SHUFFLE = 0xffffffff;
/** The longest name a player can have, in characters. */
export const NAME_MAX = 20;

function defaultAvatar() {
  return { ...Object.fromEntries(SLOTS.map((slot) => [slot, AVATAR[slot][0].id])), body: DEFAULT_BODY };
}

/**
 * @param {number} [seed] an integer drawn once by the caller for this save; it fixes the on-screen order of
 *   quest choices (reduced to 32 bits; anything that is not a number counts as 0)
 * @returns {object} a Player (see src/contracts.js): not created, no name, default free avatar, cash 0,
 *   nothing owned, found, played or started, standing at the lobby spawn (at: null)
 */
export function newPlayer(seed = 0) {
  return {
    created: false, name: '', avatar: defaultAvatar(), cash: 0, owned: [], searched: [], paid: {}, flags: [], hired: false,
    at: null, drill: newDrill(), quests: {}, pages: [], shuffle: seed >>> 0,
  };
}

function findOption(slot, optionId) {
  return SLOTS.includes(slot) ? AVATAR[slot].find((item) => item.id === optionId) : undefined;
}

function canWear(owned, slot, optionId) {
  const found = findOption(slot, optionId);
  return found !== undefined && (found.price === 0 || owned.includes(optionId));
}

/**
 * A name as the game keeps it: plain text on one line. Anything that is not a string counts as no name.
 * Control and other invisible characters are removed, runs of spaces become one space, the ends are trimmed and
 * the result is cut to NAME_MAX characters (whole characters, never half of a surrogate pair).
 */
function cleanName(value) {
  if (typeof value !== 'string') return '';
  const text = value.replace(/\p{C}/gu, ' ').replace(/\s+/gu, ' ').trim();
  return [...text].slice(0, NAME_MAX).join('').trim();
}

function cleanCash(value) {
  return Number.isInteger(value) && value >= 0 ? Math.min(value, CASH_MAX) : 0;
}

/** What a stored avatar holds for a slot, with a legacy save's cap moved from accessory to headwear. */
function storedOption(value, slot) {
  const capAsAccessory = value.accessory === LEGACY_CAP && value.headwear === undefined;
  if (capAsAccessory && slot === 'headwear') return LEGACY_CAP;
  if (capAsAccessory && slot === 'accessory') return undefined;
  return value[slot];
}

function cleanAvatar(value, owned) {
  const avatar = defaultAvatar();
  if (!isPlainObject(value)) return avatar;
  for (const slot of SLOTS) {
    const optionId = storedOption(value, slot);
    if (canWear(owned, slot, optionId)) avatar[slot] = optionId;
  }
  return avatar;
}

/** Keeps only canonical level keys "1"–"8" with integer scores 0–9999, so "__proto__" and the like are dropped. */
function cleanPaid(value) {
  const paid = {};
  if (!isPlainObject(value)) return paid;
  for (const key of Object.keys(value)) {
    const level = Number(key);
    if (isLevel(level) && String(level) === key && isScore(value[key])) paid[key] = value[key];
  }
  return paid;
}

function isStandable(at) {
  if (!isPlainObject(at)) return false;
  const floor = OFFICE.floors.find((candidate) => candidate.id === at.floorId);
  return floor !== undefined && Number.isInteger(at.x) && Number.isInteger(at.y) && isWalkable(floor, at.x, at.y);
}

/** A stored position, or null unless it is a walkable tile of a floor the player's flags let them stand on. */
function cleanAt(value, flags) {
  if (!isStandable(value)) return null;
  const needed = HIDDEN_FLOOR_FLAGS[value.floorId];
  return needed === undefined || flags.includes(needed) ? { floorId: value.floorId, x: value.x, y: value.y } : null;
}

/** Flags that follow from the rest of the save: quest flags from quest steps, 'offer-seen' only when hired. */
function cleanFlags(value, hired, quests) {
  const stored = cleanIds(value, FLAGS);
  const granted = grantedFlags(quests);
  return FLAGS.filter((flag) => {
    if (QUEST_FLAGS.includes(flag)) return granted.includes(flag);
    return stored.includes(flag) && (flag !== 'offer-seen' || hired);
  });
}

/**
 * The notebook pages earned, in the stored order where there is one (first copy of each kept). Linear in the
 * stored array's length, so a huge hand-edited array cannot stall loading.
 */
function cleanPages(value, earned) {
  const kept = new Set();
  if (Array.isArray(value)) {
    for (const page of value) if (earned.includes(page)) kept.add(page);
  }
  return [...kept, ...earned.filter((page) => !kept.has(page))];
}

function cleanShuffle(value) {
  return Number.isInteger(value) && value >= 0 && value <= MAX_SHUFFLE ? value : 0;
}

/**
 * @param {Storage|null} storage Storage-like object with getItem
 * @returns {object} a valid Player. A new player when storage is missing, unreadable or holds invalid data;
 *   otherwise invalid parts are dropped or defaulted: a name that is not plain one-line text of at most
 *   NAME_MAX characters (cleaned as setName does; '' when it is not a string); unknown item, spot, flag, quest and page ids; cash that
 *   is not a whole number of dollars >= 0 (cash above CASH_MAX is capped); avatar options that are not free and
 *   not owned; an `at` that is not a walkable tile of a known floor; drill and quest records that break their
 *   own rules (cleanDrill, cleanQuests); a shuffle that is not a 32-bit whole number.
 *   Fields must also agree with each other: hired is kept only with the 'badge' flag; 'offer-seen' only when
 *   hired; while created is false the avatar keeps only free options; 'basement-open', 'roof-told' and
 *   'roof-open' are set exactly when the quest step that grants them is finished; pages are exactly the quests
 *   with a choice made, plus 'mental-math' with 'coach-met'; `at` is on a hidden floor only when it is open.
 *   A legacy save loads whole: its `collected` is read as `searched`, a cap worn as an accessory moves to
 *   headwear, and its character gets the body 'nonbinary'. Never throws.
 */
export function loadPlayer(storage) {
  let data;
  try {
    data = JSON.parse(storage.getItem(PLAYER_KEY));
  } catch {
    return newPlayer();
  }
  if (!isPlainObject(data)) return newPlayer();
  const created = data.created === true;
  const owned = cleanIds(data.owned, SHOP_ITEMS.map((item) => item.id));
  const hired = data.hired === true && cleanIds(data.flags, FLAGS).includes('badge');
  const quests = cleanQuests(data.quests);
  const flags = cleanFlags(data.flags, hired, quests);
  const earned = [...earnedPages(quests), ...(flags.includes('coach-met') ? [MATH_PAGE] : [])];
  return {
    created,
    name: cleanName(data.name),
    avatar: cleanAvatar(data.avatar, created ? owned : []),
    cash: cleanCash(data.cash),
    owned,
    searched: cleanIds(Array.isArray(data.searched) ? data.searched : data.collected, CASH_SPOT_IDS),
    paid: cleanPaid(data.paid),
    flags,
    hired,
    at: cleanAt(data.at, flags),
    drill: cleanDrill(data.drill),
    quests,
    pages: cleanPages(data.pages, earned),
    shuffle: cleanShuffle(data.shuffle),
  };
}

/**
 * @param {Storage|null} storage Storage-like object with setItem
 * @param {object} player a Player
 * @returns {boolean} true if saved; false if storage is missing or fails. Never throws.
 */
export function savePlayer(storage, player) {
  try {
    const {
      created, name, avatar, cash, owned, searched, paid, flags, hired, at, drill, quests, pages, shuffle,
    } = player;
    storage.setItem(PLAYER_KEY, JSON.stringify({
      created, name, avatar, cash, owned, searched, paid, flags, hired, at, drill, quests, pages, shuffle,
    }));
    return true;
  } catch {
    return false;
  }
}

/**
 * Starts over: removes the saved player and the saved progress.
 * @param {Storage|null} storage Storage-like object with removeItem
 * @returns {boolean} true if both keys were removed; false if storage is missing or fails. Never throws.
 */
export function resetGame(storage) {
  try {
    storage.removeItem(PLAYER_KEY);
    storage.removeItem(PROGRESS_KEY);
    return true;
  } catch {
    return false;
  }
}

/**
 * Finishes the character creator.
 * @param {object} player a Player
 * @param {{ body: string, skin: string, hair: string, hairColor: string, outfit: string, accessory: string,
 *   headwear: string }} avatar option ids, one for each of the seven AVATAR slots
 * @returns {object} the Player with this avatar and created: true
 * @throws {RangeError} unless every slot holds a free option
 */
export function createCharacter(player, avatar) {
  for (const slot of SLOTS) {
    if (findOption(slot, avatar[slot])?.price !== 0) {
      throw new RangeError(`createCharacter: ${slot} must be a free option`);
    }
  }
  return { ...player, created: true, avatar: Object.fromEntries(SLOTS.map((slot) => [slot, avatar[slot]])) };
}

/**
 * Names the player, or clears the name. The name is optional, is only ever shown back to the player, and never
 * changes a rule or a score.
 * @param {object} player a Player
 * @param {*} name what was typed
 * @returns {object} the Player with the name as plain one-line text of at most NAME_MAX characters: control and
 *   invisible characters removed, runs of spaces made one, ends trimmed. '' (no name) for anything that is not a
 *   string or has nothing left. Never throws.
 */
export function setName(player, name) {
  return { ...player, name: cleanName(name) };
}

/**
 * @param {object} player a Player
 * @param {'body'|'skin'|'hair'|'hairColor'|'outfit'|'accessory'|'headwear'} slot a key of AVATAR
 * @param {string} optionId
 * @returns {object} the Player wearing the option
 * @throws {RangeError} unless the option exists in that slot and is free or owned
 */
export function wear(player, slot, optionId) {
  if (!canWear(player.owned, slot, optionId)) {
    throw new RangeError(`wear: "${optionId}" is not a ${slot} option the player has`);
  }
  return { ...player, avatar: { ...player.avatar, [slot]: optionId } };
}

/**
 * @param {object} player a Player
 * @param {string} itemId a shop item id (an AVATAR option with a price above 0)
 * @returns {{ ok: boolean, reason: null|'owned'|'cash'|'unknown' }} 'unknown': no such shop item; 'owned':
 *   already bought; 'cash': the price is more than the player's cash
 */
export function canBuy(player, itemId) {
  const item = SHOP_ITEMS.find((candidate) => candidate.id === itemId);
  if (!item) return { ok: false, reason: 'unknown' };
  if (player.owned.includes(itemId)) return { ok: false, reason: 'owned' };
  if (player.cash < item.price) return { ok: false, reason: 'cash' };
  return { ok: true, reason: null };
}

/**
 * @param {object} player a Player
 * @param {string} itemId a shop item id
 * @returns {object} the Player with cash down by the price and the item added to owned (not yet worn)
 * @throws {RangeError} unless canBuy(player, itemId).ok
 */
export function buy(player, itemId) {
  const { ok, reason } = canBuy(player, itemId);
  if (!ok) throw new RangeError(`buy: cannot buy "${itemId}" (${reason})`);
  const { price } = SHOP_ITEMS.find((candidate) => candidate.id === itemId);
  return { ...player, cash: player.cash - price, owned: [...player.owned, itemId] };
}

/**
 * Searches a piece of furniture.
 * @param {object} player a Player
 * @param {{ id: string, amount: number }} spot a Spot from a floor (amount in whole dollars)
 * @returns {{ player: object, amount: number }} the first search of a spot that holds cash adds its amount and
 *   records the spot in searched; a later search, or a spot with no cash, changes nothing and gives amount 0
 */
export function search(player, spot) {
  if (spot.amount <= 0 || player.searched.includes(spot.id)) return { player, amount: 0 };
  return { player: { ...addCash(player, spot.amount), searched: [...player.searched, spot.id] }, amount: spot.amount };
}

/**
 * @param {object} player a Player
 * @param {string} flag one of FLAGS that is not granted by a quest step
 * @returns {object} the Player with the flag set (the same player if it was already set)
 * @throws {RangeError} for a flag not in FLAGS, or one that only a quest step may set ('basement-open',
 *   'roof-told', 'roof-open': see advanceQuest and chooseQuest)
 */
export function setFlag(player, flag) {
  if (!FLAGS.includes(flag)) throw new RangeError(`setFlag: unknown flag "${flag}"`);
  if (QUEST_FLAGS.includes(flag)) throw new RangeError(`setFlag: "${flag}" is set by a quest step`);
  return player.flags.includes(flag) ? player : { ...player, flags: [...player.flags, flag] };
}

/**
 * @param {object} player a Player
 * @param {{ floorId: string, x: number, y: number }} at floor id and tile
 * @returns {object} the Player standing there
 * @throws {RangeError} unless it is a walkable tile of a known floor
 */
export function moveTo(player, { floorId, x, y }) {
  if (!isStandable({ floorId, x, y })) throw new RangeError(`moveTo: cannot stand at ${floorId} (${x}, ${y})`);
  return { ...player, at: { floorId, x, y } };
}

/**
 * Pays the player for a finished round at a desk. Each level pays once for the first pass and once more for each
 * higher passing score, so replaying the same score earns nothing.
 * @param {object} player a Player
 * @param {number} level 1–8
 * @param {{ correct: number, passed: boolean }} result the level's score (integer 0–9999) and whether it passed
 * @returns {{ player: object, pay: { firstPass: number, newBest: number, total: number } }} whole dollars.
 *   firstPass: PAY.firstPass the first time the level is passed, else 0. newBest: PAY.newBest on a later pass
 *   whose score beats the score already paid for, else 0. Never both; a fail pays nothing. paid[level] is set
 *   to correct only when something is paid.
 * @throws {RangeError} unless level is an integer 1–8 and correct an integer 0–9999
 */
export function payForLevel(player, level, { correct, passed }) {
  if (!isLevel(level)) throw new RangeError('payForLevel: level must be an integer 1–8');
  if (!isScore(correct)) throw new RangeError('payForLevel: correct must be an integer 0–9999');
  const first = !Object.prototype.hasOwnProperty.call(player.paid, level);
  const firstPass = passed && first ? PAY.firstPass : 0;
  const newBest = passed && !first && correct > player.paid[level] ? PAY.newBest : 0;
  const total = firstPass + newBest;
  if (total === 0) return { player, pay: { firstPass, newBest, total } };
  const paidPlayer = { ...addCash(player, total), paid: { ...player.paid, [level]: correct } };
  return { player: paidPlayer, pay: { firstPass, newBest, total } };
}

/**
 * @param {{ score: number, stoppedOut: boolean }} examResult the final exam's result (score 0–9999)
 * @returns {boolean} true if the head of trading makes the offer: not stopped out and score >= OFFER_SCORE
 */
export function examOffer(examResult) {
  return !examResult.stoppedOut && examResult.score >= OFFER_SCORE;
}

/**
 * Takes the internship offer and its signing bonus, once.
 * @param {object} player a Player
 * @returns {{ player: object, pay: number }} hired: true and pay = PAY.offer dollars added to cash; a player
 *   who is already hired is returned unchanged with pay 0
 */
export function acceptOffer(player) {
  if (player.hired) return { player, pay: 0 };
  return { player: { ...addCash(player, PAY.offer), hired: true }, pay: PAY.offer };
}

/**
 * @param {{ unlocked: number[], best: object }} progress
 * @param {object} player a Player
 * @returns {'applicant'|'candidate'|'finalist'|'intern'} intern: hired; finalist: the executive floor is open;
 *   candidate: has the badge; otherwise applicant
 */
export function careerStage(progress, player) {
  if (player.hired) return 'intern';
  if (floorAccess(progress, player).executive) return 'finalist';
  return player.flags.includes('badge') ? 'candidate' : 'applicant';
}

function levelGoal(level) {
  return { kind: 'level', level, floorId: level < OPTIONS_FIRST_LEVEL ? 'bonds' : 'options' };
}

/**
 * What the story wants the player to do next.
 * @param {{ unlocked: number[], best: object }} progress
 * @param {object} player a Player
 * @returns {{ kind: 'create'|'recruiter'|'level'|'exam'|'done', level: number|null, floorId: string }}
 *   create: finish the character creator; recruiter: get the badge in the lobby; level: the lowest unlocked
 *   level not yet played (no best score, or best < 1), on its floor; if every unlocked level has been played,
 *   the lowest unlocked level not yet passed (levelPassed); exam: every unlocked level is passed, see the head
 *   of trading (level 9); done: hired.
 */
export function nextGoal(progress, player) {
  if (!player.created) return { kind: 'create', level: null, floorId: 'lobby' };
  if (player.hired) return { kind: 'done', level: null, floorId: 'executive' };
  if (!player.flags.includes('badge')) return { kind: 'recruiter', level: null, floorId: 'lobby' };
  const unlocked = [...progress.unlocked].sort((a, b) => a - b);
  const unplayed = unlocked.find((level) => (progress.best?.[level] ?? 0) < 1);
  const todo = unplayed ?? unlocked.find((level) => !levelPassed(progress, level));
  if (todo !== undefined) return levelGoal(todo);
  return { kind: 'exam', level: 9, floorId: 'executive' };
}
