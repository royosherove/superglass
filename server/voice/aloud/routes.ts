import { once } from 'node:events'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { withoutSecrets } from '../../../src/voice/aloud/withoutSecrets'
import { pageRate } from '../hear/rate'
import { ANSWER_MS } from './ask'
import { FAULTS, isFault } from './provider'
import type { Fault, SpeechProvider, Voice } from './provider'

/**
 * The two routes that a line is read aloud through: `GET /api/voice/voices` and `POST /api/voice/aloud`. They
 * stand behind the lines of ../index.ts that let in the app's own page alone, on a server that answers this
 * computer alone.
 *
 * NOTHING READ ALOUD IS KEPT: a line is in memory until it has been handed to its service, in no file and no
 * log. No answer here carries a word of the line, of an id as it was sent, or of what a service said.
 *
 * A service is handed a line without the lines that look like a secret, with one sentence in their place
 * (../../../src/voice/aloud/withoutSecrets.ts): a help, and no promise. No answer says which line that was.
 */

/** The longest line, in characters: a sign that takes two units counts once. */
export const MOST_CHARACTERS = 1000
/** The largest body: the longest line with every unit written as an escape of six bytes, and room for the ids. */
export const MOST_BODY_BYTES = 16 * 1024
/** The lines that are with a service at once, whatever the pages name themselves. */
export const LINES_AT_ONCE = 4
/** The lines that a server hands to a service in a minute, whatever the pages name themselves. */
export const LINES_A_MINUTE = 30
/** The lists that a server asks of its services in a minute: the list of the services and a page of the voices of one count alike. */
export const LISTS_A_MINUTE = 6
/** The one name that both counts of a minute are kept under: they count a server, not a page. */
const EVERY_PAGE = 'every page'
/** The most sound of one line: over a minute of speech that is not packed. */
export const MOST_SOUND_BYTES = 8 * 1024 * 1024
/** How long a line may hold its place: the longest line is spoken in a little over a minute, and a page may take the sound as it plays it. */
export const LINE_MS = 300_000
/** The voices of one page that reach the app, and the longest name or language of one. */
export const MOST_VOICES = 200
const MOST_TEXT = 100
/** The longest word that begins the next page of voices. */
export const MOST_AFTER = 200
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
const MOST_LINES = `This server reads at most ${LINES_A_MINUTE} lines aloud in a minute.`
const MOST_LISTS = `This server lists voices at most ${LISTS_A_MINUTE} times in a minute.`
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
  /** The clock that the two counts of a minute read. */
  now: () => number
  send: (res: ServerResponse, status: number, body: unknown) => void
  /** Answers 429 with how long to wait, in milliseconds: a second, unless it is told the true wait. */
  wait: (res: ServerResponse, error: string, ms?: number) => void
  pageOf: (req: IncomingMessage) => string
}

const isObject = (answer: unknown): answer is Record<string, unknown> => typeof answer === 'object' && answer !== null && !Array.isArray(answer)

/** What a service answered where it says that it is ready, or the word of a fault; anything else is the fault `failed`. */
const saidReady = (answer: unknown): true | Fault => (isFault(answer) || answer === true ? answer : 'failed')

/** What the road keeps of a sound: its type as the page is told it, and the way into its pieces. */
interface Heard {
  type: string
  begin: () => AsyncIterator<unknown>
}

/**
 * A sound as a service answered it, kept as values of the road: its type and its pieces are each read here,
 * once, and what the service handed is not asked for them again.
 */
function saidSound(answer: unknown): Heard | Fault {
  if (isFault(answer)) return answer
  if (!isObject(answer)) return 'failed'
  const { type, pieces } = answer
  const begin = (pieces as Partial<AsyncIterable<unknown>> | null | undefined)?.[Symbol.asyncIterator]
  if (typeof type !== 'string' || typeof begin !== 'function') return 'failed'
  return { type: type.split(';')[0].trim().toLowerCase(), begin: () => begin.call(pieces) }
}

/** What `read` makes of the answer of a service. Whatever the service or the reading threw is the fault `failed`: what a service said or threw stays here. */
const safely = <T>(ask: () => unknown, read: (answer: unknown) => T | Fault): Promise<T | Fault> =>
  Promise.resolve()
    .then(ask)
    .then(read)
    .catch((): Fault => 'failed')

/** What every array of bytes has, as Uint8Array itself says it. */
const BYTES_ITSELF: object = Object.getPrototypeOf(Uint8Array.prototype)
const itselfSays = (piece: Uint8Array, what: 'buffer' | 'byteOffset' | 'byteLength'): unknown => Reflect.get(BYTES_ITSELF, what, piece)

/**
 * The bytes that a piece holds, in an array of the road's own. A piece is the object of a service: it is asked
 * through what Uint8Array itself says, never through a property that the object lays over that. It throws for
 * what only looks like bytes.
 */
