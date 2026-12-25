import { mkdtemp, rm } from 'node:fs/promises'
import { request } from 'node:http'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MockInstance } from 'vitest'
import { SCRIPT_BOUNDS } from '../src/api/takeScript'
import { DEFAULT_MAX_BODY, MOST_BODY_NO_DRAWING, REFUSED_BODY_WAIT_MS, startServer, TOO_LARGE_NO_DRAWING } from './app'
import type { RunningServer } from './app'

interface Answer {
  status: number
  text: string
}

const EXPORT = '/api/diagrams/quay/export'
const VIEW = '/api/diagrams/quay/ui'
const AS_TEXT = '{"format":"json"}'
const OVER = MOST_BODY_NO_DRAWING + 1
const REFUSED: Answer = { status: 413, text: `${JSON.stringify({ error: TOO_LARGE_NO_DRAWING })}\n` }

/** A body of so many bytes that reads as the JSON that it begins with: the spaces after a value are no part of it. */
const padded = (json: string, bytes: number): string => json + ' '.repeat(bytes - json.length)

let dir: string
let running: RunningServer
let parser: MockInstance<typeof JSON.parse>
let joiner: MockInstance<typeof Buffer.concat>

/** How many texts as long as the bound, or longer, the parser of JSON was asked to read in this row. */
const longTextsParsed = (): number => parser.mock.calls.filter(([text]) => text.length >= MOST_BODY_NO_DRAWING).length

/** How many times the pieces of a body as long as the bound, or longer, were joined into one in this row. */
const longBodiesKept = (): number => joiner.mock.calls.filter(([pieces]) => pieces.reduce((bytes, piece) => bytes + piece.length, 0) >= MOST_BODY_NO_DRAWING).length

const started = (maxBody?: number): Promise<RunningServer> =>
  startServer({ dir, port: 0, appDir: path.join(dir, 'no-app'), watch: false, agents: false, ...(maxBody === undefined ? {} : { maxBody }) })

/** Sends a body whole. With `ended` false it declares no length and is left open: the answer is awaited while the sender could still write. */
function ask(method: string, pathname: string, body: string, { ended = true, of = running }: { ended?: boolean; of?: RunningServer } = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const sending = request(of.url + pathname, { method, headers: { 'Content-Type': 'application/json', ...(ended ? { 'Content-Length': Buffer.byteLength(body) } : {}) } }, (answer) => {
      const pieces: Buffer[] = []
      answer.on('data', (piece: Buffer) => pieces.push(piece))
      answer.on('error', reject)
      answer.on('end', () => {
        if (!ended) sending.end()
        resolve({ status: answer.statusCode ?? 0, text: Buffer.concat(pieces).toString('utf8') })
      })
    })
    sending.on('error', reject)
    if (ended) sending.end(body)
    else sending.write(body)
  })
}

/**
 * The first line of the answer to a request written as bytes: its head declares the bytes of `body`, and `more`
 * is sent once the answer has begun. Read when the server has hung up on what followed.
 */
function firstLineOfRaw(pathname: string, body: string, more: string): Promise<string> {
  return new Promise((resolve) => {
    const { hostname, port } = new URL(running.url)
    const socket = connect(Number(port), hostname)
    let came = ''
    let line: string | undefined
    // The server hangs up while `more` is still being written: that is the end this row waits for.
    socket.on('error', () => undefined)
    socket.on('close', () => resolve(line ?? came))
    socket.on('data', (piece: Buffer) => {
      if (line !== undefined) return
      came += piece.toString('latin1')
      const end = came.indexOf('\r\n')
      if (end < 0) return
      line = came.slice(0, end)
      socket.write(more)
    })
    socket.write(`POST ${pathname} HTTP/1.1\r\nHost: ${hostname}\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n${body}`)
  })
}

/**
 * A request written as bytes whose head declares `declared` bytes of body: `write` sends more of the body, `came`
 * is what the server has answered so far, and `answer` is its whole answer once the last byte of it has come.
 */
function sending(pathname: string, declared: number): { write: (text: string) => void; came: () => string; answer: () => Promise<string> } {
  const { hostname, port } = new URL(running.url)
  const socket = connect(Number(port), hostname)
  let came = ''
  let whole: (text: string) => void
  const answer = new Promise<string>((resolve) => (whole = resolve))
  socket.on('error', () => undefined)
  socket.on('data', (piece: Buffer) => {
    came += piece.toString('latin1')
    if (!came.endsWith('}\n')) return
    whole(came)
    socket.destroy()
  })
  socket.write(`POST ${pathname} HTTP/1.1\r\nHost: ${hostname}\r\nContent-Type: application/json\r\nContent-Length: ${declared}\r\n\r\n`)
  return { write: (text) => socket.write(text), came: () => came, answer: () => answer }
}

/** Asks the server three small things one after another: what it had to say to an earlier request has come by then. */
async function turns(): Promise<void> {
  for (let asked = 0; asked < 3; asked++) await ask('GET', '/api/health', '')
}

const REFUSED_RAW = expect.stringMatching(/^HTTP\/1\.1 413 [^]*\r\n\r\n\{"error":"The request body is larger than an export or a view request can be \(16 MB\)\."\}\n$/)

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'body-bound-'))
  running = await started()
  await running.workspace.create({ id: 'quay', name: 'Quay', ops: [{ op: 'addShape', concept: 'service', label: 'Orders' }] })
})

afterAll(async () => {
  await running.close()
  await rm(dir, { recursive: true, force: true })
})

beforeEach(() => {
  parser = vi.spyOn(JSON, 'parse')
  joiner = vi.spyOn(Buffer, 'concat')
})

