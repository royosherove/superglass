import * as fs from 'node:fs'
import { createServer } from 'node:http'
import type { ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { startServer } from '../../server/app'
import { ExtensionShelf } from '../../server/extensions'
import { lay, smallFile } from '../../server/packInstall/testing/laid'
import type { Laid } from '../../server/packInstall/testing/laid'
import { EXTENSIONS_FOLDER } from '../../server/shelfFiles'
import { ADD_SAYS } from '../../src/api/addPackMembers'
import { EXTENSION_WORDS } from '../../src/api/extensions'
import { healthNameWritten } from '../../src/api/wire.mjs'
import { registerBuiltInKinds } from '../../src/extend/builtInKinds'
import { kinds, workOf } from '../../src/extend/kinds'
import { LEFT_SAYS } from '../../src/extend/packs/leftSays'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { PLAN_SAYS } from '../../src/extend/packs/planMembers'
import { checkedFirst, firings } from '../../src/extend/packs/testing/potteryMembers'
import { fileEndsRead } from '../../src/model/fileEnds'
import { NAME } from '../../src/name.mjs'
import { typedLine } from '../ask'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'
import { NOT_ADDED_SAYS } from './packMembersAdded'

/**
 * `superglass pack install` of a folder whose packs bring views and rules: after the yes to the packs one
 * question names each that is added, changed or left, and a y adds them once the packs stand. The trade of these
 * rows is a smithy that shoes horses.
 */

vi.mock('../ask', () => ({ typedLine: vi.fn(async () => '') }))

const [END] = fileEndsRead('extension')
const SHOES = { ...firings('x-shoes-fitted', 'Shoes fitted'), about: 'What each farrier fitted in a run.' }
const HOOF = { ...checkedFirst('x-hoof-picked'), name: 'Hoof picked', about: 'An agent should not nail a shoe on with no check before it.' }
const ANVIL = JSON.stringify({ name: 'Anvil', hint: 'Shapes a shoe', group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })

const PACK_QUESTION = 'Type y and Enter (anything else: nothing is installed).'
const ONE_PACK = 'Type y and Enter (anything else: the pack is installed without them).'
const ADD_LINES = ['Rule "Hoof picked" (x-hoof-picked): Adds it, switched on.', 'View "Shoes fitted" (x-shoes-fitted): Adds it, switched on.']
const YES_ADDS = 'One yes adds 1 view and 1 rule, each switched on at once. Each rule then flags in every drawing of the workspace. File, Extensions switches one off or takes it out.'
const BY_HAND = `add each with File, Extensions, "Add from a file", or with ${NAME.command} extension add <file>.`
const WITHOUT = `1 view and 1 rule were not added: ${BY_HAND}`
const NOBODY = `1 view and 1 rule were not added: no person could be asked. A person can ${BY_HAND}`

let root: string
let made = 0
const fresh = (): string => path.join(root, `case-${(made += 1)}`)

const memberFiles = (members: readonly Record<string, unknown>[]): { [name: string]: Laid } => Object.fromEntries(members.map((member) => [`${String(member.id)}${END}`, JSON.stringify(member)]))
const holding = (name: string, members: readonly Record<string, unknown>[]): { [name: string]: Laid } => ({ [PACK_FILE]: smallFile(name, 'shapes', 'extensions'), shapes: { 'anvil.json': ANVIL }, extensions: memberFiles(members) })
/** The pack "farriery" with a shape and these members, in a folder of its own. */
const farriery = (members: readonly Record<string, unknown>[] = [SHOES, HOOF]): string => lay(path.join(fresh(), 'farriery'), holding('Farriery', members))
/** A folder with the packs bellows, farriery and saddles, a view each, and the rule in the second. */
function threePacks(): string {
  const folder = fresh()
  lay(path.join(folder, 'bellows'), holding('Bellows', [firings('x-heats', 'Heats blown')]))
  lay(path.join(folder, 'farriery'), holding('Farriery', [SHOES, HOOF]))
  lay(path.join(folder, 'saddles'), holding('Saddles', [firings('x-girths', 'Girths sewn')]))
  return folder
}

function workspaceWith(...extensions: Record<string, unknown>[]): string {
  const workspace = fresh()
  fs.mkdirSync(workspace, { recursive: true })
  const shelf = new ExtensionShelf(workspace)
  for (const extension of extensions) expect(shelf.put(extension, 'person', { accept: true })).toMatchObject({ ok: true })
  return workspace
}
const switchedOff = (workspace: string, id: string): void => expect(new ExtensionShelf(workspace).setState(id, { on: false }, 'person')).toMatchObject({ ok: true })
/** What a shelf that is opened anew lists: each id with whether it is added and on. */
const kept = (workspace: string): [string, boolean, boolean][] => {
  const shelf = new ExtensionShelf(workspace)
  return shelf.list().map(({ id }): [string, boolean, boolean] => [id, shelf.read(id)?.accepted === true, shelf.read(id)?.on === true]).sort()
}
/** Every name under a folder with its size. */
const nameSize = (folder: string): string[] => (fs.readdirSync(folder, { recursive: true }) as string[]).sort().map((name) => `${name} ${fs.statSync(path.join(folder, name)).size}`)
const packsIn = (workspace: string): string[] => (fs.existsSync(path.join(workspace, 'packs')) ? fs.readdirSync(path.join(workspace, 'packs')).filter((name) => !name.startsWith('.')).sort() : [])

interface Ran {
  code: number
  out: string[]
  err: string[]
}

/** Each entry is a line that the person types, or what happens while the question stands, with the line after it. */
type Typed = string | (() => string | Promise<string>)

/** What the install that runs has printed to standard output by now. */
let printed: string[] = []

/** `pack install` with these lines of a person at a terminal, one a question; with none given, standard input is a pipe that hands "y" twice. */
async function install(from: string, workspace: string, typed: readonly Typed[] | null, ...more: string[]): Promise<Ran> {
  const [out, err]: [string[], string[]] = [(printed = []), []]
  for (const line of typed ?? []) vi.mocked(typedLine).mockImplementationOnce(async () => (typeof line === 'string' ? line : line()))
  const place = more.includes('--server') ? [] : ['--dir', workspace]
  const io: Io = { out: (text) => out.push(...text.split('\n')), err: (text) => err.push(...text.split('\n')), outBytes: () => undefined, readStdin: async () => 'y\ny\n', env: {}, cwd: root, home: root, ...(typed !== null && { inIsTerminal: true, errIsTerminal: true }) }
  const code = await run(['pack', 'install', from, ...place, ...more], io)
  return { code, out, err }
}
const questions = (): number => vi.mocked(typedLine).mock.calls.length
interface Json {
  installed: string[]
  added?: Record<string, string>[]
  notAdded?: Record<string, string>[]
}
const jsonOf = ({ out }: Ran): Json => JSON.parse(out.join('\n')) as Json

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'farriery-install-'))
  registerBuiltInKinds()
  await Promise.all(kinds().map((kind) => workOf(kind.id)))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

