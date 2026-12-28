import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { registerBuiltInKinds } from '../../src/extend/builtInKinds'
import { EXTENSION_LIMITS, parseExtension } from '../../src/extend/format'
import { kinds, workOf } from '../../src/extend/kinds'
import type { PackMember } from '../../src/extend/packs/packExtensions'
import { PLAN_SAYS, planMembers } from '../../src/extend/packs/planMembers'
import { firings } from '../../src/extend/packs/testing/potteryMembers'
import { fileEndsRead } from '../../src/model/fileEnds'
import { ExtensionShelf } from '../extensions'
import { EXTENSIONS_FOLDER } from '../shelfFiles'
import { heldForPlan } from './heldForPlan'
import type { ShelfAsked } from './heldForPlan'

/** What the shelf of a workspace holds for the plan of a pack's members. Every workspace is laid by the case itself. */

const [END] = fileEndsRead('extension')
const ICON_SET = fs.readFileSync(fileURLToPath(new URL('../../src/extend/icons/examples/blueprint-grammar.superglass-ext.json', import.meta.url)), 'utf8')
type Listed = { extensions: { id: string; kind: string | null }[]; takenOut: { id: string }[] }

let root: string
let made = 0
function workspaceWith(lies: (shelf: ExtensionShelf, folder: string) => void = () => undefined): string {
  const workspace = path.join(root, `ws-${(made += 1)}`)
  fs.mkdirSync(workspace)
  lies(new ExtensionShelf(workspace), path.join(workspace, EXTENSIONS_FOLDER))
  return workspace
}
const added = (shelf: ExtensionShelf, extension: unknown): void => expect(shelf.put(extension, 'person', { accept: true })).toMatchObject({ ok: true })
const laid = (folder: string, name: string, text: string): void => {
  fs.mkdirSync(folder, { recursive: true })
  fs.writeFileSync(path.join(folder, name), text)
}
const everyName = (folder: string): string[] => (fs.readdirSync(folder, { recursive: true }) as string[]).sort()
/** The text of the file that a shelf keeps of the view once a person added it. */
function keptText(): string {
  const elsewhere = workspaceWith((shelf) => added(shelf, firings()))
  return fs.readFileSync(path.join(elsewhere, EXTENSIONS_FOLDER, `x-firings${END}`), 'utf8')
}
/** The view as the check of a pack makes its member: through the door. */
function member(): PackMember {
  const read = parseExtension(firings())
  if (!read.ok) throw new Error(read.problems[0])
  return { extension: read.extension, says: '' }
}
const idsOf = (rows: readonly { id: string }[]): string[] => rows.map((row) => row.id)

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'held-for-plan-'))
  registerBuiltInKinds()
  await Promise.all(kinds().map((kind) => workOf(kind.id)))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

