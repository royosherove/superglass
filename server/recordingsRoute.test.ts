import { lstatSync, readdirSync, writeFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer, request } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { connect } from 'node:net'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { HEAD_HEADER, HEAD_MOST_WRITTEN, NAME_MOST_LETTERS } from '../src/record/keptTakeBounds'
import { startServer } from './app'
import type { RunningServer } from './app'
import { BOUNDS, HEAD_MOST_BYTES, RECORDINGS_FOLDER, keepTake } from './recordings'
import type { Bounds, ListedTake, SaidHead } from './recordings'
import { IDLE_MS, MOST_AT_A_TIME, NEEDS, SAYS, recordingsRoute } from './recordingsRoute'
import { SLOW_RUNNER } from './testing/slowRunner'

/**
 * `/api/recordings` (recordingsRoute.ts) on a running server, asked as the app's page asks it and as others
 * do: the four addresses, who may ask, what a body and a head may be, and that no answer and no line of the
 * log repeats a word of a request.
 */

let root: string
let dir: string
let folder: string
let server: RunningServer
let base: string
const logged: string[] = []

beforeAll(async () => {
  vi.spyOn(console, 'error').mockImplementation((...said: unknown[]) => void logged.push(said.join(' ')))
  root = await mkdtemp(path.join(tmpdir(), 'recordings-route-'))
  const appDir = path.join(root, 'app')
  dir = path.join(root, 'diagrams')
  await mkdir(appDir, { recursive: true })
  await mkdir(dir, { recursive: true })
  folder = path.join(dir, RECORDINGS_FOLDER)
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><title>A test app</title>')
  server = await startServer({ dir, port: 0, appDir })
  base = server.url
})

beforeEach(async () => {
  await rm(folder, { recursive: true, force: true })
  logged.length = 0
})

afterAll(async () => {
  await server.close()
  await rm(root, { recursive: true, force: true })
  vi.restoreAllMocks()
})

const HEAD: SaidHead = { name: 'Order flow', made: '2026-12-22T10:00:00.000Z', ms: 42_000 }
const TAKE = Buffer.from([0x7b, 0x22, 0xff, 0x00, 0xfe, 0x22, 0x7d])
const BYTES = 'application/octet-stream'

/** Letters by their numbers: no hostile mark is typed into this file. */
const letters = (...codes: number[]): string => String.fromCodePoint(...codes)

/** Every sentence that a refusal of this route can say. */
const OWN_SENTENCES = new Set<string>([...Object.values(SAYS), ...Object.values(NEEDS)])

interface Answered {
  status: number
  headers: IncomingMessage['headers']
  bytes: Buffer
  /** The answer where it is JSON. */
  body: { take?: ListedTake; takes?: ListedTake[]; passedOver?: number; more?: boolean; forgotten?: string; error?: string; code?: string }
}

/** What the app's own page sends. */
const ownPage = (type?: string): Record<string, string> => ({ Host: new URL(base).host, Origin: base, 'Sec-Fetch-Site': 'same-origin', ...(type ? { 'Content-Type': type } : {}) })

/** A request with exactly these headers, and its answer. */
function ask(address: string, headers: Record<string, string | string[]>, body?: Buffer, method = 'POST'): Promise<Answered> {
  const { hostname, port } = new URL(base)
  return new Promise((resolve, reject) => {
    const sent = request({ hostname, port, path: `/api/recordings/${address}`, method, headers, agent: false }, (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk: Buffer) => chunks.push(chunk))
      response.on('end', () => {
        const bytes = Buffer.concat(chunks)
        const isJson = String(response.headers['content-type']).startsWith('application/json')
        resolve({ status: response.statusCode ?? 0, headers: response.headers, bytes, body: isJson ? JSON.parse(bytes.toString('utf8')) : {} })
      })
    })
    sent.on('error', reject)
    sent.end(body)
  })
}