afterEach(() => {
  parser.mockRestore()
  joiner.mockRestore()
  vi.useRealTimers()
})

describe('a request that carries no diagram reads its body under 16 MB', () => {
  it('refuses an export of one byte more in one fixed sentence, and parses none of it', async () => {
    expect(await ask('POST', EXPORT, padded(AS_TEXT, OVER))).toEqual(REFUSED)
    expect(longTextsParsed()).toBe(0)
    expect(longBodiesKept()).toBe(0)
    expect(TOO_LARGE_NO_DRAWING).not.toContain('max-body')
    expect(TOO_LARGE_NO_DRAWING).toContain('(16 MB)')
  })

  it('answers an export of 16 MB to the byte as the same export without its spaces', async () => {
    const short = await ask('POST', EXPORT, AS_TEXT)
    expect(short.status).toBe(200)
    expect(await ask('POST', EXPORT, padded(AS_TEXT, MOST_BODY_NO_DRAWING))).toEqual(short)
    expect(longTextsParsed()).toBe(1)
    expect(longBodiesKept()).toBe(1)
  })

  it('reads a list of view actions of 100,000 ids of 40 letters, written without a space', async () => {
    const ids = Array.from({ length: 5000 }, (_, at) => `crane-${String(at).padStart(34, '0')}`)
    const body = JSON.stringify({ actions: Array.from({ length: 20 }, () => ({ type: 'select', shapes: ids })) })
    expect(body.length).toBeGreaterThan(4_300_000)
    const answer = await ask('POST', VIEW, body)
    expect(answer.status).not.toBe(413)
    expect(parser.mock.calls.filter(([text]) => text === body)).toHaveLength(1)
  })

  it('reads a refused body that declares its length to its last byte before it answers, and keeps none of it', async () => {
    const sender = sending(EXPORT, OVER)
    sender.write(padded(AS_TEXT, OVER - 1))
    await turns()
    expect(sender.came()).toBe('')
    sender.write(' ')
    expect(await sender.answer()).toEqual(REFUSED_RAW)
    expect(longTextsParsed()).toBe(0)
    expect(longBodiesKept()).toBe(0)
  })

  it('answers a refused body of which no more comes once nothing has come for ten seconds', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const sender = sending(EXPORT, OVER)
    sender.write(AS_TEXT)
    await turns()
    vi.advanceTimersByTime(REFUSED_BODY_WAIT_MS - 1)
    await turns()
    expect(sender.came()).toBe('')
    vi.advanceTimersByTime(1)
    expect(await sender.answer()).toEqual(REFUSED_RAW)
    expect(REFUSED_BODY_WAIT_MS).toBe(10_000)
  })

  it('answers a body that declares more than the server takes at any door at once, while the clock stands', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const sender = sending(EXPORT, DEFAULT_MAX_BODY + 1)
    sender.write(AS_TEXT)
    expect(await sender.answer()).toEqual(REFUSED_RAW)
  })

  it('hands a script of one letter more than a script may weigh to the reader of scripts', async () => {
    const script = [{ at: 0, actions: [{ type: 'toast', message: 'x'.repeat(SCRIPT_BOUNDS.bytes) }] }]
    const answer = await ask('POST', EXPORT, JSON.stringify({ format: 'mp4', options: { what: 'recording', script } }))
    expect(answer.status).toBe(400)
    expect(answer.text).not.toContain(TOO_LARGE_NO_DRAWING)
  })

  it('refuses a body that declares no length as soon as it is one byte over, while its sender has not ended', async () => {
    expect(await ask('POST', EXPORT, padded(AS_TEXT, OVER), { ended: false })).toEqual(REFUSED)
    expect(longTextsParsed()).toBe(0)
  })

  it('reads a body that declares fewer bytes than are sent as the bytes that it declares, and parses nothing of the rest', async () => {
    expect(await firstLineOfRaw(EXPORT, AS_TEXT, ' '.repeat(OVER))).toBe('HTTP/1.1 200 OK')
    expect(longTextsParsed()).toBe(0)
  })

  it.each([
    ['what a tab reports', 'PUT', '{"view":{}}'],
    ['what a tab is asked to show', 'POST', '{"actions":[]}'],
  ])('holds %s to the same bound', async (_what, method, json) => {
    expect(await ask(method, VIEW, padded(json, OVER))).toEqual(REFUSED)
    expect(longTextsParsed()).toBe(0)
    expect(await ask(method, VIEW, padded(json, MOST_BODY_NO_DRAWING))).toEqual(await ask(method, VIEW, json))
    expect(longTextsParsed()).toBe(1)
  })

  it('answers in the sentence of the server where the server was started with a smaller bound', async () => {
    const small = await started(2000)
    try {
      const answer = await ask('POST', EXPORT, padded(AS_TEXT, 2001), { of: small })
      expect(answer.status).toBe(413)
      expect(answer.text).toContain('--max-body')
    } finally {
      await small.close()
    }
  })
})

describe('a request that may carry a diagram, pictures or a trace reads up to the bound of the server', () => {
  it.each([
    ['a new diagram', 'POST', '/api/diagrams', '{"name":"Pier"}'],
    ['a diagram saved whole', 'PUT', '/api/diagrams/pier', '{"name":"Pier"}'],
    ['operations', 'POST', '/api/diagrams/quay/ops', '{"ops":[]}'],
    ['a run', 'POST', '/api/diagrams/quay/runs', '{}'],
  ])('%s of one byte more than 16 MB is parsed', async (_what, method, pathname, json) => {
    expect((await ask(method, pathname, padded(json, OVER))).status).not.toBe(413)
    expect(longTextsParsed()).toBe(1)
  })
})
