import { longestMs } from './player'
import type { LineNews, Speaker } from './player'

/**
 * A voice that is fetched: a speaker (./player.ts) that has ONE line spoken by a speech service through two
 * things that it is handed, a door that asks the app's server for the sound of the line and a sounder that plays
 * the bytes of a sound. One request a line. The line is told as begun the moment it is asked, so that it can be
 * silenced from then on; silence ends the request and the sound at once. Whatever the server answers that is
 * no sound is told as failed, and no word of such an answer goes anywhere. Nothing is kept. The sounder is told
 * how long the player lets the line last: a sound that is longer is not played.
 */

/** What became of a sound that was handed over to be played. */
type SoundNews = Exclude<LineNews, 'began'>

/** Plays the bytes of one sound at a time on the page, or a test's stand-in of that. */
export interface Sounder {
  /** Plays the sound whole and tells how it ended; `refused` where the browser lets the page make no sound, `failed` where the sound is longer than `longest` milliseconds. */
  play(sound: ArrayBuffer, tell: (news: SoundNews) => void, longest: number): void
  /** Silence at once: nothing more is told of the sound that played. */
  silence(): void
}

/** Asks the app's server to have a line spoken; the request ends when the signal says so. */
type Door = (line: string, signal: AbortSignal) => Promise<Response>

/** The most sound of one line, as the app's server passes it on: the most bytes that the page reads of any answer of the speech service of its server. */
export const MOST_SOUND_BYTES = 8 * 1024 * 1024
/** The types of sound that the app's server passes on. */
const SOUND_TYPES = ['audio/mpeg', 'audio/wav']

/** The bytes of a body of `MOST_SOUND_BYTES` at the most; null where it is longer. A body that breaks off rejects. */
async function bytesOf(body: ReadableStream<Uint8Array>): Promise<ArrayBuffer | null> {
  const reader = body.getReader()
  const pieces: Uint8Array[] = []
  let length = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.length
    if (length > MOST_SOUND_BYTES) {
      void reader.cancel()
      return null
    }
    pieces.push(value)
  }
  const sound = new Uint8Array(length)
  let at = 0
  for (const piece of pieces) {
    sound.set(piece, at)
    at += piece.length
  }
  return sound.buffer
}

/** The bytes of an answer of the server, `MOST_SOUND_BYTES` at the most; null where it has no body, says a greater length, or is longer: its body is ended then. */
export async function boundedBody(answer: Response): Promise<ArrayBuffer | null> {
  if (answer.body === null || Number(answer.headers.get('content-length')) > MOST_SOUND_BYTES) {
    void answer.body?.cancel()
    return null
  }
  return bytesOf(answer.body)
}

/** The sound of an answer of the server; null where the answer is no sound, or more of it than the bound. */
async function soundOf(answer: Response): Promise<ArrayBuffer | null> {
  const type = answer.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (answer.status !== 200 || type === undefined || !SOUND_TYPES.includes(type)) {
    void answer.body?.cancel()
    return null
  }
  const sound = await boundedBody(answer)
  return sound === null || sound.byteLength === 0 ? null : sound
}

export function fetchedVoice({ ask, sounder }: { ask: Door; sounder: Sounder }): Speaker {
  /** The request of the line that is on its way or played; null while none is. */
  let request: AbortController | null = null

  const silence = (): void => {
    request?.abort()
    request = null
    sounder.silence()
  }

  return {
    // Asked of the voice of the computer alone: this one is made once the server has named a voice.
    hasVoice: () => true,
    speak(line, tell) {
      silence()
      const mine = new AbortController()
      request = mine
      /** Tells the end of this line, once, and only while it is the line of this voice. */
      const over = (news: SoundNews): void => {
        if (request !== mine) return
        request = null
        tell(news)
      }
      tell('began')
      ask(line, mine.signal)
        .then(soundOf)
        .then((sound) => {
          if (request !== mine) return
          if (sound === null) return over('failed')
          sounder.play(sound, over, longestMs(line))
        })
        .catch(() => over('failed'))
      return true
    },
    silence,
  }
}
