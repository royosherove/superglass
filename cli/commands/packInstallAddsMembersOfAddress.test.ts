import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ExtensionShelf } from '../../server/extensions'
import { startStandIn } from '../../server/outsideStandIn'
import type { StandIn } from '../../server/outsideStandIn'
import { smallFile, SVG } from '../../server/packInstall/testing/laid'
import { ADD_SAYS } from '../../src/api/addPackMembers'
import { registerBuiltInKinds } from '../../src/extend/builtInKinds'
import { EXTENSION_LIMITS } from '../../src/extend/format'
import { kinds, workOf } from '../../src/extend/kinds'
import type { ArchiveEntry } from '../../src/extend/packs/archive'
import { LEFT_SAYS } from '../../src/extend/packs/leftSays'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { PLAN_SAYS } from '../../src/extend/packs/planMembers'
import { checkedFirst, firings } from '../../src/extend/packs/testing/potteryMembers'
import { fileEndsRead } from '../../src/model/fileEnds'
import { repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import type { Held } from '../../src/solid/model/testing/repositoryZip'
import { typedLine } from '../ask'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/**
 * `superglass pack install <address>` asks for the views and rules of the packs as an install of a folder does,
 * and reads each again from the bytes of the one download. A stand-in for the internet answers in GitHub's
 * place: no row here reaches a network. The trade of these rows is falconry.
 */

vi.mock('../ask', () => ({ typedLine: vi.fn(async () => '') }))
const outside = vi.hoisted(() => ({ parts: {} }))
vi.mock('../../server/outside', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../server/outside')>()
  return { ...real, getOutside: (...handed: Parameters<typeof real.getOutside>) => real.getOutside(handed[0], handed[1], outside.parts, handed[3]) }
})
/** The entries of the folders of extensions that a look was handed, for the row that changes their bytes. */
const inHand = vi.hoisted((): { entries: ArchiveEntry[] } => ({ entries: [] }))
vi.mock('../../server/packInstall/extensionsInHand', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../server/packInstall/extensionsInHand')>()
  return { extensionsInHand: (entries: ArchiveEntry[]) => (inHand.entries.push(...entries), real.extensionsInHand(entries)) }
})

const [END] = fileEndsRead('extension')
const FLIGHTS = firings('x-flights', 'Flights flown')
const JESSES = { ...checkedFirst('x-jesses-tied'), name: 'Jesses tied' }
const bringing = (name: string, ...members: Record<string, unknown>[]): Held => ({ [PACK_FILE]: smallFile(name, 'icons', 'extensions'), icons: { 'lure.svg': SVG }, extensions: Object.fromEntries(members.map((member) => [`${String(member.id)}${END}`, JSON.stringify(member)])) })
const MEWS = bringing('Mews', FLIGHTS, JESSES)
/** A repository of three packs, a view each. */
const THREE: { [name: string]: Held } = { creance: bringing('Creance', firings('x-line-out', 'Line paid out')), hoods: bringing('Hoods', firings('x-hoods-cut', 'Hoods cut')), perches: bringing('Perches', firings('x-perches-set', 'Perches set')) }

let standIn: StandIn
let root: string
let made = 0
const fresh = (): string => {
  const folder = path.join(root, `case-${(made += 1)}`)
  fs.mkdirSync(folder)
  return folder
}

async function repositoryOf(folders: { [name: string]: Held }): Promise<void> {
  const zip = Buffer.from(await (await repositoryZip(folders)).arrayBuffer())
  standIn.answerWith((_asked, response) => {
    response.writeHead(200, { 'content-type': 'application/zip' })
    response.end(zip)
  })
}

/** A workspace that keeps so many views of a person. */
function keeping(many: number): string {
  const workspace = fresh()
  const shelf = new ExtensionShelf(workspace)
  for (let at = 0; at < many; at += 1) expect(shelf.put(firings(`x-hawk-${at}`, `Hawk ${at}`), 'person', { accept: true })).toMatchObject({ ok: true })
  return workspace
}
const kept = (workspace: string): string[] => new ExtensionShelf(workspace).list().map(({ id }) => id).filter((id) => !id.startsWith('x-hawk-')).sort()
const packsIn = (workspace: string): string[] => (fs.existsSync(path.join(workspace, 'packs')) ? fs.readdirSync(path.join(workspace, 'packs')).filter((name) => !name.startsWith('.')).sort() : [])

