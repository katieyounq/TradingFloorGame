/**
 * Every word of the story: the plot, what each person says, the objective line, the elevator's lock reasons, the
 * floor descriptions for screen readers and the ending. No finance values are computed here; amounts of cash
 * come from the contract (PAY, OFFER_SCORE) and scores arrive already formatted.
 *
 * A conversation is a Script: { steps: [{ who, text, effect? }], choices?: [{ label, go, level? }], then? }.
 *   who: a Thing id (the speaker), or null for narration.
 *   effect: 'badge' (the recruiter hands over the visitor badge), 'offer' (the internship offer is made) or
 *     'visited' (this floor's first-visit line has played), applied when the step is shown.
 *   choices: shown with the last step. go: 'level' (start `level`), 'exam' or 'close'.
 *   then: 'ending' to show the ending screen when the conversation closes.
 * Side quests and the math coach add a few kinds of effect and choice: see questScenes.js and coach.js.
 */
import {
  PAY, OFFER_SCORE, getFloor, careerStage, nextGoal, levelOpen, levelPassed, examOffer, rumourFor,
} from '../../contracts.js';
import { LEVELS } from '../../levels/catalog.js';
import { formatDollars, formatScore } from '../format.js';
import { CAST, nameOf } from './cast.js';
import { hasProgress } from './state.js';
import { questSceneAt, askChoice } from './questScenes.js';
import { coachScript } from './coach.js';
import { RUMOUR_LINES } from './lobbyText.js';

export const FIRM = 'Tallgrass & Wren';

export const STAGE_NAMES = { applicant: 'Applicant', candidate: 'Candidate', finalist: 'Finalist', intern: 'Intern' };

/** What the badge in the HUD says for each career stage. */
export const BADGE_NAMES = {
  applicant: 'No badge yet', candidate: 'Visitor badge', finalist: 'Visitor badge', intern: 'Intern badge',
};

function levelName(level) {
  return LEVELS.find((entry) => entry.number === level).name;
}

/* ---------- Mentors: one per level ---------- */

