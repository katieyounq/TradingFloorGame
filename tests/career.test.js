import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FLAGS, AVATAR, PRESETS, PAY, OFFER_SCORE, CASH_MAX, newPlayer, loadPlayer, savePlayer, resetGame,
  createCharacter, setName, NAME_MAX, wear, canBuy, buy, search, setFlag, moveTo, payForLevel, examOffer, acceptOffer, careerStage,
  nextGoal,
} from '../src/game/career.js';
import { DRILL } from '../src/game/drill.js';
import { QUESTS } from '../src/game/quests.js';
import { OFFICE, getFloor, isWalkable } from '../src/game/office.js';
import { loadProgress, saveProgress, recordResult, recordExam } from '../src/game/progress.js';
import { FINAL_EXAM } from '../src/game/finalExam.js';

const PLAYER_KEY = 'tradingFloor.player';
const PROGRESS_KEY = 'tradingFloor.progress';
const SLOTS = ['body', 'skin', 'hair', 'hairColor', 'outfit', 'accessory', 'headwear'];
const FREE_AVATAR = {
  body: 'man', skin: 'skin-3', hair: 'curly', hairColor: 'auburn', outfit: 'sweater', accessory: 'none', headwear: 'none',
};
const SHOP = SLOTS.flatMap((slot) => AVATAR[slot]).filter((item) => item.price > 0);
const SPOTS = OFFICE.floors.flatMap((floor) => floor.spots);
const CASH_SPOTS = SPOTS.filter((spot) => spot.amount > 0);
const PLAYER_KEYS = [
  'at', 'avatar', 'cash', 'created', 'drill', 'flags', 'hired', 'name', 'owned', 'pages', 'paid', 'quests', 'searched',
  'shuffle',
];
const sum = (amounts) => amounts.reduce((total, amount) => total + amount, 0);

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (Object.keys(data).includes(key) ? data[key] : null),
    setItem: (key, value) => { data[key] = String(value); },
    removeItem: (key) => { delete data[key]; },
  };
}

const throwingStorage = {
  getItem() { throw new Error('denied'); },
  setItem() { throw new Error('quota'); },
  removeItem() { throw new Error('denied'); },
};

function stored(value) {
  return fakeStorage({ [PLAYER_KEY]: typeof value === 'string' ? value : JSON.stringify(value) });
}

function withCash(cash) {
  return { ...newPlayer(), cash };
}

/** The current fields: drill record, quest records, notebook pages, shuffle seed, and the flags that depend on them. */
function assertValidExtras(player) {
  const { drill, quests, pages, flags } = player;
  assert.ok(Number.isInteger(player.shuffle) && player.shuffle >= 0 && player.shuffle <= 0xffffffff);
  assert.deepEqual(Object.keys(drill).sort(), ['best', 'bestPays', 'paid', 'passed']);
  assert.deepEqual(drill.passed, [1, 2, 3].slice(0, drill.passed.length), 'tiers are passed in order');
  for (const part of [drill.best, drill.paid, drill.bestPays]) {
    assert.equal(Object.getPrototypeOf(part), Object.prototype);
    for (const key of Object.keys(part)) assert.ok(['1', '2', '3'].includes(key), `tier key ${key}`);
  }
  assert.deepEqual(Object.keys(drill.paid).map(Number), drill.passed, 'a paid score for passed tiers only');
  for (const tier of drill.passed) assert.ok(drill.best[tier] >= drill.paid[tier]);
  for (const key of Object.keys(drill.best)) assert.ok(Number.isInteger(drill.best[key]) && drill.best[key] >= 0 && drill.best[key] <= 9000);
  for (const key of Object.keys(drill.bestPays)) {
    assert.ok(drill.passed.includes(Number(key)) && [0, 1, 2, 3].includes(drill.bestPays[key]));
  }

  assert.equal(Object.getPrototypeOf(quests), Object.prototype);
  const granted = [];
  const earned = [];
  for (const questId of Object.keys(quests)) {
    const quest = QUESTS.find((candidate) => candidate.id === questId);
    assert.ok(quest, `known quest ${questId}`);
    const { steps, choice } = quests[questId];
    assert.deepEqual(Object.keys(quests[questId]).sort(), ['choice', 'steps']);
    assert.ok(steps.length > 0, 'only started quests are stored');
    assert.deepEqual(steps, [...new Set(steps)].sort((a, b) => a - b));
    for (const number of steps) {
      const step = quest.steps[number - 1];
      assert.ok(step, `${questId} step ${number}`);
      for (const needed of step.needs) assert.ok(steps.includes(needed), `${questId} step ${number} needs ${needed}`);
      if (step.grants) granted.push(step.grants);
    }
    const decided = steps.some((number) => quest.steps[number - 1].kind === 'decide');
    assert.equal(choice !== null, decided, `${questId}: a choice exactly when the decide step is finished`);
    if (choice !== null) {
      assert.ok(['A', 'B', 'C'].includes(choice));
      earned.push(questId);
    }
  }
  for (const flag of ['basement-open', 'roof-told', 'roof-open']) {
    assert.equal(flags.includes(flag), granted.includes(flag), `${flag} exactly when its quest step is finished`);
  }
  if (flags.includes('coach-met')) earned.push('mental-math');
  assert.deepEqual([...pages].sort(), earned.sort(), 'pages are exactly the ones earned');
  assert.equal(new Set(pages).size, pages.length);
}

/** Fails unless `player` satisfies every rule of the Player shape in the contract. */
function assertValidPlayer(player) {
  assert.deepEqual(Object.keys(player).sort(), PLAYER_KEYS);
  assert.equal(Object.getPrototypeOf(player), Object.prototype);
  assertValidExtras(player);
  assert.equal(typeof player.created, 'boolean');
  assert.equal(typeof player.hired, 'boolean');
  assert.equal(typeof player.name, 'string');
  assert.ok([...player.name].length <= NAME_MAX && player.name === player.name.trim(), `name "${player.name}"`);
  assert.ok(!/\p{C}|\s{2}/u.test(player.name), 'a name is plain one-line text');
  assert.ok(Number.isInteger(player.cash) && player.cash >= 0 && player.cash <= CASH_MAX, `cash ${player.cash}`);
  assert.deepEqual(Object.keys(player.avatar).sort(), [...SLOTS].sort());
  for (const slot of SLOTS) {
    const worn = AVATAR[slot].find((item) => item.id === player.avatar[slot]);
    assert.ok(worn, `${slot}: ${player.avatar[slot]}`);
    assert.ok(worn.price === 0 || player.owned.includes(worn.id), `${slot}: ${worn.id} is free or owned`);
  }
  for (const [list, allowed] of [
    [player.owned, SHOP.map((item) => item.id)],
    [player.searched, CASH_SPOTS.map((spot) => spot.id)],
    [player.flags, FLAGS],
  ]) {
    assert.ok(Array.isArray(list));
    assert.equal(new Set(list).size, list.length, 'no duplicates');
    for (const id of list) assert.ok(allowed.includes(id), id);
  }
  assert.equal(Object.getPrototypeOf(player.paid), Object.prototype);
  for (const key of Object.keys(player.paid)) {
    assert.ok(['1', '2', '3', '4', '5', '6', '7', '8'].includes(key), `paid key ${key}`);
    assert.ok(Number.isInteger(player.paid[key]) && player.paid[key] >= 0 && player.paid[key] <= 9999);
  }
  if (player.hired) assert.ok(player.flags.includes('badge'), 'hired needs the badge');
  if (player.flags.includes('offer-seen')) assert.ok(player.hired, 'offer-seen needs hired');
  if (!player.created) {
    for (const slot of SLOTS) {
      assert.equal(AVATAR[slot].find((item) => item.id === player.avatar[slot]).price, 0, `${slot} free until created`);
    }
  }
  if (player.at !== null) {
    assert.deepEqual(Object.keys(player.at).sort(), ['floorId', 'x', 'y']);
    assert.ok(isWalkable(getFloor(player.at.floorId), player.at.x, player.at.y));
    if (player.at.floorId === 'basement') assert.ok(player.flags.includes('basement-open'));
    if (player.at.floorId === 'roof') assert.ok(player.flags.includes('roof-open'));
  }
}

