/**
 * Optional sound: a few short tones generated with the Web Audio API (no audio files). Off by default and never
 * saved: every page load starts muted. The AudioContext is created only when the player turns sound on (a click,
 * so a user gesture), and play() does nothing while sound is off.
 * Failure-safe: sound is optional, so nothing here ever throws or rejects. If audio can't start or a tone fails, the
 * game simply stays (or goes) muted.
 */

const VOLUME = 0.07;
/** Each cue is a list of notes: [frequency Hz, start s, length s, waveform]. */
const CUES = {
  correct: [[660, 0, 0.09, 'sine'], [880, 0.08, 0.14, 'sine']],
  wrong: [[220, 0, 0.12, 'triangle'], [175, 0.1, 0.2, 'triangle']],
  alert: [[330, 0, 0.12, 'square'], [330, 0.18, 0.12, 'square']],
  passed: [[523, 0, 0.1, 'sine'], [659, 0.1, 0.1, 'sine'], [784, 0.2, 0.22, 'sine']],
};

let enabled = false;
let context = null;

/** True while sound is on. */
export function isSoundOn() {
  return enabled;
}

/** Turns sound on or off; creates the AudioContext the first time it is turned on. Returns the new state. */
export function setSound(on) {
  enabled = false;
  if (!on) return false;
  try {
    if (!context) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return false;
      context = new AudioContextClass();
    }
    if (context.state === 'suspended') context.resume().catch(() => { enabled = false; });
    enabled = true;
  } catch {
    enabled = false;
  }
  return enabled;
}

/** Plays a cue ('correct', 'wrong', 'alert' or 'passed') if sound is on. */
export function play(cue) {
  if (!enabled || !context || !CUES[cue]) return;
  try {
    const now = context.currentTime;
    for (const [frequency, start, length, type] of CUES[cue]) {
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = type;
      osc.frequency.value = frequency;
      // Short attack and exponential release, so notes don't click.
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(VOLUME, now + start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + length);
      osc.connect(gain).connect(context.destination);
      osc.start(now + start);
      osc.stop(now + start + length + 0.02);
    }
  } catch {
    enabled = false; // fall back to muted; the toggle shows "off" the next time it is drawn
  }
}