/** ask: the objective's words. idea: said before the level. again: said once it is passed. */
const MENTORS = {
  1: {
    ask: 'ask Priya about price and yield',
    idea: [
      'Here is the one rule this whole desk runs on: when yields go up, bond prices go down. Always opposite.',
      'A bond\'s coupon is fixed. If new bonds start paying more, nobody will pay full price for yours, so its '
        + 'price falls. I\'ll give you a yield move; you call the price.',
    ],
    again: 'Yield up, price down: you have it. Next time, watch how much further a 30-year moves than a 2-year '
      + 'for the same change in yield.',
  },
  2: {
    ask: 'ask Marcus about yield to maturity',
    idea: [
      'The coupon does not tell you what a bond earns you. Yield to maturity does, because it also counts the '
        + 'price you pay today.',
      'And a company has to pay more than the Treasury for the same maturity. That extra yield is the credit '
        + 'spread: your pay for the risk of not being repaid. Find me the highest yield.',
    ],
    again: 'A higher yield is never free. Each time, ask what is paying you: more time to wait, or a weaker '
      + 'borrower.',
  },
  3: {
    ask: 'ask Ingrid about duration and DV01',
    idea: [
      'Duration tells you how hard a bond\'s price is hit when yields move. DV01 says the same thing in dollars: '
        + 'what one basis point makes or costs you.',
      'Build me a portfolio that reaches its yield target and still survives a rate shock. Both, not one.',
    ],
    again: 'Convexity is the kind part. On a big move, a plain bond loses a little less than duration says when '
      + 'yields rise, and gains a little more when they fall.',
  },
  4: {
    ask: 'ask Tomasz about the yield curve',
    idea: [
      'The yield curve is just yields lined up by maturity, from 3 months out to 30 years. Its shape moves, '
        + 'not only its level.',
      'Watch 2s10s: the 10-year yield minus the 2-year. When that number rises, the curve steepens. When it '
        + 'falls, it flattens, and below zero the curve is inverted. Read the story, pick the trade.',
    ],
    again: 'A curve trade is a bet on the shape. We size the two legs so that all yields moving together '
      + 'roughly cancels out, and only the gap between them pays.',
  },
  5: {
    ask: 'ask Noor about calls and puts',
    idea: [
      'A call is the right to buy at the strike. A put is the right to sell at it. You pay a premium for the '
        + 'right, and you never have to use it.',
      'So the most an option buyer can lose is the premium. The seller\'s picture is the mirror image. Match '
        + 'each position to its payoff.',
    ],
    again: 'Spreads and straddles are only calls and puts added together. Add the payoffs leg by leg and any of '
      + 'them opens up.',
  },
  6: {
    ask: 'ask Felix about pricing an option',
    idea: [
      'An option\'s fair value comes mostly from where the index is, the strike, the time left, interest rates '
        + 'and volatility. Black-Scholes turns those into a price.',
      'A market maker quotes a bid below fair value and an ask above it, and earns the gap. Quote too tight '
        + 'to someone who knows more than you, and you lose.',
    ],
    again: 'Wider when you are unsure, tighter when you are not. The spread is your pay for the risk of trading '
      + 'with someone better informed.',
  },
  7: {
    ask: 'ask Chiara about the Greeks',
    idea: [
      'The Greeks say how an option book reacts. Delta: to the index moving. Gamma: how fast delta itself '
        + 'changes. Vega: to volatility. Theta: to a day passing.',
      'Your job is to keep them inside their bands while the market moves underneath you.',
    ],
    again: 'If you own options you are long gamma and long vega: big moves and rising vol pay you, and theta is '
      + 'the rent you pay each day. If you have sold them, it is the other way round.',
  },
  8: {
    ask: 'ask Kwame about delta hedging',
    idea: [
      'Delta hedging: trade the index against your options so that a small move in the market nets out to '
        + 'about nothing.',
      'But delta drifts as the market moves, so you hedge again, and every trade costs money. Hedge too little '
        + 'and you break the limit; too often and the costs eat you.',
    ],
    again: 'No hedge is perfect. You chose how much risk to carry between hedges and what to pay to carry less. '
      + 'That is the whole job.',
  },
};

/* ---------- Colleagues: small talk (first: everyone; hired: once you are an intern) ---------- */