test('constants: flags, pay in whole dollars, the offer score and the cash cap', () => {
  assert.ok(FLAGS.includes('badge') && FLAGS.includes('offer-seen'));
  assert.equal(new Set(FLAGS).size, FLAGS.length);
  for (const amount of [PAY.firstPass, PAY.newBest, PAY.offer]) assert.ok(Number.isInteger(amount) && amount > 0);
  assert.ok(PAY.newBest < PAY.firstPass, 'a new best pays less than the first pass');
  assert.equal(OFFER_SCORE, FINAL_EXAM.gradeCutoffs.C, 'a C gets the offer');
  assert.equal(OFFER_SCORE, 5500);
  assert.equal(CASH_MAX, 99999);
  assert.ok(Number.isInteger(CASH_MAX) && CASH_MAX > 0);
});

test('AVATAR has the required options, free sets, stalls and unique item ids', () => {
  const free = (slot) => AVATAR[slot].filter((item) => item.price === 0).length;
  assert.deepEqual(Object.keys(AVATAR), SLOTS);
  assert.deepEqual(AVATAR.body.map((item) => [item.id, item.price]), [['woman', 0], ['man', 0], ['nonbinary', 0]]);
  assert.ok(AVATAR.skin.length >= 5);
  assert.equal(free('skin'), AVATAR.skin.length, 'every skin tone is free');
  assert.ok(AVATAR.hair.length >= 6 && free('hair') >= 3);
  assert.ok(AVATAR.hairColor.length >= 6 && free('hairColor') >= 4);
  assert.ok(AVATAR.outfit.length >= 8);
  assert.equal(free('outfit'), 3);
  assert.ok(AVATAR.accessory.length >= 8);
  assert.equal(AVATAR.accessory.find((item) => item.id === 'none').price, 0);
  assert.equal(AVATAR.headwear.find((item) => item.id === 'none').price, 0);
  assert.equal(free('headwear'), 1);
  const ids = SHOP.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length, 'priced ids are unique across slots, so an item id names one item');
  const everyone = ['woman', 'man', 'nonbinary'];
  for (const slot of SLOTS) {
    const slotIds = AVATAR[slot].map((item) => item.id);
    assert.equal(new Set(slotIds).size, slotIds.length, `${slot}: ids unique within the slot`);
    for (const item of AVATAR[slot]) {
      assert.deepEqual(Object.keys(item), ['id', 'price', 'stall', 'suits']);
      assert.ok(Number.isInteger(item.price) && item.price >= 0, item.id);
      assert.equal(item.stall === null, item.price === 0, `${item.id}: a stall exactly when it has a price`);
      assert.ok(item.suits.length > 0 && item.suits.every((body) => everyone.includes(body)), item.id);
      if (item.price === 0) assert.deepEqual(item.suits, everyone, `${item.id}: free options suit everyone`);
    }
  }
});

test('stalls: each sells its own slots, and the merch and headwear items match the spec and the contract', () => {
  const priced = (slot) => AVATAR[slot].filter((item) => item.price > 0);
  for (const slot of ['hair', 'hairColor']) {
    for (const item of priced(slot)) assert.equal(item.stall, 'barber', item.id);
  }
  for (const item of SHOP) {
    assert.ok(['tailor', 'barber', 'accessories', 'merch'].includes(item.stall), item.id);
    assert.equal(item.stall === 'merch', item.id.startsWith('tw-'), `${item.id}: firm merch is sold at the merch stall`);
  }
  for (const item of priced('outfit').filter((candidate) => candidate.stall !== 'merch')) assert.equal(item.stall, 'tailor');
  for (const slot of ['accessory', 'headwear']) {
    for (const item of priced(slot).filter((candidate) => candidate.stall !== 'merch')) assert.equal(item.stall, 'accessories');
  }
  // Each of the four lobby stalls has something to sell.
  const stalls = getFloor('lobby').things.filter((thing) => thing.kind === 'shop').map((thing) => thing.stall);
  for (const stall of stalls) assert.ok(SHOP.some((item) => item.stall === stall), stall);

  // Spec D merch table: id -> [slot, price] (tw-cap is headwear). $200 in all.
  const merch = {
    'tw-hoodie': ['outfit', 45], 'tw-fleece': ['outfit', 55], 'tw-cap': ['headwear', 20], 'tw-tote': ['accessory', 20],
    'tw-mug': ['accessory', 15], 'tw-umbrella': ['accessory', 25], 'tw-lanyard': ['accessory', 20],
  };
  const slotOf = (id) => SLOTS.find((slot) => AVATAR[slot].some((item) => item.id === id && item.price > 0));
  const priceOf = (id) => SHOP.find((item) => item.id === id).price;
  assert.deepEqual(SHOP.filter((item) => item.stall === 'merch').map((item) => item.id).sort(), Object.keys(merch).sort());
  for (const id of Object.keys(merch)) assert.deepEqual([slotOf(id), priceOf(id)], merch[id], id);
  assert.equal(sum(Object.keys(merch).map(priceOf)), 200);

  // Contract headwear paragraph: prices, the portable speaker, and the cap's move. $190 of new items.
  const headwear = { bow: 20, 'ribbon-band': 15, 'flower-clip': 15, 'top-hat': 40, beanie: 20, earmuffs: 20, headphones: 30 };
  for (const id of Object.keys(headwear)) assert.deepEqual([slotOf(id), priceOf(id)], ['headwear', headwear[id]], id);
  assert.deepEqual([slotOf('speaker'), priceOf('speaker')], ['accessory', 30]);
  assert.equal(sum(Object.values(headwear)) + priceOf('speaker'), 190);
  assert.deepEqual([slotOf('cap'), priceOf('cap')], ['headwear', 25], 'the legacy cap keeps its price and moves slot');
  assert.equal(AVATAR.accessory.some((item) => item.id === 'cap' || item.id === 'tw-cap'), false);

  // suits is a display hint: three items list for woman and non-binary first, one for man and non-binary.
  const suits = (id) => SHOP.find((item) => item.id === id).suits;
  for (const id of ['bow', 'ribbon-band', 'flower-clip']) assert.deepEqual(suits(id), ['woman', 'nonbinary'], id);
  assert.deepEqual(suits('top-hat'), ['man', 'nonbinary']);
  const hinted = SHOP.filter((item) => item.suits.length < 3).map((item) => item.id).sort();
  assert.deepEqual(hinted, ['bow', 'flower-clip', 'ribbon-band', 'top-hat']);
});

test('suits never restricts: any body can buy and wear every item', () => {
  for (const body of ['woman', 'man', 'nonbinary']) {
    let player = { ...createCharacter(newPlayer(), PRESETS[body]), cash: CASH_MAX };
    for (const slot of SLOTS) {
      for (const item of AVATAR[slot]) {
        if (item.price > 0) player = buy(player, item.id);
        assert.equal(wear(player, slot, item.id).avatar[slot], item.id, `${body} wears ${item.id}`);
      }
    }
  }
});

test('PRESETS: a complete default look of free options for each body choice', () => {
  assert.deepEqual(Object.keys(PRESETS), ['woman', 'man', 'nonbinary']);
  for (const body of Object.keys(PRESETS)) {
    const preset = PRESETS[body];
    assert.deepEqual(Object.keys(preset), SLOTS);
    assert.equal(preset.body, body);
    for (const slot of SLOTS) {
      assert.equal(AVATAR[slot].find((item) => item.id === preset[slot]).price, 0, `${body} ${slot} is free`);
    }
    const made = createCharacter(newPlayer(), preset);
    assert.deepEqual(made.avatar, preset, 'the creator can finish straight from the preset');
    // Changing the body afterwards changes nothing else.
    const other = Object.keys(PRESETS).find((candidate) => candidate !== body);
    assert.deepEqual(wear(made, 'body', other).avatar, { ...preset, body: other });
  }
  const looks = Object.values(PRESETS).map((preset) => `${preset.hair} ${preset.outfit}`);
  assert.equal(new Set(looks).size, 3, 'the three default looks differ');
});

/**
 * Guaranteed cash (spec E): every level first pass, the offer, all found cash, drill tiers 1 and 2, and the
 * lowest-paying choice in every quest. No new bests and no drill tier 3.
 */
function guaranteedCash() {
  const levels = 8 * PAY.firstPass;
  const found = sum(CASH_SPOTS.map((spot) => spot.amount));
  const drill = DRILL.tiers[1].firstPass + DRILL.tiers[2].firstPass;
  const quests = sum(QUESTS.map((quest) => Math.min(...quest.choices.map((choice) => quest.pay[choice.grade]))));
  return { levels, found, drill, quests, total: levels + PAY.offer + found + drill + quests };
}

