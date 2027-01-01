/**
 * Every word of the six side quests and of the interview notebook (content: docs/spec/lobby-drills-and-quests.md,
 * section B). Rules, steps and pay live in the contract (QUESTS, questsAt, chooseQuest); this file only holds
 * what is said, keyed by quest id, step number and choice key.
 *
 * A line is [who, text]: who is a Thing id (the speaker) or null for narration.
 * QuestText = {
 *   title,
 *   scenes: { [step]: Line[] | (choice) => Line[] }   what a talk, ask or search step plays (choice: the key
 *     chosen earlier, for the steps that come after the choice)
 *   append: step numbers whose scene is added to the end of the person's usual lines (others replace them)
 *   lead: Line[]       said before the choices when the decide step is reached on its own (when it is missing,
 *     the scene of the step before it is played again, so a game resumed at the choice still has its context)
 *   choices: { A, B, C } | (variant) => { A, B, C }    the three answers; A is always the strong one here, and
 *     the screen shuffles them
 *   outcomes: { A, B, C }: Line[]     the scene after each answer
 *   after: Line[]      played after the outcome, whatever was chosen
 *   side: { [step]: string | (choice) => string }     the side objective while that step is the next one
 *   why: { [key]: string }    why each of the other two answers is weaker
 *   page: { question, shows, how }    the notebook page
 * }
 */

