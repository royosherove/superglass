import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { registerBuiltInKinds } from '../../src/extend/builtInKinds'
import { parseExtension } from '../../src/extend/format'
import { kinds, workOf } from '../../src/extend/kinds'
import type { PackMember } from '../../src/extend/packs/packExtensions'
import { PLAN_SAYS, planMembers } from '../../src/extend/packs/planMembers'
import type { MemberPlanned } from '../../src/extend/packs/planMembers'
import { firings } from '../../src/extend/packs/testing/potteryMembers'
import { ExtensionShelf } from '../extensions'
import { HISTORY_FOLDER } from '../history'
import { EXTENSIONS_FOLDER } from '../shelfFiles'
import { heldForPlan } from './heldForPlan'
import type { ShelfAsked } from './heldForPlan'

/** What the plan is handed where the folder of extensions of a workspace, or its folder of earlier states, cannot be listed. A beekeeper's workspace, laid by each case. */

const WEIGHTS = 'x-hive-weights'
const SWARMS = 'x-swarm-days'
const weights = (): Record<string, unknown> => firings(WEIGHTS, 'Hive weights')

let root: string
let made = 0
function workspaceWith(lies: (shelf: ExtensionShelf, folder: string) => void = () => undefined): string {
  const workspace = path.join(root, `apiary-${(made += 1)}`)
  fs.mkdirSync(workspace)
  lies(new ExtensionShelf(workspace), path.join(workspace, EXTENSIONS_FOLDER))
  return workspace
}
const added = (shelf: ExtensionShelf, extension: unknown): void => expect(shelf.put(extension, 'person', { accept: true })).toMatchObject({ ok: true })
function member(extension: Record<string, unknown>): PackMember {
  const read = parseExtension(extension)
  if (!read.ok) throw new Error(read.problems[0])
  return { extension: read.extension, says: '' }
}
/** A view that stands added and one that is new. */
const members = (): PackMember[] => [member(weights()), member(firings(SWARMS, 'Swarm days'))]
const notRead: MemberPlanned[] = [WEIGHTS, SWARMS].map((id) => ({ id, does: 'left', why: PLAN_SAYS.unknown }))

/** A lister that the disk refuses with a code for the folders of one name, and that lists every other folder. */
const refused = (code: string, name: string) => (folder: string): string[] => {
  if (path.basename(folder) === name) throw Object.assign(new Error(`${code}: refused by the row`), { code })
  return fs.readdirSync(folder)
}
/** The shelf of a workspace, with how often an id is read from it. */
function countingReads(): { reads: string[]; shelfOf: (dir: string) => ShelfAsked } {
  const reads: string[] = []
  return {
    reads,
    shelfOf: (dir) => {
      const shelf = new ExtensionShelf(dir)
      return { list: () => shelf.list(), takenOut: () => shelf.takenOut(), read: (id) => (reads.push(id), shelf.read(id)) }
    },
  }
}

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'held-unlisted-'))
  registerBuiltInKinds()
  await Promise.all(kinds().map((kind) => workOf(kind.id)))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

