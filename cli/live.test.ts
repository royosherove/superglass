import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/**
 * `superglass live`: live events from standard input, passed on through the server. The server here is a stand-in
 * of the test's own, which answers each message as the test says and keeps what it was sent; the real route is
 * held by server/live.test.ts.
 */

interface Post {
  id: string
  client: string | undefined
  events: unknown[]
}

let standIn: Server
let address: string
let posts: Post[] = []
/** What the stand-in answers the next messages, first to last; when it runs out, every message is passed on to one tab. */
let answers: Array<{ status: number; body: unknown }> = []

beforeAll(async () => {
  standIn = createServer((req, res) => {
    const reply = (status: number, body: unknown): void => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    if (req.url === '/api/health') return reply(200, { ok: true, name: 'arch3d', api: 1, workspace: '/nowhere', diagrams: 1, app: true })
    const id = /^\/api\/diagrams\/([^/]+)\/live$/.exec(req.url ?? '')?.[1]
    if (req.method !== 'POST' || id === undefined) return reply(404, { error: `There is no ${req.method} ${req.url}.` })
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      if (id === 'gone') return reply(404, { error: 'There is no diagram called "gone" in the workspace.' })
      const events = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown[]
      posts.push({ id, client: req.headers['x-superglass-client'] as string | undefined, events })
      const answer = answers.shift() ?? { status: 200, body: { id, tabs: 1, events: events.length, skipped: 0 } }
      reply(answer.status, answer.body)
    })
  })
  await new Promise<void>((resolve) => standIn.listen(0, '127.0.0.1', resolve))
  address = `http://127.0.0.1:${(standIn.address() as AddressInfo).port}`
})

afterAll(async () => {
  await new Promise((resolve) => standIn.close(resolve))
})

beforeEach(() => {
  posts = []
  answers = []
})

async function live(stdin: string, args: string[] = ['line']): Promise<{ code: number; out: string; err: string[]; json: () => any }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => stdin,
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: '/',
    home: '/',
  }
  const code = await run(['live', ...args, '--server', address], io)
  return { code, out: out.join('\n'), err, json: () => JSON.parse(out.join('\n')) }
}

const nobody = (events: number) => ({ status: 200, body: { id: 'line', tabs: 0, events, skipped: 0 } })
const tooMany = { status: 429, body: { error: 'Too many live messages for one diagram: 50 a second at the most. Put several events in one message.' } }

