import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { LONGEST_FOUND_ID } from '../src/api/fields'
import { slugify, Workspace } from '../server'
import { EXIT } from './errors'
import { notAnIdSaid } from './idCanBe'
import type { Io } from './io'
import { run } from './run'
import { forgivingId } from './where'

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
  await writeFile(path.join(dir, 'note.txt'), 'A note.\n')
})

afterAll(async () => {
  await new Promise((resolve) => standIn.close(resolve))
  await rm(dir, { recursive: true, force: true })
})

beforeEach(() => {
  asked = []
})

async function command(args: string[], typed = '{"from":"Till","to":"Bank"}\n'): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = []
  const err: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => typed,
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

/** Texts of dots alone, each by what it is: a part of an address that is only dots is read as a place, never as a name. */
const DOTS_ALONE: Record<string, string> = { 'one dot': '.', 'two dots': '..', 'three dots': '...', 'no text at all': '' }

/** Texts with a dot that are names all the same, each by what it is: `%2e` and `%2f` are a dot and a slash as an address codes them. */
const NAMES_WITH_A_DOT: Record<string, string> = { 'a dot and a space': '. ', 'a dot between spaces': ' . ', 'a coded dot': '%2e', 'a coded slash': '%2f', 'two coded dots': '%2e%2e' }

/** A command for each door of the command line that takes a diagram, with what it is typed on standard input; `ID` stands where the diagram goes. */
const DOORS: Array<[door: string, args: string[], typed?: string]> = [
  ['show', ['show', 'ID']],
  ['outline', ['outline', 'ID']],
  ['check', ['check', 'ID']],
  ['threats', ['threats', 'ID']],
  ['response', ['response', 'ID']],
  ['factory', ['factory', 'ID']],
  ['scenarios', ['scenarios', 'ID']],
  ['open', ['open', 'ID', '--print']],
  ['view', ['view', 'ID']],
  ['scaffold', ['scaffold', 'ID', '--dry-run']],
  ['export', ['export', 'ID', '--format', 'json', '--out', '/srv/nowhere/shop.json']],
  ['screenshot', ['screenshot', 'ID', '--out', '/srv/nowhere/shop.png']],
  ['run', ['run', 'ID']],
  ['undo', ['undo', 'ID']],
  ['delete', ['delete', 'ID']],
  ['apply', ['apply', 'ID', '-'], '[{"op":"addShape","label":"Till"}]'],
  ['add-layer', ['add-layer', 'ID', 'Back office']],
  ['rename-layer', ['rename-layer', 'ID', 'Base', 'Front']],
  ['add-shape', ['add-shape', 'ID', '--kind', 'box', '--label', 'Till']],
  ['connect', ['connect', 'ID', 'Till', 'Bank']],
  ['update-connector', ['update-connector', 'ID', 'Till', 'Bank', '--label', 'pays']],
  ['explode', ['explode', 'ID', 'Till']],
  ['layout', ['layout', 'ID']],
  ['sankey', ['sankey', 'ID', '-'], 'Till, Bank, 40\n'],
  ['scenario', ['scenario', 'ID', 'A day', '--remove']],
  ['view 2d', ['view', 'ID', '2d']],
  ['live', ['live', 'ID']],
  ['files add', ['files', 'add', 'NOTE', '--diagram', 'ID']],
]

/** The doors that read what they are given as an id and nothing else: the others read a text of dots as the path of a file. */
const READ_AN_ID_ALONE = ['view', 'view 2d', 'live']

const forRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Whether an address that was asked is of a route of the diagram that `id` names: by the id as it was given, or by the id that a name of those letters is given. */
function isOfItsOwnDiagram(asking: string, id: string): boolean {
  const names = /[a-z0-9]/i.test(id) ? [id, slugify(id)] : [id]
  return new RegExp(`^[A-Z]+ /api/diagrams/(?:${names.map((name) => forRegExp(encodeURIComponent(name))).join('|')})(?:[/?]|$)`).test(asking)
}

describe('a text of dots, given to a command as the id of a diagram', () => {
  const given = (args: string[], id: string): string[] => [...args.map((arg) => (arg === 'ID' ? id : arg === 'NOTE' ? path.join(dir, 'note.txt') : arg)), '--server', address]

  for (const [what, id] of Object.entries(DOTS_ALONE)) {
    it.each(DOORS)(`${what}: %s asks the server nothing`, async (_door, args, typed) => {
      expect((await command(given(args, id), typed)).code).not.toBe(EXIT.ok)
      expect(asked).toEqual([])
    })

    it.each(DOORS.filter(([door]) => READ_AN_ID_ALONE.includes(door)))(`${what}: %s says that it can be the id of no diagram`, async (_door, args, typed) => {
      expect(await command(given(args, id), typed)).toEqual({ code: EXIT.notFound, out: '', err: expect.stringContaining(notAnIdSaid(id)) })
    })
  }

  for (const [what, id] of Object.entries(NAMES_WITH_A_DOT)) {
    it.each(DOORS)(`${what}: %s asks about a diagram of that name and about nothing else`, async (_door, args, typed) => {
      expect((await command(given(args, id), typed)).code).not.toBe(EXIT.ok)
      expect(asked.filter((asking) => !asking.startsWith('POST /api/files?') && !isOfItsOwnDiagram(asking, id))).toEqual([])
    })
  }

  it('the doors that read an id alone do ask about a name with a dot', async () => {
    await command(['view', '%2e', '--server', address])
    expect(asked).toEqual(['GET /api/diagrams/2e/ui', 'GET /api/diagrams/%252e/ui'])
  })

  it('what the command line refuses before it asks, a workspace refuses too', async () => {
    const workspace = new Workspace(dir)
    for (const id of Object.values(DOTS_ALONE)) await expect(workspace.get(id)).rejects.toThrow('There is no diagram called')
    for (const id of ['.', '..', '...']) expect(() => forgivingId(id)).toThrow(notAnIdSaid(id))
  })
})
