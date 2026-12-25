import { createServer } from 'node:http'
import type { ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { onTestFinished } from 'vitest'
import type { Kept, Told } from './standInElevenLabs'

/**
 * A stand-in for Cartesia on 127.0.0.1: the two doors that the app's server asks, `GET /voices` and
 * `POST /tts/bytes`, as the pages of the service write them. It keeps every request that it was sent, to the
 * byte, and answers what its row told it to.
 */

/** The version that every request of the service names, as its pages write it. */
const VERSION = '2026-08-14'

interface Accent {
  accent: string
  locale: string
  is_native: boolean
}

/** A voice as the service lists one, with fields that the app is never told. */
const listed = (id: string, name: string | undefined, language: string | undefined, accents: Accent[] = []) => ({
  id,
  is_owner: false,
  status: 'active',
  access: 'public',
  ...(name === undefined ? {} : { name }),
  tagline: 'Made up',
  description: `A made-up voice called ${name ?? 'nothing'}.`,
  gender: 'gender_neutral',
  created_at: '2026-01-02T03:04:05.000000Z',
  preview_file_url: `http://127.0.0.1:1/preview/${id}.mp3`,
  ...(language === undefined ? {} : { language }),
  accents,
  country: 'ZZ',
  is_pro: false,
  visibility: 'all',
})

/** An id in the form of the service, 36 signs: every one is made up. */
const idOf = (at: number): string => `0a1b2c3d-4e5f-4a6b-8c7d-${String(at).padStart(12, '0')}`

/** The voices of the stand-in: every name and id is made up. */
export const STAND_IN_VOICES = [
  listed(idOf(1), 'Bramble', 'en', [{ accent: 'general-american', locale: 'en-US', is_native: true }]),
  listed(idOf(2), 'Fennel', 'de'),
  listed(idOf(3), 'Hollis', 'fr'),
  listed(idOf(4), 'Linden', undefined, [
    { accent: 'mexican', locale: 'es-MX', is_native: false },
    { accent: 'castilian', locale: 'es-ES', is_native: true },
  ]),
  listed(idOf(5), undefined, 'it'),
  listed(idOf(6), 'Osier', undefined, [{ accent: 'parisian', locale: 'fr-FR', is_native: false }]),
]

/** So many made-up voices in the form of the service, each with a name and a language. */
export const manyVoices = (count: number) => Array.from({ length: count }, (_, at) => listed(idOf(1000 + at), `Made ${at}`, 'en'))

/** The sound of the stand-in: bytes of its own that are no true MP3, in three pieces. */
export const STAND_IN_SOUND = Buffer.from(Array.from({ length: 900 }, (_, at) => (at * 11) % 241))

export async function startStandInCartesia(key: string, { voices = STAND_IN_VOICES as unknown[] }: { voices?: unknown[] } = {}) {
  const asked: Kept[] = []
  const told: Told[] = []
  const held = new Set<ServerResponse>()
  const json = (res: ServerResponse, status: number, body: unknown): void => void res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body))
  const idAt = (at: number): unknown => (voices[at] as { id?: unknown } | undefined)?.id

  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk as Buffer)
    const body = Buffer.concat(chunks).toString('utf8')
    asked.push({ method: req.method ?? '', path: req.url ?? '', headers: req.headers, body })
    const next = told.shift()
    const signedIn = String(req.headers.authorization)
    const { pathname, searchParams } = new URL(req.url ?? '/', 'http://127.0.0.1')
    if (next !== undefined && 'silent' in next) return void held.add(res)
    if (next !== undefined && 'status' in next) return json(res, next.status, { title: next.mark, message: `${next.mark}: the key ${signedIn} was refused` })
    if (next !== undefined && 'redirect' in next) return void res.writeHead(307, { Location: next.redirect }).end()
    if (next !== undefined && 'type' in next) return void res.writeHead(200, { 'Content-Type': next.type }).end('this is no sound')
    if (signedIn !== `Bearer ${key}`) return json(res, 401, { title: 'unauthorized', message: `the key ${signedIn} is not the one of the stand-in` })
    if (req.headers['cartesia-version'] !== VERSION) return json(res, 400, { title: 'no version', message: 'the stand-in is asked with the version of its doors' })
    if (req.method === 'GET' && pathname === '/voices') {
      if (next !== undefined && 'page' in next) return json(res, 200, next.page)
      if (next !== undefined && 'bytes' in next) return json(res, 200, { data: [], has_more: false, filler: 'a'.repeat(next.bytes) })
      const after = searchParams.get('starting_after')
      const from = after === null ? 0 : voices.findIndex((_, at) => idAt(at) === after) + 1
      const size = Number(searchParams.get('limit') ?? 10)
      const more = from + size < voices.length
      return json(res, 200, { data: voices.slice(from, from + size), has_more: more, ...(more ? { next_page: idAt(from + size - 1) } : {}) })
    }
    if (req.method !== 'POST' || pathname !== '/tts/bytes') return json(res, 404, { title: 'the stand-in has no such door' })
    const spoken = (JSON.parse(body) as { voice?: unknown }).voice
    if (!voices.some((_, at) => idAt(at) === spoken)) return json(res, 404, { title: 'the stand-in has no such voice' })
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