describe('what the plan is handed where a folder of the shelf cannot be listed', () => {
  it.each(['EACCES', 'EIO', 'ENOTDIR'].flatMap((code) => [EXTENSIONS_FOLDER, HISTORY_FOLDER].map((name): [string, string] => [code, name])))(
    'leaves every member as could not be read, and reads no id from the shelf: %s for the folder %s',
    async (code, name) => {
      const workspace = workspaceWith((shelf) => added(shelf, weights()))
      const { reads, shelfOf } = countingReads()
      const held = await heldForPlan(workspace, [WEIGHTS, SWARMS], shelfOf, refused(code, name))
      expect(planMembers(members(), held.listing, held.read, false)).toStrictEqual(notRead)
      expect(planMembers(members(), held.listing, held.read, true)).toStrictEqual(notRead)
      expect(reads).toEqual([])
    },
  )

  it('takes a folder that is not there as a folder with no names: the same as with the lister of the disk', async () => {
    const workspace = workspaceWith()
    const gone = (folder: string): string[] => {
      throw Object.assign(new Error(`ENOENT: ${path.basename(folder)}`), { code: 'ENOENT' })
    }
    const held = await heldForPlan(workspace, [WEIGHTS, SWARMS], undefined, gone)
    expect(held).toStrictEqual(await heldForPlan(workspace, [WEIGHTS, SWARMS]))
    expect(planMembers(members(), held.listing, held.read, false)).toMatchObject([{ does: 'add' }, { does: 'add' }])
  })

  it('lists the folder and its folder of earlier states once each', async () => {
    const workspace = workspaceWith((shelf) => added(shelf, weights()))
    const listed: string[] = []
    await heldForPlan(workspace, [WEIGHTS], undefined, (folder) => (listed.push(path.relative(workspace, folder)), fs.readdirSync(folder)))
    expect(listed).toEqual([EXTENSIONS_FOLDER, path.join(EXTENSIONS_FOLDER, HISTORY_FOLDER)])
  })

  it('says could not be read of a real folder that may be entered and not listed, where a view is kept under the id of a member', async ({ skip }) => {
    const workspace = workspaceWith((shelf) => added(shelf, weights()))
    const folder = path.join(workspace, EXTENSIONS_FOLDER)
    fs.chmodSync(folder, 0o300)
    try {
      const listsAllTheSame = ((): boolean => {
        try {
          return fs.readdirSync(folder).length >= 0
        } catch {
          return false
        }
      })()
      if (listsAllTheSame) skip()
      const held = await heldForPlan(workspace, [WEIGHTS, SWARMS])
      expect(planMembers(members(), held.listing, held.read, false)).toStrictEqual(notRead)
    } finally {
      fs.chmodSync(folder, 0o755)
    }
  })

  it.each<[string, (workspace: string) => void]>([
    ['extensions is a file', (workspace) => fs.writeFileSync(path.join(workspace, EXTENSIONS_FOLDER), 'ours')],
    ['its folder of earlier states is a file', (workspace) => (fs.mkdirSync(path.join(workspace, EXTENSIONS_FOLDER)), fs.writeFileSync(path.join(workspace, EXTENSIONS_FOLDER, HISTORY_FOLDER), 'ours'))],
  ])('says could not be read of a workspace where %s', async (_what, lay) => {
    const workspace = workspaceWith()
    lay(workspace)
    const held = await heldForPlan(workspace, [WEIGHTS, SWARMS])
    expect(planMembers(members(), held.listing, held.read, false)).toStrictEqual(notRead)
  })

  it('says could not be read of a view that the shelf lists as added and whose read does not come, with replace too', async () => {
    const workspace = workspaceWith((shelf) => added(shelf, { ...weights(), about: 'What each hive weighed at dusk.' }))
    const listsAlone = (dir: string): ShelfAsked => {
      const shelf = new ExtensionShelf(dir)
      return { list: () => shelf.list(), takenOut: () => shelf.takenOut(), read: () => undefined }
    }
    const held = await heldForPlan(workspace, [WEIGHTS], listsAlone)
    for (const replace of [false, true]) expect(planMembers([member(weights())], held.listing, held.read, replace)).toStrictEqual([{ id: WEIGHTS, does: 'left', why: PLAN_SAYS.unknown }])
  })

  it.each<[string, (folder: string) => void]>([
    ['no folder of extensions', () => undefined],
    ['the folder and no folder of earlier states', (folder) => (fs.mkdirSync(folder), fs.writeFileSync(path.join(folder, 'notes.txt'), 'ours'))],
    ['an empty folder of extensions', (folder) => fs.mkdirSync(folder)],
  ])('says of a workspace with %s that nothing is kept: both members would be added', async (_what, lay) => {
    const workspace = workspaceWith((_shelf, folder) => lay(folder))
    const held = await heldForPlan(workspace, [WEIGHTS, SWARMS])
    expect(held).toMatchObject({ listing: { extensions: [], takenOut: [] }, read: [] })
    expect(planMembers(members(), held.listing, held.read, false)).toStrictEqual([WEIGHTS, SWARMS].map((id) => ({ id, does: 'add' })))
  })
})
