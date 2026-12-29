import * as fs from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { startServer } from '../../server/app'
import { startStandIn } from '../../server/outsideStandIn'
import type { StandIn } from '../../server/outsideStandIn'
import { HELLO } from '../../server/packInstall/testing/laid'
import { holdsWritten, treeOf, withoutPage } from '../../server/packInstall/testing/trees'
import { WRITE_SAYS } from '../../server/packInstall/write'
import { repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import { EXIT } from '../errors'
import { run } from '../run'

/**
 * The packs of one install as `superglass pack install` writes them and as the install window does, which asks
 * `POST /api/pack-install`: the same folder of the same repository into two workspaces that hold the same. What
 * lies in both afterwards is the same, and so are the four lists that both answer. A stand-in for the internet
 * answers in GitHub's place (server/outsideStandIn.ts): no row here reaches a network.
 */

const outside = vi.hoisted(() => ({ parts: {} }))
vi.mock('../../server/outside', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../server/outside')>()
  return { ...real, getOutside: (...handed: Parameters<typeof real.getOutside>) => real.getOutside(handed[0], handed[1], outside.parts, handed[3]) }
})

/** The pack whose name a file takes in `packs/` right before the writer comes to it, so that the writer refuses it. */
const taken = vi.hoisted(() => ({ id: null as string | null }))
vi.mock('../../server/packInstall/write', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../server/packInstall/write')>()
  return {
    ...real,
    writePack: async (...handed: Parameters<typeof real.writePack>) => {
      const [{ workspace }, { row }] = handed
      if (row.id === taken.id) fs.writeFileSync(path.join(workspace, 'packs', row.id), 'in the way')
      return real.writePack(...handed)
    },
  }
})

const SETS = 'octo/shapes/sets@main'
const TREE = treeOf(HELLO)
/** The example pack under another name of its own: an install of the example replaces it. */
const BEFORE = String(TREE['superglass-pack.json']).replace('Hello pack', 'Hello before')

let root: string
let standIn: StandIn
let made = 0

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-alike-'))
  standIn = await startStandIn()
  outside.parts = standIn.parts
  const zip = Buffer.from(await (await repositoryZip({ sets: { a: TREE, b: TREE, c: TREE } })).arrayBuffer())
  standIn.answerWith((_asked, response) => {
    response.writeHead(200, { 'content-type': 'application/zip' })
    response.end(zip)
  })
})

beforeEach(() => {
  taken.id = null
})

afterAll(async () => {
  await standIn.close()
  fs.rmSync(root, { recursive: true, force: true })
})

function fresh(name: string): string {
  made += 1
  const folder = path.join(root, `${name}-${made}`)
  fs.mkdirSync(folder)
  return folder
}

/** A workspace in which another pack stands under each of these ids, and in which no note of where a pack came from can be kept. */
function workspaceWith(...ids: string[]): string {
  const packs = path.join(fresh('ws'), 'packs')
  fs.mkdirSync(packs)
  fs.writeFileSync(path.join(packs, '.origin'), 'a file')
  for (const id of ids) {
    fs.cpSync(HELLO, path.join(packs, id), { recursive: true })
    fs.writeFileSync(path.join(packs, id, 'superglass-pack.json'), BEFORE)
  }
  return path.dirname(packs)
}

/** A text without what differs from one install to the next: the workspace, and the moment and the four letters in the name of a folder of `packs/.removed`. */
const plain = (text: string, workspace: string): string => text.replaceAll(workspace, '').replace(/(\.removed[\\/])\d{8}T\d{6}Z-[0-9a-f]{4}/g, '$1then')

/** Every name in a folder, each file with its bytes. */
const holds = (folder: string): string[] =>
  (fs.readdirSync(folder, { recursive: true }) as string[]).map((name) => {
    const at = path.join(folder, name)
    return fs.lstatSync(at).isDirectory() ? `${name}/` : `${name} ${fs.readFileSync(at).toString('base64')}`
  })
/** Every name in `packs/` of a workspace, each file with its bytes, in the order of the names without what differs. */
const lies = (workspace: string): string[] => holds(path.join(workspace, 'packs')).map((line) => plain(line, workspace)).sort()

interface Lists {
  installed: unknown
  replaced: unknown
  notInstalled: unknown
  originNotKept: unknown
}

/** The four lists of an answer, in the order in which it says them. */
const listsOf = (answer: Record<string, unknown>, workspace: string): Lists => {
  const lists = Object.entries(answer).filter(([name]) => ['installed', 'replaced', 'notInstalled', 'originNotKept'].includes(name))
  return JSON.parse(plain(JSON.stringify(Object.fromEntries(lists)), workspace)) as Lists
}