describe('what the shelf of a workspace holds for the plan of the members of a pack', () => {
  it('lists the shelf once and reads each id that stands once, however often it is asked', async () => {
    const workspace = workspaceWith((shelf) => (added(shelf, firings()), added(shelf, firings('x-glazes', 'Glazes'))))
    const counts = { list: 0, takenOut: 0, read: [] as string[] }
    const counting = (dir: string): ShelfAsked => {
      const shelf = new ExtensionShelf(dir)
      return { list: () => ((counts.list += 1), shelf.list()), takenOut: () => ((counts.takenOut += 1), shelf.takenOut()), read: (id) => (counts.read.push(id), shelf.read(id)) }
    }
    const held = await heldForPlan(workspace, ['x-firings', 'x-new', 'x-firings', 'x-glazes', 'x-firings'], counting)
    expect(counts).toEqual({ list: 1, takenOut: 1, read: ['x-firings', 'x-glazes'] })
    expect(idsOf(held.read)).toEqual(['x-firings', 'x-glazes'])
  })

  it('writes nothing and makes no folder: a workspace with no folder of extensions has none afterwards', async () => {
    const workspace = workspaceWith()
    const held = await heldForPlan(workspace, ['x-firings'])
    expect(everyName(workspace)).toEqual([])
    expect(held).toMatchObject({ listing: { extensions: [], takenOut: [] }, read: [] })
    const kept = workspaceWith((shelf) => added(shelf, firings()))
    const before = everyName(kept)
    await heldForPlan(kept, ['x-firings'])
    expect(everyName(kept)).toEqual(before)
  })

  it('lists an icon set that is added as a row of its kind: the work of every kind is at hand first', async () => {
    const workspace = workspaceWith((shelf) => added(shelf, JSON.parse(ICON_SET)))
    const { listing } = await heldForPlan(workspace, [])
    expect((listing as Listed).extensions).toMatchObject([{ kind: 'icons', accepted: true }])
  })

  it('says that the folder of extensions is a link, wherever it leads, and of a real folder and of none nothing', async () => {
    const real = workspaceWith((shelf) => added(shelf, firings()))
    const linkTo = (target: string): string => {
      const workspace = workspaceWith()
      fs.symlinkSync(target, path.join(workspace, EXTENSIONS_FOLDER))
      return workspace
    }
    const linked = [linkTo(path.join(real, EXTENSIONS_FOLDER)), linkTo(path.join(root, 'nowhere'))]
    const planned = await Promise.all([...linked, real, workspaceWith()].map(async (workspace) => {
      const { listing, read } = await heldForPlan(workspace, ['x-firings'])
      return [(listing as { folderIsLink?: boolean }).folderIsLink, planMembers([member()], listing, read, false)[0].why, planMembers([{ ...member(), extension: { ...member().extension, id: 'x-new', name: 'New' } }], listing, read, false)[0].why]
    }))
    expect(planned).toEqual([[true, undefined, PLAN_SAYS.linked], [true, PLAN_SAYS.linked, PLAN_SAYS.linked], [undefined, undefined, undefined], [undefined, undefined, undefined]])
  })

  it('counts an icon set that is added against the most of a workspace: the last free place is taken by it', async () => {
    const oneLess = (shelf: ExtensionShelf): void => {
      for (let at = 1; at < EXTENSION_LIMITS.extensions; at += 1) added(shelf, firings(`x-old-${at}`, `Old ${at}`))
    }
    const free = await heldForPlan(workspaceWith(oneLess), ['x-firings'])
    expect(planMembers([member()], free.listing, free.read, false)).toMatchObject([{ id: 'x-firings', does: 'add' }])
    const full = await heldForPlan(workspaceWith((shelf) => (oneLess(shelf), added(shelf, JSON.parse(ICON_SET)))), ['x-firings'])
    expect(planMembers([member()], full.listing, full.read, false)).toStrictEqual([{ id: 'x-firings', does: 'left', why: PLAN_SAYS.full }])
  })

  it.each<[string, readonly string[], readonly string[]]>([
    ['under the id in capitals', [`X-FIRINGS${END}`], ['X-FIRINGS']],
    ['with its ending in capitals', [`x-firings${END.toUpperCase()}`], ['x-firings']],
    ['twice under one name in capitals', [`X-FIRINGS${END}`, `X-FIRINGS${END.toUpperCase()}`], ['X-FIRINGS']],
  ])('hands a kept file that lies %s as one row that is not read, and the plan leaves the member of that id', async (_how, names, rows) => {
    const workspace = workspaceWith((_shelf, folder) => names.forEach((name) => laid(folder, name, keptText())))
    const { listing, read } = await heldForPlan(workspace, ['x-firings'])
    expect((listing as Listed).extensions).toEqual(rows.map((id) => ({ id, kind: null })))
    expect(planMembers([member()], listing, read, false)).toMatchObject([{ id: 'x-firings', does: 'left' }])
  })

  it('hands no row for a file that the shelf lists, and none for a name with no ending of an extension', async () => {
    const workspace = workspaceWith((shelf, folder) => (added(shelf, firings()), laid(folder, 'notes.txt', 'ours')))
    expect(idsOf(((await heldForPlan(workspace, [])).listing as Listed).extensions)).toEqual(['x-firings'])
  })

  it('never hands the earlier states of a row that stands as taken out: a view that was changed once stands', async () => {
    const workspace = workspaceWith((shelf) => (added(shelf, { ...firings(), about: 'An earlier word.' }), added(shelf, firings())))
    expect(fs.readdirSync(path.join(workspace, EXTENSIONS_FOLDER, '.history'))).toEqual(['x-firings'])
    const { listing, read } = await heldForPlan(workspace, ['x-firings'])
    expect((listing as Listed).takenOut).toEqual([])
    expect(planMembers([member()], listing, read, false)).toMatchObject([{ id: 'x-firings', does: 'same' }])
  })

  it('hands earlier states that belong to no row and to nothing listed as taken out as taken out, once', async () => {
    const workspace = workspaceWith((shelf, folder) => {
      added(shelf, firings('x-glazes', 'Glazes'))
      expect(shelf.remove('x-glazes', 'person')).toMatchObject({ ok: true })
      laid(path.join(folder, '.history', 'x-firings'), '000000000000001.json', 'no JSON')
      laid(path.join(folder, '.history', 'X-KILNS'), '000000000000001.ahead.json', 'no JSON')
    })
    expect(idsOf(((await heldForPlan(workspace, [])).listing as Listed).takenOut).sort()).toEqual(['X-KILNS', 'x-firings', 'x-glazes'])
  })

  it('hands one that was taken out with the names of its states, which are others once it was put back and taken out again', async () => {
    const workspace = fs.mkdtempSync(path.join(tmpdir(), 'taken-out-'))
    try {
      const shelf = new ExtensionShelf(workspace)
      const row = async (): Promise<unknown> => ((await heldForPlan(workspace, [])).listing as Listed).takenOut[0]
      shelf.put(firings(), 'person', { accept: true })
      shelf.remove('x-firings', 'person')
      const first = await row()
      expect(first).toMatchObject({ id: 'x-firings', states: [expect.stringMatching(/^\d+/)] })
      expect(await row()).toEqual(first)
      shelf.putBack('x-firings')
      shelf.remove('x-firings', 'person')
      expect(await row()).not.toEqual(first)
    } finally {
      fs.rmSync(workspace, { recursive: true, force: true })
    }
  })

  it('hands a copy: what the shelf answered is not changed', async () => {
    const workspace = workspaceWith((_shelf, folder) => laid(folder, `X-FIRINGS${END}`, '{}'))
    const shelf = new ExtensionShelf(workspace)
    const answered = { list: shelf.list(), out: shelf.takenOut() }
    const sizes = [answered.list.length, answered.out.length]
    await heldForPlan(workspace, [], () => ({ list: () => answered.list, takenOut: () => answered.out, read: (id) => shelf.read(id) }))
    expect([answered.list.length, answered.out.length]).toEqual(sizes)
  })
})
