import { mkdir, mkdtemp, rm, stat, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import { connect } from 'node:net'
import type { Socket } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { LIVE_MOST_LENGTH, LIVE_NOT_JSON, LIVE_POSTS_A_SECOND, LIVE_TOO_LARGE } from '../src/api/liveMessage'
import { startServer } from './app'
import type { RunningServer } from './app'
import { LIVE_NOT_FROM_HERE, LIVE_TOO_MANY } from './live'
import { follow as followStream } from './testing/follow'

/**
 * The way in for live events, end to end over HTTP: `POST /api/diagrams/<id>/live` (./live.ts). Every answer in
 * the order the route gives them, what reaches a follower of the diagram's stream, and what does not happen.
 */

let root: string
let running: RunningServer
let base: string
let host: string

/** The route counts messages by the clock's second: the tests hold the clock, and each begins a second later. */
let clock = Date.UTC(2030, 0, 1)

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-live-'))
  const appDir = path.join(root, 'app')
  await mkdir(appDir, { recursive: true })
  await writeFile(path.join(appDir, 'index.html'), '<!doctype html><html><head><title>Superglass test app</title></head><body></body></html>')
  running = await startServer({ dir: path.join(root, 'diagrams'), port: 0, appDir })
  base = running.url
  host = new URL(base).host
  for (const id of ['line', 'quiet', 'flood', 'slow']) {
    const made = await send('POST', '/api/diagrams', { body: JSON.stringify({ id, name: id, ops: [{ op: 'addShape', label: 'Planner' }, { op: 'addShape', label: 'Orders' }, { op: 'connect', from: 'Planner', to: 'Orders' }] }) })
    expect(made.status, JSON.stringify(made.body)).toBe(201)
  }
})

afterAll(async () => {
  await running.close()
  await rm(root, { recursive: true, force: true })
})

beforeEach(() => {
  clock += 1000
  // Only the clock: the server's sockets and the tests' own waits go by real timers.
  vi.useFakeTimers({ toFake: ['Date'], now: clock })
})

afterEach(() => {
  vi.useRealTimers()
})

interface Answer {
  status: number
  body: any
}

interface Sending {
  headers?: Record<string, string>
  /** The body as it goes on the wire. */
  body?: string
  /** Declares this length and then sends `body` alone, never ending the request: an answer proves the rest was not waited for. */
  declares?: number
}

/** One request with every header as written (a page's `Origin` and `Sec-Fetch-Site` too). */
function send(method: string, pathname: string, { headers = {}, body, declares }: Sending = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const req = request(base + pathname, { method, headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(declares === undefined ? {} : { 'Content-Length': String(declares) }), ...headers } }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => {
        resolve({ status: res.statusCode ?? 0, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) })
        req.destroy()
      })
    })
    req.on('error', reject)
    if (declares === undefined) req.end(body)
    else req.write(body ?? '')
  })
}

const live = (id: string, message: unknown, headers: Record<string, string> = {}): Promise<Answer> =>
  send('POST', `/api/diagrams/${id}/live`, { body: typeof message === 'string' ? message : JSON.stringify(message), headers })

/** A follower of a diagram's stream on this test's server, read one event at a time. */
const follow = (id: string, client = '') => followStream(base, id, client)

/** A follower that asks for the stream and then reads nothing of it, until it is told to. */
function followWithoutReading(id: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = connect(Number(new URL(base).port), '127.0.0.1', () => {
      socket.pause()
      socket.write(`GET /api/diagrams/${id}/events HTTP/1.1\r\nHost: ${host}\r\n\r\n`, () => resolve(socket))
    })
    socket.on('error', reject)
  })
}

const EVENT = { from: 'Planner', to: 'Orders' }

