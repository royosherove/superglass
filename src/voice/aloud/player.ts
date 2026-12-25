/**
 * Says an answer's line aloud, ONE LINE AT A TIME, through a speaker that it is handed: a new line silences the
 * one before it, so nothing ever waits behind a line that is still said. `stop` is silence at once, and is told
 * as an end, never as a fault. NO VOICE SPEAKS A LINE THAT THE PLAYER NO LONGER KNOWS OF: a voice that has not
 * begun a line within `BEGINS_WITHIN_MS` is silenced and the line told as failed, and a line that neither ends
 * nor fails within `longestMs` of its beginning is silenced and told as ended. A line with a speaker of its own
 * is told as failed at that bound: such a speaker begins a line when it asks for its sound, so a line that is
 * still not over then is one whose sound never came.
 */

/** What becomes of a line: the voice began it; it ended, or was silenced; the browser refused to speak; the voice failed. */
export type LineNews = 'began' | 'ended' | 'refused' | 'failed'

/** What speaks: the browser's own voice (./browsersOwn.ts), or a test's stand-in of it. */
export interface Speaker {
  /** Whether there is a voice made on this machine to speak with. */
  hasVoice(): boolean
  /** Hands the line to the voice and tells what becomes of it. False where there is no voice: nothing was handed over. */
  speak(line: string, tell: (news: LineNews) => void): boolean
  /** Silence at once. */
  silence(): void
}

export interface Player {
  canSpeak(): boolean
  /** Says the line in place of any line before it, through `by` where the line has a speaker of its own. False where there is no voice to say it with. */
  say(line: string, tell: (news: LineNews) => void, by?: Speaker): boolean
  /** Silences the line that is said, if any: it is told as ended. */
  stop(): void
}

interface PlayerDeps {
  speaker: Speaker
  setTimeout(fn: () => void, ms: number): unknown
  clearTimeout(handle: unknown): void
}

/** A voice that has gone still: from when it began the line, ten seconds and a fifth of a second for each letter outlast the slowest voice. */
export const longestMs = (line: string): number => 10_000 + 200 * line.length

/** A voice that will not begin: one made on this machine begins a line it was handed well within five seconds. */
export const BEGINS_WITHIN_MS = 5_000

export function createPlayer({ speaker, setTimeout, clearTimeout }: PlayerDeps): Player {
  let said: { tell(news: LineNews): void; bound: unknown; began: boolean; by: Speaker } | null = null

  const over = (news: LineNews): void => {
    const line = said
    if (line === null) return
    said = null
    clearTimeout(line.bound)
    line.tell(news)
  }

  /** Silences the line that is said, if any, and tells what became of it. */
  const silenced = (news: LineNews): void => {
    const line = said
    if (line === null) return
    // Told first: what the voice tells of a line that was silenced is no longer heard.
    over(news)
    line.by.silence()
  }

  const stop = (): void => silenced('ended')

  return {
    canSpeak: () => speaker.hasVoice(),
    stop,
    say(text, tell, by = speaker) {
      stop()
      /** A bound of this line alone: it silences nothing once another line is said. */
      const within = (ms: number, news: LineNews): unknown =>
        setTimeout(() => {
          if (said === line) silenced(news)
        }, ms)
      const told = (news: LineNews): void => {
        if (said !== line) return
        if (news !== 'began') return over(news)
        if (line.began) return
        line.began = true
        clearTimeout(line.bound)
        line.bound = within(longestMs(text), by === speaker ? 'ended' : 'failed')
        tell(news)
      }
      const line: NonNullable<typeof said> = { tell, bound: null, began: false, by }
      line.bound = within(BEGINS_WITHIN_MS, 'failed')
      said = line
      if (by.speak(text, told)) return true
      said = null
      clearTimeout(line.bound)
      return false
    },
  }
}