test('economy (spec E): the whole shop costs no more than guaranteed cash, computed from the data', () => {
  const shopTotal = sum(SHOP.map((item) => item.price));
  const cash = guaranteedCash();
  assert.ok(shopTotal <= cash.total, `shop ${shopTotal} <= guaranteed ${cash.total}`);
  // The rule also holds with nothing at all from the quests (spec E's own sum counts them as 0).
  assert.ok(shopTotal <= cash.total - cash.quests, `shop ${shopTotal} <= ${cash.total - cash.quests} without quests`);

  // Shop total: 850 + 200 (merch) + 190 (headwear and speaker).
  assert.equal(shopTotal, 850 + 200 + 190);
  assert.deepEqual(cash, { levels: 480, found: 470, drill: 50, quests: 30, total: 1280 });
  const byFloor = OFFICE.floors.map((floor) => sum(floor.spots.map((spot) => spot.amount)));
  assert.deepEqual(byFloor, [40, 60, 70, 100, 100, 100]);

  // No single item is out of reach after floor 2 (lobby and bond-desk cash plus four first passes).
  const afterFloorTwo = byFloor[0] + byFloor[1] + 4 * PAY.firstPass;
  const prices = SHOP.map((item) => item.price).sort((a, b) => a - b);
  assert.ok(prices[prices.length - 1] <= afterFloorTwo, 'the dearest item');
  assert.ok(prices[0] + prices[1] <= afterFloorTwo, 'a couple of items');
  assert.ok(afterFloorTwo < shopTotal, 'but not the whole shop yet');
  assert.ok(cash.total <= CASH_MAX);
});

test('newPlayer: not created, a free default avatar, no cash, nothing owned, found, played or started', () => {
  const player = newPlayer();
  assertValidPlayer(player);
  assert.deepEqual(player, {
    created: false,
    name: '',
    avatar: {
      body: 'nonbinary', skin: 'skin-1', hair: 'short', hairColor: 'black', outfit: 'shirt', accessory: 'none',
      headwear: 'none',
    },
    cash: 0, owned: [], searched: [], paid: {}, flags: [], hired: false, at: null,
    drill: { best: {}, passed: [], paid: {}, bestPays: {} }, quests: {}, pages: [], shuffle: 0,
  });
  assert.notEqual(newPlayer().avatar, player.avatar, 'a fresh object each time');
  assert.notEqual(newPlayer().drill, player.drill);
});

test('newPlayer(seed) keeps the seed that orders quest choices, reduced to 32 bits', () => {
  assert.equal(newPlayer(12345).shuffle, 12345);
  assert.equal(newPlayer(0xffffffff).shuffle, 0xffffffff);
  assert.equal(newPlayer(2 ** 32 + 7).shuffle, 7);
  assert.equal(newPlayer(-1).shuffle, 0xffffffff);
  for (const bad of [NaN, 'seed', null, undefined, {}]) assertValidPlayer(newPlayer(bad));
  assert.equal(newPlayer(NaN).shuffle, 0);
});

test('loadPlayer: empty, null or throwing storage gives a new player', () => {
  assert.deepEqual(loadPlayer(fakeStorage()), newPlayer());
  assert.deepEqual(loadPlayer(null), newPlayer());
  assert.deepEqual(loadPlayer(undefined), newPlayer());
  assert.deepEqual(loadPlayer(throwingStorage), newPlayer());
});

test('save then load round-trips a full player', () => {
  const storage = fakeStorage();
  const player = {
    created: true,
    name: 'Ada María',
    avatar: {
      body: 'woman', skin: 'skin-4', hair: 'bun', hairColor: 'brown', outfit: 'blazer', accessory: 'glasses',
      headwear: 'bow',
    },
    cash: 135,
    owned: ['bun', 'blazer', 'glasses', 'bow'],
    searched: ['cash-lobby-1', 'cash-bonds-2'],
    paid: { 1: 9, 2: 7 },
    flags: ['badge', 'visited-bonds', 'coach-met', 'basement-open', 'roof-told'],
    hired: false,
    at: { floorId: 'basement', x: 7, y: 3 },
    drill: { best: { 1: 7400, 2: 3100 }, passed: [1], paid: { 1: 7100 }, bestPays: { 1: 2 } },
    quests: {
      'missing-before-the-number': { steps: [1], choice: null },
      'page-on-the-printer': { steps: [1, 2], choice: 'B' },
    },
    pages: ['mental-math', 'page-on-the-printer'],
    shuffle: 4000000000,
  };
  assertValidPlayer(player);
  assert.equal(savePlayer(storage, player), true);
  assert.deepEqual(Object.keys(storage.data), [PLAYER_KEY]);
  assert.deepEqual(loadPlayer(storage), player);
  assert.equal(savePlayer(storage, newPlayer()), true);
  assert.deepEqual(loadPlayer(storage), newPlayer());
});

test('savePlayer stores only Player fields and never throws', () => {
  const storage = fakeStorage();
  savePlayer(storage, { ...newPlayer(), nickname: 'someone', extra: [1] });
  assert.deepEqual(Object.keys(JSON.parse(storage.data[PLAYER_KEY])).sort(), PLAYER_KEYS);
  assert.equal(savePlayer(null, newPlayer()), false);
  assert.equal(savePlayer(throwingStorage, newPlayer()), false);
  assert.equal(savePlayer(storage, null), false);
});

test('setName keeps a name as plain one-line text of at most NAME_MAX characters', () => {
  const player = newPlayer();
  assert.equal(NAME_MAX, 20);
  assert.equal(setName(player, 'Ada').name, 'Ada');
  assert.equal(player.name, '', 'the input player is not changed');
  assert.equal(setName(player, '  Ada   Lovelace \n').name, 'Ada Lovelace');
  assert.equal(setName(player, 'Zoë O’Neil-Smith').name, 'Zoë O’Neil-Smith');
  assert.equal(setName(player, 'a\u0000b\tc\u200Bd\u202Ee').name, 'a b c d e');
  assert.equal(setName(player, 'x'.repeat(50)).name, 'x'.repeat(NAME_MAX));
  assert.equal(setName(player, `${'x'.repeat(NAME_MAX - 1)} yz`).name, 'x'.repeat(NAME_MAX - 1), 'no trailing space');
  assert.equal(setName(player, '😀'.repeat(30)).name, '😀'.repeat(NAME_MAX), 'whole characters are kept');
  assert.equal(setName(player, '<b onclick="x()">hi</b>').name, '<b onclick="x()">hi<', 'text, never markup');
  for (const none of ['', '   ', '\n\t', null, undefined, 42, {}, ['Ada'], true]) {
    assert.equal(setName({ ...player, name: 'Ada' }, none).name, '', JSON.stringify(none));
  }
  assertValidPlayer(setName(player, ' \u0007 Grace  Hopper '));
  assert.equal(setName(setName(player, 'Ada'), 'Grace').name, 'Grace');
});

test('loadPlayer cleans a stored name and keeps the rest of the save', () => {
  const cases = [
    ['Ada', 'Ada'], ['  Ada\n  Lovelace ', 'Ada Lovelace'], ['y'.repeat(500), 'y'.repeat(NAME_MAX)],
    [42, ''], [null, ''], [['Ada'], ''], [{ toString: 'Ada' }, ''],
  ];
  for (const [name, expected] of cases) {
    const player = loadPlayer(stored(JSON.stringify({ created: true, cash: 30, name })));
    assertValidPlayer(player);
    assert.equal(player.name, expected, JSON.stringify(name));
    assert.equal(player.cash, 30);
  }
  const legacy = loadPlayer(stored(JSON.stringify({ created: true, cash: 30 })));
  assert.equal(legacy.name, '', 'a save from before names existed has no name');
});

test('loadPlayer: stored data that is not a player object gives a new player', () => {
  const hostile = [
    'not json', '{"cash":', '', 'null', 'true', '42', '"text"', '[]', '[{"cash":5}]', '{}',
    '{"__proto__":{"cash":50,"hired":true}}',
  ];
  for (const text of hostile) {
    const player = loadPlayer(stored(text));
    assertValidPlayer(player);
    assert.deepEqual(player, newPlayer(), text);
  }
  assert.equal({}.cash, undefined, 'Object.prototype untouched');
  assert.equal({}.hired, undefined, 'Object.prototype untouched');
});

