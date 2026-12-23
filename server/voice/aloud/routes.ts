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
/** How long a line may hold its place: the longest line is spoken in a little over a minute, and a page may take the sound as it plays it. */
export const LINE_MS = 300_000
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
  /** How every wait of these routes is bounded: by the clock, unless a test hands in its own. */
  after?: After
  send: (res: ServerResponse, status: number, body: unknown) => void
  /** Answers 429 with how long to wait. */
  wait: (res: ServerResponse, error: string) => void
  pageOf: (req: IncomingMessage) => string
}

const isObject = (answer: unknown): answer is Record<string, unknown> => typeof answer === 'object' && answer !== null && !Array.isArray(answer)
const isReady = (answer: unknown): answer is true => answer === true
/** Any object is a page: `shown` keeps of it what a page has. */
const isPage = (answer: unknown): answer is VoicePage => isObject(answer)
const isSound = (answer: unknown): answer is Sound =>
  isObject(answer) && typeof answer.type === 'string' && typeof (answer.pieces as Partial<AsyncIterable<unknown>> | null | undefined)?.[Symbol.asyncIterator] === 'function'

/**
 * What a service answered where that is what it was asked for, or the word of a fault. Anything else, and
 * whatever it threw, is the fault `failed`: what a service said or threw stays here.
 */
const safely = <T>(ask: () => unknown, asked: (answer: unknown) => answer is T): Promise<T | Fault> =>
  Promise.resolve()
    .then(ask)
    .then((answer) => (isFault(answer) || asked(answer) ? answer : 'failed'))
    .catch((): Fault => 'failed')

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
function shown(page: VoicePage): { voices: Voice[]; next?: string } {
  const voices = (Array.isArray(page.voices) ? page.voices : []).map(known).filter((voice) => voice !== null)
  const { next } = page
  return { voices: voices.slice(0, MOST_VOICES), ...(typeof next === 'string' && next !== '' && next.length <= MOST_AFTER ? { next } : {}) }
}

export function aloudRoutes({ providers, after = byTheClock, send, wait, pageOf }: AloudOptions) {
  /** The pages that have a line with a service now. */
  const reading = new Set<string>()

  const refuse = (res: ServerResponse, { status, error }: Refusal): void => send(res, status, { error })
  const fault = (res: ServerResponse, word: Fault): void => (word === 'busy' ? wait(res, FAULTS.busy.error) : refuse(res, FAULTS[word]))

  /** A signal that fires when the page ends its request. */
  const goneWith = (res: ServerResponse): AbortController => {
    const gone = new AbortController()
    res.once('close', () => gone.abort())
    return gone
  }

  /**
   * One asking of a service: what `safely` makes of its answer, or `no-answer` where none came within the bound.
   * The signal that the service is handed fires then, and when the page ends.
   */
  const within = <T>(gone: AbortSignal, ask: (signal: AbortSignal) => unknown, asked: (answer: unknown) => answer is T): Promise<T | Fault> =>
    new Promise((done) => {
      const late = new AbortController()
      const callOff = after(ANSWER_MS, () => {
        late.abort()
        done('no-answer')
      })
      void safely(() => ask(AbortSignal.any([gone, late.signal])), asked)
        .then(done)
        .finally(callOff)
    })

  async function about(provider: SpeechProvider, gone: AbortSignal) {
    const { id, name, keeps } = provider
    const ready = await within(gone, (signal) => provider.ready(signal), isReady)
    return ready === true ? { id, name, keeps, ready } : { id, name, keeps, ready: false, missing: FAULTS[ready].error }
  }

  /** The next piece of a sound, or why there is none: it ended, it broke off, or none came within the bound. */
  const nextOf = (next: () => Promise<IteratorResult<unknown>>): Promise<Uint8Array | 'end' | 'broken' | 'late'> =>
    new Promise((done) => {
      const callOff = after(ANSWER_MS, () => done('late'))
      void Promise.resolve()
        .then(next)
        .then((piece) => done(piece.done ? 'end' : piece.value instanceof Uint8Array ? piece.value : 'broken'))
        .catch(() => done('broken'))
        .finally(callOff)
    })

  /** Passes a sound on to the page as it comes: 200 only when its first piece is here. */
  async function pass(res: ServerResponse, sound: Sound | Fault, gone: AbortSignal): Promise<void> {
    if (gone.aborted) return
    if (isFault(sound)) return fault(res, sound)
    const type = sound.type.split(';')[0].trim().toLowerCase()
    if (!SOUND_TYPES.includes(type)) return fault(res, 'failed')
    // The walk through the pieces begins where the first is asked for: a sound that cannot be walked broke off.
    let walk: AsyncIterator<unknown> | undefined
    const next = () => (walk ??= sound.pieces[Symbol.asyncIterator]()).next()
    let sent = 0
    while (sent < MOST_SOUND_BYTES) {
      const piece = await nextOf(next)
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
      const gone = goneWith(res).signal
      if (id === null) return send(res, 200, { providers: await Promise.all(providers.map((provider) => about(provider, gone))) })
      const provider = providers.find((one) => one.id === id)
      if (provider === undefined) return refuse(res, NO_SUCH_SERVICE)
      const word = query.get('after') ?? undefined
      if (word !== undefined && word.length > MOST_AFTER) return refuse(res, { status: 400, error: `The word after is at most ${MOST_AFTER} characters.` })
      const ready = await within(gone, (signal) => provider.ready(signal), isReady)
      if (ready !== true) return fault(res, ready)
      const page = await within(gone, (signal) => provider.voices(word, signal), isPage)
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
      const gone = goneWith(res)
      // A line that is not over within its bound is ended as one whose next piece came late.
      const callOff = after(LINE_MS, () => res.destroy())
      try {
        await pass(res, await safely(() => provider.speak(line.text, line.voice, gone.signal), isSound), gone.signal)
      } finally {
        callOff()
        gone.abort()
        reading.delete(page)
      }
    },
  }
}
