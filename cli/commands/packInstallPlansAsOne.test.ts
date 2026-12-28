import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ExtensionShelf } from '../../server/extensions'
import { startStandIn } from '../../server/outsideStandIn'
import type { StandIn } from '../../server/outsideStandIn'
import { lay, smallFile } from '../../server/packInstall/testing/laid'
import { registerBuiltInKinds } from '../../src/extend/builtInKinds'
import { EXTENSION_LIMITS } from '../../src/extend/format'
import { kinds, workOf } from '../../src/extend/kinds'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { PLAN_SAYS } from '../../src/extend/packs/planMembers'
import { firings, IN_WORKSPACE_FIRST, NOTHING_KEPT } from '../../src/extend/packs/testing/potteryMembers'
import { fileEndsRead } from '../../src/model/fileEnds'
import { NAME } from '../../src/name.mjs'
import { repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import type { Held } from '../../src/solid/model/testing/repositoryZip'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/**
 * The list before `pack install` of several packs plans their views and rules as one install: a later pack is
 * told of an id and of a place that an earlier pack takes. A beekeeper's packs and workspaces, laid by each
 * case; the shelf is counted, never timed; a stand-in answers in GitHub's place (server/outsideStandIn.ts).
 */

const asked = vi.hoisted(() => ({ times: 0 }))
vi.mock('../../server/packInstall/heldForPlan', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../server/packInstall/heldForPlan')>()
  const heldForPlan: typeof real.heldForPlan = (...handed) => {
    asked.times += 1
    return real.heldForPlan(...handed)
  }
  return { ...real, heldForPlan }
})

const outside = vi.hoisted(() => ({ parts: {} }))
vi.mock('../../server/outside', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../server/outside')>()
  return { ...real, getOutside: (...handed: Parameters<typeof real.getOutside>) => real.getOutside(handed[0], handed[1], outside.parts, handed[3]) }
})

const [END] = fileEndsRead('extension')
const HIVE = JSON.stringify({ name: 'Hive', hint: 'Holds the frames of one colony', group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })
const YIELD = 'x-honey-yield'
const honeyYield = (about?: string): Record<string, unknown> => ({ ...firings(YIELD, 'Honey yield'), ...(about !== undefined && { about }) })
/** A pack with one shape that brings these views. */
const bringing = (name: string, ...members: Record<string, unknown>[]): Held => ({
  [PACK_FILE]: smallFile(name, 'shapes', 'extensions'),
  shapes: { 'hive.json': HIVE },
  extensions: Object.fromEntries(members.map((member) => [`${String(member.id)}${END}`, JSON.stringify(member)])),
})
const APIARY = bringing('Apiary', honeyYield())
const BOTTLING = bringing('Bottling', honeyYield('What each hive gave, in jars.'))

let standIn: StandIn
let root: string
let made = 0
const fresh = (): string => path.join(root, `case-${(made += 1)}`)

/** A folder that holds the pack apiary and, after it in the list, the pack bottling. */
function twoPacks(apiary = APIARY, bottling = BOTTLING): string {
  const folder = fresh()
  lay(path.join(folder, 'apiary'), apiary)
  lay(path.join(folder, 'bottling'), bottling)
  return folder
}

/** An empty workspace, with what `lies` lays into it through a shelf of its own. */
function workspaceWith(lies: (shelf: ExtensionShelf) => void = () => undefined): string {
  const workspace = fresh()
  fs.mkdirSync(workspace, { recursive: true })
  lies(new ExtensionShelf(workspace))
  return workspace
}
const added = (shelf: ExtensionShelf, extension: Record<string, unknown>): void => expect(shelf.put(extension, 'person', { accept: true })).toMatchObject({ ok: true })
const oneFreePlace = (shelf: ExtensionShelf): void => {
  for (let at = 1; at < EXTENSION_LIMITS.extensions; at += 1) added(shelf, firings(`x-frame-${at}`, `Frame ${at}`))
}
const everyName = (folder: string): string[] => (fs.readdirSync(folder, { recursive: true }) as string[]).sort()