beforeEach(() => {
  vi.mocked(typedLine).mockReset()
  vi.mocked(typedLine).mockResolvedValue('')
})

describe(`${NAME.command} pack install asks once for the views and rules of the packs`, () => {
  it('y and y: the pack is written and its view and rule are added and on; a line says each', async () => {
    const workspace = workspaceWith()
    const ran = await install(farriery(), workspace, ['y', 'y'])
    expect(ran.err.slice(1)).toEqual([PACK_QUESTION, ...ADD_LINES, YES_ADDS, ONE_PACK])
    expect(ran.out.slice(-4)).toEqual(['Installed "farriery".', expect.stringMatching(/^Added "?Hoof picked"?[. ]/), expect.stringMatching(/^Added "?Shoes fitted"?[. ]/), expect.stringMatching(/^1 pack installed\./)])
    expect([ran.code, questions(), packsIn(workspace), kept(workspace)]).toEqual([EXIT.ok, 2, ['farriery'], [['x-hoof-picked', true, true], ['x-shoes-fitted', true, true]]])
  })

  it('what was added is opened by a shelf made anew and written again with the same bytes', async () => {
    const workspace = workspaceWith()
    await install(farriery(), workspace, ['y', 'y'])
    for (const id of ['x-shoes-fitted', 'x-hoof-picked']) {
      const file = path.join(workspace, EXTENSIONS_FOLDER, `${id}${END}`)
      const before = fs.readFileSync(file, 'utf8')
      const read = new ExtensionShelf(workspace).read(id)!
      const shelf = new ExtensionShelf(workspace, { now: () => read.changed ?? '' })
      expect(shelf.put(read, 'person', { accept: true })).toMatchObject({ ok: true })
      expect(fs.readFileSync(file, 'utf8')).toBe(before)
    }
  })

  it('writes nothing before the second answer', async () => {
    const workspace = workspaceWith()
    let stood: string[] = ['nobody looked']
    await install(farriery(), workspace, ['y', () => ((stood = fs.readdirSync(workspace)), 'y')])
    expect(stood).toEqual([])
    expect(packsIn(workspace)).toEqual(['farriery'])
  })

  it.each([['an empty line', ''], ['n', 'n'], ['the word yes', 'yes'], ['two letters', 'yy']])('y and %s: the pack is installed without them, one line says so last, and the exit code is 0', async (_what, line) => {
    const workspace = workspaceWith()
    const ran = await install(farriery(), workspace, ['y', line])
    expect([ran.code, questions(), packsIn(workspace), kept(workspace)]).toEqual([EXIT.ok, 2, ['farriery'], []])
    expect(ran.out.at(-1)).toBe(WITHOUT)
    expect(fs.existsSync(path.join(workspace, EXTENSIONS_FOLDER))).toBe(false)
  })

  it('a no to the packs asks nothing more', async () => {
    const workspace = workspaceWith()
    const ran = await install(farriery(), workspace, ['n', 'y'])
    expect([ran.code, questions(), fs.readdirSync(workspace), ran.out.at(-1)]).toEqual([EXIT.refused, 1, [], 'Nothing was installed.'])
  })

  it('three packs of one folder: one question for all of them, and each line in the order of the list', async () => {
    const workspace = workspaceWith()
    const ran = await install(threePacks(), workspace, ['y', 'y'])
    expect(ran.err.slice(-6)).toEqual([
      'View "Heats blown" (x-heats): Adds it, switched on.',
      ...ADD_LINES,
      'View "Girths sewn" (x-girths): Adds it, switched on.',
      YES_ADDS.replace('1 view', '3 views'),
      'Type y and Enter (anything else: the packs are installed without them).',
    ])
    expect(ran.out.filter((line) => line.startsWith('Added '))).toHaveLength(4)
    expect([ran.code, questions(), packsIn(workspace), kept(workspace).map(([id]) => id)]).toEqual([EXIT.ok, 2, ['bellows', 'farriery', 'saddles'], ['x-girths', 'x-heats', 'x-hoof-picked', 'x-shoes-fitted']])
  })

  it('the list before the question keeps the line of each view and rule, and leaves out the line that says how to add each by hand', async () => {
    const [asked, dry] = [await install(farriery(), workspaceWith(), ['y', '']), await install(farriery(), workspaceWith(), ['y'], '--dry-run')]
    const members = ({ out }: Ran): string[] => out.filter((line) => line.includes('(x-'))
    expect(members(asked)).toEqual(members(dry))
    const byHand = LEFT_SAYS.extensionsNotAdded(2)
    expect(asked.out.filter((line) => line.includes(byHand))).toEqual([])
    expect(dry.out.filter((line) => line.includes(byHand))).toHaveLength(1)
  })
})