/** A head as the header of a keep writes it. */
const written = (head: unknown): string => encodeURIComponent(JSON.stringify(head))
/** The header of a keep, with a head in it. */
const headAs = (head: unknown): Record<string, string> => ({ [HEAD_HEADER]: written(head) })
/** That header as a line of a request that is written by hand. */
const headLine = (head: unknown = HEAD): string => `${HEAD_HEADER}: ${written(head)}`
/** What the app's own page sends with a keep. */
const keeps = (head: unknown = HEAD, type = BYTES): Record<string, string> => ({ ...ownPage(type), ...headAs(head) })
const keep = (bytes: Buffer = TAKE, head: unknown = HEAD): Promise<Answered> => ask('keep', keeps(head), bytes)
const list = (): Promise<Answered> => ask('list', ownPage())
const read = (take: string): Promise<Answered> => ask(`read?take=${encodeURIComponent(take)}`, ownPage())
const forget = (take: string): Promise<Answered> => ask(`forget?take=${encodeURIComponent(take)}`, ownPage())

const namesKept = (): string[] => {
  try {
    return readdirSync(folder).sort()
  } catch {
    return []
  }
}

/** A few turns of the event loop: what a stream had scheduled has run by then. */
const turns = async (): Promise<void> => {
  for (let n = 0; n < 5; n += 1) await new Promise((resolve) => setImmediate(resolve))
}

/** True where an answer is a refusal in a sentence of the server's own, under its code. */
function refusedAs(answer: Answered, status: number, code: string): void {
  expect({ status: answer.status, code: answer.body.code }).toEqual({ status, code })
  expect(OWN_SENTENCES.has(answer.body.error ?? '')).toBe(true)
  expect(Object.keys(answer.body).sort()).toEqual(['code', 'error'])
}

/**
 * A request of the app's page written on a connection by hand: its head, and as much of a body as the case
 * sends. It asks the server to close the connection after its answer. Answers every byte that came back by
 * the time the connection closed; the case may write more, or go away with `leave`.
 */
function byHand(address: string, headers: string[], firstBytes?: Buffer): { came: Promise<string>; write: (bytes: Buffer) => void; leave: () => void } {
  const { hostname, port, host } = new URL(base)
  const head = [`POST /api/recordings/${address} HTTP/1.1`, `Host: ${host}`, `Origin: ${base}`, 'Sec-Fetch-Site: same-origin', `Content-Type: ${BYTES}`, 'Connection: close', ...headers]
  const socket = connect(Number(port), hostname)
  socket.write(`${head.join('\r\n')}\r\n\r\n`)
  if (firstBytes) socket.write(firstBytes)
  let text = ''
  socket.setEncoding('utf8')
  socket.on('data', (chunk: string) => {
    text += chunk
  })
  const came = new Promise<string>((resolve) => {
    socket.on('error', () => resolve(text))
    socket.on('close', () => resolve(text))
  })
  return { came, write: (bytes) => socket.write(bytes), leave: () => socket.end() }
}

describe('the four addresses, as the app asks them', () => {
  it('keep a recording, list it, hand its bytes out and forget it', async () => {
    const kept = await keep()
    expect(kept.status).toBe(201)
    const take = kept.body.take as ListedTake
    expect(take).toEqual({ take: take.take, ...HEAD, bytes: TAKE.length })
    expect(take.take).toMatch(/^[0-9a-f]{32}$/)

    expect((await list()).body).toEqual({ takes: [take], passedOver: 0, more: false })

    const handed = await read(take.take)
    expect(handed.status).toBe(200)
    expect(handed.bytes.equals(TAKE)).toBe(true)

    const forgotten = await forget(take.take)
    expect({ status: forgotten.status, body: forgotten.body }).toEqual({ status: 200, body: { forgotten: take.take } })
    expect((await list()).body).toEqual({ takes: [], passedOver: 0, more: false })
    expect(namesKept()).toEqual(['.gitignore'])
    expect(logged).toEqual([])
  })

  it('hand the bytes out as a download that no browser runs, shows or keeps', async () => {
    const take = (await keep()).body.take as ListedTake
    const { headers } = await read(take.take)
    expect(headers['content-type']).toBe(BYTES)
    expect(headers['x-content-type-options']).toBe('nosniff')
    expect(headers['content-disposition']).toBe('attachment')
    expect(headers['cache-control']).toBe('no-store')
    expect(headers['content-length']).toBe(String(TAKE.length))
  })

  it('write the count of bytes of the server, whatever a page says of the weight', async () => {
    const kept = await ask('keep?bytes=1', keeps(), TAKE)
    expect(kept.body.take?.bytes).toBe(TAKE.length)
    refusedAs(await keep(TAKE, { ...HEAD, bytes: 1 }), 400, 'bad-head')
  })

  it('keep a recording in files that are no drawing of the workspace', async () => {
    const drawings = async (): Promise<unknown> => (await fetch(`${base}/api/diagrams`)).json()
    const before = await drawings()
    await keep()
    expect(namesKept().filter((name) => name !== '.gitignore').every((name) => /^[0-9a-f]{32}\.(take|head\.json)$/.test(name))).toBe(true)
    expect(await drawings()).toEqual(before)
  })

  it('list an empty folder without making it', async () => {
    expect((await list()).body).toEqual({ takes: [], passedOver: 0, more: false })
    expect(() => lstatSync(folder)).toThrow()
  })
})