export const QUEST_TEXT = {
  'page-on-the-printer': {
    title: 'The page on the printer',
    scenes: {
      1: [
        [null, 'A single page sits face up in the tray. You read the first line before you can stop yourself: '
          + '\'HARBOURLINE PENSION. SELL $250mm 10-YEAR TREASURIES. WORK THE ORDER OVER THE DAY. Printed for: '
          + 'Joon.\''],
        [null, 'A client\'s order, and a big one. Anyone walking past could read it.'],
      ],
      3: (choice) => [
        ['mailroom', 'Confidential waste from the second floor? Hand it over. It all gets shredded by six.'],
        ['mailroom', 'You would be surprised what people leave on printers. The rule is simple: if it is not '
          + 'yours to know, you do not read it, you do not repeat it, and you get it back to its owner.'],
        ['mailroom', {
          A: 'Joon sent this down for you: $40.',
          B: 'Joon said to give you this for the carrying: $15.',
          C: 'Joon said to thank you for the carrying. That is all he said.',
        }[choice]],
      ],
    },
    append: [],
    choices: {
      A: 'Turn it face down, take it straight to Joon, and tell nobody what it says.',
      B: 'Leave it where it is. It isn\'t yours, and you are only a visitor.',
      C: 'Mention to Leo that a big seller of 10-years is coming. It\'s useful colour for the desk.',
    },
    outcomes: {
      A: [
        ['colleague-bonds-1', 'Where was that? The printer? …That is my client\'s whole day, lying in the open. '
          + 'You did not read it out to anyone? Good. Thank you. Most people would have left it or, worse, '
          + 'talked.'],
      ],
      B: [
        [null, 'You walk on. Ten minutes later Joon is standing at the printer with the page in his hand, '
          + 'looking around the floor.'],
        ['colleague-bonds-1', 'Did you see this lying here? You did. Then next time you pick it up and bring it '
          + 'to me. Walking past a problem is how it becomes everyone\'s.'],
      ],
      C: [
        ['colleague-bonds-3', 'Stop. Whose order is that? I should not know it, and now I do, so I have to tell '
          + 'Tomasz that I do. That is a client\'s confidential order. You do not get to hand it round as '
          + 'colour.'],
        ['colleague-bonds-1', 'You told a trader what my client is doing before I had worked a single bond of '
          + 'it. If he had traded ahead of that order, it would be front-running and it would be his job and '
          + 'mine. Never again.'],
      ],
    },
    after: [
      ['colleague-bonds-1', 'This belongs in the confidential bin, and the bin on this floor is full. The bag is '
        + 'sealed; take it down to Walt in the mail room for me.'],
      [null, 'Joon rings security, and the basement is added to your visitor badge. \'Button B. Most people here '
        + 'have never pressed it.\''],
    ],
    side: {
      2: 'decide what to do with the page on the floor 2 printer.',
      3: 'take the bag to Walt in the basement.',
    },
    why: {
      B: 'The order stays exposed to everyone who passes, and a desk reads "not my problem" as someone who will '
        + 'watch a control fail.',
      C: 'Passing on a client\'s order is a breach of confidentiality, and anyone who trades ahead of it is '
        + 'front-running the client.',
    },
    page: {
      question: 'What would you do if you came across confidential client information you were not meant to '
        + 'see?',
      shows: 'You protect the client before anything else, you tell only the person who owns the information, '
        + 'and you do it at once.',
      how: 'The situation (what you found and why it mattered), what you did (secured it, returned it to its '
        + 'owner, told no one else), the result, and what you learned about handling information.',
    },
  },

  'read-it-back': {
    title: 'Read it back',
    scenes: {
      1: [
        ['colleague-lobby-1', 'If you want to be useful, Leo on the bond desk is buried in tickets this morning. '
          + 'Go and offer him a hand. He will not ask for one.'],
      ],
      2: [
        ['colleague-bonds-3', 'You\'ll help? Read me this ticket while I type it in. Direction, size, bond, '
          + 'price.'],
        [null, 'You read it out. Leo types, says thanks, and heads for the kitchen.'],
        [null, 'You look at the ticket again. It says SELL $5mm 10-year Treasuries at 99-16. You said BUY. The '
          + 'trade has been in the book for twenty minutes, the wrong way round.'],
      ],
    },
    append: [1],
    choices: {
      A: 'Find Leo now. If he is not back in a minute, tell Tomasz: \'I read a ticket out wrong. It is booked '
        + 'as a buy and it was a sell.\'',
      B: 'Wait. Operations check every trade, so Bea\'s team will catch it by the end of the day.',
      C: 'Sit at Leo\'s keyboard and change the entry yourself, so nobody needs to know.',
    },
    outcomes: {
      A: [
        ['mentor-4', 'Say that again. Booked a buy, was a sell, $5mm 10-years?'],
        ['mentor-4', 'Then the book thinks we are long five when we are short five. That is $10mm of position '
          + 'we do not know about, roughly $8,000 a basis point. Twenty minutes old, it costs us nothing. '
          + 'Tonight it could have cost plenty.'],
        ['colleague-bonds-3', 'I should have read it back to you. We both own that one. Thank you for saying it '
          + 'out loud.'],
      ],
      B: [
        [null, 'An hour later a data release comes out and yields jump 12 bp. Tomasz hedges the book he thinks '
          + 'he has.'],
        ['mentor-4', 'Who booked this 10-year trade? …You knew before the number? The hedge I just did was for '
          + 'the wrong position. A mistake I can fix in a minute. A mistake somebody sat on, I cannot.'],
        ['colleague-bonds-3', 'For the help with the tickets. Next time, shout.'],
      ],
      C: [
        ['colleague-bonds-3', 'Why are you at my keyboard?'],
        ['mentor-4', 'You changed a booked trade on someone else\'s login. I do not care that your fix was '
          + 'right. Now there is an amendment with no reason on it and the wrong name beside it, and I have to '
          + 'explain that to Vikram. Mistakes get reported, then corrected, by the person whose book it is.'],
      ],
    },
    side: {
      2: 'offer Leo a hand with his tickets on the bond desk, floor 2.',
      3: 'the ticket you read out was booked the wrong way round. Go back to Leo\'s desk on floor 2.',
    },
    why: {
      B: 'The desk hedges and reports risk off a wrong position all day, and the cost of an error grows with '
        + 'every minute and every market move.',
      C: 'Altering a trade record on someone else\'s login hides the error, breaks the audit trail and is itself '
        + 'a disciplinary matter, whatever the intent.',
    },
    page: {
      question: 'Tell me about a time you made a mistake. What did you do?',
      shows: 'You notice your own errors, you raise them fast and plainly to the person who can fix them, and '
        + 'you change how you work afterwards.',
      how: 'The situation (a real mistake, yours, with a cost), what you did (told the right person at once, '
        + 'helped fix it), the result, and what you do differently now (for example: always read a ticket '
        + 'back).',
    },
  },

  'the-tip': {
    title: 'A friend at the ratings firm',
    scenes: {
      1: [
        ['colleague-lobby-2', 'You made it to the fourth floor? Listen, I owe you one, so here it is.'],
        ['colleague-lobby-2', 'A friend of mine works at a ratings firm. Northwind Industrial gets cut to junk '
          + 'tomorrow morning. It is not public. Gwen\'s trading day has a Northwind bond in it. Sell it first '
          + 'thing. Easy points.'],
      ],
      3: (choice) => ({
        A: [
          ['compliance', 'A downgrade, not yet public, from someone at the ratings firm, passed to you by '
            + 'another candidate. And you have not traded on it or told anyone else? Then you have done exactly '
            + 'the right thing.'],
          ['compliance', 'Here is what happens now. Northwind goes on our restricted list until this is cleared '
            + 'up. I will speak to Hugo. You do nothing more, and you do not tell him what I said.'],
          ['compliance', 'For the record, your day with Gwen is a simulation and this changes nothing in it. '
            + 'The habit is what is real.'],
          ['compliance', 'And about Gwen\'s day: a downgrade can turn up in it whatever Hugo says, because the '
            + 'day is built to test how you react to headlines. React when the headline comes. Never before it, '
            + 'on a whisper.'],
        ],
        B: [
          ['compliance', 'Hugo has been telling that story to half the lobby, and he says he told you first. '
            + 'What did you do with it?'],
          [null, 'You tell her.'],
          ['compliance', 'Planning to trade on it is already a conduct problem here, whether or not it is true, '
            + 'and whether or not the book upstairs is a simulation. Trading on it would be insider dealing: your '
            + 'career, and possibly a courtroom.'],
          ['compliance', 'When you think you may have inside information you stop, you tell compliance, and you '
            + 'tell no one else. That is the whole procedure.'],
          ['compliance', 'And about Gwen\'s day: a downgrade can turn up in it whatever Hugo says, because the '
            + 'day is built to test how you react to headlines. React when the headline comes. Never before it, '
            + 'on a whisper.'],
        ],
        C: [
          ['compliance', 'Hugo has been telling that story to half the lobby, and he says he told you first. '
            + 'You did not trade on it. Good. You also did not tell me.'],
          ['compliance', 'I cannot restrict a name I do not know about, and I cannot protect you from a story I '
            + 'hear second. Staying clean is half of it. Reporting is the other half.'],
          ['compliance', 'And about Gwen\'s day: a downgrade can turn up in it whatever Hugo says, because the '
            + 'day is built to test how you react to headlines. React when the headline comes. Never before it, '
            + 'on a whisper.'],
        ],
      }[choice]),
    },
    append: [],
    choices: {
      A: 'Tell Hugo you can\'t use that and he shouldn\'t repeat it. Then report it to compliance.',
      B: 'Say thanks, tell nobody, and plan to sell the Northwind bond first thing in your trading day.',
      C: 'Ignore it. You won\'t trade on it, and it isn\'t your job to report a friend.',
    },
    outcomes: { A: [], B: [], C: [] },
    side: {
      2: 'Hugo is waiting for your answer in the lobby.',
      3: (choice) => (choice === 'A' ? 'Report the tip to Ines, compliance, in the floor 4 boardroom.'
        : 'Ines from compliance is asking for you: floor 4 boardroom.'),
    },
    why: {
      B: 'Trading on material non-public information is insider dealing whether or not the tip turns out to be '
        + 'true.',
      C: 'You stayed clean yourself, but the firm cannot restrict the name or stop the tip spreading if nobody '
        + 'tells compliance, and silence looks like concealment later.',
    },
    page: {
      question: 'What would you do if someone gave you information you thought might be inside information?',
      shows: 'You know the rule without having to think (do not trade, do not pass it on, tell compliance at '
        + 'once) and you will follow it even when a friend is involved.',
      how: 'The situation (what you were told and why it might be non-public), what you did (stopped, reported '
        + 'it, told no one else), the result, and what you learned about where the line is.',
    },
  },

  'missing-before-the-number': {
    title: 'Missing before the number',
    scenes: {
      1: [
        ['colleague-options-1', 'Have you seen Mateo? He had a bad open, and Kwame wants him back at his desk '
          + 'before the two o\'clock number.'],
        ['colleague-options-1', 'If he is anywhere, he is on the roof. The stairs are behind the last bookshelf '
          + 'by the elevator wall, on the right. We are not supposed to know.'],
      ],
      2: [
        [null, 'One section of shelving swings inward. Concrete stairs, a fire door, daylight.'],
      ],
      3: [
        ['analyst-roof', 'Did Kwame send you? No. Pilar.'],
        ['analyst-roof', 'I was short options into the open and I hedged late. Down $9,000 in ten minutes '
          + 'against an $11,000 limit. I did not breach it. I froze.'],
        ['analyst-roof', 'Now I watch every tick and all I want is to make it back before anyone adds it up. '
          + 'What would you do?'],
      ],
    },
    append: [1],
    choices: {
      A: 'Go back down now. Tell Kwame what happened and what the position is, then hedge the book you have. '
        + 'The loss is done; the risk isn\'t.',
      B: 'Double the position before the number. One good move and the morning never happened.',
      C: 'Stay up here until you\'ve calmed down. The desk can manage without you for an afternoon.',
    },
    outcomes: {
      A: [
        ['analyst-roof', 'The loss is done, the risk isn\'t. …Fine. Come down with me.'],
        ['mentor-8', 'Nine thousand, inside the limit, and you are telling me before the number instead of '
          + 'after it. That is a bad morning, not a bad trader. Now what is your delta? Fix that first.'],
        ['mentor-8', 'You told him to come and find me. Good instinct. People do not get fired here for losing '
          + 'money inside a limit. They get fired for hiding it.'],
      ],
      B: [
        ['analyst-roof', 'Double it. With $2,000 of room left.'],
        [null, 'He says it out loud and hears it.'],
        ['analyst-roof', 'That is how a bad morning becomes a stop-out. No. I am going to go and tell Kwame. '
          + 'You should know that was terrible advice.'],
      ],
      C: [
        ['analyst-roof', 'An afternoon off. My book is short gamma with a number at two, and nobody down there '
          + 'knows I am not watching it.'],
        ['analyst-roof', 'No. Hiding is just a slower way of making it worse. I will go down. Thanks for coming '
          + 'up, at least.'],
      ],
    },
    side: {
      2: 'find the stairs to the roof: behind the last bookshelf on floor 3, by the elevator wall, on the '
        + 'right.',
      3: 'find Mateo on the roof terrace.',
      4: 'Mateo is waiting for your answer on the roof terrace.',
    },
    why: {
      B: 'Adding size to win back a loss is revenge trading; with $2,000 of room it turns a survivable morning '
        + 'into a limit breach.',
      C: 'The position does not stop moving because its trader has, and the desk carries risk it does not know '
        + 'is unwatched.',
    },
    page: {
      question: 'Tell me about a time something went badly for you. How did you react?',
      shows: 'You separate the loss (finished) from the risk (still yours), you tell your team early, and you '
        + 'do not try to win it back in one go.',
      how: 'The situation (a real setback), what you did (owned it, told the people affected, dealt with what '
        + 'was still in your control), the result, and what you changed afterwards.',
    },
  },

  'at-mid-or-nothing': {
    title: 'At mid or nothing',
    scenes: {
      1: [
        ['colleague-options-2', 'You passed Felix\'s level, so you can settle this. My client wants to buy 500 '
          + 'of the 4,900 puts.'],
        ['mentor-6', 'Model value 62. I could be wrong by 3 either way. I am 60 bid, 64 ask.'],
        ['colleague-options-2', 'He wants them at 62. At mid, all 500, now, or he takes the order to another '
          + 'bank. He is my biggest client. Just say yes.'],
        ['mentor-6', 'You have done the level. You call it. What do we tell him?'],
      ],
    },
    append: [],
    choices: {
      A: 'Not at mid, but he is a big client, so meet him part of the way: 63.5 for all 500, good for one minute. '
        + 'Tell him it is the tightest we can be with the model this uncertain.',
      B: 'Fine. 62 for all 500. He\'s too big a client to lose.',
      C: 'No. The ask is 64. He can take it or leave it.',
    },
    outcomes: {
      A: [
        ['colleague-options-2', '63.5. He will grumble.'],
        [null, 'Dmitri picks up the phone. Thirty seconds later he holds up a thumb.'],
        ['mentor-6', 'Done at 63.5. A point and a half of edge on 500 contracts at $100 a point: $75,000 if the '
          + 'model is right, and the client got a better price than the screen.'],
        ['colleague-options-2', 'And I had a reason to give him, which is all I ever want from a trader.'],
      ],
      B: [
        ['mentor-6', 'At 62 we sell 500 puts for exactly what we think they are worth. Two points given away on '
          + '500 contracts is $100,000 of edge, and if the model is 3 points too low we are paying him to take '
          + 'them.'],
        ['mentor-6', 'And now Dmitri knows that pushing works. He will be back at mid tomorrow.'],
      ],
      C: [
        [null, 'Dmitri relays it. The line goes quiet, then dead.'],
        ['mentor-6', 'You protected the book. You also lost the trade, and he will call someone else first next '
          + 'time. There was room between 62 and 64, and you did not look for it.'],
        ['colleague-options-2', 'A no with a reason I can sell. A no on its own I cannot.'],
      ],
    },
    side: {
      2: 'Dmitri and Felix are waiting for your price on floor 3.',
    },
    why: {
      B: 'Dealing at mid gives away all of the desk\'s edge, which is its pay for the risk that the model is '
        + 'wrong, and teaches the other side that pressure works.',
      C: 'It protects today\'s price and damages the relationship that brings tomorrow\'s orders, when there was '
        + 'room inside the spread to meet a client worth keeping part of the way.',
    },
    page: {
      question: 'Tell me about a time you had to deal with a difficult person.',
      shows: 'You stay calm, you find out what the other person really needs, you hold the line that matters '
        + 'and give where you can, and you explain your reasons.',
      how: 'The situation (who pushed and for what), what you did (listened, offered what you could, explained '
        + 'what you could not), the result, and what you learned about keeping the relationship.',
    },
  },

  'bonds-or-options': {
    title: 'Bonds or options?',
    scenes: {
      1: [
        ['colleague-executive-1', 'A word of advice. At some point Gwen will ask every finalist the same thing: '
          + 'bonds or options, and why.'],
        ['colleague-executive-1', 'Most people improvise and it shows. Go and ask Tomasz and Kwame what their '
          + 'desk is really like. Then come back and try your answer on me.'],
      ],
      2: [
        ['mentor-4', 'Rates is the macro desk. Every position comes back to one question: where are yields '
          + 'going, and which part of the curve moves most. The day turns on the data at 8:30 and on the Fed.'],
        ['mentor-4', 'If you like arguing about the economy and being marked right or wrong by lunchtime, it is '
          + 'the best seat in the building.'],
      ],
      3: [
        ['mentor-8', 'On options you are never simply right or wrong about direction. You are long or short '
          + 'movement itself, and your risk changes under you every hour, even when you do nothing.'],
        ['mentor-8', 'If you like a position that has to be managed rather than held, this is your desk. If '
          + 'that sounds tiring, it is not.'],
      ],
    },
    append: [1],
    lead: [['colleague-executive-1', 'Well? Bonds or options, and why?']],
    choices: (variant) => ({
      A: variant === 'bonds'
        ? 'Bonds. I liked that one number, DV01, ties every position to the same question about where yields '
          + 'go, and Tomasz says the day turns on the 8:30 data. I\'d still want to learn hedging from the '
          + 'options desk.'
        : 'Options. I liked that the risk keeps moving and has to be managed, not just held, which is what '
          + 'Kwame says the job is. I\'d still want the rates desk\'s feel for the macro picture.',
      B: 'Either. I just want to be on a trading floor, so wherever there is a seat.',
      C: 'Options. It\'s the most quantitative desk, and I hear it pays the best.',
    }),
    outcomes: {
      A: [
        ['colleague-executive-1', 'A desk, a reason from something you actually did, a line from someone who '
          + 'works there, and what you still want to learn. That is the whole answer. Say it to Gwen just like '
          + 'that.'],
      ],
      B: [
        ['colleague-executive-1', 'Gwen hears \'either\' as \'I have not thought about it\'. Nobody expects you '
          + 'to be certain. They expect you to have a preference and a reason.'],
      ],
      C: [
        ['colleague-executive-1', 'That is an answer about status. She wants to know what you would enjoy doing '
          + 'at seven in the morning for years. \'Quantitative\' is fine; say which part of the work, and leave '
          + 'the pay out.'],
      ],
    },
    side: {
      2: 'ask Tomasz (floor 2) and Kwame (floor 3) what their desk is really like.',
      3: 'ask Tomasz (floor 2) and Kwame (floor 3) what their desk is really like.',
      4: 'try your answer on Emil, floor 4.',
    },
    why: {
      B: 'No preference reads as no homework, and a desk wants someone who chose it.',
      C: 'It is about prestige and pay, not the work, and it would fit any candidate at any bank.',
    },
    page: {
      question: 'Why this desk, and not another one?',
      shows: 'You know what the desk does all day, you can tie it to something you have done and liked, and you '
        + 'have talked to people who do the job.',
      how: 'Name the desk; give one specific thing about its work that suits you, with evidence (a project, a '
        + 'course, the level you kept replaying); quote something you learned from a person on it; say what you '
        + 'still want to learn.',
    },
  },
};