test('loadPlayer: bad cash becomes 0 and huge cash is capped', () => {
  for (const cash of [-1, -500, 12.5, '100', null, true, [50], { amount: 5 }]) {
    assert.equal(loadPlayer(stored({ cash })).cash, 0, JSON.stringify(cash));
  }
  assert.equal(loadPlayer(stored('{"cash":1e999}')).cash, 0, 'Infinity');
  assert.equal(loadPlayer(stored({ cash: CASH_MAX + 1 })).cash, CASH_MAX);
  assert.equal(loadPlayer(stored({ cash: Number.MAX_SAFE_INTEGER })).cash, CASH_MAX);
  assert.equal(loadPlayer(stored({ cash: CASH_MAX })).cash, CASH_MAX);
  assert.equal(loadPlayer(stored({ cash: 75 })).cash, 75);
});

test('loadPlayer: unknown or repeated ids are dropped from owned, searched and flags', () => {
  const player = loadPlayer(stored({
    owned: ['tie', 'tie', 'crown', 'shirt', 'none', 7, null, { id: 'cap' }, '__proto__', 'blazer'],
    searched: ['cash-lobby-1', 'cash-lobby-1', 'cash-attic-1', 'printer', 'roof-door', 3, 'constructor'],
    flags: ['badge', 'badge', 'admin', 'hired', 'toString', 'visited-bonds'],
  }));
  assertValidPlayer(player);
  assert.deepEqual([...player.owned].sort(), ['blazer', 'tie'], 'free options and unknown ids are not shop items');
  assert.deepEqual(player.searched, ['cash-lobby-1'], 'only spots that hold cash are recorded');
  assert.deepEqual([...player.flags].sort(), ['badge', 'visited-bonds']);

  for (const bad of ['tie', 5, null, { 0: 'tie', length: 1 }, true]) {
    const empty = loadPlayer(stored({ owned: bad, searched: bad, collected: bad, flags: bad, pages: bad }));
    assert.deepEqual([empty.owned, empty.searched, empty.flags, empty.pages], [[], [], [], []], JSON.stringify(bad));
  }
});

test('loadPlayer: an avatar option that is unknown, in the wrong slot, or paid but not owned is defaulted', () => {
  const notOwned = loadPlayer(stored({
    created: true,
    avatar: { skin: 'skin-2', hair: 'quiff', hairColor: 'teal', outfit: 'pinstripe', accessory: 'headset' },
    owned: ['headset'],
  }));
  assertValidPlayer(notOwned);
  assert.deepEqual(notOwned.avatar, { ...newPlayer().avatar, skin: 'skin-2', accessory: 'headset' });

  const wrong = loadPlayer(stored({
    avatar: { skin: 'brown', hair: 'skin-2', hairColor: 42, outfit: null, accessory: ['none'], hat: 'cap' },
  }));
  assertValidPlayer(wrong);
  assert.deepEqual(wrong.avatar, newPlayer().avatar);

  for (const avatar of [null, 'short', 7, ['skin-2'], '{"__proto__":{"hair":"quiff"}}']) {
    const player = loadPlayer(stored({ avatar }));
    assertValidPlayer(player);
    assert.deepEqual(player.avatar, newPlayer().avatar, JSON.stringify(avatar));
  }
  const proto = loadPlayer(stored('{"avatar":{"__proto__":{"hair":"quiff","outfit":"blouse"}}}'));
  assertValidPlayer(proto);
});

test('loadPlayer: paid keeps only levels 1-8 with integer scores 0-9999', () => {
  const player = loadPlayer(stored(
    '{"paid":{"1":9,"2":0,"8":9999,"0":5,"9":5,"03":5,"3.0":5,"4":-1,"5":2.5,"6":"7","7":10000,"__proto__":{"3":5},'
    + '"constructor":1,"toString":2}}',
  ));
  assertValidPlayer(player);
  assert.deepEqual(player.paid, { 1: 9, 2: 0, 8: 9999 });
  for (const paid of [null, [5, 5, 5], 'x', 3]) {
    assert.deepEqual(loadPlayer(stored({ paid })).paid, {}, JSON.stringify(paid));
  }
});

test('loadPlayer: created and hired must be exactly true', () => {
  for (const value of [1, 'true', 'yes', {}, [], null]) {
    const player = loadPlayer(stored({ created: value, hired: value }));
    assert.deepEqual([player.created, player.hired], [false, false], JSON.stringify(value));
  }
  const player = loadPlayer(stored({ created: true, hired: true, flags: ['badge'] }));
  assert.deepEqual([player.created, player.hired], [true, true]);
});

test('loadPlayer: hired is kept only with the badge, and offer-seen only when hired', () => {
  const noBadge = loadPlayer(stored({ created: true, hired: true, flags: ['offer-seen', 'visited-executive'] }));
  assertValidPlayer(noBadge);
  assert.equal(noBadge.hired, false, 'no badge, so not hired');
  assert.deepEqual(noBadge.flags, ['visited-executive'], 'and so the offer was never seen');

  const notHired = loadPlayer(stored({ created: true, hired: false, flags: ['badge', 'offer-seen'] }));
  assertValidPlayer(notHired);
  assert.deepEqual([notHired.hired, notHired.flags], [false, ['badge']]);

  const hired = loadPlayer(stored({ created: true, hired: true, flags: ['offer-seen', 'badge'] }));
  assertValidPlayer(hired);
  assert.equal(hired.hired, true);
  assert.deepEqual([...hired.flags].sort(), ['badge', 'offer-seen']);

  const unseen = loadPlayer(stored({ created: true, hired: true, flags: ['badge'] }));
  assert.deepEqual([unseen.hired, unseen.flags], [true, ['badge']], 'hired with the offer scene still to play');
});

test('loadPlayer: until the character is created the avatar keeps only free options', () => {
  const save = {
    avatar: { skin: 'skin-4', hair: 'bob', hairColor: 'teal', outfit: 'pinstripe', accessory: 'tie' },
    owned: ['pinstripe', 'tie', 'teal'],
  };
  const uncreated = loadPlayer(stored({ ...save, created: false }));
  assertValidPlayer(uncreated);
  assert.deepEqual(uncreated.avatar, { ...newPlayer().avatar, skin: 'skin-4', hair: 'bob' });
  assert.deepEqual([...uncreated.owned].sort(), ['pinstripe', 'teal', 'tie'], 'the items are still owned');
  // The creator can finish from the loaded avatar without throwing.
  assert.equal(createCharacter(uncreated, uncreated.avatar).created, true);

  const created = loadPlayer(stored({ ...save, created: true }));
  assertValidPlayer(created);
  assert.deepEqual(created.avatar, { ...newPlayer().avatar, ...save.avatar });
});

test('loadPlayer: an `at` that is not a walkable tile of a known floor becomes null', () => {
  const bad = [
    { floorId: 'attic', x: 9, y: 1 },
    { floorId: '__proto__', x: 9, y: 1 },
    { floorId: 'basement', x: 9, y: 1 },    // a hidden floor that this save has not opened
    { floorId: 'roof', x: 9, y: 1 },
    { floorId: 'lobby', x: 0, y: 0 },       // wall
    { floorId: 'lobby', x: 9, y: 0 },       // elevator door
    { floorId: 'lobby', x: 3, y: 3 },       // reception counter
    { floorId: 'lobby', x: 8, y: 8 },       // the recruiter's tile
    { floorId: 'lobby', x: -1, y: 1 },
    { floorId: 'lobby', x: 99, y: 1 },
    { floorId: 'lobby', x: 9.5, y: 1 },
    { floorId: 'lobby', x: '9', y: 1 },
    { floorId: 'lobby', x: 9 },
    { floorId: 2, x: 9, y: 1 },
    { x: 9, y: 1 },
    ['lobby', 9, 1], 'lobby', 7, true,
  ];
  for (const at of bad) {
    const player = loadPlayer(stored({ at }));
    assertValidPlayer(player);
    assert.equal(player.at, null, JSON.stringify(at));
  }
  const good = loadPlayer(stored({ at: { floorId: 'executive', x: 9, y: 1, z: 4, note: 'extra' } }));
  assert.deepEqual(good.at, { floorId: 'executive', x: 9, y: 1 }, 'extra keys dropped');
});

