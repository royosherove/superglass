/**
 * Every number of how a person's talking is cut into stretches and of how long a heard message is held, in
 * one place, and the rule that finds a stretch's ends in the microphone's level. Milliseconds unless named.
 */

/** Quiet for this long ends a stretch. */
export const PAUSE_MS = 900
/** A heard message is held this long before it goes: the breath in which "scratch that" or more words come. */
export const HOLD_MS = 1500
/** A stretch shorter than this is never handed to a recogniser: Whisper may write words nobody said for a click or a cough. */
export const LEAST_STRETCH_MS = 300
/** The level (the root of the mean square of a frame, 0 to 1) from which a frame counts as speech. */
export const LEAST_LEVEL = 0.02
/** With no pause a stretch is cut and handed over at this length: Whisper works in windows of 30 seconds. */
export const CUT_MS = 25_000
/** This many cuts in a row with no pause between them: the room is too loud to hear a pause. */
const CUTS_UNTIL_TOO_LOUD = 2
/** Stretches that may wait in the page's memory while one is written down; one more is dropped. */
export const WAITING_AT_MOST = 3
/** What a stretch is handed over as: samples a second, one channel, 16 bits. */
export const SAMPLE_RATE = 16_000
/** The sound kept from before the level rose, so that a word's first sound is in its stretch. */
export const LEAD_IN_MS = 250
/** "Try it" takes one sentence: a person who talks on is cut here and what was said so far is written down. */
export const TRIAL_AT_MOST_MS = 10_000

export type Edge = 'began' | 'ended' | 'too-short' | 'cut' | 'too-loud'

/**
 * Finds the ends of stretches in the level, frame by frame: `hear(level, now)` answers what happened at this
 * frame, or null. `cut` means the stretch goes on in the same sample; `too-loud` is the cut that makes
 * `CUTS_UNTIL_TOO_LOUD` in a row.
 */
export function stretchEdges(): { hear(level: number, now: number): Edge | null; speaking(): boolean } {
  let began: number | null = null
  let loudAt = 0
  let cuts = 0
  return {
    speaking: () => began !== null,
    hear(level, now) {
      const loud = level >= LEAST_LEVEL
      if (began === null) {
        if (!loud) return null
        began = loudAt = now
        return 'began'
      }
      if (loud) loudAt = now
      else if (now - loudAt >= PAUSE_MS) {
        const length = loudAt - began
        began = null
        const wasCut = cuts > 0
        cuts = 0
        // What is left after a cut belongs to words that were handed over: it goes whatever its length.
        return length < LEAST_STRETCH_MS && !wasCut ? 'too-short' : 'ended'
      }
      if (now - began < CUT_MS) return null
      began = now
      cuts += 1
      return cuts >= CUTS_UNTIL_TOO_LOUD ? 'too-loud' : 'cut'
    },
  }
}

/** How loud a frame of samples is: the root of the mean of their squares, 0 for no samples. */
export function levelOf(samples: Float32Array): number {
  if (samples.length === 0) return 0
  let sum = 0
  for (const sample of samples) sum += sample * sample
  return Math.sqrt(sum / samples.length)
}