describe('a view or a rule that the workspace keeps', () => {
  const EARLIER = [{ ...SHOES, about: 'An earlier word.' }, { ...HOOF, about: 'An earlier word.' }]
  const about = (workspace: string, id: string): unknown => new ExtensionShelf(workspace).read(id)?.about

  it('--replace changes the view that is on and the rule that is off, and each stays switched as it was', async () => {
    const workspace = workspaceWith(...EARLIER)
    switchedOff(workspace, 'x-hoof-picked')
    const ran = await install(farriery(), workspace, ['y', 'y'], '--replace')
    expect(ran.err.slice(-4)).toEqual([
      'Rule "Hoof picked" (x-hoof-picked): Changes the one that is kept under this id. It stays switched off.',
      'View "Shoes fitted" (x-shoes-fitted): Changes the one that is kept under this id. It stays switched on.',
      'One yes changes 1 view and 1 rule. File, Extensions switches one off or takes it out.',
      ONE_PACK,
    ])
    expect([ran.code, kept(workspace)]).toEqual([EXIT.ok, [['x-hoof-picked', true, false], ['x-shoes-fitted', true, true]]])
    expect([about(workspace, 'x-hoof-picked'), about(workspace, 'x-shoes-fitted')]).toEqual([HOOF.about, SHOES.about])
    expect(ran.out.filter((line) => line.startsWith('Changed '))).toHaveLength(2)
  })

  it.each<[string, (workspace: string) => void, Record<string, unknown>]>([
    ['is changed', (workspace) => void new ExtensionShelf(workspace).put({ ...SHOES, about: 'A later word.' }, 'person'), { about: 'A later word.', on: true }],
    ['is switched off', (workspace) => switchedOff(workspace, 'x-shoes-fitted'), { about: 'An earlier word.', on: false }],
    ['is taken out and added again', (workspace) => {
      const shelf = new ExtensionShelf(workspace)
      shelf.remove('x-shoes-fitted', 'person')
      shelf.put({ ...EARLIER[0], about: 'Another start.' }, 'person', { accept: true })
    }, { about: 'Another start.', on: true }],
  ])('--replace changes what the question showed: a view that %s while it stands is left and said, the rule is changed, and the exit code is 4', async (_what, meanwhile, stands) => {
    const workspace = workspaceWith(...EARLIER)
    const ran = await install(farriery(), workspace, ['y', () => (meanwhile(workspace), 'y')], '--replace')
    expect(ran.out).toContain(`View "Shoes fitted" (x-shoes-fitted): Not added. ${ADD_SAYS.keptMoved}`)
    expect(new ExtensionShelf(workspace).read('x-shoes-fitted')).toMatchObject(stands)
    expect([ran.code, about(workspace, 'x-hoof-picked')]).toEqual([EXIT.refused, HOOF.about])
  })

  it.each([
    ['on', true, 'One yes adds 1 view, switched on at once.'],
    ['off', false, 'One yes changes 1 view.'],
  ])('--replace adds an offer that waits, switched %s as it was, and the question says so', async (word, on, yes) => {
    const [workspace, from] = [workspaceWith(), farriery([SHOES])]
    const shelf = new ExtensionShelf(workspace)
    expect(shelf.put({ ...SHOES, about: 'An offer.' }, 'agent')).toMatchObject({ ok: true, what: 'offered' })
    if (!on) switchedOff(workspace, 'x-shoes-fitted')
    const ran = await install(from, workspace, ['y', 'y'], '--replace')
    expect(ran.err).toContain(`View "Shoes fitted" (x-shoes-fitted): Changes the one that is offered under this id and adds it, switched ${word}.`)
    expect(ran.err.at(-2)).toContain(yes)
    expect(ran.out).toContain(on ? EXTENSION_WORDS.added('"Shoes fitted"') : EXTENSION_WORDS.addedOff('"Shoes fitted"'))
    expect([ran.code, kept(workspace), about(workspace, 'x-shoes-fitted')]).toEqual([EXIT.ok, [['x-shoes-fitted', true, on]], SHOES.about])
  })

  it('without --replace the one that differs is left with its sentence, the other is added, and the exit code is 0', async () => {
    const workspace = workspaceWith(EARLIER[0])
    const ran = await install(farriery(), workspace, ['y', 'y'])
    const LEFT = `View "Shoes fitted" (x-shoes-fitted): Not added. ${PLAN_SAYS.added}`
    expect(ran.err).toContain(LEFT)
    expect(ran.out).toContain(LEFT)
    expect([ran.code, about(workspace, 'x-shoes-fitted'), kept(workspace).map(([id]) => id)]).toEqual([EXIT.ok, 'An earlier word.', ['x-hoof-picked', 'x-shoes-fitted']])
  })

  /** What an install says where nothing of the views and rules is added or changed: one question, and the list with every line. */
  async function saysWhatItSaid(from: string, workspace: string, byHand: number | null): Promise<void> {
    const before = kept(workspace)
    const asked = await install(from, workspace, ['y', 'y'])
    expect([asked.code, questions(), kept(workspace)]).toEqual([EXIT.ok, 1, before])
    expect(asked.err.at(-1)).toBe(PACK_QUESTION)
    expect(asked.out.slice(-2)).toEqual(['Installed "farriery".', '1 pack installed. If the app is open, go back to its window: it shows the pack.'])
    expect(asked.out.filter((line) => line.includes('were not added') || line.includes('was not added'))).toEqual(byHand === null ? [] : [`  Left out: ${LEFT_SAYS.extensionsNotAdded(byHand)}`])
  }

  it('a pack with no view and no rule asks one question', async () => {
    await saysWhatItSaid(lay(path.join(fresh(), 'farriery'), { [PACK_FILE]: smallFile('Farriery', 'shapes'), shapes: { 'anvil.json': ANVIL } }), workspaceWith(), null)
  })

  it('a pack whose view and rule are the same as what is kept asks one question', async () => {
    await saysWhatItSaid(farriery(), workspaceWith(SHOES, HOOF), 2)
  })

  it('a pack whose view and rule are both left asks one question', async () => {
    await saysWhatItSaid(farriery(), workspaceWith(...EARLIER), 2)
  })

  it('a second install of the same pack asks nothing', async () => {
    const [from, workspace] = [farriery(), workspaceWith()]
    await install(from, workspace, ['y', 'y'])
    vi.mocked(typedLine).mockClear()
    const again = await install(from, workspace, ['y', 'y'])
    expect([again.code, questions(), again.err]).toEqual([EXIT.ok, 0, []])
  })
})

