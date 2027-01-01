/**
 * The mental math drill (docs/spec/lobby-drills-and-quests.md, section A): the round and its results.
 * Mo's introduction and the choice of tier happen in the office; these screens start at the first question.
 * The questions, the checking, the score and the pay all come from the game module through the contract: this
 * file only shows questions, measures the time left and passes on what the player typed or chose.
 *
 * A hidden page (another tab, a locked phone) must not buy thinking time:
 * - Tiers 1–2: the question on screen ends as unanswered (which counts as wrong) the moment the page is hidden,
 *   and the round waits on a "Paused" panel until the player presses Continue; only then does the next question
 *   and its clock start. A page hidden between two questions waits on the same panel and costs nothing.
 * - Tier 3: the round ends at that moment. The question on screen does not count, and the results say why the
 *   round ended.
 */
import {
  DRILL, createDrillRound, checkDrillAnswer, drillResult, drillTierOpen, payForDrill, loadPlayer, savePlayer,
} from '../../contracts.js';
import { el, button, heading } from '../dom.js';
import { formatScore, MINUS } from '../format.js';
import { getStorage } from '../storage.js';
import { play } from '../sound.js';
import { statItem } from '../stats.js';
import { newSeed, toOffice, liveRegion, saveNote } from '../../levels/shared.js';
import { createKeypad } from './keypad.js';
import { createDrillClock } from './clock.js';
import {
  TRICKS, FAMILY_NAMES, TIER_NAMES, COACH, coachVerdict, verdictText, rewardText, formatNet,
} from './drillText.js';

const FEEDBACK_MS = 1100; // tiers 1–2: how long the right answer stays up before the next question
const FLASH_MS = 600;     // tier 3: how long the tick or cross stays up (the next question is already there)
const LONG_PROMPT = 36;  // prompts with more characters than this are set in the smaller size
const CHOICE_KEYS = ['1', '2', '3', '4'];

/** What each finished round came to, so a round is paid for once however often its results are built. */
const settled = new WeakMap();

function eyebrowText(tier, suffix = '') {
  return ['Mental math', TIER_NAMES[tier], suffix].filter(Boolean).join(' · ');
}

function coachQuote(line) {
  return el('figure', { className: 'drill-quote' }, [
    el('blockquote', {}, [el('p', { text: line })]),
    el('figcaption', { text: 'Mo · Floor trainer' }),
  ]);
}

/** Shown in place of a round when the tier is not open to the player yet. */
function lockedScreen(nav, tier) {
  return el('section', { className: 'screen drill' }, [
    el('header', { className: 'screen__header' }, [
      el('p', { className: 'eyebrow', text: eyebrowText(tier) }),
      heading(1, 'Not open yet'),
    ]),
    coachQuote(COACH.locked),
    el('div', { className: 'actions' }, [button('Back to the office', () => toOffice(nav))]),
  ]);
}

/** The four answer buttons of a choice question. show(question) relabels them; mark() shows right and wrong. */
function createChoices(onPick) {
  const buttons = CHOICE_KEYS.map((key, index) => {
    const label = el('span', { className: 'choice__label' });
    const node = el('button', { className: 'choice drill-choice', attrs: { type: 'button' } }, [
      label, el('span', { className: 'choice__hint', text: `Key ${key}`, attrs: { 'aria-hidden': 'true' } }),
    ]);
    return { node, label, index };
  });
  let locked = false;
  buttons.forEach(({ node, index }) => node.addEventListener('click', () => { if (!locked) onPick(index); }));
  return {
    node: el('div', { className: 'choices drill-choices' }, buttons.map((item) => item.node)),
    show(question) {
      buttons.forEach(({ node, label, index }) => {
        label.textContent = question.options[index];
        node.classList.remove('pick--best', 'pick--wrong');
      });
    },
    mark(question, picked) {
      buttons.forEach(({ node, index }) => {
        const right = index === question.answerIndex;
        node.classList.toggle('pick--best', right);
        node.classList.toggle('pick--wrong', index === picked && !right);
      });
    },
    setLocked(value) {
      locked = value;
      buttons.forEach(({ node }) => node.setAttribute('aria-disabled', String(locked)));
    },
  };
}

/** What the player answered, in words, for the list of missed questions. */
function saidText(question, given) {
  if (given === null) return question.tier === 3 ? 'Skipped' : 'No answer';
  if (question.input === 'choice') return `You said ${question.options[given]}`;
  return given === '' ? 'No answer' : `You said ${given.replace('-', MINUS)}`;
}