const SMALL_TALK = {
  'colleague-lobby-1': {
    first: [
      'First day? When people here say "the desk" they mean a team, not the furniture. The bond desk is a few '
        + 'dozen people and a lot of screens.',
      'I work in operations. Traders agree the trades; we make sure the bonds and the cash really change hands.',
    ],
    hired: ['An intern badge! We will be seeing a lot of each other: operations checks every trade the desk '
      + 'does.'],
  },
  'colleague-lobby-2': {
    first: [
      'I\'m interviewing too. I keep repeating it: P&L means profit and loss, and on a trading desk it is always '
        + 'the bank\'s money, never the trader\'s.',
      'Any cash you pick up along the way is your own, though. I found five dollars by a plant once. Keep your '
        + 'eyes open.',
    ],
    hired: ['You got the job? Congratulations. Really. Is it true recruiting tops up your allowance for every '
      + 'desk you pass?'],
  },
  'colleague-bonds-1': {
    first: [
      'Coffee is fresh. Rule of the floor: take the last cup, make the next pot.',
      'Nobody leaves their seat at 8:30 when the big economic numbers come out. Yields can jump in seconds, and '
        + 'bond prices jump the other way.',
    ],
    hired: ['The new intern! The coffee rule applies to you too now.'],
  },
  'colleague-bonds-2': {
    first: [
      'You will hear "bips" all day. A basis point is one hundredth of one percent, so 25 basis points is a '
        + 'quarter of a percent.',
      'We count in basis points because for a bond yield a whole percent is an enormous move.',
    ],
    hired: ['Welcome to the team. Still counting in bips? Good. You never stop.'],
  },
  'colleague-bonds-3': {
    first: [
      'Careful with "mm": it means million. $1mm face is one million dollars of bonds.',
      'And prices are quoted per 100 of face. A price of 99 means that million costs about $990,000.',
    ],
    hired: ['They hired you! I was the new one until about a minute ago. Thank you for that.'],
  },
  'colleague-options-1': {
    first: [
      'This is the quiet room. I come here to read before the close.',
      '"Vol" is volatility: how much the market expects the index to move. When vol goes up, options cost more, '
        + 'calls and puts alike.',
    ],
    hired: ['An intern who found the quiet room in week one. You will go far.'],
  },
  'colleague-options-2': {
    first: [
      'A call is the right to buy at a set price; a put is the right to sell at it. That set price is the '
        + 'strike.',
      'You pay a premium for that right. If you bought the option, the premium is the most you can lose.',
    ],
    hired: ['Congratulations. Come and listen in on a client call some time. It is the quickest way to learn '
      + 'what a price is for.'],
  },
  'colleague-options-3': {
    first: [
      'When this floor goes quiet, somebody is hedging. Do not ask them about lunch.',
      'Delta is the first thing we look at: how much an option\'s value moves when the index moves one point.',
    ],
    hired: ['You are one of us now. The quiet rule still stands, though.'],
  },
  'colleague-executive-1': {
    first: [
      'Gwen reads the risk report before she reads the P&L. Every morning, in that order.',
      'If you get a day with her: she forgives a losing trade. She does not forgive a broken limit.',
    ],
    hired: ['She signed your offer herself. She does not do that for everyone.'],
  },
  'colleague-executive-2': {
    first: [
      'I run risk. A limit is the most risk a desk may carry. It is set in advance, not argued about on the '
        + 'day.',
      'A stop is the loss at which the book is taken away from you. Hit it and your day is over, whatever you '
        + 'were about to do.',
    ],
    hired: ['Welcome aboard. My door is open. So is my spreadsheet of who is near their limits.'],
  },
  compliance: {
    first: ['I\'m compliance. If you are ever unsure whether you are allowed to know something, ask me before '
      + 'you do anything with it. Before, not after.'],
  },
  mailroom: {
    first: ['Every floor\'s paper ends up down here sooner or later. Thirty years of trade tickets in those '
      + 'cabinets. Nobody visits.'],
  },
  'analyst-roof': {
    first: ['Still here. Still employed. Kwame made me walk him through every trade, and it was the most useful '
      + 'hour of my year.'],
  },
};

/* ---------- The objective line ---------- */

/** The thing id the current goal points at, or null when there is none (hired). */
export function goalThingId(goal) {
  if (goal.kind === 'recruiter') return 'recruiter';
  if (goal.kind === 'level') return `mentor-${goal.level}`;
  return goal.kind === 'exam' ? 'head' : null;
}

/** One plain line for a goal from nextGoal: "Floor 2: ask Priya about price and yield." */
export function goalText(goal) {
  if (goal.kind === 'create') return 'Make your character.';
  if (goal.kind === 'recruiter') return 'Talk to Dana, the recruiter, on the rug in the lobby.';
  if (goal.kind === 'level') return `Floor ${getFloor(goal.floorId).number}: ${MENTORS[goal.level].ask}.`;
  if (goal.kind === 'exam') return 'Floor 4: see Gwen, the head of trading, for your trading day.';
  return 'You are an intern. Explore the building, visit the stalls, or replay any desk.';
}

/* ---------- Results screens ---------- */

/**
 * The cash lines for a level's results screen.
 * @param {{ firstPass: number, newBest: number, total: number }} pay from payForLevel
 * @param {boolean} passed whether this round passed
 * @param {number} cash the player's cash after the payment
 * @returns {{ headline: string, why: string }}
 */
