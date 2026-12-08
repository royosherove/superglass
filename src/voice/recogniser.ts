/**
 * The one interface of a recogniser, whichever turns speech into text: the browser's own, Whisper
 * or another. The page touches a browser's sound only through it, so that the store that judges
 * what was heard runs on a scripted stand-in (./testing/scriptedRecogniser.ts) and knows nothing of a microphone.
 */

/** Why nothing can be heard: a closed list, each with one sentence (src/ui/voice/words.ts). */
export type HearingFault = 'not-available-here' | 'no-secure-address' | 'no-leave' | 'no-microphone' | 'nothing-answers' | 'failed'

/** Where the sound of this way goes: what the sentence before the browser's question says. */
type SoundGoes = 'stays-here' | 'app-server' | 'browser-maker' | 'provider'

/** Why a stretch that began was never written down. */
export type Dropped = 'too-short' | 'too-many' | 'refused'

/** No pause comes: a stretch was cut at its greatest length; `too-loud` from the second cut in a row. */
export type NoPause = 'cut' | 'too-loud'

/**
 * What became of a stretch (the sound from where the level says speech began to the pause after it), told as it
 * happens. Every `began` is followed by exactly one `onSettled` or one `Dropped`: whoever holds a message back
 * while a person speaks counts on it. A `NoPause` and `paused` (the quiet came that a cut stretch waited for) say
 * only what the sign shows.
 */
export type StretchNews = 'began' | 'writing' | NoPause | 'paused' | Dropped

export interface RecogniserEvents {
  /** The words so far of what is being said now: they may still change. Never called by a way whose `wordsAsSpoken` is false. */
  onSoFar(words: string): void
  /** The words of one stretch, which will not change any more; empty when nothing was made out. */
  onSettled(words: string): void
  /** How loud the microphone is now, 0 to 1. */
  onLevel(level: number): void
  onStretch(news: StretchNews): void
  onFault(fault: HearingFault): void
  /** Listening has ended and every track is closed: by `cancel`, or after a fault. */
  onEnd(): void
}

export interface Recogniser {
  readonly about: { id: string; soundGoes: SoundGoes; wordsAsSpoken: boolean }
  /** Whether this way can hear in this page now. Opens no track and asks no leave of the browser. */
  available(): Promise<true | HearingFault>
  start(events: RecogniserEvents): void
  /** Closes every track at once and ends listening when what was said so far is written down: nothing is dropped. */
  stop(): void
  /** Ends listening, closes every track and drops what was heard and not settled. */
  cancel(): void
}