function roundScreen(nav, { tier }) {
  if (!drillTierOpen(loadPlayer(getStorage()), tier)) return lockedScreen(nav, tier);

  const settings = DRILL.tiers[tier];
  const roundClock = settings.msPerQuestion === null;
  const questions = createDrillRound(tier, newSeed());
  const entries = []; // one per question that counts: { question, check, said }
  const answers = []; // the same questions as drillResult wants them: { correct, skipped, msLeft }
  let index = -1;
  let phase = 'between'; // 'question' | 'between' (feedback, or waiting on the Paused panel) | 'done'
  let holdTimer = null;
  let roundStarted = false; // tier 3: whether the round clock has been started
  let flashTimer = null;

  const count = el('p', { className: 'drill__count' });
  const prompt = heading(1, 'Get ready');
  prompt.className = 'drill__prompt';
  const feedback = el('p', { className: 'drill__feedback muted', attrs: { 'aria-hidden': 'true' } });
  const live = liveRegion();
  const clock = createDrillClock(roundClock ? settings.msPerRound : settings.msPerQuestion, onTimeUp);
  const keypad = createKeypad({ withSkip: roundClock, onEnter: (typed) => submit(typed), onSkip: () => submit(null) });
  const choices = createChoices((picked) => submit(picked));
  const pausedText = el('p', { className: 'drill-paused__text' });
  const resume = button('Continue', () => {
    paused.hidden = true;
    input.hidden = false;
    nextQuestion({ focus: true });
  }, 'btn btn--primary btn--wide');
  const paused = el('div', { className: 'drill-paused' }, [pausedText, resume]);
  paused.hidden = true;
  const input = el('div', { className: 'drill__input' }, [keypad.node, choices.node]);
  // A click or tap on the pad must not take keyboard focus: Enter then belongs to the answer, not to that key.
  input.addEventListener('mousedown', (event) => event.preventDefault());

  function setLocked(locked) {
    keypad.setLocked(locked);
    choices.setLocked(locked);
    input.classList.toggle('drill__input--locked', locked);
  }

  function showFeedback(text, tone) {
    feedback.textContent = text;
    feedback.className = tone ? `drill__feedback tone-${tone}` : 'drill__feedback muted';
  }

  function finish(endedBy) {
    phase = 'done';
    clock.stop();
    nav.go('drill.results', { tier, round: { entries, answers, endedBy } });
  }

  function showQuestion({ lead = '', focus = false }) {
    const question = questions[index];
    const isChoice = question.input === 'choice';
    const hadFocus = input.contains(document.activeElement);
    count.textContent = roundClock ? `Question ${index + 1}` : `Question ${index + 1} of ${questions.length}`;
    prompt.textContent = question.prompt;
    prompt.classList.toggle('drill__prompt--long', question.prompt.length > LONG_PROMPT);
    keypad.clear();
    keypad.node.hidden = isChoice;
    choices.node.hidden = !isChoice;
    if (isChoice) choices.show(question);
    setLocked(false);
    // The prompt is read out once: by focus on the heading (the first question, through the router; after
    // Continue; or when the control that held focus has gone), otherwise by the live region.
    if (focus || (hadFocus && !input.contains(document.activeElement))) prompt.focus();
    else if (index > 0) live.textContent = `${lead}${count.textContent}. ${question.prompt}`;
    phase = 'question';
  }

  /** Waits for Continue; used when the page was hidden, so that no question runs unseen. */
  function pause(text) {
    phase = 'between';
    clock.stop();
    setLocked(true);
    input.hidden = true;
    pausedText.textContent = text;
    resume.textContent = index + 1 < questions.length ? 'Continue' : 'See results';
    paused.hidden = false;
    live.textContent = text;
    resume.focus();
  }

  function nextQuestion(how = {}) {
    if (index + 1 >= questions.length) {
      finish('complete');
      return;
    }
    if (document.visibilityState === 'hidden') {
      pause('Paused while the page was hidden.');
      return;
    }
    index += 1;
    if (!roundClock) {
      showFeedback('', null);
      clock.start();
    } else if (!roundStarted) {
      // Tier 3: the round clock starts with the first question shown, including after a Continue when the
      // round screen was built on a hidden page.
      roundStarted = true;
      clock.start();
    }
    showQuestion(how);
  }

  /**
   * Records the answer to the question on screen (null: none was given) and shows the feedback for it.
   * unanswered: the word for a null answer. Returns the feedback as a sentence for the live region.
   */
  function record(given, msLeft, unanswered) {
    const question = questions[index];
    const check = checkDrillAnswer(question, given);
    entries.push({ question, check, said: saidText(question, given) });
    answers.push({ ...check, msLeft });
    phase = 'between';
    play(check.correct ? 'correct' : 'wrong');
    const tone = check.correct ? 'gain' : 'loss';
    let word = check.correct ? 'Correct' : 'Wrong';
    if (given === null || check.skipped) word = unanswered;
    if (roundClock) {
      // Only a tick or a cross (or "Skipped"), never the answer: the next question is already on screen.
      if (check.skipped) showFeedback(word, null);
      else showFeedback(check.correct ? '✓' : '✗', tone);
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => showFeedback('', null), FLASH_MS);
      return `${word}. `;
    }
    clock.stop();
    setLocked(true);
    if (question.input === 'choice') choices.mark(question, given);
    const sentence = `${word}. The answer is ${question.answerText}.`;
    showFeedback(`${check.correct ? '✓' : '✗'} ${sentence}`, tone);
    return sentence;
  }

  function submit(given) {
    if (phase !== 'question') return;
    const msLeft = clock.msLeft();
    if (msLeft <= 0) {
      onTimeUp(); // the answer landed after the clock ran out, before the clock's own tick noticed
      return;
    }
    const sentence = record(given, msLeft, 'Skipped');
    if (roundClock) nextQuestion({ lead: sentence });
    else {
      live.textContent = sentence;
      holdTimer = setTimeout(nextQuestion, FEEDBACK_MS);
    }
  }

  function onTimeUp() {
    if (phase !== 'question') return;
    clock.stop();
    if (roundClock) {
      finish('clock');
      return;
    }
    live.textContent = record(null, 0, 'Time\'s up');
    holdTimer = setTimeout(nextQuestion, FEEDBACK_MS);
  }

  function onVisibility() {
    if (document.visibilityState !== 'hidden' || phase === 'done') return;
    if (roundClock) finish('hidden');
    else if (phase === 'question') {
      record(null, 0, 'No answer');
      pause('Paused: that question was marked unanswered.');
    }
  }

  /** True when `node` is a button the player reached with the keyboard (it shows the focus ring). */
  function keyboardFocused(node) {
    if (!(node instanceof HTMLButtonElement)) return false;
    try {
      return node.matches(':focus-visible');
    } catch {
      return true; // a browser without :focus-visible: treat every focused button as reached by keyboard
    }
  }

  function onKey(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const { key } = event;
    const onChoice = phase === 'question' && questions[index].input === 'choice';
    // A held key never answers twice: not Enter (which would also re-press a focused button), not a choice key.
    if (event.repeat && (key === 'Enter' || CHOICE_KEYS.includes(key))) {
      event.preventDefault();
      return;
    }
    if (phase !== 'question') return;
    // Enter on a button that has keyboard focus presses that button (the browser's own behaviour).
    if (key === 'Enter' && keyboardFocused(document.activeElement)) return;
    if (onChoice && CHOICE_KEYS.includes(key)) submit(CHOICE_KEYS.indexOf(key));
    else if (onChoice || !keypad.press(key === MINUS ? '-' : key)) return;
    event.preventDefault();
  }

  document.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVisibility);
  nav.onLeave(() => {
    phase = 'done';
    clock.stop();
    clearTimeout(holdTimer);
    clearTimeout(flashTimer);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVisibility);
  });

  const screen = el('section', { className: roundClock ? 'screen drill drill--round-clock' : 'screen drill' }, [
    button('← Give up', () => toOffice(nav), 'btn btn--ghost btn--back'),
    el('header', { className: 'screen__header drill__header' }, [
      el('div', { className: 'drill__meta' }, [el('p', { className: 'eyebrow', text: eyebrowText(tier) }), count]),
      prompt,
    ]),
    clock.node,
    feedback,
    input,
    paused,
    live,
  ]);
  nextQuestion();
  return screen;
}

