/**
 * App entry point and screen router.
 * Screens can register cleanup (timers, key listeners) with nav.onLeave(fn); it runs before the next screen is built.
 */
import { SCREENS } from './screens.js';

const root = document.getElementById('app');
let leaveHandlers = [];

const nav = {
  go(name, params = {}) {
    const build = SCREENS[name];
    if (!build) throw new Error(`Unknown screen: ${name}`);
    const handlers = leaveHandlers;
    leaveHandlers = [];
    handlers.forEach((fn) => fn());
    root.replaceChildren(build(nav, params));
    const title = root.querySelector('[data-screen-heading]');
    if (title) title.focus();
    window.scrollTo(0, 0);
  },
  onLeave(fn) {
    leaveHandlers.push(fn);
  },
};

nav.go('start');
