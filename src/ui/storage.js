/**
 * The game's store. It is the browser's localStorage when that works. Reading `window.localStorage` can itself
 * throw (privacy settings, sandboxed frames) and a write can fail (storage full), so anything that cannot be
 * written there is kept in memory instead, for as long as the page is open: the game always plays, and only
 * loses what it could not write when the tab closes. isPersistent() says which it is, for the "could not save"
 * note.
 */

/** Written and removed once to find out whether localStorage takes writes; never left behind. */
const PROBE_KEY = 'tradingFloor.probe';

let store = null;
let persistent = true;

/** window.localStorage if it can be read and written, else null. Never throws. */
function browserStorage() {
  try {
    const found = window.localStorage;
    found.setItem(PROBE_KEY, '1');
    found.removeItem(PROBE_KEY);
    return found;
  } catch {
    return null;
  }
}

/** A Storage-like object over `real` (or over nothing) that keeps in memory whatever `real` will not take. */
function createStore(real) {
  const kept = new Map();
  if (!real) persistent = false;
  return {
    getItem(key) {
      if (kept.has(key)) return kept.get(key);
      try {
        return real ? real.getItem(key) : null;
      } catch {
        return null;
      }
    },
    setItem(key, value) {
      try {
        if (!real) throw new Error('no browser storage');
        real.setItem(key, value);
        kept.delete(key);
      } catch {
        kept.set(key, String(value));
        persistent = false;
      }
    },
    removeItem(key) {
      kept.delete(key);
      try {
        if (real) real.removeItem(key);
      } catch {
        persistent = false;
      }
    },
  };
}

/** Returns the game's store: the same Storage-like object (getItem, setItem, removeItem) every time. Never throws. */
export function getStorage() {
  if (!store) store = createStore(browserStorage());
  return store;
}

/** False once something could not be written to the browser's storage: it will be gone when the page closes. */
export function isPersistent() {
  getStorage();
  return persistent;
}

/** The note shown when the game is running without the browser's storage. */
export const NOT_SAVED_NOTE = 'Progress could not be saved in this browser. You can play on, but it will be gone '
  + 'when this page closes.';