describe('who may ask', () => {
  const DOORS = ['keep', 'list', 'read', 'forget']

  it.each(DOORS)('a program that names no page is refused at %s', async (door) => {
    refusedAs(await ask(door, { Host: new URL(base).host, 'Content-Type': BYTES }, TAKE), 403, 'recordings-needs-the-app')
    expect(namesKept()).toEqual([])
  })

  it.each(DOORS)('a page of another address of this computer is refused at %s', async (door) => {
    refusedAs(await ask(door, { ...ownPage(BYTES), Origin: 'http://localhost:9' }, TAKE), 403, 'recordings-needs-the-app')
    refusedAs(await ask(door, { ...ownPage(BYTES), 'Sec-Fetch-Site': 'cross-site' }, TAKE), 403, 'recordings-needs-the-app')
    expect(namesKept()).toEqual([])
  })

  it.each(DOORS)('a page of another site never reaches %s', async (door) => {
    const answer = await ask(door, { ...ownPage(BYTES), Origin: 'https://elsewhere.example' }, TAKE)
    expect(answer.status).toBe(403)
    expect(namesKept()).toEqual([])
  })

  it.each(DOORS)('a server that answers other computers too refuses at %s', async (door) => {
    const told: { status: number; body: unknown }[] = []
    const req = Object.assign(Readable.from([TAKE]), { method: 'POST', headers: { host: 'diagrams.example', origin: 'http://diagrams.example', 'content-type': BYTES }, socket: { remoteAddress: '127.0.0.1' } })
    await recordingsRoute({ req: req as unknown as IncomingMessage, res: {} as ServerResponse, parts: [door], query: new URLSearchParams(), thisComputerOnly: false, dir, send: (_res, status, body) => void told.push({ status, body }) })
    expect(told).toEqual([{ status: 403, body: { error: NEEDS['needs-this-computer'], code: 'recordings-needs-this-computer' } }])
    expect(namesKept()).toEqual([])
  })

  it.each(DOORS)('only POST is taken at %s', async (door) => {
    for (const method of ['GET', 'PUT', 'DELETE']) {
      const answer = await ask(door, ownPage(), undefined, method)
      // A browser names no page on a GET of its own site; one that does is told the method.
      refusedAs(answer, 405, 'needs-post')
      expect(answer.headers.allow).toBe('POST')
    }
    refusedAs(await ask(door, { Host: new URL(base).host }, undefined, 'GET'), 403, 'recordings-needs-the-app')
  })

  it('an address that is none of the four is told the four, in the words of the server', async () => {
    const stray = `${letters(0x3c)}keep${letters(0x3e)}`
    for (const address of ['', 'kept', 'keep/more', encodeURIComponent(stray), 'constructor', '__proto__']) {
      const answer = await ask(address, ownPage(BYTES), TAKE)
      refusedAs(answer, 404, 'no-door')
      expect(answer.bytes.toString('utf8')).not.toContain('kept')
      expect(answer.bytes.toString('utf8')).not.toContain(stray)
    }
  })
})

