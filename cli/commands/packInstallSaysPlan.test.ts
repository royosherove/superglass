import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ExtensionShelf } from '../../server/extensions'
import { lay } from '../../server/packInstall/testing/laid'
import { EXTENSIONS_FOLDER } from '../../server/shelfFiles'
import { registerBuiltInKinds } from '../../src/extend/builtInKinds'
import { EXTENSION_LIMITS } from '../../src/extend/format'
import { kinds, workOf } from '../../src/extend/kinds'
import { CARD_SAYS } from '../../src/extend/packs/card'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { PLAN_SAYS } from '../../src/extend/packs/planMembers'
import { checkedFirst, firings, IN_WORKSPACE_FIRST, NOT_ADDED_FIRST, NOTHING_KEPT, RULE_ALSO, RULE_SAYS, SAME_ADDED, VIEW_SAYS } from '../../src/extend/packs/testing/potteryMembers'
import { fileEndsRead } from '../../src/model/fileEnds'
import { markWritten } from '../../src/model/formatMarks'
import { NAME } from '../../src/name.mjs'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/**
 * The list before `pack install` of a folder says, for each view and rule of a pack, what the workspace keeps
 * under its id today. Every pack and workspace is laid by the case itself; the shelf is counted, never timed.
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

const [END] = fileEndsRead('extension')
const KILN = JSON.stringify({ name: 'Kiln', hint: 'Fires what the wheel made', group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })
const mark = (number: number): string => String.fromCodePoint(number)
const smallFile = (name: string, ...brings: string[]): string => JSON.stringify({ format: markWritten('pack'), version: 1, name, brings: Object.fromEntries(brings.map((kind) => [kind, { contract: 1 }])) })
const fileOf = (extension: Record<string, unknown>): Record<string, string> => ({ [`${String(extension.id)}${END}`]: JSON.stringify(extension) })

let root: string
let made = 0
const fresh = (): string => path.join(root, `case-${(made += 1)}`)

/** A pack named Pottery with a shape and these members, laid in a folder of its own. */
const pottery = (members: readonly Record<string, unknown>[] = [firings(), checkedFirst()], folder = path.join(fresh(), 'pottery')): string =>
  lay(folder, { [PACK_FILE]: smallFile('Pottery', 'shapes', 'extensions'), shapes: { 'kiln.json': KILN }, extensions: Object.assign({}, ...members.map(fileOf)) })

/** An empty workspace, with what `lies` lays into it through a shelf of its own. */
function workspaceWith(lies: (shelf: ExtensionShelf, folder: string) => void = () => undefined): string {
  const workspace = fresh()
  fs.mkdirSync(workspace, { recursive: true })
  lies(new ExtensionShelf(workspace), path.join(workspace, EXTENSIONS_FOLDER))
  return workspace
}
const added = (shelf: ExtensionShelf, extension: Record<string, unknown>): void => expect(shelf.put(extension, 'person', { accept: true })).toMatchObject({ ok: true })
const laid = (folder: string, name: string, text: string): void => {
  fs.mkdirSync(folder, { recursive: true })
  fs.writeFileSync(path.join(folder, name), text)
}
/** The text of the file that a shelf keeps of a view of this id once a person added it. */
function keptText(id = 'x-firings'): string {
  const elsewhere = workspaceWith((shelf) => added(shelf, firings(id)))
  return fs.readFileSync(path.join(elsewhere, EXTENSIONS_FOLDER, `${id}${END}`), 'utf8')
}
const everyName = (folder: string): string[] => (fs.readdirSync(folder, { recursive: true }) as string[]).sort()

async function install(from: string, workspace: string, ...more: string[]): Promise<{ code: number; text: string; members: string[] }> {
  const said: string[] = []
  const io: Io = { out: (text) => said.push(text), err: (text) => said.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root }
  const code = await run(['pack', 'install', from, '--dir', workspace, ...more], io)
  const text = said.join('\n')
  return { code, text, members: text.split('\n').filter((line) => line.includes('(x-')) }
}
const VIEW = `  View "Firings" (x-firings): ${NOT_ADDED_FIRST} ${VIEW_SAYS} ${IN_WORKSPACE_FIRST}`
const RULE = `  Rule "Checked first" (x-checked-first): ${NOT_ADDED_FIRST} ${RULE_SAYS} ${RULE_ALSO} ${IN_WORKSPACE_FIRST}`

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pottery-install-says-'))
  registerBuiltInKinds()
  await Promise.all(kinds().map((kind) => workOf(kind.id)))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