describe('superglass live', () => {
  it('passes one event on as a list, under the command line\'s name, and says how many went to how many tabs', async () => {
    const ran = await live('{"from":"Planner","to":"Orders"}\n')
    expect(ran).toMatchObject({ code: EXIT.ok, out: 'Passed 1 event on to 1 tab.', err: [] })
    expect(posts).toEqual([{ id: 'line', client: 'cli', events: [{ from: 'Planner', to: 'Orders' }] }])
  })

  it('reads one JSON value a line: an event, or a list of events; an empty line is passed over', async () => {
    const ran = await live('{"node":"A"}\r\n\n   \n[{"node":"B"},{"from":"A","to":"B","count":3}]\n{"node":"C"}')
    expect(ran.out).toBe('Passed 4 events on to 1 tab.')
    expect(posts.map((post) => post.events)).toEqual([[{ node: 'A' }, { node: 'B' }, { from: 'A', to: 'B', count: 3 }, { node: 'C' }]])
  })

  it('reads nothing of an event: what the app would ignore is sent on for the app to say so', async () => {
    await live('{"from":"Nobody"}\n7\n')
    expect(posts[0].events).toEqual([{ from: 'Nobody' }, 7])
  })

  it('names a line that is not JSON on standard error by its number, and goes on with the rest', async () => {
    const ran = await live('{"node":"A"}\nnot json\n{"node":"B"}\n{"node":\n')
    expect(ran.err).toEqual(['Line 2 is not JSON: it was passed over.', 'Line 4 is not JSON: it was passed over.'])
    expect(ran).toMatchObject({ code: EXIT.ok, out: 'Passed 2 events on to 1 tab. 2 were dropped.' })
    expect(posts[0].events).toEqual([{ node: 'A' }, { node: 'B' }])
  })

  it('puts at the most 500 events in one message, one message after another', async () => {
    const lines = Array.from({ length: 1201 }, (_, i) => `{"node":"n${i}"}`).join('\n')
    const ran = await live(lines)
    expect(posts.map((post) => post.events.length)).toEqual([500, 500, 201])
    expect(posts[2].events.at(-1)).toEqual({ node: 'n1200' })
    expect(ran.out).toBe('Passed 1201 events on to 1 tab.')
  })

  it('cuts a line whose list alone is longer than one message takes: no message holds more than 500 events', async () => {
    const ran = await live(`${JSON.stringify(Array.from({ length: 1201 }, (_, i) => ({ node: `n${i}` })))}\n{"node":"last"}\n`)
    expect(posts.map((post) => post.events.length)).toEqual([500, 500, 202])
    expect(posts[1].events[0]).toEqual({ node: 'n500' })
    expect(posts[2].events.at(-1)).toEqual({ node: 'last' })
    expect(ran.out).toBe('Passed 1202 events on to 1 tab.')
  })

  it('says a refused message once in the server\'s own sentence, drops its events, counts them and goes on', async () => {
    answers = [tooMany, tooMany]
    const lines = Array.from({ length: 1201 }, (_, i) => `{"node":"n${i}"}`).join('\n')
    const ran = await live(lines)
    expect(ran.err).toEqual([tooMany.body.error])
    expect(ran).toMatchObject({ code: EXIT.ok, out: 'Passed 201 events on to 1 tab. 1000 were dropped.' })
    expect(posts).toHaveLength(3)
  })

  it('exits 5 when no message reached a tab, and says once that nobody has the diagram open', async () => {
    answers = [nobody(500), nobody(1)]
    const ran = await live(Array.from({ length: 501 }, () => '{"node":"A"}').join('\n'))
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.out).toBe('Passed 501 events on to 0 tabs.')
    expect(ran.err).toEqual(['Nobody has "line" open in the app, so nobody sees the events. Open it with: npx superglass open "line"'])
  })

  it('exits 5 as well when every message was refused, and says nothing of who has the diagram open: no answer said', async () => {
    answers = [tooMany]
    const ran = await live('{"node":"A"}\n')
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.out).toBe('No event was passed on. 1 was dropped.')
    // The server's sentence alone: a tab may well have the diagram open, and "superglass open" would open a second window.
    expect(ran.err).toEqual([tooMany.body.error])
  })

  it('says that nobody has the diagram open when one message was answered so, though another was refused', async () => {
    answers = [tooMany, nobody(1)]
    const ran = await live(Array.from({ length: 501 }, () => '{"node":"A"}').join('\n'))
    expect(ran.code).toBe(EXIT.unavailable)
    expect(ran.out).toBe('Passed 1 event on to 0 tabs. 500 were dropped.')
    expect(ran.err).toEqual([tooMany.body.error, 'Nobody has "line" open in the app, so nobody sees the events. Open it with: npx superglass open "line"'])
  })

  it('ends as every command ends for a diagram that is not there', async () => {
    const ran = await live('{"node":"A"}\n', ['gone'])
    expect(ran.code).toBe(EXIT.notFound)
    expect(ran.err.join('\n')).toContain('There is no diagram called "gone" in the workspace.')
  })

  it('says how to send an event when standard input holds none', async () => {
    const ran = await live('\n\n')
    expect(ran.code).toBe(EXIT.usage)
    expect(ran.err.join('\n')).toContain('No event came on standard input.')
    expect(posts).toEqual([])
  })

  it('says in its help that the events go when the input has ended, and what a stream does meanwhile', async () => {
    const ran = await live('', ['--help'])
    expect(ran.out).toContain('The events are sent when standard input has ended')
    expect(ran.out).toContain('Exit status: 0 when a tab got events, 5 when none did')
  })

  it('with --json holds what it would have said, and prints nothing else', async () => {
    answers = [nobody(1)]
    const ran = await live('{"node":"A"}\nbroken\n', ['line', '--json'])
    expect(ran.err).toEqual([])
    expect(ran.json()).toEqual({
      id: 'line',
      server: address,
      events: 1,
      tabs: 0,
      dropped: 1,
      warnings: ['Line 2 is not JSON: it was passed over.', 'Nobody has "line" open in the app, so nobody sees the events. Open it with: npx superglass open "line"'],
    })
  })
})