test('loadPlayer: a save that is hostile in every field still loads as a valid player', () => {
  const player = loadPlayer(stored(
    '{"created":"yes","avatar":{"skin":{"id":"skin-1"},"hair":"quiff","__proto__":{"outfit":"pinstripe"}},'
    + '"cash":-1e9,"owned":{"length":3},"collected":[["cash-lobby-1"]],"searched":{"0":"cash-lobby-1"},'
    + '"paid":[1,2,3],"flags":"badge","hired":1,"at":{"floorId":"lobby","x":1e99,"y":null},'
    + '"drill":[1,2,3],"quests":"all","pages":{"0":"mental-math"},"shuffle":-4.5,'
    + '"__proto__":{"cash":999},"isAdmin":true}',
  ));
  assertValidPlayer(player);
  assert.deepEqual(player, newPlayer());
});

test('a legacy save loads whole: found cash, items, cap, payments, flags and position are all kept', () => {
  // Legacy save format: no body, headwear, searched, drill, quests, pages or shuffle.
  const legacySave = {
    created: true,
    avatar: { skin: 'skin-5', hair: 'quiff', hairColor: 'teal', outfit: 'pinstripe', accessory: 'cap' },
    cash: 215,
    owned: ['quiff', 'teal', 'pinstripe', 'cap', 'tie'],
    collected: ['cash-lobby-1', 'cash-lobby-3', 'cash-bonds-2', 'cash-options-4', 'cash-executive-4'],
    paid: { 1: 9, 2: 8, 3: 3, 4: 3, 5: 7, 6: 6, 7: 2, 8: 1 },
    flags: ['badge', 'offer-seen', 'visited-bonds', 'visited-options', 'visited-executive'],
    hired: true,
    at: { floorId: 'executive', x: 9, y: 1 },
  };
  const player = loadPlayer(stored(legacySave));
  assertValidPlayer(player);
  assert.deepEqual(player, {
    created: true,
    name: '',
    avatar: {
      body: 'nonbinary', skin: 'skin-5', hair: 'quiff', hairColor: 'teal', outfit: 'pinstripe', accessory: 'none',
      headwear: 'cap',
    },
    cash: 215,
    owned: ['quiff', 'teal', 'pinstripe', 'tie', 'cap'],
    searched: ['cash-lobby-1', 'cash-lobby-3', 'cash-bonds-2', 'cash-options-4', 'cash-executive-4'],
    paid: legacySave.paid,
    flags: legacySave.flags,
    hired: true,
    at: legacySave.at,
    drill: { best: {}, passed: [], paid: {}, bestPays: {} },
    quests: {},
    pages: [],
    shuffle: 0,
  });
  // What was found stays found: searching those spots again pays nothing, the rest still pay.
  const lobby = getFloor('lobby');
  assert.equal(search(player, lobby.spots.find((spot) => spot.id === 'cash-lobby-1')).amount, 0);
  assert.equal(search(player, lobby.spots.find((spot) => spot.id === 'cash-lobby-2')).amount, 20);
  // Every legacy pickup id is still a cash spot id.
  const legacyPickupIds = ['lobby', 'bonds', 'options', 'executive'].flatMap((floor) => [1, 2, 3, 4].map((n) => `cash-${floor}-${n}`));
  assert.deepEqual(loadPlayer(stored({ collected: legacyPickupIds })).searched, legacyPickupIds);
  // Saved again, it round-trips in the current shape with no `collected`.
  const storage = fakeStorage();
  savePlayer(storage, player);
  assert.equal(JSON.parse(storage.data[PLAYER_KEY]).collected, undefined);
  assert.deepEqual(loadPlayer(storage), player);
});

test('the cap migration: a legacy accessory cap moves to headwear only when no headwear was stored', () => {
  const base = { created: true, owned: ['cap', 'tie', 'beanie'] };
  const moved = loadPlayer(stored({ ...base, avatar: { accessory: 'cap' } })).avatar;
  assert.deepEqual([moved.accessory, moved.headwear], ['none', 'cap']);
  const currentAvatar = loadPlayer(stored({ ...base, avatar: { accessory: 'tie', headwear: 'cap' } })).avatar;
  assert.deepEqual([currentAvatar.accessory, currentAvatar.headwear], ['tie', 'cap']);
  // A stored headwear wins; 'cap' is not an accessory any more, so that slot falls back to its default.
  const both = loadPlayer(stored({ ...base, avatar: { accessory: 'cap', headwear: 'beanie' } })).avatar;
  assert.deepEqual([both.accessory, both.headwear], ['none', 'beanie']);
  // Not owned: no cap at all.
  const notOwned = loadPlayer(stored({ created: true, owned: [], avatar: { accessory: 'cap' } })).avatar;
  assert.deepEqual([notOwned.accessory, notOwned.headwear], ['none', 'none']);
  // `searched` wins over a leftover `collected`.
  const player = loadPlayer(stored({ searched: ['cash-roof-1'], collected: ['cash-lobby-1'] }));
  assert.deepEqual(player.searched, ['cash-roof-1']);
});

test('loadPlayer: the body slot accepts its three options and defaults to non-binary', () => {
  for (const body of ['woman', 'man', 'nonbinary']) {
    assert.equal(loadPlayer(stored({ avatar: { body } })).avatar.body, body);
  }
  for (const body of ['other', '', null, 3, ['woman'], 'skin-1', 'none']) {
    assert.equal(loadPlayer(stored({ avatar: { body } })).avatar.body, 'nonbinary', JSON.stringify(body));
  }
});

test('loadPlayer: a hostile drill record is cleaned field by field', () => {
  const drillOf = (drill) => {
    const player = loadPlayer(stored(typeof drill === 'string' ? `{"drill":${drill}}` : { drill }));
    assertValidPlayer(player);
    return player.drill;
  };
  const empty = { best: {}, passed: [], paid: {}, bestPays: {} };
  for (const bad of [null, 'all', 7, [], [1, 2, 3], true]) assert.deepEqual(drillOf(bad), empty, JSON.stringify(bad));
  assert.deepEqual(drillOf({}), empty);

  // Bad scores, tiers and counts are dropped.
  assert.deepEqual(drillOf('{"best":{"1":7000,"2":-1,"3":9001,"0":5,"4":5,"01":5,"__proto__":{"2":5}},"passed":"all"}'),
    { ...empty, best: { 1: 7000 } });
  assert.deepEqual(drillOf({ best: { 1: 6000.5, 2: '5000', 3: null } }), empty);

  // passed needs a paid score and the tier before it; paid and bestPays only for passed tiers.
  assert.deepEqual(drillOf({ passed: [1, 2, 3], paid: { 1: 6000, 3: 3600 }, best: { 1: 6000 }, bestPays: { 1: 1, 2: 2, 3: 3 } }),
    { best: { 1: 6000 }, passed: [1], paid: { 1: 6000 }, bestPays: { 1: 1 } });
  assert.deepEqual(drillOf({ passed: [2, 3], paid: { 2: 5000, 3: 3600 } }), empty, 'tier 2 without tier 1');
  assert.deepEqual(drillOf({ passed: [3, 2, 1, 1, 'x'], paid: { 1: 100, 2: 200, 3: 300 } }).passed, [1, 2, 3]);
  assert.deepEqual(drillOf({ passed: [], paid: { 1: 6000 }, bestPays: { 1: 3 } }), empty, 'paid without passed');
  // best is never below the score already paid for.
  assert.deepEqual(drillOf({ passed: [1], paid: { 1: 6000 }, best: { 1: 10 } }).best, { 1: 6000 });
  assert.deepEqual(drillOf({ passed: [1], paid: { 1: 6000 } }).best, { 1: 6000 });
  // The new-best count is 0-3.
  for (const count of [4, -1, 1.5, '2', null]) {
    assert.deepEqual(drillOf({ passed: [1], paid: { 1: 6000 }, bestPays: { 1: count } }).bestPays, {}, JSON.stringify(count));
  }
  assert.deepEqual(drillOf({ passed: [1], paid: { 1: 6000 }, bestPays: { 1: 3 } }).bestPays, { 1: 3 });
});

