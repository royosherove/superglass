import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { LONGEST_FOUND_ID } from '../src/api/fields'
import { Workspace } from '../server'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'
import { forgivingId, notAnIdSaid } from './where'

/*
 * A command that is given, as the id of a diagram, a text that can be the id of none: the same sentence at a
 * server and in a folder, the exit of a diagram that is not there, and nothing asked about a diagram. The server
 * is a stand-in of the test's own that keeps what it was asked.
 */

let standIn: Server
let address: string
let dir: string
let asked: string[] = []

beforeAll(async () => {
  standIn = createServer((req, res) => {
    const reply = (status: number, body: unknown): void => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    if (req.url === '/api/health') return reply(200, { ok: true, name: 'arch3d', api: 1, workspace: '/srv/nowhere', diagrams: 1, app: true })
    asked.push(`${req.method} ${req.url}`)
    reply(404, { error: 'There is no diagram called "that" in the workspace.' })
  })
  await new Promise<void>((resolve) => standIn.listen(0, '127.0.0.1', resolve))
  address = `http://127.0.0.1:${(standIn.address() as AddressInfo).port}`
  dir = await mkdtemp(path.join(tmpdir(), 'cli-id-asked-'))
  await new Workspace(dir).create({ id: 'shop', name: 'Shop' })
})

afterAll(async () => {
  await new Promise((resolve) => standIn.close(resolve))
  await rm(dir, { recursive: true, force: true })
})

beforeEach(() => {
  asked = []
})

async function command(args: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '{"from":"Till","to":"Bank"}\n',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: '/',
    home: '/',
  }
  const code = await run(args, io)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

const HALF_PAIR = String.fromCharCode(0xd800)

/** Texts that can be the id of no diagram, each by what it is. */
const NO_IDS: Record<string, string> = {
  'one letter more than an id has': 'a'.repeat(LONGEST_FOUND_ID + 1),
  '9,000 letters': 'a'.repeat(9000),
  '60,000 letters that read as a name': 'My diagram '.repeat(5000),
  'half a pair': `shop${HALF_PAIR}`,
  'a name with half a pair': `My shop ${HALF_PAIR}`,
}

describe('a text that can be the id of no diagram, given to a command', () => {
  for (const [what, id] of Object.entries(NO_IDS)) {
    it.each([['threats'], ['check'], ['live']])(`${what}: %s at a server says so, ends as for a diagram that is not there and asks nothing about a diagram`, async (verb) => {
      const ran = await command([verb, id, '--server', address])
      expect(ran).toEqual({ code: EXIT.notFound, out: '', err: expect.stringContaining(notAnIdSaid(id)) })
      expect(asked).toEqual([])
    })

    it.each([['threats'], ['check']])(`${what}: %s in a folder says the same`, async (verb) => {
      const ran = await command([verb, id, '--dir', dir])
      expect(ran).toEqual({ code: EXIT.notFound, out: '', err: expect.stringContaining(notAnIdSaid(id)) })
    })
  }

  it('an id as long as an id gets is asked, and a name finds its diagram as before', async () => {
    expect((await command(['threats', 'a'.repeat(LONGEST_FOUND_ID), '--server', address])).code).toBe(EXIT.notFound)
    expect(asked).toHaveLength(1)
    expect((await command(['threats', 'Shop', '--dir', dir])).code).toBe(EXIT.ok)
  })

  it('the one walk refuses before it is handed anything to do', () => {
    for (const id of Object.values(NO_IDS)) expect(() => forgivingId(id)).toThrow(notAnIdSaid(id))
    expect(forgivingId('Checkout flow').current()).toBe('checkout-flow')
  })
})