/** `pack install` of these folders or addresses, with what each line of a view says of the workspace, in the order of the list. */
async function install(from: readonly string[], workspace: string, ...more: string[]): Promise<{ code: number; text: string; today: string[] }> {
  const said: string[] = []
  const io: Io = { out: (text) => said.push(text), err: (text) => said.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root }
  const code = await run(['pack', 'install', ...from, '--dir', workspace, ...more], io)
  const text = said.join('\n')
  const today = text.split('\n').flatMap((line) => (line.includes('(x-') ? [line.slice(line.indexOf(IN_WORKSPACE_FIRST) + IN_WORKSPACE_FIRST.length + 1)] : []))
  return { code, text, today }
}
/** What `--json` says of the workspace for each view, by the id of its pack. */
function todayOfJson(text: string): [string, string[]][] {
  const { packs } = JSON.parse(text) as { packs: { id: string; extensions: { says: string }[] }[] }
  return packs.map(({ id, extensions }) => [id, extensions.map(({ says }) => says.slice(says.indexOf(IN_WORKSPACE_FIRST) + IN_WORKSPACE_FIRST.length + 1))])
}

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'apiary-install-as-one-'))
  const temporary = fresh()
  fs.mkdirSync(temporary)
  vi.stubEnv('TMPDIR', temporary)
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

beforeEach(() => {
  asked.times = 0
  standIn.reset()
})

describe(`${NAME.command} pack install of several packs plans their views and rules as one install`, () => {
  it('says of a view whose id an earlier pack of the folder brings that it does, in the list and in --json', async () => {
    const folder = twoPacks()
    const workspace = workspaceWith()
    const listed = await install([folder], workspace, '--dry-run')
    expect(listed.today).toEqual([NOTHING_KEPT, PLAN_SAYS.earlierPack])
    expect([listed.code, asked.times]).toEqual([EXIT.ok, 1])
    const json = await install([folder], workspace, '--dry-run', '--json')
    expect(todayOfJson(json.text)).toEqual([['apiary', [NOTHING_KEPT]], ['bottling', [PLAN_SAYS.earlierPack]]])
    expect(asked.times).toBe(2)
    expect(everyName(workspace)).toEqual([])
  })

  it('says it of two packs that bring the same view to the letter', async () => {
    expect((await install([twoPacks(APIARY, bringing('Bottling', honeyYield()))], workspaceWith(), '--dry-run')).today).toEqual([NOTHING_KEPT, PLAN_SAYS.earlierPack])
  })

  it('counts the view that an earlier pack would add against the most of a workspace', async () => {
    const folder = twoPacks(APIARY, bringing('Bottling', firings('x-jar-count', 'Jar count')))
    const { today, code } = await install([folder], workspaceWith(oneFreePlace), '--dry-run')
    expect(today).toEqual([NOTHING_KEPT, PLAN_SAYS.full])
    expect([code, asked.times]).toEqual([EXIT.ok, 1])
  })

  it('plans a pack that stands installed as it is with the others where its view is not there: a yes would add it, so a second pack that brings its id is left', async () => {
    const folder = twoPacks()
    const workspace = workspaceWith()
    expect((await install([path.join(folder, 'apiary')], workspace, '--yes')).code).toBe(EXIT.ok)
    asked.times = 0
    const { today, text } = await install([folder], workspace, '--dry-run')
    expect(text).toContain('Installed already')
    expect(today).toEqual([NOTHING_KEPT, PLAN_SAYS.earlierPack])
    expect(asked.times).toBe(1)
  })

  it('plans a pack that stands installed with its view alone: a second pack that brings its id is told of what the workspace keeps', async () => {
    const folder = twoPacks()
    const workspace = workspaceWith((shelf) => added(shelf, honeyYield()))
    expect((await install([path.join(folder, 'apiary')], workspace, '--yes')).code).toBe(EXIT.ok)
    const { today, text } = await install([folder], workspace, '--dry-run')
    expect(text).toContain('Installed already: nothing would change.')
    expect(today).toEqual([expect.stringContaining('The same one is added.'), PLAN_SAYS.added])
  })

  it('plans the packs of two addresses of one line as one install, in the order of the line', async () => {
    const zip = Buffer.from(await (await repositoryZip({ apiary: APIARY, bottling: BOTTLING })).arrayBuffer())
    standIn.answerWith((_asked, response) => {
      response.writeHead(200, { 'content-type': 'application/zip' })
      response.end(zip)
    })
    const { today, code } = await install(['octo/hives/bottling@main', 'octo/hives/apiary@main'], workspaceWith(), '--dry-run')
    expect(today).toEqual([NOTHING_KEPT, PLAN_SAYS.earlierPack])
    expect([code, asked.times]).toEqual([EXIT.ok, 1])
  })

  it('adds nothing: after a yes the workspace keeps the two packs alone', async () => {
    const workspace = workspaceWith()
    expect((await install([twoPacks()], workspace, '--yes')).code).toBe(EXIT.ok)
    expect(everyName(workspace).filter((name) => !name.startsWith('packs'))).toEqual([])
  })
})
