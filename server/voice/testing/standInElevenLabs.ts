import { createServer } from 'node:http'
import type { IncomingHttpHeaders, ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { onTestFinished } from 'vitest'

/**
 * A stand-in for ElevenLabs on 127.0.0.1: the two doors that the app's server asks, `GET /v2/voices` and
 * `POST /v1/text-to-speech/{voice}/stream`, as the pages of the service write them. It keeps every request
 * that it was sent, to the byte, and answers what its row told it to.
 */

/** One request as it came. */
export interface Kept {
  method: string
  /** The path with its query, as it was written. */
  path: string
  headers: IncomingHttpHeaders
  body: string
}

/** What the stand-in answers to its next request in place of the usual. */
export type Told =
  /** Refuses with this status; the body bears the mark and says the key back. */
  | { status: number; mark: string }
  | { redirect: string }
  /** 200 with this type and a body of text. */
  | { type: string }
  /** A page of voices of so many bytes. */
  | { bytes: number }
  /** A page of voices as written here. */
  | { page: unknown }
  /** No answer begins, until the stand-in closes. */
  | { silent: true }
  /** A sound whose head promises more than is sent before the connection is cut. */
  | { stops: true }

/** A voice as the service lists one, with fields that the app is never told. */
const listed = (id: string, name: string | undefined, language: string | undefined) => ({
  voice_id: id,
  ...(name === undefined ? {} : { name }),
  category: 'premade',
  ...(language === undefined ? {} : { labels: { accent: 'none', language } }),
  description: `A made-up voice called ${name ?? 'nothing'}.`,
  preview_url: `http://127.0.0.1:1/preview/${id}.mp3`,
  samples: [{ sample_id: `sample-of-${id}`, file_name: 'sample.mp3' }],
  settings: { stability: 0.5, speed: 1 },
})

/** The voices of the stand-in: every name and id is made up. */
export const STAND_IN_VOICES = [
  listed('juniper-01', 'Juniper', 'en'),
  listed('marlow_02', 'Marlow', 'de'),
  listed('quill-03', 'Quill', 'fr'),
  listed('sorrel-04', 'Sorrel', 'en'),
  listed('thatch-05', undefined, 'es'),
  listed('wren-06', 'Wren', undefined),
]

/** The sound of the stand-in: bytes of its own that are no true MP3, in three pieces. */
export const STAND_IN_SOUND = Buffer.from(Array.from({ length: 900 }, (_, at) => (at * 7) % 251))

export async function startStandInElevenLabs(key: string, { voices = STAND_IN_VOICES as unknown[], firstPageMore = 0 }: { voices?: unknown[]; firstPageMore?: number } = {}) {
  const asked: Kept[] = []
  const told: Told[] = []
  const held = new Set<ServerResponse>()
  const json = (res: ServerResponse, status: number, body: unknown): void => void res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body))

  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    asked.push({ method: req.method ?? '', path: req.url ?? '', headers: req.headers, body: Buffer.concat(chunks).toString('utf8') })
    const next = told.shift()
    const { pathname, searchParams } = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (next !== undefined && 'silent' in next) return void held.add(res)
    if (next !== undefined && 'status' in next) return json(res, next.status, { detail: { status: next.mark, message: `${next.mark}: the key ${String(req.headers['xi-api-key'])} was refused` } })
    if (next !== undefined && 'redirect' in next) return void res.writeHead(307, { Location: next.redirect }).end()
    if (next !== undefined && 'type' in next) return void res.writeHead(200, { 'Content-Type': next.type }).end('this is no sound')
    if (req.headers['xi-api-key'] !== key) return json(res, 401, { detail: { status: 'invalid_api_key', message: `the key ${String(req.headers['xi-api-key'])} is not the one of the stand-in` } })
    if (req.method === 'GET' && pathname === '/v2/voices') {
      if (next !== undefined && 'page' in next) return json(res, 200, next.page)
      if (next !== undefined && 'bytes' in next) return json(res, 200, { voices: [], has_more: false, filler: 'a'.repeat(next.bytes) })
      const from = Number(searchParams.get('next_page_token')?.replace('from-', '') ?? 0)
      const size = Number(searchParams.get('page_size') ?? 10) + (from === 0 ? firstPageMore : 0)
      const more = from + size < voices.length
      return json(res, 200, { voices: voices.slice(from, from + size), has_more: more, next_page_token: more ? `from-${from + size}` : null })
    }
    const spoken = /^\/v1\/text-to-speech\/([^/]+)\/stream$/.exec(pathname)
    if (req.method !== 'POST' || spoken === null) return json(res, 404, { detail: 'the stand-in has no such door' })
    if (!voices.some((voice) => (voice as { voice_id?: unknown }).voice_id === decodeURIComponent(spoken[1]))) return json(res, 404, { detail: { status: 'voice_not_found' } })
    if (next !== undefined && 'stops' in next) {
      res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': String(STAND_IN_SOUND.length) })
      res.write(STAND_IN_SOUND.subarray(0, 300))
      // The pieces that were written are on their way before the connection is cut.
      return void setTimeout(() => res.destroy(), 30)
    }
    res.writeHead(200, { 'Content-Type': 'audio/mpeg' })
    for (let at = 0; at < STAND_IN_SOUND.length; at += 300) res.write(STAND_IN_SOUND.subarray(at, at + 300))
    res.end()
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const { port } = server.address() as AddressInfo
  onTestFinished(() => new Promise<void>((done) => (server.close(() => done()), server.closeAllConnections())))
  return {
    url: `http://127.0.0.1:${port}`,
    port,
    /** Every request that it was sent, in the order they came. */
    asked,
    /** What it answers next, one for each request that follows. */
    next: (...answers: Told[]): void => void told.push(...answers),
    /** The requests that it holds without an answer. */
    held: (): number => held.size,
  }
}