describe('what is refused of a recording that is sent', () => {
  it.each(['application/json', 'text/plain', 'multipart/form-data', ''])('a body that is not said to be bytes: %s', async (type) => {
    refusedAs(await ask('keep', keeps(HEAD, type), TAKE), 415, 'needs-bytes')
    expect(namesKept()).toEqual([])
  })

  it.each<[string, Record<string, string | string[]>]>([
    ['no head', {}],
    ['two heads', { [HEAD_HEADER]: [written(HEAD), written(HEAD)] }],
    ['a head with a fourth field', headAs({ ...HEAD, kind: 'film' })],
    ['a head that is no JSON', { [HEAD_HEADER]: 'Order%20flow' }],
    ['a head with a length past ten minutes', headAs({ ...HEAD, ms: 600_001 })],
    ['a head with a day that is none', headAs({ ...HEAD, made: 'yesterday' })],
  ])('%s', async (_what, head) => {
    refusedAs(await ask('keep', { ...ownPage(BYTES), ...head }, TAKE), 400, 'bad-head')
    expect(namesKept()).toEqual([])
  })

  it('a head past its bound, by its weight', async () => {
    refusedAs(await keep(TAKE, { ...HEAD, name: 'n'.repeat(HEAD_MOST_BYTES) }), 413, 'head-too-large')
    expect(namesKept()).toEqual([])
  })

  it('a recording of no bytes', async () => {
    refusedAs(await keep(Buffer.alloc(0)), 400, 'empty')
    expect(namesKept()).toEqual([])
  })

  it('a name of any letters is kept as text and answered as text', async () => {
    const name = `${letters(0x3c, 0x73, 0x76, 0x67, 0x3e)} ${letters(0x2e, 0x2e, 0x2f)} ${letters(0x4e2d, 0x1f600)}`
    const kept = await keep(TAKE, { ...HEAD, name })
    expect(kept.status).toBe(201)
    expect(kept.body.take?.name).toBe(name)
    expect(kept.headers['content-type']).toBe('application/json; charset=utf-8')
    expect((await list()).body.takes?.[0].name).toBe(name)
  })
})

describe('the head of a recording, in the one header that holds it', () => {
  const WRITTEN = written(HEAD)

  /** A head that weighs exactly so many bytes as it is written. */
  const weighing = (bytes: number): SaidHead => ({ ...HEAD, name: 'n'.repeat(bytes - Buffer.byteLength(JSON.stringify({ ...HEAD, name: '' }))) })

  it('a head in the address alone is no head', async () => {
    refusedAs(await ask(`keep?head=${WRITTEN}`, ownPage(BYTES), TAKE), 400, 'bad-head')
    expect(namesKept()).toEqual([])
  })

  it('the same head in the header is kept, and listed with its three fields', async () => {
    expect((await keep()).status).toBe(201)
    expect((await list()).body.takes).toMatchObject([HEAD])
  })

  it('a head in both places: the name of the header is kept', async () => {
    const kept = await ask(`keep?head=${written({ ...HEAD, name: 'Of the address' })}`, keeps({ ...HEAD, name: 'Of the header' }), TAKE)
    expect([kept.status, kept.body.take?.name]).toEqual([201, 'Of the header'])
  })

  it(`a head of exactly ${HEAD_MOST_BYTES} bytes is kept`, async () => {
    expect((await keep(TAKE, weighing(HEAD_MOST_BYTES))).status).toBe(201)
  })

  it('a head of one byte more is refused before a byte of the body is sent', async () => {
    const came = await byHand('keep', [headLine(weighing(HEAD_MOST_BYTES + 1)), 'Content-Length: 100']).came
    expect(came).toMatch(/^HTTP\/1\.1 413 /)
    expect(came).toContain(JSON.stringify(SAYS['head-too-large']))
    expect(namesKept()).toEqual([])
  })

  it(`a header of one letter more than ${HEAD_MOST_WRITTEN} is refused by its length, and nothing of it is decoded`, async () => {
    // It ends in a broken code: decoded, it would be a bad head.
    refusedAs(await ask('keep', { ...ownPage(BYTES), [HEAD_HEADER]: `${'n'.repeat(HEAD_MOST_WRITTEN - 2)}%zz` }, TAKE), 413, 'head-too-large')
    expect([namesKept(), logged]).toEqual([[], []])
  })

  it.each<[string, string | string[]]>([
    ['the header twice', [WRITTEN, WRITTEN]],
    ['a broken code', `${WRITTEN}%7`],
    ['codes that are no UTF-8', WRITTEN.replace('Order', '%ff%fe')],
    ['an overlong code', WRITTEN.replace('Order', '%c0%af')],
    ['the codes of a lone half', WRITTEN.replace('Order', '%ed%a0%80')],
    ['the code of a NUL', WRITTEN.replace('Order', '%00')],
    ['a blank', WRITTEN.replace('%20', letters(0x20))],
    ['a comma', WRITTEN.replace('%2C', letters(0x2c))],
    ['a plus', WRITTEN.replace('%20', letters(0x2b))],
    ['a quote of two strokes', WRITTEN.replace('%22', letters(0x22))],
    ['a letter past 0x7e', WRITTEN.replace('Order', letters(0xe9))],
  ])('a header that is not one head as the page writes it: %s', async (_what, header) => {
    const answer = await ask('keep', { ...ownPage(BYTES), [HEAD_HEADER]: header }, TAKE)
    refusedAs(answer, 400, 'bad-head')
    for (const value of [header].flat()) expect(answer.bytes.toString('utf8')).not.toContain(value)
    expect([namesKept(), logged]).toEqual([[], []])
  })

  it('a header longer than Node reads is answered by Node: nothing is kept, and the next recording is', async () => {
    const came = await byHand('keep', [`${HEAD_HEADER}: ${'n'.repeat(20_000)}`]).came
    expect(came).toMatch(/^HTTP\/1\.1 431 /)
    expect(came).not.toContain('"code"')
    expect([namesKept(), logged]).toEqual([[], []])
    expect((await keep()).status).toBe(201)
  })

  it.each<[string, string, string?]>([
    ['letters of other scripts', letters(0x4e2d, 0x6587, 0x20, 0x5d0, 0x5d1, 0x20, 0x416, 0x3b1)],
    ['signs beyond the first plane', letters(0x1f3d7, 0x20, 0x10348, 0x1f600)],
    ['one lone half', `Kiln ${letters(0xd83d)} yard`],
    ['a quote', `Kiln ${letters(0x22)}two${letters(0x22)}`],
    ['a backward slash', `Kiln${letters(0x5c)}yard`],
    ['the sign of percent', `50${letters(0x25)} of ${letters(0x25)}41`],
    ['a plus', `Kiln ${letters(0x2b)} yard`],
    ['a comma', `Kiln${letters(0x2c)} yard`],
    ['a tab and a line break', `Kiln${letters(0x09)}and${letters(0x0a)}yard`, 'Kilnandyard'],
    ['200 letters', 'k'.repeat(200), 'k'.repeat(NAME_MOST_LETTERS)],
  ])('a name that was kept before is kept as before: %s', async (_what, name, kept = name) => {
    const answer = await keep(TAKE, { ...HEAD, name })
    expect([answer.status, answer.body.take?.name]).toEqual([201, kept])
    expect((await list()).body.takes?.[0].name).toBe(kept)
    expect(logged).toEqual([])
  })
})