export function payText(pay, passed, cash) {
  const own = `Your cash: ${formatDollars(cash)}. It is your own money, separate from the desk's P&L, which `
    + 'belongs to the bank.';
  if (pay.firstPass > 0) {
    return { headline: `Cash earned: ${formatDollars(pay.total)}`,
      why: `Recruiting adds to your candidate allowance the first time you pass a level. ${own}` };
  }
  if (pay.newBest > 0) {
    return { headline: `Cash earned: ${formatDollars(pay.total)}`, why: `A new best score earns a little. ${own}` };
  }
  if (passed) {
    return { headline: 'No cash this time',
      why: `The allowance is paid for a first pass and for beating your best score, not for repeats. ${own}` };
  }
  return { headline: 'No cash yet',
    why: `Recruiting adds ${formatDollars(PAY.firstPass)} to your allowance the first time you pass this level. `
      + own };
}

/** After a pass: who to see next, e.g. "Next: Floor 2: ask Marcus about yield to maturity." */
export function nextStepText(progress, player) {
  return `Next: ${goalText(nextGoal(progress, player))}`;
}

/**
 * The line under the exam score that sends the player back to the head of trading. offerWaiting: the player has
 * been hired and has not yet heard it (this day or an earlier one earned the offer).
 */
export function examNextText(offerWaiting) {
  return offerWaiting ? 'Gwen wants to see you in her office. Go back and hear what she has to say.'
    : 'Gwen will go through the day with you. Go back to her office.';
}

/* ---------- Conversations ---------- */

const say = (who, text, effect) => ({ who, text, effect });
const LEAVE = { label: 'Not now', go: 'close' };

function mentorScript(thing, { progress, player, bestLabel }) {
  const { level, id } = thing;
  const ask = askChoice(progress, player, id);
  const extra = ask ? [ask] : [];
  const mentor = MENTORS[level];
  const name = levelName(level);
  if (!levelOpen(progress, player, level)) {
    const goal = nextGoal(progress, player);
    const first = goal.kind === 'level' ? `See ${nameOf(goalThingId(goal))} first` : 'Finish the desk before mine';
    return { steps: [say(id, `We go in order on this desk. ${first}, then come and find me.`)] };
  }
  if (levelPassed(progress, level)) {
    const hello = player.hired ? 'Morning, colleague. ' : '';
    const best = progress.best[level];
    const record = best === undefined ? '' : ` Your record: ${bestLabel(level, best)}.`;
    return {
      steps: [say(id, `${hello}${mentor.again}`), say(id, `Want another round of ${name}?${record}`)],
      choices: [{ label: `Play again: ${name}`, go: 'level', level }, ...extra, LEAVE],
    };
  }
  const tried = progress.best[level] !== undefined;
  const steps = mentor.idea.map((text) => say(id, text));
  if (tried) steps.unshift(say(id, 'Back for another go? Good. Nobody here got it the first time either.'));
  return { steps, choices: [{ label: `Start: ${name}`, go: 'level', level }, ...extra, LEAVE] };
}

function recruiterScript({ progress, player }) {
  const who = 'recruiter';
  const stage = careerStage(progress, player);
  if (stage === 'applicant') {
    const earlier = hasProgress(progress)
      ? ' I see you have been upstairs before: your badge covers everything you already earned.' : '';
    return { steps: [
      say(who, `You must be our applicant. I'm Dana, recruiting for ${FIRM}. Welcome.`),
      say(who, 'Here is the deal. Most banks run a superday: a day of back-to-back interviews. Ours is '
        + 'hands-on. Two desks: bonds on floor 2, options on floor 3. Four traders on each will show you one '
        + 'idea, then let you try it yourself.'),
      say(who, 'Get through both and you spend a day with Gwen, our head of trading, on floor 4. Do well there '
        + 'and there is an internship in it.'),
      say(who, 'One thing to be clear on: the books you trade upstairs are practice books, and on a real desk '
        + 'the P&L is the bank\'s money, never the trader\'s.'),
      say(who, 'What is yours is your own cash. I add a little to your candidate allowance each time a desk '
        + 'passes you, and this building has an old habit: staff hide a few dollars around the floors for '
        + 'candidates. Finders keepers.'),
      say(who, 'The game saves by itself in this browser, every step of the way. And any trader will replay '
        + 'their level with you whenever you ask: a pass stays a pass.'),
      say(who, `Here is your visitor badge. The elevator goes as far as the badge allows.${earlier} Off you go.`,
        'badge'),
    ] };
  }
  if (stage === 'intern') {
    return { steps: [say(who, 'Intern! I knew it. I will get your paperwork started. Go and enjoy the place: '
      + 'you work here now.')] };
  }
  if (stage === 'finalist') {
    return { steps: [say(who, 'Both desks done. Floor 4 is open to you now. I told Gwen you were good, so '
      + 'please do not make a liar of me.')] };
  }
  return { steps: [say(who, `How is it going up there? Next on your list: ${goalText(nextGoal(progress, player))}`)] };
}