/** Scores and pays for a finished round, once: building the same round's results again returns the same outcome. */
function settle(tier, round) {
  if (settled.has(round)) return settled.get(round);
  const storage = getStorage();
  const result = drillResult(tier, round.answers);
  const { player, pay } = payForDrill(loadPlayer(storage), tier, result);
  const saved = savePlayer(storage, player);
  const outcome = {
    result, saved,
    best: player.drill.best[tier],
    line: coachVerdict({ tier, result, pay }),
    reward: rewardText({ tier, pay, cash: player.cash, best: player.drill.best[tier] }),
  };
  settled.set(round, outcome);
  return outcome;
}

/** The missed questions, grouped by family in the order first missed, each family with its trick. */
function missedList(entries) {
  const missed = entries.filter((entry) => !entry.check.correct);
  if (missed.length === 0) {
    return el('p', { className: 'muted', text: 'Nothing missed: every answer you gave was right.' });
  }
  const families = [...new Set(missed.map((entry) => entry.question.family))];
  const item = (className, children) => el('li', { className }, children);
  return el('ul', { className: 'drill-missed' }, families.map((family) => item('drill-missed__family', [
    el('h3', { className: 'drill-missed__name', text: FAMILY_NAMES[family] }),
    el('ul', { className: 'drill-missed__questions' }, missed
      .filter((entry) => entry.question.family === family)
      .map(({ question, said }) => item('drill-missed__question', [
        el('p', { className: 'drill-missed__prompt', text: question.prompt }),
        el('p', { className: 'drill-missed__answer' }, [
          el('span', { className: 'muted', text: 'Answer ' }),
          el('strong', { text: question.answerText }),
          el('span', { className: 'muted', text: ` · ${said}` }),
        ]),
      ]))),
    el('p', { className: 'drill-missed__trick' }, [
      el('span', { className: 'drill-missed__trick-label', text: 'Trick: ' }), TRICKS[family],
    ]),
  ])));
}

