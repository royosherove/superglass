import type { IncomingMessage, ServerResponse } from 'node:http'
import { sentHeader } from '../../src/api/wire.mjs'
import { NAME } from '../../src/name.mjs'
import { noRouteSaid } from '../addressWritten'
import { fromOwnPage, listRefusal, pressRefusal } from '../ownPage'
import type { PressRefusal } from '../ownPage'
import type { SpeechProvider } from './aloud/provider'
import { aloudRoutes } from './aloud/routes'
import type { After } from './aloud/routes'
import { programFrom } from './hear/program'
import { pageRate, steadyNow } from './hear/rate'
import { readStretch } from './hear/stretch'
import { speechServices } from './speechServices'

/**
 * Speech on the app's server (everything under /api/voice): the page never calls a Whisper program itself, it
 * hands each stretch of speech to this server, which passes it on (./hear/program.ts).
 *
 * - `GET /api/voice`: what this server can do, and nothing secret: `{ hear: { way, where, host?, answers } }`.
 * - `POST /api/voice/hear`: one stretch as `audio/wav`, at most 30 seconds and 1 MB; answers `{ text, ms }`.
 * - `GET /api/voice/voices`: the speech services this server was handed, `{ providers: [{ id, name, keeps,
 *   ready, missing? }] }`; with `provider`, one page of its voices, `{ voices: [{ id, name, language }], next? }`,
 *   and with `after` the page that follows.
 * - `POST /api/voice/aloud`: one line as JSON, `{ provider, voice, text }`, at most 1,000 characters, one at a
 *   time a page and four at once; answers the sound as it comes (./aloud/routes.ts).
 *
 * A server is handed a speech service by its environment alone (./speechServices.ts): ElevenLabs and Cartesia,
 * each where it was started with a key of the person's own for it, and none without. With none the list is
 * empty, a line is answered 404 and nothing leaves the computer.
 *
 * A server hands a speech service at most 30 lines in a minute and asks for at most 6 lists of services or
 * voices, whatever the pages name themselves: past that it answers 429 and how long to wait.
 *
 * None answers a page of another site. The first two answer a program too: they spend a machine's processor.
 * The last two ask a speech service, which spends an account of this server: they answer the app's own page
 * alone, on a server that answers this computer alone (`NEEDS`). NOTHING HEARD IS KEPT: the sound is
 * in memory until it is passed on, in no file and no log; no answer and no error here carries a heard word
 * but the one answer that is the words. Nothing read aloud is kept by this server either: what a speech
 * service keeps of a line is said in its `keeps`.
 */

/** Stretches a page may hand over in a minute: more than a person can say with a pause between them. */
const STRETCHES_A_MINUTE = 80
/** How long a page waits before it hands a refused stretch over again, in milliseconds. */
const WAIT_MS = 1000

/** Why a speech service is not asked for a request, as the request is told it. */
const NEEDS: Record<PressRefusal, string> = {
  'needs-this-computer': 'This server answers other computers too, or this request came from one: a speech service is asked only on the computer the server runs on.',
  'needs-the-app': `A speech service is asked for the ${NAME.display} app this server serves, and for nothing else: a request must say that it comes from that page.`,
}

interface VoiceServiceOptions {
  /** True when the server listens on loopback alone: then its own machine is the person's. */
  loopbackOnly: boolean
  send: (res: ServerResponse, status: number, body: unknown, headers?: Record<string, string>) => void
  fail: (status: number, message: string) => never
  /** The speech services that read a line aloud: those that the environment hands in (./speechServices.ts), unless whoever makes this service hands in its own. */
  providers?: readonly SpeechProvider[]
  /** How a wait for a piece of sound is bounded, where a test hands in a clock of its own. */
  after?: After
  /** The clock that every count of a minute reads, where a test hands in its own. */
  now?: () => number
}

interface VoiceService {
  handle(req: IncomingMessage, res: ServerResponse, parts: string[], query: URLSearchParams): Promise<void>
}

export function createVoiceService({ loopbackOnly, send, fail, providers, after, now = steadyNow }: VoiceServiceOptions, env: NodeJS.ProcessEnv = process.env): VoiceService {
  const program = programFrom(env, loopbackOnly)
  /** The pages that have a stretch with the program now. */
  const busy = new Set<string>()
  const rate = pageRate(STRETCHES_A_MINUTE)

  /** A page by the name it gives itself, else by where it calls from. */
  const pageOf = (req: IncomingMessage): string => {
    const name = sentHeader(req.headers, 'client')
    return typeof name === 'string' && name !== '' ? name : (req.socket.remoteAddress ?? '')
  }

  /** Answers 429 with how long to wait: in the body in milliseconds, in `Retry-After` in whole seconds, rounded up. */
  const wait = (res: ServerResponse, error: string, ms = WAIT_MS): void => send(res, 429, { error, wait: ms }, { 'Retry-After': String(Math.ceil(ms / 1000)) })

  const services = providers ?? speechServices(env)
  /** The ids of the speech services that this server was handed, in their order, as they were made when it started. */
  const handed = services.map((service) => service.id)
  const aloud = aloudRoutes({ providers: services, after, now, send, wait, pageOf })

  async function hear(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!(req.headers['content-type'] ?? '').startsWith('audio/wav')) {
      req.resume()
      return send(res, 415, { error: 'A stretch of speech is sent as a WAV file (audio/wav).' })
    }
    const page = pageOf(req)
    const began = Date.now()
    if (busy.has(page) || rate.over(page, now())) {
      req.resume()
      return wait(res, 'One stretch of speech at a time: the last one is still being written down.')
    }
    busy.add(page)
    try {
      const wav = await readStretch(req)
      if (!Buffer.isBuffer(wav)) return send(res, wav.status, { error: wav.error })
      const heard = await program.hear(wav)
      if (heard === 'gone') return send(res, 503, { error: 'No Whisper program answers this server.' })
      if (heard === 'refused') return send(res, 502, { error: 'The Whisper program did not write this stretch down.' })
      send(res, 200, { text: heard.text, ms: Date.now() - began })
    } finally {
      busy.delete(page)
    }
  }

  /** Refuses, before anything of the request is read, what a speech service is not asked for. */
  const forThePage = (refusal: PressRefusal | null): void => {
    if (refusal !== null) fail(403, NEEDS[refusal])
  }

  return {
    async handle(req, res, parts, query) {
      const method = req.method ?? 'GET'
      const door = parts.length === 1 ? `${method} ${parts[0]}` : ''
      if (door === 'GET voices') {
        forThePage(listRefusal(req, loopbackOnly))
        return aloud.voices(res, query)
      }
      if (door === 'POST aloud') {
        forThePage(pressRefusal(req, loopbackOnly))
        return aloud.aloud(req, res)
      }
      if (!fromOwnPage(req)) fail(403, `Speech is for the ${NAME.display} app itself: this request does not come from its page.`)
      if (parts.length === 0 && method === 'GET') {
        // Asked for the speech services alone, the server answers from what it was started with and asks no program.
        if (query.get('only') === 'speech') return send(res, 200, { speech: handed })
        return send(res, 200, { hear: await program.about(), ...(handed.length > 0 ? { speech: handed } : {}) })
      }
      if (door === 'POST hear') return hear(req, res)
      fail(404, noRouteSaid(method, `/api/voice/${parts.join('/')}`))
    },
  }
}