function securityScript({ progress, player }) {
  const who = 'security';
  const lines = {
    applicant: 'Morning. No badge, no elevator: that is the rule, nothing personal. Dana, on the rug over there, '
      + 'is the recruiter. She hands out the visitor badges.',
    candidate: 'Visitor badge, good. The elevator is in the wall behind me. It only stops at the floors your '
      + 'badge opens.',
    finalist: 'Floor 4 on a visitor badge. I have not seen that in a while. Good luck up there.',
    intern: 'Well, look at that: Intern. I can stop asking who you are here to see.',
  };
  return { steps: [say(who, lines[careerStage(progress, player)])] };
}

function headScript({ progress, player }) {
  const who = 'head';
  const start = { label: 'Start: The Trading Day', go: 'exam' };
  if (!levelOpen(progress, player, 9)) {
    return { steps: [say(who, 'This floor is for finalists. Finish both desks and then come and see me.')] };
  }
  const best = progress.best[9];
  const record = best === undefined ? ''
    : ` Your best day so far: ${formatScore(best)}.`;
  if (player.hired) {
    return {
      steps: [say(who, `Interns who keep practising become analysts. The book is here whenever you want another `
        + `day.${record}`)],
      choices: [start, LEAVE],
    };
  }
  return {
    steps: [
      say(who, 'So you are the one Dana keeps talking about. I\'m Gwen. I run trading here.'),
      say(who, 'I will give you one day on a simulated book, built like a real one: Treasuries, a corporate '
        + 'bond, options, and eight headlines. I care about your decisions and your limits far more than the '
        + 'P&L.'),
      say(who, `Finish with ${formatScore(OFFER_SCORE)} points or more, a grade C, without being stopped out, `
        + `and we will talk about a job.${record}`),
    ],
    choices: [start, LEAVE],
  };
}

function usualScript(thing, ctx) {
  if (thing.role === 'mentor') return mentorScript(thing, ctx);
  if (thing.role === 'recruiter') return recruiterScript(ctx);
  if (thing.role === 'security') return securityScript(ctx);
  if (thing.role === 'head') return headScript(ctx);
  if (thing.role === 'coach') return coachScript(ctx);
  const lines = SMALL_TALK[thing.id];
  return { steps: (ctx.player.hired && lines.hired ? lines.hired : lines.first).map((text) => say(thing.id, text)) };
}

/**
 * What a person says when the player walks up and talks to them. ctx: { progress, player, bestLabel }.
 * A side quest's scene here replaces the usual lines, or follows them (questSceneAt says which). Otherwise a
 * conversation without choices ends with the person's rumour, if they have one to tell.
 */
export function talk(thing, ctx) {
  const { progress, player } = ctx;
  const scene = questSceneAt(progress, player, { thingId: thing.id });
  if (scene && !scene.append) return scene.script;
  const usual = usualScript(thing, ctx);
  if (scene) return { ...scene.script, steps: [...usual.steps, ...scene.script.steps] };
  const rumour = usual.choices ? null : rumourFor(progress, player, thing.id);
  return rumour ? { ...usual, steps: [...usual.steps, say(thing.id, RUMOUR_LINES[rumour])] } : usual;
}

