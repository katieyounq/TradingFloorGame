/**
 * The words of the lobby stalls, of searching furniture and of the colleagues' rumours (content:
 * docs/spec/lobby-drills-and-quests.md, sections C and D). Which rumour is said, what a spot holds and what a
 * stall sells are the contract's (rumourFor, search, AVATAR); this file only holds the text, keyed by their ids.
 */
import { formatDollars } from '../format.js';

/**
 * The four stalls, by the Thing's `stall`. kind: what the stall is, for lists. before / after: the keeper's
 * greeting before and after the offer. cannotAfford: said when the player is short of cash. leave: the button
 * that closes the panel.
 */
export const STALLS = {
  tailor: {
    kind: 'Tailor',
    before: 'Looking the part never lost anyone an interview. Have a look. Everything is paid for with your own '
      + 'cash.',
    after: 'The new intern! You will want something that survives a twelve-hour day.',
    cannotAfford: 'Not yet. Pass another desk and come back; I will keep it on the rail.',
    leave: 'Leave the tailor',
  },
  barber: {
    kind: 'Barber',
    before: 'Sit, sit. Traders notice two things: a bad price and a bad haircut. I can only fix one.',
    after: 'An intern\'s cut? Short at the sides, and long enough on top to pull at when the market turns.',
    cannotAfford: 'No cash, no chair. Sal has a risk limit too.',
    leave: 'Leave the barber',
  },
  accessories: {
    kind: 'Accessories',
    before: 'One good detail is enough. Two is a statement. Three, and you are in sales.',
    after: 'Congratulations. The lanyard is compulsory now, I\'m afraid. Everything else is a choice.',
    cannotAfford: 'It will still be here. Unlike most prices in this building.',
    leave: 'Leave the stand',
  },
  merch: {
    kind: 'Firm merchandise',
    before: 'Everything with the wren on it. Candidates buy the mug, interns buy the hoodie, and managing '
      + 'directors get the umbrella for free, which tells you how this place works.',
    after: 'An intern! You are allowed to wear the fleece without irony now.',
    cannotAfford: 'The wren does not do credit. Come back when a desk has passed you.',
    leave: 'Leave the stall',
  },
};

/* ---------- Searching furniture ---------- */

/** What a searched piece of furniture is called: the tile's name, or the special spot's own. */
export function furnitureName(target) {
  if (target.spot && target.spot.special === 'printer') return 'printer';
  return target.furniture;
}

/** @param {string} furniture its name  @param {number} amount whole dollars found (0 for nothing) */
export function searchLine(furniture, amount) {
  return amount > 0 ? `You search the ${furniture}. ${formatDollars(amount)}, folded small. Yours now.`
    : `You search the ${furniture}. Nothing this time.`;
}

/** The floor 3 bookshelf that hides the roof stairs, searched before anyone has said they are there. */
export const ROOF_DOOR_TELL = 'Books on volatility. One section sits a little proud of the rest.';

/** The same bookshelf once its section has swung open (the roof is on the elevator panel). */
export const ROOF_DOOR_OPEN = 'Books on volatility. The hidden section stands open; the stairs behind it lead up '
  + 'to the roof.';

/* ---------- Rumours: one extra line after a colleague's small talk, by rumour id ---------- */

export const RUMOUR_LINES = {
  'hugo-reception-plant': 'Otis waters the plant by his counter every morning and never looks in the pot. I\'m '
    + 'just saying.',
  'bea-tailor-shelves': 'Rosa says somebody from recruiting tucks money behind her shelves for candidates. She '
    + 'also swears she is too busy to look.',
  'otis-window-sofa': 'Recruiting hides a few dollars in those window sofas for candidates. I see them do it at '
    + 'seven. I see nothing after that.',
  'joon-kitchen-cupboard': 'Nobody has opened the cupboard under the coffee machine since the spring. Could be '
    + 'anything in there.',
  'leo-meeting-table': 'When I was a candidate, somebody had taped a twenty under the meeting-room table for '
    + 'whoever looked. The desk still does it.',
  'farah-printer': 'Somebody keeps leaving pages on the printer. One day it will be something that matters.',
  'farah-printer-cabinet': 'The filing cabinets by the printer are where things go to be forgotten. Not only '
    + 'paper.',
  'bea-basement': 'Our old trade tickets live in the basement archive. There is a button for it in the '
    + 'elevator, once your badge has been let in. Ask the bond desk about their confidential bin.',
  'tess-pilar': 'Pilar is worried about Mateo. Ask her. She is in the quiet room.',
  'tess-quiet-sofa': 'In my first week Pilar told me the quiet-room sofa is where this desk hides its candidate '
    + 'money. I have never had the nerve to dig in front of her.',
  'dmitri-left-shelves': 'Traders hide things in books because they think sales never read. Try the shelves '
    + 'left of the elevator.',
  'mateo-planters': 'Check the planters up here. The night team hides a few dollars for whichever candidate '
    + 'finds the roof. Tradition.',
  'walt-archive-cabinet': 'Third cabinet in the archive sticks. Things that stick get left alone. That is all I '
    + 'will say.',
  'vikram-boardroom-table': 'The boardroom gets cleaned on Fridays. It is not Friday. Look under the table.',
  'emil-office-sofa': 'Gwen hides the biggest candidate envelope in her own sofa. If she invites you to sit, '
    + 'check the cushions. Discreetly.',
};