/** What the command prints after its list of the packs, and how it ends. */
async function byCommand(workspace: string, ...options: string[]): Promise<{ code: number; out: string }> {
  const out: string[] = []
  const code = await run(['pack', 'install', SETS, '--dir', workspace, '--yes', '--replace', ...options], { out: (text) => out.push(text), err: () => undefined, outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root })
  return { code, out: out.at(-1) ?? '' }
}

/** The window installs every pack that its look showed: what the route answers. */
async function byWindow(workspace: string): Promise<{ status: number; body: Record<string, unknown> }> {
  const appDir = fresh('app')
  fs.writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><title>test app</title>')
  const server = await startServer({ dir: workspace, port: 0, appDir })
  const { hostname, port, host } = new URL(server.url)
  const asked = (sent: unknown): Promise<{ status: number; body: Record<string, unknown> }> =>
    new Promise((resolve, reject) => {
      const headers = { Host: host, Origin: server.url, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' }
      const sending = request({ hostname, port, path: '/api/pack-install', method: 'POST', headers, agent: false }, (response) => {
        const parts: Buffer[] = []
        response.on('data', (part: Buffer) => parts.push(part))
        response.on('end', () => resolve({ status: response.statusCode ?? 0, body: JSON.parse(Buffer.concat(parts).toString('utf8')) as Record<string, unknown> }))
      })
      sending.on('error', reject)
      sending.end(JSON.stringify(sent))
    })
  try {
    const { body } = await asked({ address: SETS })
    return await asked({ word: body.word, write: (body.packs as { id: string; does: string }[]).map(({ id, does }) => ({ id, does })) })
  } finally {
    await server.close()
  }
}

/** One install by each of the two doors, into two workspaces of `workspaceWith`, and the text of the command for a third. */
async function byBoth(...standing: string[]) {
  const [said, listed, shown] = [workspaceWith(...standing), workspaceWith(...standing), workspaceWith(...standing)]
  const text = await byCommand(said)
  const json = await byCommand(listed, '--json')
  const answered = await byWindow(shown)
  return {
    text: plain(text.out, said).split('\n'),
    codes: [text.code, json.code, answered.status],
    lists: [listsOf(JSON.parse(json.out) as Record<string, unknown>, listed), listsOf(answered.body, shown)],
    lie: [said, listed, shown].map(lies),
  }
}

const REPLACED = (id: string): { id: string; to: string } => ({ id, to: `/packs/.removed/then/${id}` })
const SAID = (id: string): string[] => [`Installed "${id}".`, `  The pack it replaced is now in "/packs/.removed/then/${id}".`, '  Where it came from was not kept: the list of packs will not say it.']

describe('the packs of one install, by the command and by the window', () => {
  it('stop at the second of three where that one cannot be written: the first stands, the third is not tried, and both say so in the same four lists', async () => {
    taken.id = 'b'
    const { text, codes, lists, lie } = await byBoth('a')

    const expected: Lists = { installed: ['a'], replaced: [REPLACED('a')], notInstalled: [{ id: 'b', why: WRITE_SAYS.moved }, { id: 'c', why: 'Not tried: the pack before it was not installed.' }], originNotKept: ['a'] }
    expect(lists.map((answered) => JSON.stringify(answered))).toEqual([JSON.stringify(expected), JSON.stringify(expected)])
    expect(codes).toEqual([EXIT.failed, EXIT.failed, 409])
    expect(text).toEqual([...SAID('a'), `"b" was not installed: ${WRITE_SAYS.moved}`, 'Not tried after it: "c".'])

    expect([lie[1], lie[2]]).toEqual([lie[0], lie[0]])
    const of = (under: string): string[] => lie[0].filter((name) => name.startsWith(`${under}/`) && name !== `${under}/`).map((name) => name.slice(under.length + 1))
    expect(of('a')).toEqual(withoutPage(holdsWritten(HELLO)))
    expect(of('.removed/then/a')).toContain(`superglass-pack.json ${Buffer.from(BEFORE).toString('base64')}`)
    expect(lie[0].filter((name) => !/^(a|\.removed)\//.test(name)).map((name) => name.split(' ')[0])).toEqual(['.origin', 'b'])
  })

  it('are written one after another where each can be: what the command says of a pack stands together, before the next one', async () => {
    const { text, codes, lists, lie } = await byBoth('a', 'c')

    const expected: Lists = { installed: ['a', 'b', 'c'], replaced: [REPLACED('a'), REPLACED('c')], notInstalled: [], originNotKept: ['a', 'b', 'c'] }
    expect(lists.map((answered) => JSON.stringify(answered))).toEqual([JSON.stringify(expected), JSON.stringify(expected)])
    expect(codes).toEqual([EXIT.ok, EXIT.ok, 200])
    const [installedB, , notKeptB] = SAID('b')
    expect(text).toEqual([...SAID('a'), installedB, notKeptB, ...SAID('c'), '3 packs installed. If the app is open, go back to its window: it shows the packs.'])
    expect([lie[1], lie[2]]).toEqual([lie[0], lie[0]])
  })
})
