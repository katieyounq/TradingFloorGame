/**
 * The saved game as the office screens read it: progress and the player, loaded together from the game's store,
 * and the two facts about them that more than one screen needs to word the same way.
 */
import { PAY, loadProgress, loadPlayer, careerStage } from '../../contracts.js';
import { getStorage } from '../storage.js';

/** @returns {{ storage: object, progress: object, player: object }} */
export function loadGame() {
  const storage = getStorage();
  return { storage, progress: loadProgress(storage), player: loadPlayer(storage) };
}

/** True if any level has been played or unlocked beyond the first (a save from before the building existed). */
export function hasProgress(progress) {
  return progress.unlocked.length > 1 || Object.keys(progress.best).length > 0;
}

/**
 * True between the exam day that earned the offer (the player is hired and paid on the score screen) and the
 * offer scene in the head of trading's office.
 */
export function offerPending(player) {
  return player.hired && !player.flags.includes('offer-seen');
}

/**
 * The career stage and cash to show the player. While the offer is pending they are still the finalist who has
 * not heard the news, without the signing bonus; afterwards, exactly what is saved.
 * @returns {{ stage: 'applicant'|'candidate'|'finalist'|'intern', cash: number }}
 */
export function shownCareer(progress, player) {
  if (offerPending(player)) return { stage: 'finalist', cash: Math.max(0, player.cash - PAY.offer) };
  return { stage: careerStage(progress, player), cash: player.cash };
}