test('loadPlayer: hostile quest records keep only steps that could have been played', () => {
  const questsOf = (quests) => {
    const player = loadPlayer(stored(typeof quests === 'string' ? `{"quests":${quests}}` : { quests }));
    assertValidPlayer(player);
    return player;
  };
  for (const bad of [null, 'all', 7, [], ['page-on-the-printer'], true]) {
    assert.deepEqual(questsOf(bad).quests, {}, JSON.stringify(bad));
  }
  const kept = questsOf('{"made-up":{"steps":[1],"choice":null},"__proto__":{"steps":[1]},"constructor":{"steps":[1]},'
    + '"read-it-back":{"steps":[1],"choice":null},"at-mid-or-nothing":"done","the-tip":{"steps":"1","choice":"A"},'
    + '"bonds-or-options":{"steps":[],"choice":null}}');
  assert.deepEqual(kept.quests, { 'read-it-back': { steps: [1], choice: null } });

  // A step whose earlier step is missing is dropped, and so is everything after it.
  assert.deepEqual(questsOf({ 'read-it-back': { steps: [2, 3], choice: 'A' } }).quests, {});
  assert.deepEqual(questsOf({ 'read-it-back': { steps: [1, 3], choice: 'A' } }).quests,
    { 'read-it-back': { steps: [1], choice: null } });
  // Unknown, repeated and unordered step numbers.
  assert.deepEqual(questsOf({ 'read-it-back': { steps: [3, 1, 2, 2, 9, 0, -1, 1.5, '1', null], choice: 'C' } }).quests,
    { 'read-it-back': { steps: [1, 2, 3], choice: 'C' } });
  // A finished decide step needs a valid choice; without one the quest is back at its choice.
  for (const choice of [null, 'D', 'a', 1, ['A'], undefined]) {
    assert.deepEqual(questsOf({ 'the-tip': { steps: [1, 2, 3], choice } }).quests,
      { 'the-tip': { steps: [1], choice: null } }, JSON.stringify(choice));
  }
  // A choice with no decide step finished is dropped.
  assert.deepEqual(questsOf({ 'the-tip': { steps: [1], choice: 'A' } }).quests, { 'the-tip': { steps: [1], choice: null } });
  // Quest 6's two asks may be finished in either order, but the choice needs both.
  assert.deepEqual(questsOf({ 'bonds-or-options': { steps: [1, 3], choice: null } }).quests,
    { 'bonds-or-options': { steps: [1, 3], choice: null } });
  assert.deepEqual(questsOf({ 'bonds-or-options': { steps: [1, 3, 4], choice: 'A' } }).quests,
    { 'bonds-or-options': { steps: [1, 3], choice: null } });
  // The stored order of quests (the order they were started) is kept.
  const ordered = questsOf({ 'the-tip': { steps: [1], choice: null }, 'page-on-the-printer': { steps: [1], choice: null } });
  assert.deepEqual(Object.keys(ordered.quests), ['the-tip', 'page-on-the-printer']);
});

test('loadPlayer cross-field: hidden-floor flags follow the quest steps that grant them', () => {
  // Claimed in flags with no quest behind them: dropped, and the player cannot be standing there.
  const claimed = loadPlayer(stored({
    flags: ['badge', 'basement-open', 'roof-open', 'roof-told'], at: { floorId: 'roof', x: 9, y: 1 },
  }));
  assertValidPlayer(claimed);
  assert.deepEqual(claimed.flags, ['badge']);
  assert.equal(claimed.at, null);

  // Earned by quest steps but missing from flags: restored, so a save can never be stuck outside its own floor.
  const earned = loadPlayer(stored({
    flags: ['badge'],
    quests: {
      'page-on-the-printer': { steps: [1, 2], choice: 'C' },
      'missing-before-the-number': { steps: [1, 2], choice: null },
    },
    at: { floorId: 'basement', x: 9, y: 1 },
  }));
  assertValidPlayer(earned);
  assert.deepEqual([...earned.flags].sort(), ['badge', 'basement-open', 'roof-open', 'roof-told'].sort());
  assert.deepEqual(earned.at, { floorId: 'basement', x: 9, y: 1 });

  // Pilar's line alone gives 'roof-told' and not the roof; the printer page alone does not open the basement.
  const told = loadPlayer(stored({
    flags: ['badge', 'roof-open', 'basement-open'],
    quests: { 'missing-before-the-number': { steps: [1], choice: null }, 'page-on-the-printer': { steps: [1], choice: null } },
  }));
  assertValidPlayer(told);
  assert.deepEqual([...told.flags].sort(), ['badge', 'roof-told']);
  // A search of the bookshelf recorded without Pilar's line is not kept (the order matters).
  const early = loadPlayer(stored({ flags: ['badge'], quests: { 'missing-before-the-number': { steps: [2], choice: null } } }));
  assert.deepEqual([early.flags, early.quests], [['badge'], {}]);
});

test('loadPlayer cross-field: notebook pages are exactly the ones earned', () => {
  const player = loadPlayer(stored({
    flags: ['badge', 'coach-met'],
    quests: { 'the-tip': { steps: [1, 2], choice: 'B' }, 'read-it-back': { steps: [1], choice: null } },
    pages: ['read-it-back', 'mental-math', 'mental-math', 'made-up', 7, 'bonds-or-options'],
  }));
  assertValidPlayer(player);
  assert.deepEqual(player.pages, ['mental-math', 'the-tip'], 'unearned pages dropped, the missing earned one added');
  // The stored order of earned pages is kept.
  const ordered = loadPlayer(stored({
    flags: ['coach-met'],
    quests: { 'the-tip': { steps: [1, 2], choice: 'B' }, 'at-mid-or-nothing': { steps: [1, 2], choice: 'A' } },
    pages: ['at-mid-or-nothing', 'mental-math', 'the-tip'],
  }));
  assert.deepEqual(ordered.pages, ['at-mid-or-nothing', 'mental-math', 'the-tip']);
  // No coach flag, no mental-math page.
  assert.deepEqual(loadPlayer(stored({ pages: ['mental-math'] })).pages, []);
});

test('loadPlayer: a huge hand-edited pages array loads quickly with the right pages', () => {
  // About 3.6 MB of JSON, within localStorage's usual 5 MB: junk first, then many copies of one earned page.
  const pages = [
    ...Array(600000).fill('junk'), 'the-tip', ...Array(170000).fill('mental-math'), 'made-up', 'the-tip',
  ];
  const storage = stored({
    flags: ['badge', 'coach-met'],
    quests: { 'the-tip': { steps: [1, 2], choice: 'B' }, 'read-it-back': { steps: [1, 2, 3], choice: 'A' } },
    pages,
  });
  const started = performance.now();
  const player = loadPlayer(storage);
  const elapsed = performance.now() - started;
  // Stored order of the first copy of each earned page, then the earned page the save left out.
  assert.deepEqual(player.pages, ['the-tip', 'mental-math', 'read-it-back']);
  assert.ok(elapsed < 2000, `loadPlayer took ${Math.round(elapsed)} ms`);
});

test('loadPlayer: shuffle must be a whole number 0 to 2^32 - 1', () => {
  for (const bad of [-1, 1.5, 2 ** 32, '7', null, [7], {}, true]) {
    assert.equal(loadPlayer(stored({ shuffle: bad })).shuffle, 0, JSON.stringify(bad));
  }
  assert.equal(loadPlayer(stored('{"shuffle":1e999}')).shuffle, 0);
  assert.equal(loadPlayer(stored({ shuffle: 0xffffffff })).shuffle, 0xffffffff);
  assert.equal(loadPlayer(stored({ shuffle: 42 })).shuffle, 42);
});

test('resetGame removes the player and the progress, leaves other keys, and never throws', () => {
  const storage = fakeStorage({ other: 'kept' });
  savePlayer(storage, { ...newPlayer(), created: true, cash: 40 });
  saveProgress(storage, { unlocked: [1, 2], best: { 1: 9 }, examScores: [] });
  assert.deepEqual(Object.keys(storage.data).sort(), ['other', PLAYER_KEY, PROGRESS_KEY].sort());
  assert.equal(resetGame(storage), true);
  assert.deepEqual(storage.data, { other: 'kept' });
  assert.deepEqual(loadPlayer(storage), newPlayer());
  assert.deepEqual(loadProgress(storage), { unlocked: [1], best: {}, examScores: [] });
  assert.equal(resetGame(storage), true, 'nothing to remove is still a success');
  assert.equal(resetGame(null), false);
  assert.equal(resetGame(throwingStorage), false);
});