describe('--yes, --json, --dry-run and no terminal', () => {
  it('--yes at a terminal prints the lines of the question to standard error, asks nothing and adds them', async () => {
    const workspace = workspaceWith()
    const ran = await install(farriery(), workspace, [], '--yes')
    expect([ran.code, questions(), ran.err, kept(workspace).length]).toEqual([EXIT.ok, 0, [...ADD_LINES, YES_ADDS], 2])
    expect(ran.out.join('\n')).not.toContain(LEFT_SAYS.extensionsNotAdded(2))
  })

  it('--yes with no terminal adds none: the list says the line by hand, and one last line says how a person adds them', async () => {
    const workspace = workspaceWith()
    const ran = await install(farriery(), workspace, null, '--yes')
    expect([ran.code, questions(), ran.err, packsIn(workspace), kept(workspace)]).toEqual([EXIT.ok, 0, [], ['farriery'], []])
    expect(ran.out).toContain(`  Left out: ${LEFT_SAYS.extensionsNotAdded(2)}`)
    expect(ran.out.slice(-2)).toEqual([expect.stringMatching(/^1 pack installed\./), NOBODY])
  })

  it('a pipe that hands y twice installs nothing and adds nothing', async () => {
    const workspace = workspaceWith()
    const ran = await install(farriery(), workspace, null)
    expect([ran.code, questions(), fs.readdirSync(workspace)]).toEqual([EXIT.refused, 0, []])
  })

  it('--yes --json at a terminal adds them, says each under "added", and prints the lines of the question to standard error', async () => {
    const workspace = workspaceWith({ ...SHOES, about: 'An earlier word.' })
    const ran = await install(farriery(), workspace, [], '--yes', '--json')
    const { installed, added, notAdded } = jsonOf(ran)
    expect([ran.code, questions(), installed]).toEqual([EXIT.ok, 0, ['farriery']])
    expect(ran.err).toEqual([ADD_LINES[0], `View "Shoes fitted" (x-shoes-fitted): Not added. ${PLAN_SAYS.added}`, 'One yes adds 1 rule, switched on at once. It then flags in every drawing of the workspace. File, Extensions switches it off or takes it out.'])
    expect(added).toEqual([{ pack: 'farriery', id: 'x-hoof-picked', kind: 'rule', name: 'Hoof picked', says: expect.stringMatching(/^Added /) }])
    expect(notAdded).toEqual([{ pack: 'farriery', id: 'x-shoes-fitted', kind: 'view', name: 'Shoes fitted', says: PLAN_SAYS.added }])
    expect(kept(workspace)).toHaveLength(2)
  })

  it('--yes --json with no terminal says each under "notAdded"', async () => {
    const workspace = workspaceWith()
    const { added, notAdded } = jsonOf(await install(farriery(), workspace, null, '--yes', '--json'))
    expect([added, notAdded?.map(({ id, says }) => [id, says])]).toEqual([[], [['x-hoof-picked', 'No person could be asked.'], ['x-shoes-fitted', 'No person could be asked.']]])
    expect(kept(workspace)).toEqual([])
  })

  it('--json of a pack with no view and no rule has neither key', async () => {
    const from = lay(path.join(fresh(), 'farriery'), { [PACK_FILE]: smallFile('Farriery', 'shapes'), shapes: { 'anvil.json': ANVIL } })
    expect(Object.keys(jsonOf(await install(from, workspaceWith(), [], '--yes', '--json')))).toEqual(['from', 'folder', 'asked', 'said', 'packs', 'installed', 'replaced', 'notInstalled', 'originNotKept'])
  })

  it('--dry-run at a terminal asks nothing and adds none; its --json holds the ones that an install would leave', async () => {
    const workspace = workspaceWith({ ...SHOES, about: 'An earlier word.' })
    const ran = await install(farriery(), workspace, ['y', 'y'], '--dry-run')
    expect([ran.code, questions(), ran.err, ran.out.at(-1)]).toEqual([EXIT.ok, 0, [], 'Nothing was installed: this was a dry run.'])
    const { added, notAdded } = jsonOf(await install(farriery(), workspace, [], '--dry-run', '--json'))
    expect([added, notAdded?.map(({ id }) => id), kept(workspace).length, packsIn(workspace)]).toEqual([[], ['x-shoes-fitted'], 1, []])
  })
})

