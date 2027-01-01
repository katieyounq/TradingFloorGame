/**
 * The office screen: the building you walk around. It wires the canvas, the HUD, the dialogue box and the panels
 * (elevator, stalls, mirror, math coach, notebook, floor directory) to the game rules in the contract. Every rule
 * (where you can walk, what is near, what a search finds, what a quest step does, what is paid) is the
 * contract's; this file only asks and shows.
 *
 * Walking lives in walker.js, the panels' place in panelHost.js, the choice of opening scene in opening.js and
 * the building of quest conversations in questScenes.js.
 */
import {
  OFFICE, PAY, getFloor, isWalkable, thingNear, searchTarget, spotNearby, search, setFlag, moveTo,
  savePlayer, nextGoal, levelPassed, advanceQuest, chooseQuest, meetCoach,
} from '../../contracts.js';
import { el, button, heading } from '../dom.js';
import { formatDollars } from '../format.js';
import { play } from '../sound.js';
import { isPersistent, NOT_SAVED_NOTE } from '../storage.js';
import { liveRegion } from '../../levels/shared.js';
import { createRenderer } from './renderer.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { createDialogue } from './dialogue.js';
import { createPanelHost } from './panelHost.js';
import { createWalker, facingTowards } from './walker.js';
import { openingScene, VISIT_FLAGS } from './opening.js';
import { elevatorPanel } from './elevator.js';
import { stallPanel, mirrorPanel } from './wardrobe.js';
import { directoryPanel } from './directory.js';
import { coachPanel } from './coach.js';
import { notebookPanel, PAGES_TOTAL } from './notebook.js';
import { CAST, nameOf } from './cast.js';
import { loadGame, offerPending, shownCareer } from './state.js';
import {
  talk, arrivalScript, goalText, goalThingId, floorLine, floorTitle, FLOOR_DESCRIPTIONS,
} from './story.js';
import {
  questSceneAt, askScript, outcomeScript, sideLine, questMarks, sideSpot,
} from './questScenes.js';
import { furnitureName, searchLine, ROOF_DOOR_TELL, ROOF_DOOR_OPEN } from './lobbyText.js';

/** How long the elevator doors stay closed during a ride, in ms. */
const RIDE_MS = 700;
const FLOAT_MS = 1100;
/** How long the line about a search stays on the map, in ms. */
const NOTICE_MS = 4500;
/** Room kept free above and below the canvas for the HUD, the controls and the dialogue box, in CSS pixels. */
const RESERVED_HEIGHT = 300;
const MIN_HEIGHT = 224;
/** Tiles kept in view around the player when the page has to scroll to follow them. */
const FOLLOW_MARGIN = 2;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** What the action button says for the Thing or the furniture in front of the player. */
function actLabel(target) {
  if (target.kind === 'furniture') return `Search the ${furnitureName(target)}`;
  if (target.kind === 'elevator') return 'Call the elevator';
  if (target.kind === 'mirror') return 'Look in the mirror';
  if (target.kind === 'shop') return `Browse ${CAST[target.id].title}`;
  return `Talk to ${nameOf(target.id)}`;
}

/** The marker over each Thing on a floor: { [thingId]: 'goal' | 'done' | 'shop' | 'quest' }. */
function marksFor(floor, progress, player) {
  const goal = nextGoal(progress, player);
  const goalId = goalThingId(goal);
  const quests = questMarks(progress, player, floor).things;
  const marks = {};
  for (const thing of floor.things) {
    if (thing.kind === 'shop') marks[thing.id] = 'shop';
    if (thing.role === 'mentor' && levelPassed(progress, thing.level)) marks[thing.id] = 'done';
    if (quests.includes(thing.id)) marks[thing.id] = 'quest';
    if (thing.id === goalId) marks[thing.id] = 'goal';
    if (thing.kind === 'elevator' && goalId && goal.floorId !== floor.id) marks[thing.id] = 'goal';
  }
  return marks;
}

/** The people to draw: everyone faces the viewer, except that whoever the player stands next to turns to them. */
function peopleOn(floor, here) {
  return floor.things.filter((thing) => thing.kind !== 'elevator' && thing.kind !== 'mirror').map((thing) => ({
    thing,
    look: CAST[thing.id].look,
    facing: Math.abs(thing.x - here.x) + Math.abs(thing.y - here.y) === 1 ? facingTowards(thing, here) : 'down',
  }));
}