describe('a body past the most that a recording may weigh', () => {
  it('is refused by what its head says, before a byte of it is sent', async () => {
    const sent = byHand('keep', [headLine(), `Content-Length: ${BOUNDS.takeBytes + 1}`])
    const came = await sent.came
    expect(came).toMatch(/^HTTP\/1\.1 413 /)
    expect(came).toContain(JSON.stringify(SAYS['take-too-large']))
    expect(came.toLowerCase()).toContain('connection: close')
    expect(namesKept()).toEqual([])
  })

  it('is counted as it arrives where nothing says its weight, and no more of it is taken past the bound', async () => {
    const bounds: Bounds = { ...BOUNDS, takeBytes: 1000 }
    const chunk = Buffer.alloc(100, 0x61)
    let handed = 0
    const body = new Readable({
      highWaterMark: 1024,
      read() {
        handed += chunk.length
        this.push(chunk)
      },
    })
    const told: { status: number; body: unknown; headers?: Record<string, string> }[] = []
    const req = Object.assign(body, { method: 'POST', headers: { host: new URL(base).host, origin: base, 'content-type': BYTES, 'transfer-encoding': 'chunked', ...headAs(HEAD) }, socket: { remoteAddress: '127.0.0.1' } })
    await recordingsRoute({ req: req as unknown as IncomingMessage, res: { setTimeout: () => undefined } as unknown as ServerResponse, parts: ['keep'], query: new URLSearchParams(), thisComputerOnly: true, dir, send: (_res, status, said, headers) => void told.push({ status, body: said, headers }), bounds })
    expect(told).toEqual([{ status: 413, body: { error: SAYS['take-too-large'], code: 'take-too-large' }, headers: { Connection: 'close' } }])
    // The sender never ends: what it is asked for stands still once the bound is passed, one buffer of the stream at the most past it.
    await turns()
    const askedByThen = handed
    await turns()
    expect(handed).toBe(askedByThen)
    expect(handed).toBeLessThanOrEqual(bounds.takeBytes + 1024 + 2 * chunk.length)
    expect(namesKept()).toEqual([])
  })

  it('is refused on the running server one byte past 50 MB, and nothing of it is kept', async () => {
    const sent = byHand('keep', [headLine(), 'Transfer-Encoding: chunked'])
    const piece = Buffer.alloc(1024 * 1024, 0x61)
    const framed = Buffer.concat([Buffer.from(`${piece.length.toString(16)}\r\n`), piece, Buffer.from('\r\n')])
    for (let n = 0; n < BOUNDS.takeBytes / piece.length; n += 1) sent.write(framed)
    sent.write(Buffer.from('1\r\na\r\n0\r\n\r\n'))
    const came = await sent.came
    // The sentence where the sender could still hear it; a closed connection where it was still writing.
    if (came !== '') expect(came).toMatch(/^HTTP\/1\.1 413 /)
    expect(namesKept()).toEqual([])
    expect((await list()).body).toEqual({ takes: [], passedOver: 0, more: false })
  })

  it('is kept at exactly the bound', async () => {
    const bounds: Bounds = { ...BOUNDS, takeBytes: 1000 }
    const told: { status: number }[] = []
    const req = Object.assign(Readable.from([Buffer.alloc(600, 0x61), Buffer.alloc(400, 0x62)]), { method: 'POST', headers: { host: new URL(base).host, origin: base, 'content-type': BYTES, ...headAs(HEAD) }, socket: { remoteAddress: '127.0.0.1' } })
    await recordingsRoute({ req: req as unknown as IncomingMessage, res: { setTimeout: () => undefined } as unknown as ServerResponse, parts: ['keep'], query: new URLSearchParams(), thisComputerOnly: true, dir, send: (_res, status) => void told.push({ status }), bounds })
    expect(told).toEqual([{ status: 201 }])
    expect((await list()).body.takes?.[0].bytes).toBe(1000)
  })
})