/** The opening scene, right after the character creator. */
export function introScript() {
  return { steps: [
    say(null, `Monday, 7:40 a.m. You push through the glass doors of ${FIRM} with a pressed outfit and one `
      + 'goal: to leave this building with a job.'),
    say(null, 'The lobby smells of coffee and floor polish. A recruiter is waiting on the rug, and a security '
      + 'guard is watching the elevator.'),
  ] };
}

const ARRIVALS = {
  bonds: 'Floor 2, the bond desk. Rows of screens, a low hum of voices, and nobody looks up. Priya sits in the '
    + 'first row of desks.',
  options: 'Floor 3, the options desk. Darker, quieter, more screens per person. Outside, the sun is going down.',
  executive: 'Floor 4. Wood floors, a boardroom, and the city lit up below. The head of trading\'s office is at '
    + 'the end of the corridor.',
};

/** The one line of arrival text for the first visit to a floor. */
export function arrivalScript(floorId) {
  return { steps: [say(null, ARRIVALS[floorId], 'visited')] };
}

/**
 * Gwen after an exam day. exam: { score, grade, stoppedOut } from the day just finished. offer: true for the
 * offer scene; its `exam` is the day that earned the offer, or null when that day is not known (the scene is
 * resumed later, or a later day went worse), and then no score is quoted.
 */
export function afterExamScript(exam, { offer, player }) {
  const who = 'head';
  const day = exam ? `${formatScore(exam.score)} points, grade ${exam.grade}` : '';
  if (offer) {
    return {
      steps: [
        say(who, exam ? `Sit down. ${day}, and the book never hit its stop.`
          : 'Sit down. I have been through your trading day.'),
        say(who, `I have seen enough. I would like you to join ${FIRM} as an intern on my trading floor.`, 'offer'),
        say(null, `Gwen slides a new badge across the desk: INTERN, with your face on it. A signing bonus of `
          + `${formatDollars(PAY.offer)} lands in your account. That cash is your own; the desk's P&L still `
          + 'belongs to the bank.'),
        say(who, 'Welcome to the floor. Go and see everyone again, properly this time. You work here now.'),
      ],
      then: 'ending',
    };
  }
  if (player.hired) {
    const verdict = examOffer(exam) ? 'That is the intern I hired.'
      : 'A rough one. Everybody here has had that day. Come back tomorrow.';
    return { steps: [say(who, `${day}. ${verdict}`)] };
  }
  const again = 'Come back for another day. ';
  if (exam.stoppedOut) {
    return { steps: [
      say(who, `${day}. You hit the stop, and the book was taken away from you. That is the one thing I cannot `
        + 'hire past.'),
      say(who, `${again}Cut your risk before the big numbers, when a bad outcome could cost more than the room `
        + 'you have left, and you will finish with the book still yours.'),
    ] };
  }
  if (exam.grade === 'D') {
    return { steps: [
      say(who, `${day}. You were not stopped out, and that counts. But an offer needs a C, `
        + `${formatScore(OFFER_SCORE)} points or more, and the decisions were not there yet.`),
      say(who, `${again}Before each trade, ask what risk the book has and trade that, not the headline. You `
        + 'know more than today showed.'),
    ] };
  }
  return { steps: [
    say(who, `${day}. You were not stopped out, but staying inside the stop is the least I ask, not the job. An `
      + `offer needs a C, ${formatScore(OFFER_SCORE)} points or more, and today was a long way from it.`),
    say(who, `${again}Read the morning risk report first, fix any limit that is breached, and before each trade `
      + 'ask what risk the book has. You know more than today showed.'),
  ] };
}

/* ---------- Elevator ---------- */