describe('POST /api/diagrams/<id>/live passes a message on', () => {
  it('to every follower of the diagram, as the event "live" with a list of events and who sent them', async () => {
    const tab = await follow('line', 'browser-abc123')
    const script = await follow('line')
    try {
      const one = await live('line', EVENT, { 'X-Superglass-Client': 'cli' })
      expect(one).toEqual({ status: 200, body: { id: 'line', tabs: 1, events: 1, skipped: 0 } })
      // One event is passed on as a list of one: the page's door takes a list.
      expect(await tab.next()).toEqual({ event: 'live', data: { id: 'line', events: [EVENT], by: 'cli' } })
      expect(await script.next()).toEqual({ event: 'live', data: { id: 'line', events: [EVENT], by: 'cli' } })

      const many = await live('line', [EVENT, { node: 'Planner' }])
      expect(many.body).toEqual({ id: 'line', tabs: 1, events: 2, skipped: 0 })
      expect(await tab.next()).toEqual({ event: 'live', data: { id: 'line', events: [EVENT, { node: 'Planner' }], by: 'api' } })
    } finally {
      tab.close()
      script.close()
    }
  })

  it('reads nothing of an event: a name that is in no diagram, a field nobody knows and a value that is no event go on as they came', async () => {
    const tab = await follow('line', 'browser-abc123')
    try {
      const odd = [{ from: 'Nobody', to: 7, extra: '<b>x</b>' }, 12, null]
      expect((await live('line', odd)).body).toMatchObject({ events: 3, tabs: 1 })
      expect((await tab.next()).data.events).toEqual(odd)
    } finally {
      tab.close()
    }
  })

  it('with nobody following: answered, with no tab, and nothing waits for one', async () => {
    expect(await live('quiet', EVENT)).toEqual({ status: 200, body: { id: 'quiet', tabs: 0, events: 1, skipped: 0 } })
    const late = await follow('quiet', 'browser-late00')
    try {
      await live('quiet', { node: 'Orders' })
      expect((await late.next()).data.events).toEqual([{ node: 'Orders' }])
    } finally {
      late.close()
    }
  })

  it('and writes nothing: the revision, the file and the stream of changes are as they were', async () => {
    const file = path.join(root, 'diagrams', 'line.superglass.json')
    const before = { revision: (await send('GET', '/api/diagrams/line')).body.revision, written: (await stat(file)).mtimeMs }
    const other = await follow('line')
    try {
      for (let i = 0; i < 5; i++) expect((await live('line', [EVENT, EVENT])).status).toBe(200)
      // What follows the five messages on the stream is this action, and no "change" stands between them.
      await send('POST', '/api/diagrams/line/ui', { body: JSON.stringify({ actions: [{ type: 'toast', message: 'after' }] }) })
      const seen: string[] = []
      while (seen.at(-1) !== 'ui') seen.push((await other.next()).event)
      expect(seen).toEqual(['live', 'live', 'live', 'live', 'live', 'ui'])
    } finally {
      other.close()
    }
    expect((await send('GET', '/api/diagrams/line')).body.revision).toBe(before.revision)
    expect((await stat(file)).mtimeMs).toBe(before.written)
    // Nothing to take back: a live event was never a step.
    expect((await send('POST', '/api/diagrams/line/undo')).body.error).toContain('There is nothing to undo')
  })
})

describe('POST /api/diagrams/<id>/live refuses, in this order', () => {
  it('another method', async () => {
    const answer = await send('GET', '/api/diagrams/line/live')
    expect(answer.status).toBe(405)
    expect(answer.body.error).toBe('GET is not supported here. Use POST.')
  })

  it('a page of another origin, in the words every route says to it', async () => {
    const page = { Origin: 'https://example.com' }
    const here = await live('line', EVENT, page)
    const ops = await send('POST', '/api/diagrams/line/ops', { body: JSON.stringify({ ops: [] }), headers: page })
    expect(here.status).toBe(403)
    expect(here.body.error).toBe('Requests from https://example.com are not allowed: this API is for pages and programs on this machine.')
    expect(ops).toEqual(here)
  })

  it('a page of another local port, which the other routes answer as before', async () => {
    const page = { Origin: 'http://localhost:9999' }
    const here = await live('line', EVENT, page)
    expect(here.status).toBe(403)
    expect(here.body.error).toBe(LIVE_NOT_FROM_HERE)
    expect((await live('line', EVENT, { 'Sec-Fetch-Site': 'cross-site' })).status).toBe(403)
    expect((await send('POST', '/api/diagrams/line/ops', { body: JSON.stringify({ ops: [] }), headers: page })).status).toBe(200)
    // The app this server serves, and a program, which sends neither header.
    expect((await live('line', EVENT, { Origin: base, 'Sec-Fetch-Site': 'same-origin' })).status).toBe(200)
    expect((await live('line', EVENT)).status).toBe(200)
  })

  it('a diagram the workspace does not hold, however often it is asked: what is not there is never counted', async () => {
    const answers = await Promise.all(Array.from({ length: LIVE_POSTS_A_SECOND + 10 }, () => live('nowhere', EVENT)))
    expect(new Set(answers.map((answer) => answer.status))).toEqual(new Set([404]))
    expect(answers[0].body.error).toBe('There is no diagram called "nowhere" in the workspace.')
  })

  it('the message after the fiftieth of a second for one diagram, without reading its body', async () => {
    for (let i = 0; i < LIVE_POSTS_A_SECOND; i++) expect((await live('line', EVENT)).status).toBe(200)
    const over = await live('line', EVENT)
    expect(over.status).toBe(429)
    expect(over.body.error).toBe(LIVE_TOO_MANY)
    expect(LIVE_TOO_MANY).toBe('Too many live messages for one diagram: 50 a second at the most. Put several events in one message.')
    // A body that never comes to its end: the answer is there all the same, so nothing of it was waited for.
    expect((await send('POST', '/api/diagrams/line/live', { body: '[{"from":"Planner"', declares: 4000 })).status).toBe(429)
    // The bound is one diagram's: another is passed on in the same second, and this one in the next.
    expect((await live('quiet', EVENT)).status).toBe(200)
    vi.setSystemTime(clock + 1000)
    clock += 1000
    expect((await live('line', EVENT)).status).toBe(200)
  })

  it('a body over a million bytes, in the feed\'s words and with no word of --max-body', async () => {
    const large = await live('line', JSON.stringify({ node: 'x'.repeat(LIVE_MOST_LENGTH) }))
    expect(large.status).toBe(413)
    expect(large.body.error).toBe(LIVE_TOO_LARGE)
    expect(JSON.stringify(large.body)).not.toContain('max-body')
    // Declared too large: answered before any of it is read.
    expect((await send('POST', '/api/diagrams/line/live', { body: '[', declares: LIVE_MOST_LENGTH + 1 })).status).toBe(413)
    // A million bytes to the byte is a message.
    const filler = 'x'.repeat(LIVE_MOST_LENGTH - '{"node":""}'.length)
    expect((await live('line', `{"node":"${filler}"}`)).status).toBe(200)
  })

  it('a body that is not JSON, in the feed\'s words', async () => {
    for (const text of ['hello', '', '{"from":']) {
      const answer = await live('line', text)
      expect(answer.status, text).toBe(400)
      expect(answer.body.error, text).toBe(LIVE_NOT_JSON)
    }
  })
})

