/**
 * App entry point and screen router.
 */
import { SCREENS } from './screens.js';

const root = document.getElementById('app');

const nav = {
  go(name, params = {}) {
    const build = SCREENS[name];
    if (!build) throw new Error(`Unknown screen: ${name}`);
    root.replaceChildren(build(nav, params));
    const title = root.querySelector('[data-screen-heading]');
    if (title) title.focus();
    window.scrollTo(0, 0);
  },
};

nav.go('start');