/** Why the elevator will not go to a floor, by the `reason` of elevatorFloors. */
export const LOCK_REASONS = {
  badge: 'Badge needed', bonds: 'Pass the bond desk first', options: 'Pass the options desk first',
};

/** A floor as the elevator and the HUD name it: "2 · Bond desk", "B · Basement". */
export function floorLine(floor) {
  return `${floor.label} · ${floor.name}`;
}

/** A floor as a heading: "Floor 2: Bond desk"; the two hidden places go by their names alone. */
export function floorTitle(floor) {
  return floor.hidden ? floor.name : `Floor ${floor.number}: ${floor.name}`;
}

/* ---------- Screen-reader descriptions of each floor ---------- */

export const FLOOR_DESCRIPTIONS = {
  lobby: 'The lobby, seen from above. The elevator is in the middle of the top wall. A reception counter with '
    + 'the security guard is at the top left; the tailor and a mirror are at the top right. The barber is on '
    + 'the left wall, the floor trainer sits at a table right of the elevator, and the accessories stand is on '
    + 'the right wall. Sofas stand around a rug on the left where the recruiter waits, more seats are on the '
    + 'right, and the merchandise tables, the street doors and the windows run along the bottom.',
  bonds: 'The bond desk, seen from above. The elevator is in the middle of the top wall. A kitchen is at the top '
    + 'left and a glass meeting room at the top right. Three double rows of trading desks with screens fill the '
    + 'floor, with a senior desk and a printer corner on the right. Windows run along the bottom.',
  options: 'The options desk, seen from above. The elevator is in the middle of the top wall, between two walls '
    + 'of bookshelves. Four pods of desks with screens are spread over the floor, and a quiet room with a sofa '
    + 'is at the bottom right. Sunset windows run along the bottom.',
  executive: 'The executive floor, seen from above. A corridor leads down from the elevator. The boardroom is '
    + 'at the top left, the assistant\'s office at the top right, a waiting area at the bottom left, and the head '
    + 'of trading\'s corner office, with windows on two sides, at the bottom right.',
  basement: 'The basement, seen from above: dim, dusty concrete. The mail room with its hatch and parcel '
    + 'shelves is at the top left, a staff break room at the bottom left, and the archive, rows of filing '
    + 'cabinets, fills the right-hand side.',
  roof: 'The roof terrace, seen from above, in the open air. Paving, planter beds, benches facing the view and '
    + 'a small table. Glass along the right and the bottom looks out over the city.',
};

/* ---------- Ending ---------- */

export const ENDING = {
  eyebrow: `${FIRM} · Offer accepted`,
  title: 'You got the job',
  lead: 'You walked in as an applicant. You are leaving as an intern.',
  learnedTitle: 'What you learned, floor by floor',
  floors: [
    { name: 'Floor 1 · Lobby', text: 'The deal: the P&L a desk makes is the bank\'s money. Your own cash is '
      + 'separate.' },
    { name: 'Floor 2 · Bond desk', text: 'Yields up, prices down. Yield to maturity and credit spread. Duration, '
      + 'DV01 and convexity. The shape of the yield curve.' },
    { name: 'Floor 3 · Options desk', text: 'Calls, puts and their payoffs. Pricing an option and quoting a '
      + 'market. The Greeks. Delta hedging and what it costs.' },
    { name: 'Floor 4 · Executive floor', text: 'A whole trading day: good decisions on what you know at the '
      + 'time, inside your limits, count for more than the day\'s P&L.' },
  ],
  reality: 'Outside the game: banks hire interns through an online application, timed maths tests, interviews '
    + 'and a final superday, often a year or more ahead. The internship is about ten weeks, usually with '
    + 'rotations across desks, and a good one ends with an offer to come back as an analyst.',
  close: 'The building is still yours to explore. Everyone has something new to say to an intern.',
};

/** The name and job of a Thing for lists and dialogue headers: "Priya · Bond trader". */
export function nameLine(id) {
  return `${CAST[id].name} · ${CAST[id].title}`;
}