describe('POST /api/diagrams/<id>/live under a flood', () => {
  it('answers every message with 200 or 429, and passes on no more than a second may hold', async () => {
    const batch = Array.from({ length: 500 }, () => EVENT)
    const first = await Promise.all(Array.from({ length: 20 }, () => live('flood', batch)))
    expect(first.map((answer) => answer.status)).toEqual(Array.from({ length: 20 }, () => 200))
    expect(first[0].body).toEqual({ id: 'flood', tabs: 0, events: 500, skipped: 0 })
    const then = await Promise.all(Array.from({ length: 100 }, () => live('flood', EVENT)))
    const statuses = then.map((answer) => answer.status)
    expect(statuses.filter((status) => status === 200)).toHaveLength(LIVE_POSTS_A_SECOND - 20)
    expect(statuses.filter((status) => status === 429)).toHaveLength(100 - (LIVE_POSTS_A_SECOND - 20))
  })

  it('skips a follower that does not read, counts the skip, and writes to it again once it reads', async () => {
    const idle = await followWithoutReading('slow')
    const reader = await follow('slow', 'browser-reads0')
    // A tab reads as messages come: this one counts what reached it while the other takes nothing.
    let reached = 0
    const reading = (async () => {
      for (;;) if ((await reader.next()).event === 'live') reached++
    })().catch(() => undefined)
    try {
      // Nearly a megabyte a message: the follower's line fills, and then the server keeps no more for it.
      const heavy = [{ node: 'x'.repeat(LIVE_MOST_LENGTH - 100) }]
      let posts = 0
      let skipped = 0
      while (skipped === 0 && posts < 200) {
        if (posts > 0 && posts % LIVE_POSTS_A_SECOND === 0) vi.setSystemTime((clock += 1000))
        const answer = await live('slow', heavy)
        expect(answer.status).toBe(200)
        skipped = answer.body.skipped
        posts++
      }
      expect(skipped).toBe(1)
      // From here on nothing more is written to it, so nothing more is held for it, however long it stays away.
      vi.setSystemTime((clock += 1000))
      for (let i = 0; i < 30; i++) expect((await live('slow', heavy)).body).toMatchObject({ skipped: 1, tabs: 1 })
      // The follower that reads got every one of them.
      await vi.waitFor(() => expect(reached).toBe(posts + 30), 20_000)

      // It reads again: what it is handed is what stood in its line when it stopped reading, and none of the
      // thirty megabytes that came while it was away. Nothing was kept for it, so the server did not grow by it.
      let handed = 0
      idle.on('data', (chunk: Buffer) => (handed += chunk.length))
      idle.resume()
      await vi.waitFor(async () => {
        vi.setSystemTime((clock += 1000))
        expect((await live('slow', EVENT)).body).toMatchObject({ skipped: 0 })
      }, 20_000)
      expect(handed).toBeLessThan((posts + 3) * LIVE_MOST_LENGTH)
    } finally {
      idle.destroy()
      reader.close()
      await reading
    }
  })
})
