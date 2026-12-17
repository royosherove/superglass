import { once } from 'node:events'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { ANSWER_MS } from './ask'
import { FAULTS, isFault } from './provider'
import type { Fault, Sound, SpeechProvider, Voice, VoicePage } from './provider'

/**
 * The two routes that a line is read aloud through: `GET /api/voice/voices` and `POST /api/voice/aloud`. They
 * stand behind the line of ../index.ts that lets in the app's own page alone.
 *
 * NOTHING READ ALOUD IS KEPT: a line is in memory until it has been handed to its service, in no file and no
 * log. No answer here carries a word of the line, of an id as it was sent, or of what a service said.
 */

/** The longest line, in characters: a sign that takes two units counts once. */
export const MOST_CHARACTERS = 1000
/** The largest body: the longest line with every unit written as an escape of six bytes, and room for the ids. */
export const MOST_BODY_BYTES = 16 * 1024
/** The lines that are with a service at once, whatever the pages name themselves. */
export const LINES_AT_ONCE = 4
/** The most sound of one line: over a minute of speech that is not packed. */
export const MOST_SOUND_BYTES = 8 * 1024 * 1024
/** The voices of one page that reach the app, and the longest name or language of one. */
export const MOST_VOICES = 200
const MOST_TEXT = 100
/** The longest word that begins the next page of voices. */
const MOST_AFTER = 200
/** The types of sound that are passed on to the page. */
const SOUND_TYPES = ['audio/mpeg', 'audio/wav']
const VOICE_ID = /^[A-Za-z0-9_-]{1,100}$/
const KEYS_OF_A_LINE = ['provider', 'text', 'voice']

interface Refusal {
  status: number
  error: string
}

const NO_SUCH_SERVICE: Refusal = { status: 404, error: 'This server has no such speech service.' }
const TOO_LONG: Refusal = { status: 413, error: `A line to read aloud is at most ${MOST_CHARACTERS.toLocaleString('en-US')} characters.` }
const NOT_A_LINE: Refusal = { status: 400, error: 'A line to read aloud names a provider, a voice and a text, and nothing else.' }

/** Calls `then` once after so many milliseconds; what it answers calls the wait off. */
export type After = (ms: number, then: () => void) => () => void

const byTheClock: After = (ms, then) => {
  const timer = setTimeout(then, ms)
  return () => clearTimeout(timer)
}

interface AloudOptions {
  providers: readonly SpeechProvider[]
  /** How a wait for a piece of sound is bounded: by the clock, unless a test hands in its own. */
  after?: After
  send: (res: ServerResponse, status: number, body: unknown) => void
  /** Answers 429 with how long to wait. */
  wait: (res: ServerResponse, error: string) => void
  pageOf: (req: IncomingMessage) => string
}

/** What a service answered, or the fault where it threw: what it threw stays here. */
const safely = <T>(answer: Promise<T>): Promise<T | Fault> => answer.catch((): Fault => 'failed')

/** The body of a request in memory, counted as it comes, or null where it is over the bound. */
async function bodyWithin(req: IncomingMessage, most: number): Promise<Buffer | null> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > most) {
      // Not reading the rest would leave the page writing into a closed socket instead of reading the answer.
      req.resume()
      return null
    }
    chunks.push(chunk as Buffer)
  }
  return Buffer.concat(chunks)
}

/** The three texts of a line, or null where the body is not an object of exactly those. */
function lineOf(body: Buffer): { provider: string; voice: string; text: string } | null {
  let sent: unknown
  try {
    sent = JSON.parse(body.toString('utf8'))
  } catch {
    return null
  }
  if (typeof sent !== 'object' || sent === null || Array.isArray(sent)) return null
  const keys = Object.keys(sent).sort()
  if (keys.length !== KEYS_OF_A_LINE.length || KEYS_OF_A_LINE.some((key, at) => keys[at] !== key)) return null
  const { provider, voice, text } = sent as Record<string, unknown>
  return typeof provider === 'string' && typeof voice === 'string' && typeof text === 'string' ? { provider, voice, text } : null
}

/** The first hundred characters of a text; a sign of two units is never cut in half. */
const cut = (text: string): string => [...text.slice(0, MOST_TEXT * 2)].slice(0, MOST_TEXT).join('')

/** What the app is told of a voice: its id, name and language alone; null for one that `aloud` could not be asked for. */
function known(voice: unknown): Voice | null {
  if (typeof voice !== 'object' || voice === null) return null
  const { id, name, language } = voice as Record<string, unknown>
  if (typeof id !== 'string' || !VOICE_ID.test(id) || typeof name !== 'string' || typeof language !== 'string') return null
  return { id, name: cut(name), language: cut(language) }
}

/** One page of voices as the app is told it, whatever the service answered. */
function shown(page: VoicePage | null): { voices: Voice[]; next?: string } {
  const voices = (Array.isArray(page?.voices) ? page.voices : []).map(known).filter((voice) => voice !== null)
  const next = page?.next
  return { voices: voices.slice(0, MOST_VOICES), ...(typeof next === 'string' && next !== '' && next.length <= MOST_AFTER ? { next } : {}) }
}