const bytesOf = (piece: Uint8Array): Uint8Array => new Uint8Array(itselfSays(piece, 'buffer') as ArrayBufferLike, itselfSays(piece, 'byteOffset') as number, itselfSays(piece, 'byteLength') as number)

/**
 * The walk through the pieces of a sound, begun where its first piece is asked for: a sound that cannot be
 * walked broke off. `leave` tells a walk that was begun and did not say that it ended to keep nothing more:
 * once, and nobody waits for what the walk answers, throws or leaves undone then.
 */
function walkOf(begin: () => AsyncIterator<unknown>) {
  let walk: AsyncIterator<unknown> | undefined
  let over = false
  return {
    async next(): Promise<Uint8Array | 'end' | 'broken'> {
      walk ??= begin()
      const { done, value } = await walk.next()
      if (done) over = true
      return done ? 'end' : value instanceof Uint8Array ? value : 'broken'
    },
    leave(): void {
      if (walk === undefined || over) return
      over = true
      const left = walk
      void Promise.resolve()
        .then(() => left.return?.())
        .catch(() => undefined)
    },
  }
}

/** One turn of the loop of the server: what waits there, another request or a wait that is over, has its turn before the road goes on. */
const aTurn = (): Promise<void> => new Promise((turned) => setImmediate(turned))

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

/** The places of a list that are looked at for the voices of one page: the list of a service has some hundreds. */
export const MOST_PLACES = 10_000

/** What the app is told of a voice: its id, name and language alone; null for one that `aloud` could not be asked for. */
function known(voice: unknown): Voice | null {
  if (typeof voice !== 'object' || voice === null) return null
  const { id, name, language } = voice as Record<string, unknown>
  if (typeof id !== 'string' || !VOICE_ID.test(id) || typeof name !== 'string' || typeof language !== 'string') return null
  return { id, name: cut(name), language: cut(language) }
}

/**
 * One page of voices as the app is told it, kept as values of the road: any object is a page, and its voices,
 * its next and each field of a voice are each read here, once. What the service handed is not asked again.
 */
function saidPage(answer: unknown): { voices: Voice[]; next?: string } | Fault {
  if (isFault(answer)) return answer
  if (!isObject(answer)) return 'failed'
  const { voices: listed, next } = answer
  const list: unknown[] = Array.isArray(listed) ? listed : []
  const places = Math.min(Number(list.length), MOST_PLACES)
  const voices: Voice[] = []
  // The walk of a list ends at the last voice that a page is told of or at the last place looked at: nothing past it is read.
  for (let at = 0; at < places && voices.length < MOST_VOICES; at++) {
    const voice = known(list[at])
    if (voice !== null) voices.push(voice)
  }
  return { voices, ...(typeof next === 'string' && next !== '' && next.length <= MOST_AFTER ? { next } : {}) }
}