/** A request of the app's page for the bytes of a recording that reads nothing of the answer; the function it answers closes its connection. */
function readerThatStalls(take: string): () => void {
  const { hostname, port, host } = new URL(base)
  const socket = connect(Number(port), hostname)
  socket.on('error', () => undefined)
  socket.write(`${[`POST /api/recordings/read?take=${take} HTTP/1.1`, `Host: ${host}`, `Origin: ${base}`, 'Sec-Fetch-Site: same-origin'].join('\r\n')}\r\n\r\n`)
  return () => socket.destroy()
}

describe('recordings that are read side by side', () => {
  it(`are handed out ${MOST_AT_A_TIME} at a time: one more is told to try again until a reader has its bytes or is gone`, async () => {
    const large = keepTake(dir, Buffer.alloc(40 * 1024 * 1024, 0x61), HEAD) as ListedTake
    const small = (await keep()).body.take as ListedTake
    const gone = Array.from({ length: MOST_AT_A_TIME }, () => readerThatStalls(large.take))
    await vi.waitFor(async () => refusedAs(await read(small.take), 409, 'busy'), SLOW_RUNNER)
    gone.forEach((leave) => leave())
    await vi.waitFor(async () => expect((await read(small.take)).status).toBe(200), SLOW_RUNNER)
  })
})

