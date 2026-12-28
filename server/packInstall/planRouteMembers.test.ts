import { createHash } from 'node:crypto'
import * as fs from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { EXIT } from '../../cli/errors'
import type { Io } from '../../cli/io'
import { run } from '../../cli/run'
import { EXTENSION_LIMITS } from '../../src/extend/format'
import { MEMBER_SAYS_MOST } from '../../src/extend/packs/install'
import { PACK_FILE, PACK_LIMITS } from '../../src/extend/packs/manifest'
import { ORIGIN_FOLDER } from '../../src/extend/packs/origin'
import { IN_WORKSPACE_FIRST, NOTHING_KEPT, NOT_ADDED_FIRST, SAME_ADDED, checkedFirst, firings } from '../../src/extend/packs/testing/potteryMembers'
import { fileEndsRead } from '../../src/model/fileEnds'
import { repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import type { Held } from '../../src/solid/model/testing/repositoryZip'
import { startServer } from '../app'
import { ExtensionShelf } from '../extensions'
import type { RunningServer } from '../app'
import { startStandIn } from '../outsideStandIn'
import type { StandIn } from '../outsideStandIn'
import { PACKS_FOLDER } from '../packs'
import { EXTENSIONS_FOLDER } from '../shelfFiles'
import { SVG, smallFile } from './testing/laid'

/**
 * `POST /api/pack-install` of packs that bring views and rules: the first answer names them as
 * `superglass pack install --json` does, and nothing of them is written. A real server on a free port, a
 * throwaway workspace and a stand-in for the internet in GitHub's place (../outsideStandIn.ts): no row here
 * reaches a network. The route's other rows are in ./planRoute.test.ts.
 */

const outside = vi.hoisted(() => ({ parts: {} }))
vi.mock('../outside', async (importOriginal) => {
  const real = await importOriginal<typeof import('../outside')>()
  return { ...real, getOutside: (...handed: Parameters<typeof real.getOutside>) => real.getOutside(handed[0], handed[1], outside.parts, handed[3]) }
})

/** How often the shelf of a workspace was asked what it holds. */
const shelf = vi.hoisted(() => ({ asked: 0 }))
vi.mock('./heldForPlan', async (importOriginal) => {
  const real = await importOriginal<typeof import('./heldForPlan')>()
  return {
    ...real,
    heldForPlan: (...asked: Parameters<typeof real.heldForPlan>) => {
      shelf.asked += 1
      return real.heldForPlan(...asked)
    },
  }
})

const ROUTE = '/api/pack-install'
const SETS = 'octo/cloth/sets@main'
const HOUR = 60 * 60 * 1000
const [END] = fileEndsRead('extension')
const KEYS = ['id', 'kind', 'name', 'says']
/** A mark that ends a line or steers a terminal: none stands in a word of a member. */
// oxlint-disable-next-line no-control-regex -- control characters are exactly what a member must not hold
const BREAKS = /[\u0000-\u001f\u007f\u2028\u2029]/

type Member = Record<string, string>
type Said = Record<string, unknown>

/** A pack with one picture that brings these views and rules. */
const bringing = (name: string, ...members: Record<string, unknown>[]): Held => ({
  [PACK_FILE]: smallFile(name, 'icons', 'extensions'),
  icons: { 'loom.svg': SVG },
  extensions: Object.fromEntries(members.map((member) => [`${String(member.id)}${END}`, JSON.stringify(member)])),
})

const MILL = bringing('Mill', firings('x-bobbins', 'Bobbins'), checkedFirst('x-dyed-first'))
const KILN = bringing('Kiln', firings())
const WHEEL = bringing('Wheel', checkedFirst('x-turned'))
/** A pack with one picture that says no views and no rules. */
const PLAIN: Held = { [PACK_FILE]: smallFile('Plain', 'icons'), icons: { 'loom.svg': SVG } }

let server: RunningServer
let base: string
let standIn: StandIn
let root: string
let workspace: string
let home: string
const logged: string[] = []

beforeAll(async () => {
  // The route counts its looks by the clock: each row begins two hours after the one before it.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.spyOn(console, 'error').mockImplementation((...said: unknown[]) => void logged.push(said.join(' ')))
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-plan-members-'))
  const [appDir, ...own] = ['app', 'workspace', 'home', 'temporary'].map((name) => path.join(root, name))
  for (const folder of [appDir, ...own]) fs.mkdirSync(folder)
  ;[workspace, home] = own
  vi.stubEnv('HOME', home)
  vi.stubEnv('TMPDIR', own[2])
  fs.writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  server = await startServer({ dir: workspace, port: 0, appDir })
  base = server.url
  standIn = await startStandIn()
  outside.parts = standIn.parts
})

beforeEach(() => {
  vi.setSystemTime(Date.now() + 2 * HOUR)
  for (const folder of [PACKS_FOLDER, EXTENSIONS_FOLDER]) {
    fs.rmSync(path.join(workspace, folder), { recursive: true, force: true })
    fs.mkdirSync(path.join(workspace, folder))
  }
  standIn.reset()
  shelf.asked = 0
  logged.length = 0
})

afterAll(async () => {
  await server.close()
  await standIn.close()
  vi.unstubAllEnvs()
  fs.rmSync(root, { recursive: true, force: true })
  vi.restoreAllMocks()
  vi.useRealTimers()
})

/** GitHub answers with the zip of a repository whose folder "sets" holds these packs. */
async function serveSets(sets: Record<string, Held>): Promise<void> {
  const zip = Buffer.from(await (await repositoryZip({ sets })).arrayBuffer())
  standIn.answerWith((_asked, response) => {
    response.writeHead(200, { 'content-type': 'application/zip' })
    response.end(zip)
  })
}

interface Answered {
  status: number
  headers: string
  body: Said
  /** The answer as it was written. */
  text: string
}

/** What the app's own page sends, from the very address the request goes to unless another is named. */
function post(body: Said, origin = base): Promise<Answered> {
  const { hostname, port, host } = new URL(base)
  const headers = { Host: host, Origin: origin, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' }
  return new Promise<Answered>((resolve, reject) => {
    const sent = request({ hostname, port, path: ROUTE, method: 'POST', headers, agent: false }, (response) => {
      let text = ''
      response.setEncoding('utf8')
      response.on('data', (chunk: string) => {
        text += chunk
      })
      response.on('end', () => resolve({ status: response.statusCode ?? 0, headers: JSON.stringify(response.headers), body: JSON.parse(text), text }))
    })
    sent.on('error', reject)
    sent.end(JSON.stringify(body))
  })
}

const cardsOf = (body: Said): Said[] => body.packs as Said[]
/** The views and rules that an answer names, by the id of their pack: undefined where a pack carries no key. */
const membersById = (packs: readonly Said[]): Record<string, Member[] | undefined> => Object.fromEntries(packs.map((pack) => [String(pack.id), pack.extensions as Member[] | undefined]))

/** What the page is answered for the folder "sets", with how often the shelf was asked for it. */
async function look(): Promise<Answered & { members: Record<string, Member[] | undefined>; shelfAsked: number }> {
  shelf.asked = 0
  const answered = await post({ address: SETS })
  expect(answered.status).toBe(200)
  return { ...answered, members: membersById(cardsOf(answered.body)), shelfAsked: shelf.asked }
}

/** `superglass pack install` of the same address for a workspace, and what it prints. */
async function command(into: string, ...more: string[]): Promise<string> {
  const said: string[] = []
  const io: Io = { out: (text) => said.push(text), err: (text) => said.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home }
  expect(await run(['pack', 'install', SETS, '--dir', into, ...more], io)).toBe(EXIT.ok)
  return said.join('\n')
}

/** What `superglass pack install --dry-run --json` names for the same address and the same workspace. */
const commandMembers = async (): Promise<Record<string, Member[] | undefined>> => membersById(cardsOf(JSON.parse(await command(workspace, '--dry-run', '--json')) as Said))

/** The workspace keeps this view or rule, as a person added it. */
const keep = (member: Record<string, unknown>): void => expect(new ExtensionShelf(workspace).put(member, 'person', { accept: true })).toMatchObject({ ok: true })

/** Every name under a folder with the SHA-256 of each file. */
const treeOf = (folder: string): string[] =>
  (fs.readdirSync(folder, { recursive: true }) as string[])
    .sort()
    .map((name) => (fs.statSync(path.join(folder, name)).isFile() ? `${name} ${createHash('sha256').update(fs.readFileSync(path.join(folder, name))).digest('hex')}` : name))

/** The packs of a workspace to the byte, but for the files that say where and when each came: those by their names. */
const packsOf = (dir: string): string[] => treeOf(path.join(dir, PACKS_FOLDER)).map((name) => (name.startsWith(ORIGIN_FOLDER + path.sep) ? name.split(' ')[0] : name))

/** A name made of marks by their numbers. */
const marks = (...numbers: number[]): string => String.fromCodePoint(...numbers)

describe('the views and rules of a pack in the first answer of POST /api/pack-install', () => {
  it('names, for each pack that an install would write, what the command prints under extensions: equal for three packs in one workspace', async () => {
    await serveSets({ mill: MILL, kiln: KILN, wheel: WHEEL })
    keep(firings())
    keep({ ...checkedFirst('x-turned'), name: 'Turned first', about: 'Kept before the pack came.' })
    const { members, shelfAsked } = await look()
    expect(members).toEqual(await commandMembers())
    expect(Object.entries(members).map(([id, named]) => [id, named?.map((one) => [Object.keys(one), one.id, one.kind, one.name])])).toEqual([
      ['kiln', [[KEYS, 'x-firings', 'view', 'Firings']]],
      ['mill', [[KEYS, 'x-bobbins', 'view', 'Bobbins'], [KEYS, 'x-dyed-first', 'rule', 'Checked first']]],
      ['wheel', [[KEYS, 'x-turned', 'rule', 'Checked first']]],
    ])
    const says = Object.values(members).flatMap((named) => named?.map((one) => one.says) ?? [])
    expect(says.map((said) => said.startsWith(NOT_ADDED_FIRST))).toEqual([true, true, true, true])
    expect(says.map((said) => [said.endsWith(`${IN_WORKSPACE_FIRST} ${SAME_ADDED}`), said.endsWith(`${IN_WORKSPACE_FIRST} ${NOTHING_KEPT}`), said.includes(IN_WORKSPACE_FIRST)])).toEqual([
      [true, false, true],
      [false, true, true],
      [false, true, true],
      [false, false, true],
    ])
    expect(shelfAsked).toBe(1)
  })

  it('names none on a pack that brings none, and those of a pack that is installed already while one of them can be added', async () => {
    await serveSets({ mill: MILL, plain: PLAIN })
    const first = await look()
    expect([Object.keys(cardsOf(first.body)[1]).includes('extensions'), first.members.mill?.length, first.shelfAsked]).toEqual([false, 2, 1])
    const installed = await post({ word: first.body.word, write: [{ id: 'mill', does: 'install' }, { id: 'plain', does: 'install' }] })
    expect([installed.status, installed.body.installed]).toEqual([200, ['mill', 'plain']])
    const again = await look()
    expect(cardsOf(again.body).map((pack) => [pack.id, pack.does, Object.keys(pack).includes('extensions')])).toEqual([
      ['mill', 'same', true],
      ['plain', 'same', false],
    ])
    keep(firings('x-bobbins', 'Bobbins'))
    keep(checkedFirst('x-dyed-first'))
    expect(Object.values((await look()).members)).toEqual([undefined, undefined])
  })

  it('adds none of them: a look leaves the workspace as it was, and the install writes the pack that the command writes, to the byte', async () => {
    await serveSets({ mill: MILL })
    keep(firings())
    const before = treeOf(workspace)
    const { body } = await look()
    expect(treeOf(workspace)).toEqual(before)
    expect((await post({ word: body.word, write: [{ id: 'mill', does: 'install' }] })).status).toBe(200)
    const byCommand = fs.mkdtempSync(path.join(root, 'by-command-'))
    await command(byCommand, '--yes')
    expect(packsOf(workspace)).toEqual(packsOf(byCommand))
    expect(treeOf(path.join(workspace, EXTENSIONS_FOLDER))).toEqual(before.filter((name) => name.startsWith(EXTENSIONS_FOLDER + path.sep)).map((name) => name.slice(EXTENSIONS_FOLDER.length + 1)))
    expect(treeOf(workspace).filter((name) => name.includes(EXTENSIONS_FOLDER) && !name.startsWith(EXTENSIONS_FOLDER))).toEqual([])
  })

  it('refuses a request of another page before the shelf is asked', async () => {
    await serveSets({ mill: MILL })
    const answered = await post({ address: SETS }, 'http://127.0.0.1:9')
    expect([answered.status, answered.body.code, shelf.asked, standIn.got.length]).toEqual([403, 'pack-install-needs-the-app', 0, 0])
  })

  it('names twelve of a pack at the most, each sentence inside the room that the page reads', async () => {
    const many = Array.from({ length: PACK_LIMITS.extensionFiles + 1 }, (_, at) => firings(`x-firings-${at}`, `Firings ${at}`))
    await serveSets({ mill: bringing('Mill', ...many) })
    const { members } = await look()
    expect(members).toEqual(await commandMembers())
    expect([(members.mill ?? []).length <= PACK_LIMITS.extensionFiles, (members.mill ?? []).every((one) => one.says.length <= MEMBER_SAYS_MOST)]).toEqual([true, true])
  })

  describe('a word of a member is a word of a stranger', () => {
    const LETTERS = 10_000
    /** Each name with whether the door of extensions takes it as a name. */
    const NAMES: [string, string, boolean][] = [
      ['of 10,000 letters', 'Zq'.repeat(LETTERS / 2), false],
      ['with a line end', `Zqline${marks(0x0a)}Zqsecond`, false],
      ['with a mark that no person sees', `Zqhid${marks(0x200b)}den`, false],
      ['with marks of quotation', `Zq${marks(0x22)}quo${marks(0x27)}ted${marks(0x60)}`, true],
      ['written from the right', `${marks(0x5e9, 0x5dc, 0x5d5, 0x5dd)} Zq ${marks(0x5d0, 0x5d1)}`, true],
    ]

    it.each(NAMES)('a name %s rides in the JSON of the answer alone, on one line and bounded, as the command prints it', async (_what, name, taken) => {
      await serveSets({ mill: bringing('Mill', firings('x-bobbins', name), checkedFirst('x-dyed-first')) })
      const { members, text, headers } = await look()
      const named = members.mill ?? []
      expect(members).toEqual(await commandMembers())
      expect(named.map((one) => one.id)).toEqual(taken ? ['x-bobbins', 'x-dyed-first'] : ['x-dyed-first'])
      if (taken) expect(named[0].name).toBe(name)
      expect(named.flatMap((one) => Object.values(one)).filter((word) => BREAKS.test(word))).toEqual([])
      expect(named.map((one) => [one.name.length <= EXTENSION_LIMITS.name, one.says.length <= MEMBER_SAYS_MOST])).toEqual(named.map(() => [true, true]))
      expect([/^\{.*\}\n?$/.test(text), JSON.parse(headers)['content-type']]).toEqual([true, 'application/json; charset=utf-8'])
      const apart = [headers, ...logged].join(' ')
      expect(['Zq', 'x-bobbins', 'x-dyed-first', 'Checked first', marks(0x5e9)].filter((word) => apart.includes(word))).toEqual([])
    })
  })
})
