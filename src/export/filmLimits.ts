import type { StopWords } from '../factory/words/stops'
import type { VideoFormat } from './video'

/**
 * How long a film may be and how its kinds are named, as data and sentences. Nothing here reads a store, the
 * stage or the window, so the recorder, the export window and the server read the same lines.
 */

/**
 * A story is told at its own pace and never sped up to fit (docs/design/ai-factory-spec.md, 9.9): as MP4 or WebM
 * it may run to ten minutes, which at 30 frames a second is 18,000 frames; as a GIF to one minute, within the
 * frames of every other clip. A story that is longer is recorded as a range of its stops.
 */
export const STORY_LIMITS = { seconds: 600, gifSeconds: 60, frames: 18_000 } as const

/** The longest a story may be as a clip of this format, in seconds: ten minutes, one for a GIF. */
export function storyLimit(format: VideoFormat): number {
  return format === 'gif' ? STORY_LIMITS.gifSeconds : STORY_LIMITS.seconds
}

/** A format as a sentence names it. */
export const FORMAT_NAME: Record<VideoFormat, string> = { mp4: 'MP4', webm: 'WebM', gif: 'GIF' }

/**
 * What to say of a story that does not fit one clip of this format (9.9: a story is never sped up and never cut
 * silently): how long such a clip may be, the stops that do fit when they are known, and what to do. Pure.
 */
export function storyTooLong(format: VideoFormat, fits?: { first: number; last: number }, said: TooLongWords = A_STORY_TOO_LONG): string {
  const limit = storyLimit(format) / 60
  const stop = said.stop ?? A_STORY_TOO_LONG.stop
  const range = !fits ? '' : fits.first === fits.last ? ` ${capital(stop.one)} ${fits.first} fits.` : ` ${capital(stop.many)} ${fits.first} to ${fits.last} fit.`
  const clip = format === 'mp4' ? 'an MP4' : `a ${FORMAT_NAME[format]}`
  return `${said.what} than ${clip} can be (${limit} ${limit === 1 ? 'minute' : 'minutes'}).${range} ${said.toDo}`
}

/** What is too long for a clip and what its person can do about it: a story's words, unless a movie says its own. */
interface TooLongWords {
  what: string
  toDo: string
  /** What the stops that fit are called; absent: steps, as a story's are. */
  stop?: StopWords
}
const A_STORY_TOO_LONG = { what: 'This story takes longer to tell', toDo: 'Choose a range of its steps.', stop: { one: 'step', many: 'steps' } } satisfies TooLongWords

const capital = (word: string): string => `${word.charAt(0).toUpperCase()}${word.slice(1)}`