describe('what moves while the question stands', () => {
  it('a put that is refused gives exit code 4 and the sentence of the refusal, and the pack stands', async () => {
    const workspace = workspaceWith()
    const outside = lay(fresh(), { 'horses.txt': 'Bess, Dun, Clover' })
    const before = nameSize(outside)
    const ran = await install(farriery(), workspace, ['y', () => (fs.symlinkSync(outside, path.join(workspace, EXTENSIONS_FOLDER)), 'y')])
    const refused = ran.out.filter((line) => line.includes('Not added.'))
    expect(refused).toHaveLength(2)
    expect(refused[0]).toContain('is a link, not a real folder, so nothing is kept there.')
    expect([ran.code, packsIn(workspace), nameSize(outside)]).toEqual([EXIT.refused, ['farriery'], before])
  })

  it('a member whose file changed is not added and is said, the other is, and the exit code is 4', async () => {
    const [from, workspace] = [farriery(), workspaceWith()]
    const ran = await install(from, workspace, ['y', () => (fs.writeFileSync(path.join(from, 'extensions', `x-shoes-fitted${END}`), JSON.stringify({ ...SHOES, about: 'Another word.' })), 'y')])
    expect(ran.out).toContain(`View "Shoes fitted" (x-shoes-fitted): Not added. ${ADD_SAYS.readAgain}`)
    expect([ran.code, kept(workspace).map(([id]) => id)]).toEqual([EXIT.refused, ['x-hoof-picked']])
  })

  it('another folder under the name of the pack adds nothing of it', async () => {
    const [from, workspace] = [farriery(), workspaceWith()]
    await install(from, workspace, ['y', () => (fs.renameSync(from, `${from}-before`), lay(from, holding('Farriery', [{ ...SHOES, about: 'Of another folder.' }, firings('x-other', 'Other')])), 'y')])
    expect(kept(workspace).map(([id]) => id)).not.toContain('x-other')
    expect(new ExtensionShelf(workspace).read('x-shoes-fitted')?.about).not.toBe('Of another folder.')
  })

  it('a pack that cannot be written gives exit code 1: the one before it has its view, and those of the others are said as not tried', async () => {
    const workspace = workspaceWith()
    const ran = await install(threePacks(), workspace, ['y', () => (lay(path.join(workspace, 'packs', 'farriery'), { 'horses.txt': 'Bess' }), 'y')])
    const notTried = (named: string): string => `${named}: Not added. Its pack was not installed, so this was not tried.`
    expect(ran.out.filter((line) => line.includes('Not added.'))).toEqual([notTried('Rule "Hoof picked" (x-hoof-picked)'), notTried('View "Shoes fitted" (x-shoes-fitted)'), notTried('View "Girths sewn" (x-girths)')])
    expect([ran.code, kept(workspace).map(([id]) => id)]).toEqual([EXIT.failed, ['x-heats']])
    expect(ran.out.at(-1)).toBe('Not tried after it: "saddles".')
  })
})