type Typed = string | (() => string)
async function install(address: string, workspace: string, typed: readonly Typed[] | null, ...more: string[]): Promise<{ code: number; out: string[]; err: string[] }> {
  const [out, err]: [string[], string[]] = [[], []]
  for (const line of typed ?? []) vi.mocked(typedLine).mockImplementationOnce(async () => (typeof line === 'string' ? line : line()))
  const io: Io = { out: (text) => out.push(...text.split('\n')), err: (text) => err.push(...text.split('\n')), outBytes: () => undefined, readStdin: async () => 'y\ny\n', env: {}, cwd: root, home: root, ...(typed !== null && { inIsTerminal: true, errIsTerminal: true }) }
  return { code: await run(['pack', 'install', address, '--dir', workspace, ...more], io), out, err }
}
const questions = (): number => vi.mocked(typedLine).mock.calls.length

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'falconry-install-'))
  vi.stubEnv('TMPDIR', fresh())
  registerBuiltInKinds()
  await Promise.all(kinds().map((kind) => workOf(kind.id)))
  standIn = await startStandIn()
  outside.parts = standIn.parts
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await standIn.close()
  fs.rmSync(root, { recursive: true, force: true })
})

beforeEach(async () => {
  vi.mocked(typedLine).mockReset()
  vi.mocked(typedLine).mockResolvedValue('')
  inHand.entries = []
  standIn.reset()
  await repositoryOf({ mews: MEWS })
})

describe('pack install of a GitHub address asks once for the views and rules of the packs', () => {
  it('y and y: the pack is written, its view and its rule are added, and GitHub is asked once', async () => {
    const workspace = fresh()
    const ran = await install('octo/hawks/mews@main', workspace, ['y', 'y'])
    expect(ran.err.slice(-4)).toEqual([
      'View "Flights flown" (x-flights): Adds it, switched on.',
      'Rule "Jesses tied" (x-jesses-tied): Adds it, switched on.',
      'One yes adds 1 view and 1 rule, each switched on at once. Each rule then flags in every drawing of the workspace. File, Extensions switches one off or takes it out.',
      'Type y and Enter (anything else: the pack is installed without them).',
    ])
    expect([ran.code, questions(), packsIn(workspace), kept(workspace)]).toEqual([EXIT.ok, 2, ['mews'], ['x-flights', 'x-jesses-tied']])
    expect(ran.out.join('\n')).not.toContain(LEFT_SAYS.extensionsNotAdded(2))
    expect([standIn.dialled.length, standIn.got.length]).toEqual([1, 1])
  })

  it('y and an empty line: the pack is installed without them', async () => {
    const workspace = fresh()
    const ran = await install('octo/hawks/mews@main', workspace, ['y', ''])
    expect([ran.code, questions(), packsIn(workspace), kept(workspace)]).toEqual([EXIT.ok, 2, ['mews'], []])
    expect(ran.out.at(-1)).toMatch(/^1 view and 1 rule were not added: run the command again to be asked again, or add each with /)
  })

  it('--yes with no terminal adds none and says how a person adds them', async () => {
    const workspace = fresh()
    const ran = await install('octo/hawks/mews@main', workspace, null, '--yes')
    expect([ran.code, questions(), ran.out.at(-1)?.includes('no person could be asked'), packsIn(workspace), kept(workspace)]).toEqual([EXIT.ok, 0, true, ['mews'], []])
  })

  it('the numbers 2 and 3 of a repository of three packs, beside one place less than the most: the question is about those two, the second is added and the third is left with its sentence', async () => {
    await repositoryOf(THREE)
    const workspace = keeping(EXTENSION_LIMITS.extensions - 1)
    const ran = await install('octo/hawks@main', workspace, ['2 3', 'y'])
    expect(ran.err.slice(-4)).toEqual([
      'View "Hoods cut" (x-hoods-cut): Adds it, switched on.',
      `View "Perches set" (x-perches-set): Not added. ${PLAN_SAYS.full}`,
      'One yes adds 1 view, switched on at once. File, Extensions switches it off or takes it out.',
      'Type y and Enter (anything else: the packs are installed without them).',
    ])
    expect([ran.code, packsIn(workspace), kept(workspace)]).toEqual([EXIT.ok, ['hoods', 'perches'], ['x-hoods-cut']])
  })

  it('a file whose bytes are not the ones that were shown is not added and is said, and the exit code is 4', async () => {
    const workspace = fresh()
    const changes = (): string => {
      const entry = inHand.entries.find(({ name }) => name.startsWith('x-flights'))!
      const text = Buffer.from(entry.data!).toString('utf8').replace('Flights flown', 'Flights drawn')
      entry.data!.set(Buffer.from(text))
      return 'y'
    }
    const ran = await install('octo/hawks/mews@main', workspace, ['y', changes])
    expect(ran.out).toContain(`View "Flights flown" (x-flights): Not added. ${ADD_SAYS.readAgain}`)
    expect([ran.code, kept(workspace)]).toEqual([EXIT.refused, ['x-jesses-tied']])
  })
})
