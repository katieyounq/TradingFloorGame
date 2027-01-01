/**
 * App entry point and screen router.
 * Screens can register cleanup (timers, key listeners) with nav.onLeave(fn); it runs before the next screen is built.
 * If building a screen throws, or an uncaught error escapes a click handler or timer while playing, the router shows
 * the friendly error screen (Retry / Back) instead of a blank or frozen page.
 * The sound toggle sits above every screen; sound starts off and is never saved.
 */
import { SCREENS, recoveryFor } from './screens.js';
import { errorScreen } from './errorScreen.js';
import { el } from './dom.js';
import { isSoundOn, setSound, play } from './sound.js';
import { watchTermDuplicates, closeTerm } from './termHelp.js';

const root = document.getElementById('app');
watchTermDuplicates(root);
let leaveHandlers = [];
let current = { name: 'start', params: {} };

/** The mute/unmute button: accessible name "Sound", on/off state in aria-pressed (and shown as text). */
function soundToggle() {
  const state = el('span', { className: 'sound-toggle__state', attrs: { 'aria-hidden': 'true' } });
  const node = el('button', {
    className: 'btn btn--ghost sound-toggle',
    attrs: { type: 'button', 'aria-pressed': 'false' },
    onClick: () => {
      setSound(!isSoundOn());
      show();
      play('correct');
    },
  }, [el('span', { text: 'Sound' }), state]);
  function show() {
    node.setAttribute('aria-pressed', String(isSoundOn()));
    state.textContent = isSoundOn() ? 'on' : 'off';
  }
  show();
  return node;
}

const appBar = el('div', { className: 'app-bar' }, [soundToggle()]);

function runLeaveHandlers() {
  const handlers = leaveHandlers;
  leaveHandlers = [];
  handlers.forEach((fn) => fn());
}

function show(screen) {
  closeTerm(); // an explanation never stays open over a new screen
  root.classList.toggle('app--wide', screen.classList.contains('screen--office'));
  root.replaceChildren(appBar, screen);
  const title = root.querySelector('[data-screen-heading]');
  if (title) title.focus();
  window.scrollTo(0, 0);
}

/** Replaces the current screen with the error screen; Retry starts the round again, Back leaves it. */
function showError() {
  runLeaveHandlers();
  const { retry, back } = recoveryFor(current.name, current.params);
  show(errorScreen({
    onRetry: () => nav.go(retry.name, retry.params),
    onBack: () => nav.go(back.name, back.params),
    backLabel: back.label,
  }));
}

const nav = {
  go(name, params = {}) {
    const build = SCREENS[name];
    if (!build) throw new Error(`Unknown screen: ${name}`);
    runLeaveHandlers();
    current = { name, params };
    let screen;
    try {
      screen = build(nav, params);
    } catch (error) {
      console.error(error);
      showError();
      return;
    }
    show(screen);
  },
  onLeave(fn) {
    leaveHandlers.push(fn);
  },
};

/** True for an error thrown by this site's own scripts (not, e.g., a script a browser extension injected). */
const ownScript = (url) => typeof url === 'string' && url.startsWith(`${window.location.origin}/`);

// Errors thrown later, inside a click handler or timer of the current screen (the browser still logs them). Only the
// game's own errors end a round: an error event needs an Error from a same-origin script, and a rejection an Error
// whose stack points into this site.
window.addEventListener('error', (event) => {
  if (event.error && ownScript(event.filename)) showError();
});
window.addEventListener('unhandledrejection', (event) => {
  const { reason } = event;
  if (reason instanceof Error && typeof reason.stack === 'string' && reason.stack.includes(window.location.origin)) {
    showError();
  }
});

nav.go('start');