describe('a connection on which nothing moves', () => {
  /** The bound of these cases. */
  const IDLE = 1_000
  /** A reader that is slow and honest rests so long after each `PIECE` bytes: a hundredth of the bound, so that its bytes move many times within the bound on a busy machine too. */
  const PAUSE = IDLE / 100
  const PIECE = 128 * 1024
  /** More than the system holds for a reader that takes nothing, and than the slow reader takes while it rests. */
  const LARGE = 40 * 1024 * 1024
  let alone: Server

  // A server of the cases' own that asks the route alone, with a bound that a case can wait for.
  beforeAll(async () => {
    alone = createServer((req, res) => {
      const { pathname, searchParams } = new URL(req.url ?? '', base)
      const send = (to: ServerResponse, status: number, said: unknown, headers: Record<string, string> = {}): void => void to.writeHead(status, { 'Content-Type': 'application/json', ...headers }).end(JSON.stringify(said))
      void recordingsRoute({ req, res, parts: pathname.split('/').slice(3), query: searchParams, thisComputerOnly: true, dir, send, idleMs: IDLE })
    })
    await new Promise<void>((resolve) => alone.listen(0, '127.0.0.1', resolve))
    base = `http://127.0.0.1:${(alone.address() as AddressInfo).port}`
  })

  afterAll(async () => {
    base = server.url
    alone.closeAllConnections()
    await new Promise((resolve) => alone.close(resolve))
  })

  it('ends a read that nobody takes: its place is free again while the reader still stands there', async () => {
    const large = keepTake(dir, Buffer.alloc(LARGE, 0x61), HEAD) as ListedTake
    const small = (await keep()).body.take as ListedTake
    const stand = Array.from({ length: MOST_AT_A_TIME }, () => readerThatStalls(large.take))
    await vi.waitFor(async () => refusedAs(await read(small.take), 409, 'busy'), SLOW_RUNNER)
    await vi.waitFor(async () => expect((await read(small.take)).status).toBe(200), SLOW_RUNNER)
    stand.forEach((leave) => leave())
  })

  it('does not end a reader that takes the bytes slowly, for longer than twice the bound', async () => {
    const large = keepTake(dir, Buffer.alloc(LARGE, 0x61), HEAD) as ListedTake
    const { hostname, port } = new URL(base)
    let pauses = 0
    const came = await new Promise<number>((resolve, reject) => {
      const sent = request({ hostname, port, path: `/api/recordings/read?take=${large.take}`, method: 'POST', headers: ownPage(), agent: false }, (response) => {
        let bytes = 0
        response.on('data', (chunk: Buffer) => {
          bytes += chunk.length
          if (pauses * PAUSE > 2.5 * IDLE || bytes < (pauses + 1) * PIECE) return
          pauses += 1
          response.pause()
          setTimeout(() => response.resume(), PAUSE)
        })
        response.on('end', () => resolve(bytes))
        response.on('error', reject)
      })
      sent.on('error', reject)
      sent.end()
    })
    expect(came).toBe(LARGE)
    expect(pauses * PAUSE).toBeGreaterThan(2 * IDLE)
  })

  it('ends a recording whose sender stalls: its place is free again', async () => {
    const stalled = Array.from({ length: MOST_AT_A_TIME }, () => byHand('keep', [headLine(), 'Content-Length: 100'], Buffer.from('twelve bytes')))
    await vi.waitFor(async () => refusedAs(await keep(Buffer.alloc(0)), 409, 'busy'), SLOW_RUNNER)
    for (const sent of stalled) expect(await sent.came).not.toContain('"code"')
    expect((await keep()).status).toBe(201)
    expect(namesKept()).toHaveLength(3)
  })
})

describe('the bound of a connection on which nothing moves', () => {
  it(`is ${IDLE_MS / 1000} seconds where the server names none`, async () => {
    const laid: number[] = []
    const req = Object.assign(Readable.from([TAKE]), { method: 'POST', headers: { host: new URL(base).host, origin: base, 'content-type': BYTES, 'content-length': String(TAKE.length), ...headAs(HEAD) }, socket: { remoteAddress: '127.0.0.1' } })
    const res = { setTimeout: (ms: number) => void laid.push(ms) }
    await recordingsRoute({ req: req as unknown as IncomingMessage, res: res as unknown as ServerResponse, parts: ['keep'], query: new URLSearchParams(), thisComputerOnly: true, dir, send: () => undefined })
    expect(laid).toEqual([IDLE_MS])
    expect(IDLE_MS).toBe(30_000)
  })
})

describe('a sender that goes away', () => {
  it('before its body has come leaves no file, and the server answers the next request', async () => {
    const sent = byHand('keep', [headLine(), 'Content-Length: 100'], Buffer.from('twelve bytes'))
    sent.leave()
    // Nothing of this route is answered: what comes back, if anything, is the refusal of the connection itself.
    expect(await sent.came).not.toContain('"code"')
    expect(namesKept()).toEqual([])
    expect((await keep()).status).toBe(201)
    expect(logged).toEqual([])
  })
})