/**
 * @param {object} nav the router
 * @param {{ intro?: boolean, exam?: { score: number, grade: string, stoppedOut: boolean } }} params
 *   intro: play the opening scene; exam: the exam day just finished (the head of trading responds to it)
 * @param {{ bestLabel: (level: number, best: number) => string }} levels how each level words its best score
 */
export function officeScreen(nav, params, { bestLabel }) {
  const { storage, progress, player: saved } = loadGame();
  const start = openingScene(saved, params);
  let { player } = start;
  let opening = start.script; // the scene to play as soon as the screen is shown
  let nearby = false;
  let marks = {};
  let glints = [];
  let offered = ''; // the action button's text, to tell when it changes
  let noticeTimer = 0;
  let riding = false;
  let sized = false;
  let frame = 0;
  const timers = new Set();

  /* ----- Elements ----- */

  const title = heading(1, '');
  title.classList.add('visually-hidden');
  const canvas = el('canvas', { className: 'office__canvas', attrs: { role: 'img' } });
  const renderer = createRenderer(canvas);
  const hud = createHud(player.avatar, { onNotebook: () => openNotebook() });
  const dialogue = createDialogue();
  const live = liveRegion();
  const curtain = el('div', { className: 'office__curtain', attrs: { 'aria-hidden': 'true' } });
  const floats = el('div', { className: 'office__floats', attrs: { 'aria-hidden': 'true' } });
  const notice = el('p', { className: 'office__notice', attrs: { 'aria-hidden': 'true' } });
  notice.hidden = true;
  const view = el('div', { className: 'office__view' }, [canvas, floats, notice, curtain]);
  // Always laid out, and only made invisible when there is nothing to use, so the page does not jump as the
  // player walks up to someone and away again. It starts with words in it so its height never changes.
  const act = button('Talk', () => interactNear(), 'btn btn--primary office__act office__act--idle');
  const unsaved = el('p', { className: 'muted office__hint', text: NOT_SAVED_NOTE });

  const panels = createPanelHost((open, cover) => {
    if (open) input.clear();
    controls.hidden = open;
    view.hidden = cover;
    refreshAct();
    if (!open) {
      title.focus({ preventScroll: true });
      follow();
    }
  });
  const isBusy = () => dialogue.isOpen() || panels.isOpen() || riding || opening !== null;
  const input = createInput({
    isBusy,
    onManual: () => walker.stop(),
    onInteract: () => interactNear(),
    onAdvance: () => dialogue.advance(),
    onEscape: () => panels.close(),
    // The elevator panel and the floor directory sit under the map: a walking key leaves them.
    onWalkAway: () => {
      if (!panels.isOpen() || panels.covers() || dialogue.isOpen() || riding) return false;
      panels.close();
      return true;
    },
  });
  // Cleanup is registered as soon as the key and blur listeners exist, so they never outlive a screen whose build
  // failed part-way (frame and timers start empty; removing a resize listener that was never added is harmless).
  nav.onLeave(() => {
    window.cancelAnimationFrame(frame);
    window.removeEventListener('resize', fit);
    input.detach();
    timers.forEach((id) => window.clearTimeout(id));
  });
  const walker = createWalker({
    nextDirection: input.next,
    isBusy,
    onStep: () => {
      play('step');
      hideNotice();
      refreshAct();
      follow();
    },
    onArrive: arrive,
    onTurn: () => facingChanged(),
    onReach: interact,
  });

  const controls = el('div', { className: 'office__controls' }, [
    act,
    input.pad,
    el('div', { className: 'office__menu' }, [
      button('Floor directory', () => openDirectory(), 'btn btn--ghost'),
      button('Glossary', () => nav.go('glossary', { from: 'office' }), 'btn btn--ghost'),
      button('Title screen', () => nav.go('start'), 'btn btn--ghost'),
    ]),
    el('p', { className: 'muted office__hint', text: 'Walk with the arrow keys or WASD, or tap where you want to '
      + 'go. Space or Enter talks to whoever is next to you, or searches the furniture you are facing.' }),
    unsaved,
  ]);
  const screen = el('section', { className: 'screen screen--office' }, [
    title, hud.node, view, dialogue.node, controls, panels.node, live,
  ]);

  /* ----- State shown on screen ----- */

  const announce = (text) => { live.textContent = text; };

  function save() {
    savePlayer(storage, player);
    unsaved.hidden = isPersistent();
  }

  function refreshHud() {
    const goal = offerPending(player) ? { kind: 'exam' } : nextGoal(progress, player);
    hud.update({
      ...shownCareer(progress, player),
      name: player.name,
      floor: walker.floor,
      goal: `Next: ${goalText(goal)}`,
      side: sideLine(progress, player),
      pages: player.pages.length,
      pagesTotal: PAGES_TOTAL,
      look: player.avatar,
    });
    marks = marksFor(walker.floor, progress, player);
    glints = questMarks(progress, player, walker.floor).spots;
  }

  /**
   * What Space, Enter and the action button would use now: the Thing the player faces, else the furniture they
   * face ({ kind: 'furniture', x, y, furniture, spot }), else a Thing beside them; null for nothing.
   */
  function targetNear() {
    const { floor, pos, facing } = walker;
    // searchTarget is null when a Thing stands on the faced tile, so the faced Thing still comes first.
    const furniture = searchTarget(floor, pos, facing);
    return furniture ? { kind: 'furniture', ...furniture } : thingNear(floor, pos, facing);
  }

  /**
   * Shows the "Talk to…" or "Search the…" button, or makes it invisible (it keeps its place; an invisible
   * button cannot be focused, pressed or read out); never leaves keyboard focus on an invisible one.
   */
  function refreshAct() {
    const target = isBusy() || walker.isMoving() ? null : targetNear();
    if (target === null && document.activeElement === act) title.focus({ preventScroll: true });
    act.classList.toggle('office__act--idle', target === null);
    const label = target ? actLabel(target) : '';
    if (target) act.textContent = label;
    const changed = label !== offered;
    offered = label;
    return changed && target !== null && target.kind === 'furniture' ? furnitureName(target) : null;
  }

  function describeFloor(floor) {
    const people = floor.things.filter((thing) => thing.kind === 'person').map((thing) => nameOf(thing.id));
    title.textContent = floorTitle(floor);
    canvas.setAttribute('aria-label', `${FLOOR_DESCRIPTIONS[floor.id]} Here: ${people.join(', ')}. Use the floor `
      + 'directory button to walk to anyone. Furniture can be searched: face it and the Search button appears.');
  }

  /** Puts the player on a tile of a floor and redraws everything that depends on where they are. */
  function place(floorId, tile, facing) {
    const floor = getFloor(floorId);
    walker.place(floor, tile, facing);
    player = moveTo(player, { floorId, x: tile.x, y: tile.y });
    save();
    renderer.setFloor(floor);
    nearby = spotNearby(floor, walker.pos, player);
    describeFloor(floor);
    refreshHud();
    refreshAct();
  }

  function later(ms, fn) {
    const id = window.setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
  }

  function showFloat(text) {
    const node = el('span', { className: 'office__float', text });
    node.style.left = `${((walker.pos.x + 0.5) / OFFICE.width) * 100}%`;
    node.style.top = `${(walker.pos.y / OFFICE.height) * 100}%`;
    floats.append(node);
    later(FLOAT_MS, () => node.remove());
  }

  function showNotice(text) {
    window.clearTimeout(noticeTimer);
    timers.delete(noticeTimer);
    notice.textContent = text;
    notice.hidden = false;
    noticeTimer = window.setTimeout(hideNotice, NOTICE_MS);
    timers.add(noticeTimer);
    announce(text);
  }

  function hideNotice() {
    notice.hidden = true;
  }

  function paid(amount) {
    play('cash');
    showFloat(`+${formatDollars(amount)}`);
  }

  /* ----- Arriving on a tile: the position is saved, and what is near or in front is announced ----- */

  function arrive(tile) {
    const { floor } = walker;
    player = moveTo(player, { floorId: floor.id, x: tile.x, y: tile.y });
    save();
    const near = spotNearby(floor, tile, player);
    const hint = near && !nearby ? 'You notice something nearby. ' : '';
    nearby = near;
    facingChanged(hint);
  }

  /** After a step or a turn: says what furniture is now in front of the player, for those who cannot see it. */
  function facingChanged(hint = '') {
    const furniture = refreshAct();
    const facing = furniture ? `In front of you: the ${furniture}. Space or Enter searches it.` : '';
    if (hint || facing) announce(`${hint}${facing}`);
  }

  /* ----- Searching furniture ----- */

  function searchFurniture(target) {
    const { spot } = target;
    const scene = spot ? questSceneAt(progress, player, { spotId: spot.id }) : null;
    if (scene) {
      openDialogue(scene.script);
      return;
    }
    if (spot && spot.special === 'roof-door') {
      showNotice(player.flags.includes('roof-open') ? ROOF_DOOR_OPEN : ROOF_DOOR_TELL);
      return;
    }
    const found = spot ? search(player, spot) : { player, amount: 0 };
    player = found.player;
    if (found.amount > 0) {
      paid(found.amount);
      save();
      refreshHud();
      nearby = spotNearby(walker.floor, walker.pos, player);
    }
    showNotice(searchLine(furnitureName(target), found.amount));
  }

  /* ----- Talking and using things ----- */

  function openDialogue(script) {
    input.clear();
    controls.hidden = true;
    dialogue.open(script, {
      onEffect: applyEffect,
      onChoice: (choice) => {
        if (choice.go === 'level') nav.go('level', { levelNumber: choice.level });
        else if (choice.go === 'exam') nav.go('exam.brief');
        else if (choice.go === 'ask') openDialogue(askScript(choice.questId, choice.step));
        else if (choice.go === 'choose') answerQuest(choice);
        else closeDialogue(script);
      },
      onClose: () => closeDialogue(script),
    });
    refreshAct();
  }

  function closeDialogue(script) {
    if (script.then === 'ending') {
      nav.go('ending');
      return;
    }
    controls.hidden = false;
    refreshHud();
    refreshAct();
    if (script.then === 'coach') openCoach();
    else {
      title.focus({ preventScroll: true });
      follow();
    }
  }

  /** The final answer of a side quest: the contract grades it, and the scene for that answer plays. */
  function answerQuest({ questId, key }) {
    const result = chooseQuest(progress, player, questId, key);
    player = result.player;
    save();
    refreshHud();
    openDialogue(outcomeScript(questId, key, result));
  }

  function applyEffect(effect) {
    if (effect.kind === 'quest') {
      const result = advanceQuest(progress, player, effect.questId, effect.step);
      player = result.player;
      if (result.pay > 0) {
        paid(result.pay);
        announce(`${formatDollars(result.pay)} was added to your cash.`);
      }
    } else if (effect.kind === 'paid') {
      paid(effect.amount);
    } else if (effect === 'coach') {
      player = meetCoach(player);
    } else if (effect === 'badge') {
      player = setFlag(player, 'badge');
      play('passed');
      announce('You received a visitor badge. You are now a candidate.');
    } else if (effect === 'offer') {
      player = setFlag(player, 'offer-seen');
      play('fanfare');
      showFloat(`+${formatDollars(PAY.offer)}`);
      announce(`You are hired. Your badge now says Intern, and ${formatDollars(PAY.offer)} was added to your cash.`);
    } else if (effect === 'visited') {
      player = setFlag(player, VISIT_FLAGS[walker.floor.id]);
    }
    save();
    refreshHud();
  }

  function openCoach() {
    panels.open(coachPanel({
      player, onStart: (tier) => nav.go('drill', { tier }), onClose: panels.close,
    }), { cover: true });
  }

  function openNotebook() {
    if (isBusy()) return;
    panels.open(notebookPanel({ progress, player, onClose: panels.close }), { cover: true });
  }

  function interact(thing) {
    walker.face(thing);
    if (thing.kind === 'furniture') {
      // Reached by a tap or from the directory: search it if it is furniture (a tapped wall is not).
      const target = searchTarget(walker.floor, walker.pos, walker.facing);
      refreshAct();
      if (target) searchFurniture({ kind: 'furniture', ...target });
    } else if (thing.kind === 'person') {
      openDialogue(talk(thing, { progress, player, bestLabel }));
    } else if (thing.kind === 'elevator') {
      panels.open(elevatorPanel({
        progress, player, currentId: walker.floor.id, onRide: ride, onClose: panels.close,
      }));
    } else {
      const build = thing.kind === 'shop' ? stallPanel : mirrorPanel;
      panels.open(build({
        thing,
        getPlayer: () => player,
        onChange: (changed) => {
          player = changed;
          save();
          refreshHud();
        },
        onClose: panels.close,
      }), { cover: true });
    }
  }

  function interactNear() {
    if (isBusy() || walker.isMoving()) return;
    const target = targetNear();
    if (target === null) return;
    if (target.kind === 'furniture') searchFurniture(target);
    else interact(target);
  }

  function walkTo(thing) {
    if (!walker.walkTo(thing)) announce('You cannot get there from here.');
  }

  function openDirectory() {
    if (isBusy()) return;
    panels.open(directoryPanel({
      floor: walker.floor,
      marks,
      sideSpot: sideSpot(progress, player, walker.floor),
      pages: player.pages.length,
      onChoose: (thing) => {
        panels.close();
        walkTo(thing);
      },
      onNotebook: () => {
        panels.close();
        openNotebook();
      },
      onClose: panels.close,
    }));
  }

  /* ----- The elevator ride ----- */

  function ride(floorId) {
    const next = getFloor(floorId);
    panels.close();
    riding = true;
    refreshAct();
    play('ding');
    curtain.textContent = floorLine(next);
    curtain.classList.add('office__curtain--closed');
    later(reducedMotion() ? 0 : RIDE_MS, () => {
      place(floorId, next.spawn, 'down');
      curtain.classList.remove('office__curtain--closed');
      riding = false;
      refreshAct();
      announce(`${floorTitle(next)}.`);
      const flag = VISIT_FLAGS[floorId];
      if (flag && !player.flags.includes(flag)) openDialogue(arrivalScript(floorId));
    });
  }

  /* ----- Drawing ----- */

  function fit() {
    const availWidth = screen.clientWidth;
    if (!availWidth) return;
    const availHeight = Math.max(MIN_HEIGHT, window.innerHeight - RESERVED_HEIGHT);
    const width = renderer.fit(availWidth, availHeight);
    screen.style.setProperty('--office-width', `${width}px`);
    sized = true;
  }

  /**
   * Scrolls the page, when it has to, so the tile the player is on or stepping onto stays on screen with a few
   * tiles around it. The walking keys do not scroll the page, so on a window shorter than the map the player
   * could otherwise walk out of sight.
   */
  function follow() {
    const box = canvas.getBoundingClientRect();
    if (!box.height) return;
    const tile = walker.standing();
    const size = box.height / OFFICE.height;
    const top = box.top + Math.max(0, tile.y - FOLLOW_MARGIN) * size;
    const bottom = box.top + Math.min(OFFICE.height, tile.y + 1 + FOLLOW_MARGIN) * size;
    const height = document.documentElement.clientHeight;
    let by = 0;
    if (top < 0) by = top;
    else if (bottom > height) by = Math.min(bottom - height, top);
    if (Math.abs(by) >= 1) window.scrollBy({ top: by, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }

  function scene(now) {
    const still = reducedMotion();
    const { floor } = walker;
    return {
      people: peopleOn(floor, walker.standing()),
      mirror: floor.things.find((thing) => thing.kind === 'mirror') || null,
      player: { ...walker.view(now, still), look: player.avatar },
      marks,
      glints,
      time: now,
      still,
    };
  }

  function tick(now) {
    frame = window.requestAnimationFrame(tick);
    if (!sized) {
      fit();
      if (sized) follow();
    }
    if (!sized) return;
    if (opening) {
      // Opened once the screen is on the page, so the first line is focused and read out.
      const script = opening;
      opening = null;
      openDialogue(script);
    }
    walker.update(now);
    renderer.draw(scene(now));
  }

  /* ----- Pointer: tap a tile to walk there, or a person or object to walk up and use it ----- */

  canvas.addEventListener('click', (event) => {
    if (dialogue.isOpen()) {
      dialogue.advance();
      return;
    }
    if (isBusy()) return;
    const box = canvas.getBoundingClientRect();
    const tile = {
      x: Math.floor(((event.clientX - box.left) / box.width) * OFFICE.width),
      y: Math.floor(((event.clientY - box.top) / box.height) * OFFICE.height),
    };
    const thing = walker.floor.things.find((candidate) => candidate.x === tile.x && candidate.y === tile.y);
    if (thing) walkTo(thing);
    else if (isWalkable(walker.floor, tile.x, tile.y) || !walker.walkTo({ kind: 'furniture', ...tile })) {
      walker.walkToTile(tile);
    }
  });

  window.addEventListener('resize', fit);

  place(start.floorId, start.tile, start.facing);
  frame = window.requestAnimationFrame(tick);
  return screen;
}