beforeEach(() => {
  asked.times = 0
})

describe(`${NAME.command} pack install of a folder says what the workspace keeps under the id of each view and rule`, () => {
  it.each<[string, (shelf: ExtensionShelf, folder: string) => void, string, string?]>([
    ['nothing', () => undefined, NOTHING_KEPT],
    ['the same view, added', (shelf) => added(shelf, firings()), SAME_ADDED],
    ['the view, added and other by one word', (shelf) => added(shelf, { ...firings(), about: 'What each kiln took in one run.' }), PLAN_SAYS.added],
    ['the view as an offer', (shelf) => expect(shelf.put(firings(), 'agent')).toMatchObject({ ok: true }), PLAN_SAYS.offered],
    ['a file that is not read', (_shelf, folder) => laid(folder, `x-firings${END}`, 'no JSON'), PLAN_SAYS.unread],
    ['an extension of another kind', (shelf) => added(shelf, { ...checkedFirst('x-firings'), name: 'Fired twice' }), PLAN_SAYS.otherKind],
    ['the view, taken out', (shelf) => (added(shelf, firings()), expect(shelf.remove('x-firings', 'person')).toMatchObject({ ok: true })), PLAN_SAYS.takenOut],
    ['as many as a workspace takes', (shelf) => Array.from({ length: EXTENSION_LIMITS.extensions }, (_, at) => added(shelf, firings(`x-old-${at}`, `Old ${at}`))), PLAN_SAYS.full, PLAN_SAYS.full],
    ['a file under the id in capitals that passes the door', (_shelf, folder) => laid(folder, `X-FIRINGS${END}`, keptText()), PLAN_SAYS.unread],
    ['a file under the id whose text says another id', (_shelf, folder) => laid(folder, `x-firings${END}`, keptText('x-glazes')), PLAN_SAYS.unread],
    ['a file under the id whose ending is in capitals', (_shelf, folder) => laid(folder, `x-firings${END.toUpperCase()}`, keptText()), PLAN_SAYS.unread],
    ['two files of one name in capitals', (_shelf, folder) => (laid(folder, `X-FIRINGS${END}`, keptText()), laid(folder, `X-FIRINGS${END.toUpperCase()}`, keptText())), PLAN_SAYS.unread],
    ['the same view, changed once and put again', (shelf) => (added(shelf, { ...firings(), about: 'An earlier word.' }), added(shelf, firings())), SAME_ADDED],
    ['the view, changed once to another', (shelf) => (added(shelf, firings()), added(shelf, { ...firings(), about: 'A later word.' })), PLAN_SAYS.added],
    ['earlier states under the id that no list names', (_shelf, folder) => laid(path.join(folder, '.history', 'x-firings'), '000000000000001.json', 'no JSON'), PLAN_SAYS.takenOut],
  ])('where the workspace keeps %s', async (_what, lies, sentence, ofTheRule = NOTHING_KEPT) => {
    const { code, members } = await install(pottery(), workspaceWith(lies), '--dry-run')
    expect(members).toEqual([`${RULE} ${ofTheRule}`, `${VIEW} ${sentence}`])
    expect(code).toBe(EXIT.ok)
    expect(asked.times).toBe(1)
  })

  it('leaves a view under a name that ships, and says the note after the sentence of a name with letters that can look like others', async () => {
    const alike = `Fir${mark(0x456)}ngs`
    const { members } = await install(pottery([firings('x-story', 'Story'), firings('x-alike', alike)]), workspaceWith(), '--dry-run')
    expect(members).toEqual([
      `  View "${alike}" (x-alike): ${NOT_ADDED_FIRST} ${VIEW_SAYS} ${IN_WORKSPACE_FIRST} ${NOTHING_KEPT} ${CARD_SAYS.lookAlike}`,
      `  View "Story" (x-story): ${NOT_ADDED_FIRST} ${VIEW_SAYS} ${IN_WORKSPACE_FIRST} ${PLAN_SAYS.shipsName}`,
    ])
  })

  it('leaves a view whose name in small capitals draws as the name of a view that the workspace keeps under another id, and writes nothing', async () => {
    const smallCapitals = [0xa730, 0x026a, 0x0280, 0x026a, 0x0274, 0x0262, 0xa731].map(mark).join('')
    const workspace = workspaceWith((shelf) => added(shelf, firings()))
    const before = everyName(workspace)
    const { code, members } = await install(pottery([firings('x-kiln-runs', smallCapitals)]), workspace, '--dry-run')
    expect(members).toEqual([`  View "${smallCapitals}" (x-kiln-runs): ${NOT_ADDED_FIRST} ${VIEW_SAYS} ${IN_WORKSPACE_FIRST} ${PLAN_SAYS.keptNameDrawn}`])
    expect(code).toBe(EXIT.ok)
    expect(everyName(workspace)).toEqual(before)
  })

  it('asks the shelf once for two packs of one folder, and says the plan of each', async () => {
    const folder = fresh()
    pottery([firings()], path.join(folder, 'pottery'))
    lay(path.join(folder, 'glazing'), { [PACK_FILE]: smallFile('Glazing', 'shapes', 'extensions'), shapes: { 'kiln.json': KILN }, extensions: fileOf(firings('x-glazes', 'Glazes')) })
    const { members } = await install(folder, workspaceWith((shelf) => added(shelf, firings('x-glazes', 'Glazes'))), '--dry-run')
    expect(members.map((line) => line.slice(line.indexOf(IN_WORKSPACE_FIRST)))).toEqual([`${IN_WORKSPACE_FIRST} ${SAME_ADDED}`, `${IN_WORKSPACE_FIRST} ${NOTHING_KEPT}`])
    expect(asked.times).toBe(1)
  })

  it('never asks the shelf for a pack with no view and no rule, whatever the workspace keeps', async () => {
    const from = lay(path.join(fresh(), 'pottery'), { [PACK_FILE]: smallFile('Pottery', 'shapes'), shapes: { 'kiln.json': KILN } })
    const { code, text } = await install(from, workspaceWith((shelf) => added(shelf, firings())), '--dry-run')
    expect(asked.times).toBe(0)
    expect(text).not.toContain(IN_WORKSPACE_FIRST)
    expect(code).toBe(EXIT.ok)
  })

  it('says the card alone outside a workspace, and asks no shelf', async () => {
    const { text, members } = await install(pottery(), path.join(fresh(), 'not-there'), '--dry-run')
    expect(members).toHaveLength(2)
    expect(text).not.toContain(IN_WORKSPACE_FIRST)
    expect(asked.times).toBe(0)
  })

  it('says the same sentence in --json, under no key more', async () => {
    const { text } = await install(pottery(), workspaceWith((shelf) => added(shelf, firings())), '--dry-run', '--json')
    const [pack] = (JSON.parse(text) as { packs: { extensions: Record<string, string>[] }[] }).packs
    expect(pack.extensions.map((member) => Object.keys(member))).toEqual([['id', 'kind', 'name', 'says'], ['id', 'kind', 'name', 'says']])
    expect(pack.extensions.map(({ id, says }) => [id, says.slice(says.indexOf(IN_WORKSPACE_FIRST))])).toEqual([['x-checked-first', `${IN_WORKSPACE_FIRST} ${NOTHING_KEPT}`], ['x-firings', `${IN_WORKSPACE_FIRST} ${SAME_ADDED}`]])
  })

  it('adds nothing: after a dry run, with no terminal and after a yes the workspace keeps the pack alone, and a second install says so', async () => {
    const from = pottery()
    const workspace = workspaceWith()
    expect((await install(from, workspace, '--dry-run')).code).toBe(EXIT.ok)
    expect((await install(from, workspace)).code).toBe(EXIT.refused)
    expect(everyName(workspace)).toEqual([])
    expect((await install(from, workspace, '--yes')).code).toBe(EXIT.ok)
    expect(everyName(workspace).filter((name) => !name.startsWith('packs'))).toEqual([])
    const again = await install(from, workspace, '--yes')
    expect(again.text).toContain('Installed already')
    expect(again.members).toEqual([`${RULE} ${NOTHING_KEPT}`, `${VIEW} ${NOTHING_KEPT}`])
  })
})
