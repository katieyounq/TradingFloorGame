/**
 * Safe access to the browser's localStorage. Reading `window.localStorage` can itself throw (privacy settings,
 * sandboxed frames), so callers get null instead and the game runs without saving.
 */

/** Returns window.localStorage, or null if it is missing or cannot be accessed. Never throws. */
export function getStorage() {
  try {
    return window.localStorage || null;
  } catch {
    return null;
  }
}