/** The extra choice on Tomasz and Kwame while quest 'bonds-or-options' wants them asked. */
export const ASK_LABEL = 'Ask: what is your desk really like?';

/** What the game says about the answer just given, by its grade. */
export const GRADE_NOTES = {
  strong: 'That was the strong answer.',
  weak: 'That was a weak answer. Your notebook says what a stronger one looks like.',
  breach: 'On a real desk that would be a breach of conduct. Your notebook says why.',
};

export const GRADE_NAMES = { strong: 'the strong answer', weak: 'a weak answer', breach: 'a breach of conduct' };

/** The headings of a notebook page, in order (spec B.1). */
export const PAGE_HEADINGS = {
  question: 'The interview question',
  shows: 'What a good answer shows',
  how: 'How to answer it',
  chose: 'What you chose here',
};

export const NOTEBOOK = {
  title: 'Notebook',
  lead: 'What this building has taught you about the questions interviews ask besides finance.',
  empty: 'Nothing in it yet. Pages turn up when you help people around the building.',
  mathTitle: 'Mental math',
  mathLead: 'Mo\'s tricks, one for each kind of question in his drill.',
};

/** The three answers of a quest as the player reads them. variant: from questVariant (quest 6 only). */
export function choiceLabels(questId, variant) {
  const { choices } = QUEST_TEXT[questId];
  return typeof choices === 'function' ? choices(variant) : choices;
}

/** The lines of a quest step's scene. choice: the answer given earlier in the quest, or null. */
export function sceneLines(questId, step, choice) {
  const scene = QUEST_TEXT[questId].scenes[step];
  return typeof scene === 'function' ? scene(choice) : scene;
}

/** The side objective's words for a quest step: "Side quest: take the bag to Walt in the basement." */
export function sideText(questId, step, choice) {
  const text = QUEST_TEXT[questId].side[step];
  return `Side quest: ${typeof text === 'function' ? text(choice) : text}`;
}