describe('recordings that arrive side by side', () => {
  it(`are taken ${MOST_AT_A_TIME} at a time: one more is told to try again, and the first are kept`, async () => {
    const waiting = Array.from({ length: MOST_AT_A_TIME }, () => byHand('keep', [headLine(), `Content-Length: ${TAKE.length}`], TAKE.subarray(0, 3)))
    // An empty recording is kept in no case: it is told to try again once the others are being taken.
    await vi.waitFor(async () => refusedAs(await keep(Buffer.alloc(0)), 409, 'busy'), SLOW_RUNNER)
    for (const sent of waiting) sent.write(TAKE.subarray(3))
    for (const sent of waiting) expect(await sent.came).toMatch(/^HTTP\/1\.1 201 /)
    expect((await list()).body.takes).toHaveLength(MOST_AT_A_TIME)
    expect((await keep()).status).toBe(201)
  })

  it('never pass the bound together at the last free place', async () => {
    for (let n = 0; n < BOUNDS.takes - 1; n += 1) expect(typeof keepTake(dir, TAKE, { ...HEAD, ms: n })).toBe('object')
    const both = await Promise.all([keep(), keep()])
    expect(both.map(({ status }) => status).sort()).toEqual([201, 507])
    refusedAs(both.find(({ status }) => status === 507) as Answered, 507, 'full')
    expect((await list()).body.takes).toHaveLength(BOUNDS.takes)
    refusedAs(await keep(), 507, 'full')
  })
})

describe('a name that a page sends for a recording', () => {
  const NAMES: [string, string][] = [
    ['dots', letters(0x2e, 0x2e)],
    ['a way out of the folder', `${letters(0x2e, 0x2e, 0x2f)}${'ab'.repeat(16)}`],
    ['a slash', `${'ab'.repeat(8)}${letters(0x2f)}${'ab'.repeat(8)}`],
    ['a NUL', `${'ab'.repeat(16)}${letters(0x00)}`],
    ['a drive letter', `C${letters(0x3a, 0x5c)}${'ab'.repeat(16)}`],
    ['300 letters', 'q'.repeat(300)],
    ['capital letters', 'AB'.repeat(16)],
    ['the ending of a file', `${'ab'.repeat(16)}.take`],
  ]

  it.each(NAMES)('is refused where it is not of the form that the server gives, and is not said back: %s', async (_what, name) => {
    const take = (await keep()).body.take as ListedTake
    for (const answer of [await read(name), await forget(name)]) {
      refusedAs(answer, 400, 'bad-take-name')
      expect(answer.bytes.toString('utf8')).not.toContain(name)
    }
    expect((await list()).body.takes).toEqual([take])
  })

  it('is refused where there is none, or more than one', async () => {
    const take = (await keep()).body.take as ListedTake
    refusedAs(await ask('read', ownPage()), 400, 'bad-take-name')
    refusedAs(await ask(`forget?take=${take.take}&take=${take.take}`, ownPage()), 400, 'bad-take-name')
    expect((await list()).body.takes).toEqual([take])
  })

  it('finds nothing where no recording of that name is kept, and forgetting it harms nothing', async () => {
    const take = (await keep()).body.take as ListedTake
    const other = 'ab'.repeat(16)
    refusedAs(await read(other), 404, 'no-take')
    refusedAs(await forget(other), 404, 'no-take')
    expect((await list()).body.takes).toEqual([take])
    expect((await forget(take.take)).status).toBe(200)
    refusedAs(await forget(take.take), 404, 'no-take')
  })
})

describe('an address that takes no body', () => {
  it.each(['list', 'read', 'forget'])('refuses one at %s', async (door) => {
    const take = (await keep()).body.take as ListedTake
    refusedAs(await ask(`${door}?take=${take.take}`, ownPage(BYTES), TAKE), 400, 'no-body')
    expect((await list()).body.takes).toEqual([take])
  })
})

describe('what lies in the folder from another hand', () => {
  it('is passed over by the list and counted, and is not handed out', async () => {
    const take = (await keep()).body.take as ListedTake
    const stray = 'cd'.repeat(16)
    writeFileSync(path.join(folder, `${stray}.head.json`), `{"version":1,"name":"${letters(0x3c, 0x62, 0x3e)}","made":"${HEAD.made}","ms":1,"bytes":4,"more":true}\n`)
    writeFileSync(path.join(folder, `${stray}.take`), 'four')
    const listed = await list()
    expect(listed.body).toEqual({ takes: [take], passedOver: 1, more: false })
    refusedAs(await read(stray), 404, 'no-take')
  })
})

describe('the words of every refusal', () => {
  it('are sentences of the server that end in a full stop and repeat no part of a request', () => {
    for (const sentence of OWN_SENTENCES) {
      expect(sentence).toMatch(/^[A-Z][^{}$]*\.$/)
      expect(sentence).not.toContain('undefined')
    }
  })
})