describe('through the server that the workspace is open in', () => {
  const NOT_ADDED = [`Rule "Hoof picked" (x-hoof-picked): Not added. `, `View "Shoes fitted" (x-shoes-fitted): Not added. `]
  const closers: (() => Promise<void>)[] = []

  afterEach(async () => {
    vi.restoreAllMocks()
    for (const close of closers.splice(0)) await close()
  })

  /** The app on a workspace, at a port of its own or at this one. */
  async function serves(workspace: string, port = 0): Promise<{ url: string; port: number; close: () => Promise<void> }> {
    const appDir = lay(fresh(), { 'index.html': '<!doctype html><title>test app</title>' })
    const server = await startServer({ dir: workspace, port, appDir })
    closers.push(() => server.close())
    return { url: server.url, port: Number(new URL(server.url).port), close: () => server.close() }
  }

  it('adds them, and the server lists them', async () => {
    const workspace = workspaceWith()
    const { url } = await serves(workspace)
    const ran = await install(farriery(), workspace, ['y', 'y'], '--server', url)
    expect([ran.code, packsIn(workspace), kept(workspace).map(([id, , on]) => [id, on])]).toEqual([EXIT.ok, ['farriery'], [['x-hoof-picked', true], ['x-shoes-fitted', true]]])
    const { extensions } = (await (await fetch(`${url}/api/extensions`)).json()) as { extensions: { id: string }[] }
    expect(extensions.map(({ id }) => id)).toEqual(expect.arrayContaining(['x-hoof-picked', 'x-shoes-fitted']))
  })

  it.each([[[]], [['--replace']]])('they go to the workspace that was shown and to no other: each is said, and the exit code is 4 (%j)', async (more) => {
    const [workspace, other] = [workspaceWith(), workspaceWith({ ...SHOES, about: 'A word of its own.' })]
    const first = await serves(workspace)
    const before = nameSize(other)
    const ran = await install(farriery(), workspace, ['y', async () => (await first.close(), await serves(other, first.port), 'y')], '--server', first.url, ...more)
    expect(ran.out.slice(-3, -1)).toEqual(NOT_ADDED.map((line) => `${line}${NOT_ADDED_SAYS.otherWorkspace}`))
    expect([ran.code, packsIn(workspace), kept(workspace)]).toEqual([EXIT.refused, ['farriery'], []])
    expect(nameSize(other).filter((line) => line.startsWith(EXTENSIONS_FOLDER))).toEqual(before)
  })

  it.each([
    ['at the same path', (workspace: string) => workspace],
    ['under another spelling of its path', (workspace: string) => (fs.symlinkSync(workspace, `${workspace}-link`), `${workspace}-link`)],
  ])('the same workspace started again by the second answer, %s: both are added', async (_how, again) => {
    const workspace = workspaceWith()
    const first = await serves(workspace)
    const ran = await install(farriery(), workspace, ['y', async () => (await first.close(), await serves(again(workspace), first.port), 'y')], '--server', first.url)
    expect([ran.code, kept(workspace).map(([id]) => id)]).toEqual([EXIT.ok, ['x-hoof-picked', 'x-shoes-fitted']])
  })

  /** A stand-in of a server on a workspace that takes every put; its health is answered by `health` once it is set. */
  async function standIn(workspace: string): Promise<{ url: string; puts: string[]; health: { answer?: (res: ServerResponse) => void }; put: { answer?: (res: ServerResponse) => void } }> {
    const puts: string[] = []
    const [health, put]: { answer?: (res: ServerResponse) => void }[] = [{}, {}]
    const says = (res: ServerResponse, body: unknown): void => void res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body))
    const server = createServer((req, res) => {
      if (req.url === '/api/health') return health.answer ? health.answer(res) : says(res, { ok: true, name: healthNameWritten(), api: 1, workspace, diagrams: 0, app: true })
      let body = ''
      req.on('data', (chunk) => (body += String(chunk)))
      req.on('end', () => {
        puts.push(req.url ?? '')
        const sent = JSON.parse(body) as { id: string }
        if (put.answer) put.answer(res)
        else says(res, { ok: true, id: sent.id, what: 'accepted', extension: { ...sent, accepted: true, on: true }, notes: [] })
      })
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    closers.push(() => new Promise((resolve) => (server.close(() => resolve()), server.closeAllConnections())))
    return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, puts, health, put }
  }

  /** Every bound of a wait from here on runs out when `out` is called, whatever its length. */
  function boundsRunOut(): { out: () => void; asked: number[] } {
    const asked: number[] = []
    let last = new AbortController()
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((length) => (asked.push(length), (last = new AbortController()).signal))
    return { out: () => last.abort(), asked }
  }

  it.each<[string, () => (res: ServerResponse) => void]>([
    ['comes too late', () => { const { out } = boundsRunOut(); return () => out() }],
    ['is an error', () => (res) => void res.writeHead(500, { 'Content-Type': 'application/json' }).end('{"error":"busy"}')],
    ['is a sign-in', () => (res) => void res.writeHead(401).end()],
  ])('a health that %s by the second answer: nothing is sent, each is said, and the exit code is 4', async (_what, answer) => {
    const workspace = workspaceWith()
    const server = await standIn(workspace)
    const ran = await install(farriery(), workspace, ['y', () => ((server.health.answer = answer()), 'y')], '--server', server.url)
    expect(ran.out.slice(-3, -1)).toEqual(NOT_ADDED.map((line) => `${line}${NOT_ADDED_SAYS.noHealth}`))
    expect([ran.code, server.puts, packsIn(workspace)]).toEqual([EXIT.refused, [], ['farriery']])
  })

  it('a put that is never answered: after thirty seconds it is said as not known, the next is tried, and the exit code is 4', async () => {
    const workspace = workspaceWith()
    const server = await standIn(workspace)
    const { out, asked } = boundsRunOut()
    let first = true
    server.put.answer = (res) => {
      if (first) out()
      else res.writeHead(409, { 'Content-Type': 'application/json' }).end('{"error":"Not now."}')
      first = false
    }
    const ran = await install(farriery(), workspace, ['y', 'y'], '--server', server.url)
    expect(ran.out.slice(-3, -1)).toEqual([`Rule "Hoof picked" (x-hoof-picked): ${ADD_SAYS.noAnswer}`, `${NOT_ADDED[1]}Not now.`])
    expect([ran.code, server.puts.length, asked.filter((length) => length === 30_000).length]).toEqual([EXIT.refused, 2, 2])
  })

  it('the pack is said as installed before its views and rules are tried', async () => {
    const workspace = workspaceWith()
    const server = await standIn(workspace)
    const saidByThen: string[] = []
    server.put.answer = (res) => {
      saidByThen.push(printed.at(-1) ?? '')
      res.writeHead(409, { 'Content-Type': 'application/json' }).end('{"error":"Not now."}')
    }
    const ran = await install(farriery(), workspace, ['y', 'y'], '--server', server.url)
    expect(saidByThen).toEqual(['Installed "farriery".', 'Installed "farriery".'])
    expect(ran.out.filter((line) => line.startsWith('Installed '))).toEqual(['Installed "farriery".'])
  })

  it('the health is asked before each put: of a server that says none after the first, the first is added alone', async () => {
    const workspace = workspaceWith()
    const server = await standIn(workspace)
    const ran = await install(farriery(), workspace, ['y', () => {
      let asked = 0
      server.health.answer = (res) => {
        asked += 1
        if (asked === 1) res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: true, name: healthNameWritten(), workspace }))
        else res.writeHead(500).end()
      }
      return 'y'
    }], '--server', server.url)
    expect([ran.code, server.puts.length]).toEqual([EXIT.refused, 1])
    expect(ran.out.slice(-3, -1)).toEqual([expect.stringMatching(/^Added "Hoof picked"/), `${NOT_ADDED[1]}${NOT_ADDED_SAYS.noHealth}`])
  })
})