export function aloudRoutes({ providers, after = byTheClock, now, send, wait, pageOf }: AloudOptions) {
  /** The pages that have a line with a service now. */
  const reading = new Set<string>()
  const lines = pageRate(LINES_A_MINUTE)
  const lists = pageRate(LISTS_A_MINUTE)

  /**
   * Counts one asking of a service into its minute; false where the minute is full, and the request is then told
   * in this sentence how long until the oldest asking is a minute old. Asked last of the checks of the route,
   * behind what a service refuses without being asked: a request that is refused there spends nothing of the
   * minute; what a service answers once it is asked is counted.
   */
  const counted = (res: ServerResponse, rate: ReturnType<typeof pageRate>, full: string): boolean => {
    const at = now()
    if (!rate.over(EVERY_PAGE, at)) return true
    wait(res, full, rate.wait(EVERY_PAGE, at))
    return false
  }

  /**
   * Answers a minute that is full in this sentence, as `counted` does, and counts nothing; false where the minute
   * has room. Asked before what a service refuses without being asked: a full minute answers every request alike.
   */
  const fullNow = (res: ServerResponse, rate: ReturnType<typeof pageRate>, full: string): boolean => {
    const left = rate.wait(EVERY_PAGE, now())
    if (left > 0) wait(res, full, left)
    return left > 0
  }

  const refuse = (res: ServerResponse, { status, error }: Refusal): void => send(res, status, { error })
  const fault = (res: ServerResponse, word: Fault): void => (word === 'busy' ? wait(res, FAULTS.busy.error) : refuse(res, FAULTS[word]))
  /** Answers the fault that this service gives a voice or a word after without being asked; false where it gives none. */
  const refusedUnasked = (res: ServerResponse, provider: SpeechProvider, what: 'voice' | 'after', word: string): boolean => {
    const refused = provider.refuses?.(what, word) ?? null
    if (refused !== null) fault(res, refused)
    return refused !== null
  }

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
  const within = <T>(gone: AbortSignal, ask: (signal: AbortSignal) => unknown, read: (answer: unknown) => T | Fault): Promise<T | Fault> =>
    new Promise((done) => {
      const late = new AbortController()
      const callOff = after(ANSWER_MS, () => {
        late.abort()
        done('no-answer')
      })
      void safely(() => ask(AbortSignal.any([gone, late.signal])), read)
        .then(done)
        .finally(callOff)
    })

  async function about(provider: SpeechProvider, gone: AbortSignal) {
    const { id, name, keeps } = provider
    const ready = await within(gone, (signal) => provider.ready(signal), saidReady)
    return ready === true ? { id, name, keeps, ready } : { id, name, keeps, ready: false, missing: FAULTS[ready].error }
  }

  /** The next piece of a sound, or why there is none: it ended, it broke off, or none came within the bound. */
  const nextOf = (next: () => Promise<Uint8Array | 'end' | 'broken'>): Promise<Uint8Array | 'end' | 'broken' | 'late'> =>
    new Promise((done) => {
      const callOff = after(ANSWER_MS, () => done('late'))
      void Promise.resolve()
        .then(next)
        .then(done)
        .catch(() => done('broken'))
        .finally(callOff)
    })

  /**
   * Passes a sound on to the page as it comes: 200 only when its first piece is here. However it leaves a sound
   * that has not ended, the walk of that sound is told so.
   */
  async function pass(res: ServerResponse, sound: Heard | Fault, gone: AbortSignal): Promise<void> {
    if (gone.aborted) return
    if (isFault(sound)) return fault(res, sound)
    if (!SOUND_TYPES.includes(sound.type)) return fault(res, 'failed')
    const walk = walkOf(sound.begin)
    let sent = 0
    try {
      while (sent < MOST_SOUND_BYTES) {
        const piece = await nextOf(walk.next)
        if (gone.aborted) return
        if (typeof piece === 'string') {
          if (sent === 0) return fault(res, piece === 'late' ? 'no-answer' : 'failed')
          // A sound that broke off or stopped is not ended as if it were whole.
          if (piece !== 'end') return void res.destroy()
          break
        }
        const part = bytesOf(piece).subarray(0, MOST_SOUND_BYTES - sent)
        if (part.length === 0) {
          // A sound may hand such pieces with no turn of the loop between them: the server turns once after each.
          await aTurn()
          continue
        }
        if (sent === 0) res.writeHead(200, { 'Content-Type': sound.type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
        sent += part.length
        // Held back while the page does not read.
        if (!res.write(part)) await once(res, 'drain', { signal: gone }).catch(() => undefined)
      }
      res.end()
    } catch {
      // A piece that cannot be read as bytes: the line failed, or its sound broke off.
      if (sent === 0) fault(res, 'failed')
      else res.destroy()
    } finally {
      walk.leave()
    }
  }

  return {
    async voices(res: ServerResponse, query: URLSearchParams): Promise<void> {
      if ([...query.keys()].some((key) => key !== 'provider' && key !== 'after')) return refuse(res, { status: 400, error: 'Voices are asked for with provider and after, and nothing else.' })
      const id = query.get('provider')
      const gone = goneWith(res).signal
      if (id === null) {
        // A server that was handed no service asks nothing, and counts nothing.
        if (providers.length > 0 && !counted(res, lists, MOST_LISTS)) return
        return send(res, 200, { providers: await Promise.all(providers.map((provider) => about(provider, gone))) })
      }
      const provider = providers.find((one) => one.id === id)
      if (provider === undefined) return refuse(res, NO_SUCH_SERVICE)
      const word = query.get('after') ?? undefined
      if (word !== undefined && word.length > MOST_AFTER) return refuse(res, { status: 400, error: `The word after is at most ${MOST_AFTER} characters.` })
      if (fullNow(res, lists, MOST_LISTS)) return
      if (word !== undefined && refusedUnasked(res, provider, 'after', word)) return
      if (!counted(res, lists, MOST_LISTS)) return
      const ready = await within(gone, (signal) => provider.ready(signal), saidReady)
      if (ready !== true) return fault(res, ready)
      const page = await within(gone, (signal) => provider.voices(word, signal), saidPage)
      if (isFault(page)) return fault(res, page)
      send(res, 200, page)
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
      if (fullNow(res, lines, MOST_LINES)) return
      if (refusedUnasked(res, provider, 'voice', line.voice)) return
      if (!counted(res, lines, MOST_LINES)) return
      reading.add(page)
      // The request to the service ends with the page's: the person cut in, or the sound was handed on whole.
      const gone = goneWith(res)
      // A line that is not over within its bound is ended as one whose next piece came late.
      const callOff = after(LINE_MS, () => res.destroy())
      try {
        // What a service is handed: the line without what looks like a secret, and never longer than the longest line.
        const text = withoutSecrets(line.text, MOST_CHARACTERS)
        await pass(res, await within(gone.signal, (signal) => provider.speak(text, line.voice, signal), saidSound), gone.signal)
      } finally {
        callOff()
        gone.abort()
        reading.delete(page)
      }
    },
  }
}