test('createCharacter accepts free options only and marks the player created', () => {
  const start = newPlayer();
  const made = createCharacter(start, FREE_AVATAR);
  assertValidPlayer(made);
  assert.equal(made.created, true);
  assert.deepEqual(made.avatar, FREE_AVATAR);
  assert.deepEqual(start, newPlayer(), 'input not mutated');
  assert.deepEqual(Object.keys(createCharacter(start, { ...FREE_AVATAR, hat: 'cap' }).avatar), SLOTS, 'extra keys dropped');

  assert.throws(() => createCharacter(start, { ...FREE_AVATAR, outfit: 'pinstripe' }), RangeError, 'a shop item');
  assert.throws(() => createCharacter(start, { ...FREE_AVATAR, hair: 'mohawk' }), RangeError, 'unknown');
  assert.throws(() => createCharacter(start, { ...FREE_AVATAR, hair: 'black' }), RangeError, 'wrong slot');
  const { accessory, ...missing } = FREE_AVATAR;
  assert.equal(accessory, 'none');
  assert.throws(() => createCharacter(start, missing), RangeError, 'a slot missing');
  // Owning a shop item does not make it available in the creator.
  assert.throws(() => createCharacter({ ...start, owned: ['tie'] }, { ...FREE_AVATAR, accessory: 'tie' }), RangeError);
});

test('wear: free options and owned items only', () => {
  const player = { ...newPlayer(), owned: ['tie'] };
  assert.equal(wear(player, 'hair', 'bob').avatar.hair, 'bob');
  assert.equal(wear(player, 'accessory', 'tie').avatar.accessory, 'tie');
  assert.equal(wear(wear(player, 'accessory', 'tie'), 'accessory', 'none').avatar.accessory, 'none');
  assert.deepEqual(wear(player, 'skin', 'skin-5'), { ...player, avatar: { ...player.avatar, skin: 'skin-5' } });
  assert.equal(player.avatar.hair, 'short', 'input not mutated');

  assert.throws(() => wear(player, 'accessory', 'cap'), RangeError, 'not owned');
  assert.throws(() => wear(player, 'outfit', 'tie'), RangeError, 'wrong slot');
  assert.throws(() => wear(player, 'hair', 'mohawk'), RangeError, 'unknown option');
  assert.throws(() => wear(player, 'shoes', 'tie'), RangeError, 'unknown slot');
  assert.throws(() => wear(player, '__proto__', 'tie'), RangeError);
  assert.throws(() => wear(player, 'constructor', 'name'), RangeError);
});

test('canBuy: ok, owned, cash and unknown', () => {
  const tie = AVATAR.accessory.find((item) => item.id === 'tie').price;
  assert.equal(tie, 40);
  assert.deepEqual(canBuy(withCash(tie), 'tie'), { ok: true, reason: null });
  assert.deepEqual(canBuy(withCash(tie - 1), 'tie'), { ok: false, reason: 'cash' });
  assert.deepEqual(canBuy({ ...withCash(500), owned: ['tie'] }, 'tie'), { ok: false, reason: 'owned' });
  assert.deepEqual(canBuy(withCash(500), 'crown'), { ok: false, reason: 'unknown' });
  assert.deepEqual(canBuy(withCash(500), 'shirt'), { ok: false, reason: 'unknown' }, 'free options are not for sale');
  assert.deepEqual(canBuy(withCash(500), 'none'), { ok: false, reason: 'unknown' });
  assert.deepEqual(canBuy(withCash(500), undefined), { ok: false, reason: 'unknown' });
});

test('buy takes the price, adds the item, and throws when canBuy says no', () => {
  const before = withCash(100);
  const after = buy(before, 'tie');
  assert.equal(after.cash, 60);
  assert.deepEqual(after.owned, ['tie']);
  assert.equal(after.avatar.accessory, 'none', 'buying does not put it on');
  assert.deepEqual(before, withCash(100), 'input not mutated');
  assert.equal(wear(after, 'accessory', 'tie').avatar.accessory, 'tie');

  assert.throws(() => buy(after, 'tie'), RangeError, 'already owned');
  assert.throws(() => buy(withCash(39), 'tie'), RangeError, 'not enough cash');
  assert.throws(() => buy(withCash(500), 'crown'), RangeError, 'unknown');
  assert.equal(buy(withCash(40), 'tie').cash, 0, 'exact cash');
});

test('search pays the first time a cash spot is searched, and never for a spot with no cash', () => {
  const [first, second] = getFloor('lobby').spots;
  const start = newPlayer();
  const once = search(start, first);
  assert.equal(once.amount, first.amount);
  assert.equal(once.player.cash, first.amount);
  assert.deepEqual(once.player.searched, [first.id]);
  assert.deepEqual(start, newPlayer(), 'input not mutated');

  const again = search(once.player, first);
  assert.equal(again.amount, 0);
  assert.equal(again.player, once.player, 'already searched: unchanged');

  const both = search(search(once.player, second).player, first).player;
  assert.equal(both.cash, first.amount + second.amount);
  assert.deepEqual(both.searched, [first.id, second.id]);
  assert.equal(search({ ...start, cash: CASH_MAX - 1 }, first).player.cash, CASH_MAX, 'held at the cap');

  for (const special of SPOTS.filter((spot) => spot.amount === 0)) {
    const result = search(start, special);
    assert.deepEqual([result.amount, result.player], [0, start], `${special.id} holds no cash`);
  }
  // Searching every spot in the building any number of times pays the found-cash total once.
  let player = start;
  for (let round = 0; round < 3; round += 1) {
    for (const spot of SPOTS) ({ player } = search(player, spot));
  }
  assert.equal(player.cash, sum(CASH_SPOTS.map((spot) => spot.amount)));
  assert.equal(player.searched.length, CASH_SPOTS.length);
});

test('setFlag accepts FLAGS only and sets each once', () => {
  const start = newPlayer();
  const badged = setFlag(start, 'badge');
  assert.deepEqual(badged.flags, ['badge']);
  assert.deepEqual(start.flags, [], 'input not mutated');
  assert.equal(setFlag(badged, 'badge'), badged);
  const questFlags = ['basement-open', 'roof-told', 'roof-open'];
  for (const flag of FLAGS.filter((candidate) => !questFlags.includes(candidate))) {
    assert.ok(setFlag(start, flag).flags.includes(flag));
  }
  for (const flag of questFlags) {
    assert.ok(FLAGS.includes(flag));
    assert.throws(() => setFlag(start, flag), RangeError, `${flag} comes from a quest step only`);
  }
  assert.ok(FLAGS.includes('coach-met'));
  for (const bad of ['admin', 'hired', '', undefined, 'Badge', '__proto__']) {
    assert.throws(() => setFlag(start, bad), RangeError, String(bad));
  }
});

test('moveTo records a walkable tile and rejects anything else', () => {
  const start = newPlayer();
  const moved = moveTo(start, { floorId: 'bonds', x: 7, y: 7, extra: 1 });
  assert.deepEqual(moved.at, { floorId: 'bonds', x: 7, y: 7 });
  assert.equal(start.at, null, 'input not mutated');
  for (const floor of OFFICE.floors) {
    assert.deepEqual(moveTo(start, { floorId: floor.id, ...floor.spawn }).at, { floorId: floor.id, x: 9, y: 1 });
  }
  assert.deepEqual(moveTo(start, OFFICE.entrance).at, { floorId: 'lobby', x: 9, y: 12 }, 'the street entrance');
  assert.throws(() => moveTo(start, { floorId: 'attic', x: 9, y: 1 }), RangeError);
  assert.throws(() => moveTo(start, { floorId: 'lobby', x: 0, y: 0 }), RangeError);
  assert.throws(() => moveTo(start, { floorId: 'lobby', x: 8, y: 8 }), RangeError, 'the recruiter stands there');
  assert.throws(() => moveTo(start, { floorId: 'lobby', x: 1.5, y: 1 }), RangeError);
});

test('payForLevel: the first pass pays firstPass only', () => {
  const start = newPlayer();
  const { player, pay } = payForLevel(start, 1, { correct: 7, passed: true });
  assert.deepEqual(pay, { firstPass: PAY.firstPass, newBest: 0, total: PAY.firstPass });
  assert.equal(player.cash, PAY.firstPass);
  assert.deepEqual(player.paid, { 1: 7 });
  assert.deepEqual(start, newPlayer(), 'input not mutated');
});

test('payForLevel: a fail pays nothing and changes nothing, before or after a pass', () => {
  const start = newPlayer();
  const failed = payForLevel(start, 1, { correct: 4, passed: false });
  assert.deepEqual(failed.pay, { firstPass: 0, newBest: 0, total: 0 });
  assert.equal(failed.player, start);

  // A fail does not use up the first-pass payment.
  const passed = payForLevel(failed.player, 1, { correct: 7, passed: true });
  assert.equal(passed.pay.firstPass, PAY.firstPass);

  // A fail with a higher score than the paid one still pays nothing.
  const failedHigh = payForLevel(passed.player, 1, { correct: 9, passed: false });
  assert.equal(failedHigh.pay.total, 0);
  assert.equal(failedHigh.player, passed.player);
});

