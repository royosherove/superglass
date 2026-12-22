import type { IncomingMessage, ServerResponse } from 'node:http'
import { sentHeader } from '../../src/api/wire.mjs'
import { NAME } from '../../src/name.mjs'
import { noRouteSaid } from '../addressWritten'
import { fromOwnPage } from '../ownPage'
import type { SpeechProvider } from './aloud/provider'
import { aloudRoutes } from './aloud/routes'
import type { After } from './aloud/routes'
import { programFrom } from './hear/program'
import { pageRate } from './hear/rate'
import { readStretch } from './hear/stretch'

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
 * All answer the app's own page alone: they spend a machine's processor. NOTHING HEARD IS KEPT: the sound is
 * in memory until it is passed on, in no file and no log; no answer and no error here carries a heard word
 * but the one answer that is the words. Nothing read aloud is kept either.
 */

/** Stretches a page may hand over in a minute: more than a person can say with a pause between them. */
const STRETCHES_A_MINUTE = 80
/** How long a page waits before it hands a refused stretch over again, in milliseconds. */
const WAIT_MS = 1000

interface VoiceServiceOptions {
  /** True when the server listens on loopback alone: then its own machine is the person's. */
  loopbackOnly: boolean
  send: (res: ServerResponse, status: number, body: unknown, headers?: Record<string, string>) => void
  fail: (status: number, message: string) => never
  /** The speech services that read a line aloud: none, unless whoever makes this service hands some in. */
  providers?: readonly SpeechProvider[]
  /** How a wait for a piece of sound is bounded, where a test hands in a clock of its own. */
  after?: After
}

interface VoiceService {
  handle(req: IncomingMessage, res: ServerResponse, parts: string[], query: URLSearchParams): Promise<void>
}

export function createVoiceService({ loopbackOnly, send, fail, providers = [], after }: VoiceServiceOptions, env: NodeJS.ProcessEnv = process.env): VoiceService {
  const program = programFrom(env, loopbackOnly)
  /** The pages that have a stretch with the program now. */
  const busy = new Set<string>()
  const rate = pageRate(STRETCHES_A_MINUTE)

  /** A page by the name it gives itself, else by where it calls from. */
  const pageOf = (req: IncomingMessage): string => {
    const name = sentHeader(req.headers, 'client')
    return typeof name === 'string' && name !== '' ? name : (req.socket.remoteAddress ?? '')
  }

  const wait = (res: ServerResponse, error: string): void => send(res, 429, { error, wait: WAIT_MS }, { 'Retry-After': String(Math.ceil(WAIT_MS / 1000)) })

  const aloud = aloudRoutes({ providers, after, send, wait, pageOf })

  async function hear(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!(req.headers['content-type'] ?? '').startsWith('audio/wav')) {
      req.resume()
      return send(res, 415, { error: 'A stretch of speech is sent as a WAV file (audio/wav).' })
    }
    const page = pageOf(req)
    const began = Date.now()
    if (busy.has(page) || rate.over(page, began)) {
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

  return {
    async handle(req, res, parts, query) {
      if (!fromOwnPage(req)) fail(403, `Speech is for the ${NAME.display} app itself: this request does not come from its page.`)
      const method = req.method ?? 'GET'
      if (parts.length === 0 && method === 'GET') return send(res, 200, { hear: await program.about() })
      if (parts.length === 1 && parts[0] === 'hear' && method === 'POST') return hear(req, res)
      if (parts.length === 1 && parts[0] === 'voices' && method === 'GET') return aloud.voices(res, query)
      if (parts.length === 1 && parts[0] === 'aloud' && method === 'POST') return aloud.aloud(req, res)
      fail(404, noRouteSaid(method, `/api/voice/${parts.join('/')}`))
    },
  }
}