const ENDED_NOTES = {
  clock: 'Time ran out. The question on screen did not count.',
  hidden: 'The round ended because the page was hidden. The question on screen did not count.',
};

function resultsScreen(nav, { tier, round }) {
  const { result, saved, best, line, reward } = settle(tier, round);
  const perQuestion = DRILL.tiers[tier].msPerQuestion !== null;
  if (result.passed) play('passed');
  const note = saveNote(saved);
  const stats = [
    { label: 'Correct', value: String(result.correct), tone: result.correct > 0 ? 'gain' : undefined },
    { label: perQuestion ? 'Wrong or out of time' : 'Wrong', value: String(result.wrong),
      tone: result.wrong > 0 ? 'loss' : undefined },
    perQuestion ? null : { label: 'Skipped', value: String(result.skipped) },
    perQuestion ? null : { label: 'Net (correct − wrong)', value: formatNet(result.net) },
    { label: 'Score', value: formatScore(result.score) },
    { label: `Best score, ${TIER_NAMES[tier].toLowerCase()}`, value: formatScore(best) },
  ];
  return el('section', { className: 'screen drill' }, [
    el('header', { className: 'screen__header' }, [
      el('p', { className: 'eyebrow', text: eyebrowText(tier, 'Results') }),
      heading(1, `${formatScore(result.score)} points`),
      el('p', { className: result.passed ? 'verdict verdict--pass' : 'verdict verdict--fail',
        text: verdictText(tier, result) }),
      ENDED_NOTES[round.endedBy] ? el('p', { className: 'muted', text: ENDED_NOTES[round.endedBy] }) : null,
    ]),
    el('dl', { className: 'stats' }, stats.filter(Boolean).map(statItem)),
    el('div', { className: 'reward' }, [
      el('h2', { className: 'reward__headline', text: reward.headline }),
      el('p', { className: 'muted', text: reward.why }),
    ]),
    coachQuote(line),
    el('div', { className: 'drill-missed-block' }, [el('h2', { text: 'Missed questions' }), missedList(round.entries)]),
    note ? el('p', { className: 'muted', text: note }) : null,
    el('div', { className: 'actions' }, [
      button('Retry', () => nav.go('drill', { tier }), 'btn btn--ghost'),
      button('Back to the office', () => toOffice(nav)),
    ]),
  ]);
}

/**
 * The drill's screens for the registry. 'drill' takes { tier } (1, 2 or 3) and starts a fresh round at once, or
 * shows Mo's "not open yet" line if the tier is closed. 'drill.results' takes { tier, round } from the round
 * screen: round is { entries, answers, endedBy: 'complete'|'clock'|'hidden' }.
 */
export const DRILL_SCREENS = {
  drill: roundScreen,
  'drill.results': resultsScreen,
};