test('payForLevel cannot be farmed: the same or a lower score pays 0, a new best pays newBest once', () => {
  let { player } = payForLevel(newPlayer(), 3, { correct: 7, passed: true });

  for (let repeat = 0; repeat < 20; repeat += 1) {
    for (const correct of [7, 6, 0]) {
      const again = payForLevel(player, 3, { correct, passed: true });
      assert.deepEqual(again.pay, { firstPass: 0, newBest: 0, total: 0 });
      assert.equal(again.player, player);
    }
  }
  assert.equal(player.cash, PAY.firstPass);

  const better = payForLevel(player, 3, { correct: 8, passed: true });
  assert.deepEqual(better.pay, { firstPass: 0, newBest: PAY.newBest, total: PAY.newBest });
  assert.equal(better.player.cash, PAY.firstPass + PAY.newBest);
  assert.deepEqual(better.player.paid, { 3: 8 });
  ({ player } = better);

  const sameAgain = payForLevel(player, 3, { correct: 8, passed: true });
  assert.equal(sameAgain.pay.total, 0);
  assert.equal(sameAgain.player.cash, PAY.firstPass + PAY.newBest);
  // Dropping back and returning to the old best does not pay again.
  assert.equal(payForLevel(player, 3, { correct: 7, passed: true }).player.paid[3], 8);
  assert.equal(payForLevel(player, 3, { correct: 7, passed: true }).pay.total, 0);
});

test('payForLevel: levels are paid separately; total per level is bounded by the score range', () => {
  let player = newPlayer();
  for (let level = 1; level <= 8; level += 1) {
    const result = payForLevel(player, level, { correct: 1, passed: true });
    assert.equal(result.pay.firstPass, PAY.firstPass, `level ${level}`);
    ({ player } = result);
  }
  assert.equal(player.cash, 8 * PAY.firstPass);
  // Climbing one point at a time from 1 to 10 on one level pays 9 new bests, and no more afterwards.
  for (let correct = 2; correct <= 10; correct += 1) ({ player } = payForLevel(player, 1, { correct, passed: true }));
  for (let correct = 1; correct <= 10; correct += 1) ({ player } = payForLevel(player, 1, { correct, passed: true }));
  assert.equal(player.cash, 8 * PAY.firstPass + 9 * PAY.newBest);
  assert.equal(payForLevel(withCash(CASH_MAX), 1, { correct: 5, passed: true }).player.cash, CASH_MAX);
});

test('payForLevel rejects a level outside 1-8 and a score that is not an integer 0-9999', () => {
  const player = newPlayer();
  for (const level of [0, 9, 1.5, '1', null, '__proto__', 'constructor']) {
    assert.throws(() => payForLevel(player, level, { correct: 5, passed: true }), RangeError, String(level));
  }
  for (const correct of [-1, 2.5, 10000, '5', NaN, undefined]) {
    assert.throws(() => payForLevel(player, 1, { correct, passed: true }), RangeError, String(correct));
  }
});

test('examOffer: a C or better (score >= 5,500) without being stopped out', () => {
  assert.equal(examOffer({ score: 5500, stoppedOut: false }), true);
  assert.equal(examOffer({ score: 5499, stoppedOut: false }), false);
  assert.equal(examOffer({ score: 9999, stoppedOut: false }), true);
  assert.equal(examOffer({ score: 0, stoppedOut: false }), false);
  assert.equal(examOffer({ score: 5500, stoppedOut: true }), false);
  assert.equal(examOffer({ score: 9999, stoppedOut: true }), false);
});

test('acceptOffer hires and pays the signing bonus once', () => {
  const start = withCash(20);
  const first = acceptOffer(start);
  assert.equal(first.pay, PAY.offer);
  assert.equal(first.player.hired, true);
  assert.equal(first.player.cash, 20 + PAY.offer);
  assert.deepEqual(start, withCash(20), 'input not mutated');

  const second = acceptOffer(first.player);
  assert.equal(second.pay, 0);
  assert.equal(second.player, first.player);
  assert.equal(acceptOffer(second.player).player.cash, 20 + PAY.offer);
});

test('careerStage and nextGoal across the whole story', () => {
  const pass = (progress, level) => recordResult(progress, level, { correct: 5, passed: true });
  let progress = loadProgress(null);
  let player = newPlayer();

  assert.equal(careerStage(progress, player), 'applicant');
  assert.deepEqual(nextGoal(progress, player), { kind: 'create', level: null, floorId: 'lobby' });

  player = createCharacter(player, FREE_AVATAR);
  assert.equal(careerStage(progress, player), 'applicant');
  assert.deepEqual(nextGoal(progress, player), { kind: 'recruiter', level: null, floorId: 'lobby' });

  player = setFlag(player, 'badge');
  assert.equal(careerStage(progress, player), 'candidate');
  assert.deepEqual(nextGoal(progress, player), { kind: 'level', level: 1, floorId: 'bonds' });

  // A failed attempt does not move the story on.
  progress = recordResult(progress, 1, { correct: 0, passed: false });
  assert.deepEqual(nextGoal(progress, player), { kind: 'level', level: 1, floorId: 'bonds' });

  for (let level = 1; level <= 8; level += 1) {
    assert.deepEqual(nextGoal(progress, player),
      { kind: 'level', level, floorId: level <= 4 ? 'bonds' : 'options' });
    assert.equal(careerStage(progress, player), 'candidate');
    progress = pass(progress, level);
  }

  assert.equal(careerStage(progress, player), 'finalist');
  assert.deepEqual(nextGoal(progress, player), { kind: 'exam', level: 9, floorId: 'executive' });

  // An exam without an offer: asked back for another day.
  progress = recordExam(progress, 5499);
  assert.equal(examOffer({ score: 5499, stoppedOut: false }), false);
  assert.equal(careerStage(progress, player), 'finalist');
  assert.deepEqual(nextGoal(progress, player), { kind: 'exam', level: 9, floorId: 'executive' });

  progress = recordExam(progress, 5500);
  assert.equal(examOffer({ score: 5500, stoppedOut: false }), true);
  ({ player } = acceptOffer(player));
  assert.equal(careerStage(progress, player), 'intern');
  assert.deepEqual(nextGoal(progress, player), { kind: 'done', level: null, floorId: 'executive' });
});

test('nextGoal: a level played but not passed stays the goal; old saves start at the recruiter', () => {
  const badge = setFlag(createCharacter(newPlayer(), FREE_AVATAR), 'badge');
  // Level 3 was failed with 2 correct, so level 4 is still locked: the goal is level 3 again.
  const stuck = { unlocked: [1, 2, 3], best: { 1: 9, 2: 8, 3: 2 }, examScores: [] };
  assert.deepEqual(nextGoal(stuck, badge), { kind: 'level', level: 3, floorId: 'bonds' });
  const stuckOptions = { unlocked: [1, 2, 3, 4, 5, 6], best: { 1: 9, 2: 8, 3: 3, 4: 3, 5: 4, 6: 1 }, examScores: [] };
  assert.deepEqual(nextGoal(stuckOptions, badge), { kind: 'level', level: 6, floorId: 'options' });
  // An unlocked level never played comes before a later one.
  const gap = { unlocked: [3, 1, 2, 4, 5], best: { 1: 9, 3: 3, 4: 3 }, examScores: [] };
  assert.deepEqual(nextGoal(gap, badge), { kind: 'level', level: 2, floorId: 'bonds' });

  // An old save (all levels passed, no player yet): make a character, see the recruiter, then straight to the exam.
  const old = { unlocked: [1, 2, 3, 4, 5, 6, 7, 8], best: { 1: 9, 2: 9, 3: 3, 4: 3, 5: 9, 6: 9, 7: 9, 8: 9 }, examScores: [] };
  assert.equal(nextGoal(old, newPlayer()).kind, 'create');
  assert.equal(careerStage(old, newPlayer()), 'applicant');
  const created = createCharacter(newPlayer(), FREE_AVATAR);
  assert.equal(nextGoal(old, created).kind, 'recruiter');
  assert.equal(careerStage(old, created), 'applicant');
  assert.equal(nextGoal(old, badge).kind, 'exam');
  assert.equal(careerStage(old, badge), 'finalist');
});