export function aloudRoutes({ providers, after = byTheClock, send, wait, pageOf }: AloudOptions) {
  /** The pages that have a line with a service now. */
  const reading = new Set<string>()

  const refuse = (res: ServerResponse, { status, error }: Refusal): void => send(res, status, { error })
  const fault = (res: ServerResponse, word: Fault): void => (word === 'busy' ? wait(res, FAULTS.busy.error) : refuse(res, FAULTS[word]))

  async function about(provider: SpeechProvider) {
    const { id, name, keeps } = provider
    const ready = await safely(provider.ready())
    return ready === true ? { id, name, keeps, ready } : { id, name, keeps, ready: false, missing: FAULTS[ready].error }
  }

  /** The next piece of a sound, or why there is none: it ended, it broke off, or none came within the bound. */
  const nextOf = (pieces: AsyncIterator<Uint8Array>): Promise<Uint8Array | 'end' | 'broken' | 'late'> =>
    new Promise((done) => {
      const callOff = after(ANSWER_MS, () => done('late'))
      void pieces
        .next()
        .then(
          (piece) => done(piece.done ? 'end' : piece.value),
          () => done('broken'),
        )
        .finally(callOff)
    })

  /** Passes a sound on to the page as it comes: 200 only when its first piece is here. */
  async function pass(res: ServerResponse, sound: Sound | Fault, gone: AbortSignal): Promise<void> {
    if (gone.aborted) return
    if (isFault(sound)) return fault(res, sound)
    const type = sound.type.split(';')[0].trim().toLowerCase()
    if (!SOUND_TYPES.includes(type)) return fault(res, 'failed')
    const pieces = sound.pieces[Symbol.asyncIterator]()
    let sent = 0
    while (sent < MOST_SOUND_BYTES) {
      const piece = await nextOf(pieces)
      if (gone.aborted) return
      if (typeof piece === 'string') {
        if (sent === 0) return fault(res, piece === 'late' ? 'no-answer' : 'failed')
        // A sound that broke off or stopped is not ended as if it were whole.
        if (piece !== 'end') return void res.destroy()
        break
      }
      if (piece.length === 0) continue
      if (sent === 0) res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
      const part = piece.subarray(0, MOST_SOUND_BYTES - sent)
      sent += part.length
      // Held back while the page does not read.
      if (!res.write(part)) await once(res, 'drain', { signal: gone }).catch(() => undefined)
    }
    res.end()
  }

  return {
    async voices(res: ServerResponse, query: URLSearchParams): Promise<void> {
      if ([...query.keys()].some((key) => key !== 'provider' && key !== 'after')) return refuse(res, { status: 400, error: 'Voices are asked for with provider and after, and nothing else.' })
      const id = query.get('provider')
      if (id === null) return send(res, 200, { providers: await Promise.all(providers.map(about)) })
      const provider = providers.find((one) => one.id === id)
      if (provider === undefined) return refuse(res, NO_SUCH_SERVICE)
      const word = query.get('after') ?? undefined
      if (word !== undefined && word.length > MOST_AFTER) return refuse(res, { status: 400, error: `The word after is at most ${MOST_AFTER} characters.` })
      const ready = await safely(provider.ready())
      if (ready !== true) return fault(res, ready)
      const page = await safely(provider.voices(word))
      if (isFault(page)) return fault(res, page)
      send(res, 200, shown(page))
    },

    async aloud(req: IncomingMessage, res: ServerResponse): Promise<void> {
      if (!(req.headers['content-type'] ?? '').startsWith('application/json')) {
        req.resume()
        return refuse(res, { status: 415, error: 'A line to read aloud is sent as JSON (application/json).' })
      }
      const body = await bodyWithin(req, MOST_BODY_BYTES)
      if (body === null) return refuse(res, TOO_LONG)
      const line = lineOf(body)
      if (line === null) return refuse(res, NOT_A_LINE)
      if (!/[\p{L}\p{N}]/u.test(line.text)) return refuse(res, { status: 400, error: 'There is nothing to read aloud in this line.' })
      if ([...line.text].length > MOST_CHARACTERS) return refuse(res, TOO_LONG)
      if (!VOICE_ID.test(line.voice)) return refuse(res, { status: 400, error: 'A voice is named by its id: letters, digits, - and _.' })
      const provider = providers.find((one) => one.id === line.provider)
      if (provider === undefined) return refuse(res, NO_SUCH_SERVICE)
      const page = pageOf(req)
      if (reading.has(page)) return wait(res, 'One line at a time: the last one is still being read.')
      if (reading.size >= LINES_AT_ONCE) return wait(res, 'This server is reading as many lines as it can. Try again in a moment.')
      reading.add(page)
      // The request to the service ends with the page's: the person cut in, or the sound was handed on whole.
      const gone = new AbortController()
      res.once('close', () => gone.abort())
      try {
        await pass(res, await safely(provider.speak(line.text, line.voice, gone.signal)), gone.signal)
      } finally {
        gone.abort()
        reading.delete(page)
      }
    },
  }
}
