import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { registerBuiltInKinds } from '../../src/extend/builtInKinds'
import { workOf } from '../../src/extend/kinds'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { firings } from '../../src/extend/packs/testing/potteryMembers'
import { kindsWithRow } from '../../src/extend/ways'
import { fileEndsRead } from '../../src/model/fileEnds'
import { heldFolder, KIND_FOLDER_SAYS } from '../packs'
import { entriesOfFolder } from './folder'
import { lookHeld } from './look'
import type { LookedPack } from './look'
import { lay, seenIn, smallFile } from './testing/laid'
import type { Laid } from './testing/laid'
import { startInstall, writePack } from './write'

/**
 * A folder inside a pack is entered as the folder that the listing of the pack saw under its name. Where another
 * folder stands under the name when it is opened, the folder is passed over and said: nothing of it is listed
 * and nothing of it is written, and what the pack's own folders hold is taken as before.
 */

const NOW = new Date(Date.UTC(2032, 2, 3))
/** A system that names nothing that a process holds open: folders are reached by their names. */
const NO_PLACE = null
const picture = (fill: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="${fill}"/></svg>`
const shape = (name: string, hint: string): string => JSON.stringify({ name, hint, group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })

/** A pack "Bindery" with a shape, a picture and a folder for an icon set. */
const BINDERY: { [name: string]: Laid } = {
  [PACK_FILE]: smallFile('Bindery', 'shapes', 'icons'),
  shapes: { 'press.json': shape('Press', 'Holds a book while its glue sets') },
  icons: { 'awl.svg': picture('#2f6fde') },
  iconSet: { 'thread.svg': picture('#2f6fde') },
}
/** Another pack under the same names of folders, with other words and more files in each: no word of it may be said of the first. */
const TANNERY: { [name: string]: Laid } = {
  [PACK_FILE]: smallFile('Tannery', 'shapes', 'icons'),
  shapes: { 'press.json': shape('Drum', 'Turns hides in oak bark'), 'frame.json': shape('Frame', 'Dries hides in oak smoke') },
  icons: { 'awl.svg': picture('#b3261e'), 'knife.svg': picture('#b3261e') },
  iconSet: { 'thread.svg': picture('#b3261e'), 'sinew.svg': picture('#b3261e') },
}
const OF_THE_OTHER = /Tannery|Drum|oak|b3261e|frame\.json|knife\.svg|sinew\.svg|x-hides|Hides/i
const [END] = fileEndsRead('extension')
/** The first pack with a view that it says it brings, and the other with another view under the same name of file. */
const BINDERY_WITH_VIEW: { [name: string]: Laid } = { ...BINDERY, [PACK_FILE]: smallFile('Bindery', 'shapes', 'icons', 'extensions'), extensions: { [`x-quires${END}`]: JSON.stringify(firings('x-quires', 'Quires')) } }
const TANNERY_WITH_VIEW: { [name: string]: Laid } = { ...TANNERY, [PACK_FILE]: smallFile('Tannery', 'shapes', 'icons', 'extensions'), extensions: { [`x-quires${END}`]: JSON.stringify(firings('x-hides', 'Hides')) } }
const ENTERED = ['shapes', 'icons', 'iconSet']
const LONG_BEFORE = new Date('2024-05-01T00:00:00Z')

let root: string
let made = 0

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'bindery-as-listed-'))
  registerBuiltInKinds()
  await Promise.all(kindsWithRow().map((kind) => workOf(kind.id)))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** The pack "bindery" in a folder of its own, the other pack beside it and an empty workspace. */
function bindery(holds = BINDERY, beside = TANNERY): { folder: string; other: string; workspace: string; aside: string } {
  made += 1
  const around = path.join(root, `case-${made}`)
  const folder = lay(path.join(around, 'bindery'), holds)
  // The folder says a time of change long before the look: a name that moves inside it says a later one on every disk.
  fs.utimesSync(folder, LONG_BEFORE, LONG_BEFORE)
  return { folder, other: lay(path.join(around, 'beside'), beside), workspace: lay(path.join(around, 'workspace'), {}), aside: path.join(around, 'aside') }
}

/** When the other folder is laid, other than between the listing and the taking; and whether the folder of the pack then says the time of change that it said before. */
interface Step {
  atListing?: boolean
  sameTime?: boolean
}

/**
 * Runs `run` and lays, one time, the folder `name` of the other pack under that name in the pack, after the
 * pack's folder was listed and before the folder is taken: before its opening or, where folders are reached by
 * their names, before its name is asked the second time. With `atListing`, earlier: once the pack's folder is
 * opened, before it is listed. With `sameTime`, the folder of the pack says the same time of change afterwards,
 * as on a disk that keeps that time by the second.
 */
function withFolderLaid(at: ReturnType<typeof bindery>, name: string, heldOpen: string | null | undefined, run: () => void, { atListing = false, sameTime = false }: Step = {}): void {
  let asked = 0
  let done = false
  const listing = fs.opendirSync
  if (atListing) Object.assign(fs, { opendirSync: ((...of: Parameters<typeof fs.opendirSync>) => (lays(), listing(...of))) as typeof fs.opendirSync })
  const lays = (): void => {
    if (done) return
    done = true
    fs.renameSync(path.join(at.folder, name), at.aside)
    fs.renameSync(path.join(at.other, name), path.join(at.folder, name))
    if (sameTime) fs.utimesSync(at.folder, LONG_BEFORE, LONG_BEFORE)
  }
  const real = fs.lstatSync
  const asking = ((...of: Parameters<typeof fs.lstatSync>) => {
    if (heldOpen === NO_PLACE && of[0] === path.join(at.folder, name) && (asked += 1) === 2) lays()
    return real(...of)
  }) as typeof fs.lstatSync
  Object.assign(fs, { lstatSync: asking })
  syncBuiltinESMExports()
  try {
    const seen = seenIn(run, (file) => {
      if (!atListing && heldOpen !== NO_PLACE && path.basename(file) === name) lays()
    })
    expect(seen.threw).toBe(false)
  } finally {
    Object.assign(fs, { lstatSync: real, opendirSync: listing })
    syncBuiltinESMExports()
  }
  expect(done).toBe(true)
}

/** How many openings this process holds. */
const openings = (): number => fs.readdirSync('/proc/self/fd').length

/** Every file under a folder, by its path inside it, with its text. */
function written(folder: string, inside = ''): { file: string; text: string }[] {
  return fs.readdirSync(path.join(folder, inside), { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(inside, entry.name)
    return entry.isDirectory() ? written(folder, file) : [{ file, text: fs.readFileSync(path.join(folder, file), 'utf8') }]
  })
}

/** Everything that a look says of a pack and hands to the writer, but for where its files lie. */
const said = ({ row, card, members, files }: LookedPack): string => JSON.stringify({ row, card, members, files: files.map(({ as, sha256, writes }) => ({ as, sha256, writes })) })

/** The one pack of a look of `folder` with `name` laid anew at its step, what an install of it writes, and whether every opening was let go. */
async function lookedAndWritten(at: ReturnType<typeof bindery>, name: string, heldOpen?: string | null, step?: Step): Promise<{ pack: LookedPack; ok: boolean; files: { file: string; text: string }[]; letGo: boolean }> {
  const before = openings()
  let held: ReturnType<typeof lookHeld> | undefined
  withFolderLaid(at, name, heldOpen, () => (held = lookHeld(at.folder, heldOpen)), step)
  if (!held || 'refused' in held.look || held.look.packs.length !== 1) throw new Error('the folder is not one pack')
  try {
    const [pack] = held.look.packs
    const answer = await writePack(startInstall(at.workspace), pack, null, NOW)
    return { pack, ok: answer.ok, files: written(at.workspace), letGo: (held.close(), openings() === before) }
  } finally {
    held.close()
  }
}

describe('a folder inside a pack under whose name another folder is laid between the listing and its opening', () => {
  it.each(ENTERED)('%s: is passed over, with nothing of the other folder among what is handed, and is let go', (name) => {
    const at = bindery()
    const before = openings()
    const held = heldFolder(at.folder)
    if ('not' in held) throw new Error(held.not)
    let handed: ReturnType<typeof entriesOfFolder> | undefined
    withFolderLaid(at, name, undefined, () => (handed = entriesOfFolder(at.folder, held)))
    expect(handed?.moved).toEqual([name])
    expect(handed?.entries.filter((entry) => entry.path.startsWith(`${name}/`))).toEqual([])
    // The folders of the pack that stayed are handed whole.
    expect(handed?.entries.map((entry) => entry.path).sort()).toEqual([PACK_FILE, 'iconSet/thread.svg', 'icons/awl.svg', 'shapes/press.json'].filter((file) => !file.startsWith(`${name}/`)).sort())
    held.close()
    expect(openings()).toBe(before)
  })

  it.each(ENTERED)('%s, reached by its name: is passed over the same', (name) => {
    const at = bindery()
    const held = heldFolder(at.folder, NO_PLACE)
    if ('not' in held) throw new Error(held.not)
    let handed: ReturnType<typeof entriesOfFolder> | undefined
    withFolderLaid(at, name, NO_PLACE, () => (handed = entriesOfFolder(at.folder, held)))
    expect(handed?.moved).toEqual([name])
    expect(handed?.entries.filter((entry) => entry.path.startsWith(`${name}/`))).toEqual([])
    expect(held.wholeStayed()).toBe(false)
    held.close()
  })

  it.each<[string, string, boolean]>([
    ['shapes', 'before it is opened', false],
    ['icons', 'before it is opened', false],
    ['shapes', 'before the folder of the pack is listed', true],
    ['icons', 'before the folder of the pack is listed', true],
  ])('%s, %s: a name moved inside the folder that the look holds, so nothing of the pack is taken and nothing is written', async (name, _step, atListing) => {
    const at = bindery()
    const { pack, ok, files, letGo } = await lookedAndWritten(at, name, undefined, { atListing })
    expect(pack.row.faults).toEqual([KIND_FOLDER_SAYS.packMoved])
    expect(pack.files).toEqual([])
    expect(said(pack)).not.toMatch(OF_THE_OTHER)
    expect(ok).toBe(false)
    expect(files).toEqual([])
    expect(letGo).toBe(true)
  })

  it('shapes, where the folder of the pack says the same time of change afterwards: the look says the pack without it and that it was passed over, and the install writes what was listed', async () => {
    const at = bindery()
    const { pack, ok, files, letGo } = await lookedAndWritten(at, 'shapes', undefined, { sameTime: true })
    expect(pack.row.name).toBe('Bindery')
    expect(pack.row.faults).toEqual([])
    expect(pack.files.map(({ as }) => as).sort()).toEqual([PACK_FILE, 'icons/awl.svg'].sort())
    expect(pack.card.left).toContain(KIND_FOLDER_SAYS.moved('shapes'))
    expect(said(pack)).not.toMatch(OF_THE_OTHER)
    expect(ok).toBe(true)
    expect(files.map(({ file }) => path.basename(file))).toEqual(expect.arrayContaining([PACK_FILE, 'awl.svg']))
    expect(files.filter(({ file }) => file.includes(`${path.sep}shapes${path.sep}`))).toEqual([])
    expect(files.filter(({ file, text }) => OF_THE_OTHER.test(file) || OF_THE_OTHER.test(text))).toEqual([])
    expect(letGo).toBe(true)
  })

  it('a name laid into the folder of the pack between the look and the write: nothing is written, and a second look installs', async () => {
    const at = bindery()
    const held = lookHeld(at.folder)
    if ('refused' in held.look) throw new Error('refused')
    fs.writeFileSync(path.join(at.folder, 'late.txt'), 'laid after the look')
    expect((await writePack(startInstall(at.workspace), held.look.packs[0], null, NOW)).ok).toBe(false)
    held.close()
    expect(written(at.workspace)).toEqual([])
    const again = lookHeld(at.folder)
    if ('refused' in again.look) throw new Error('refused')
    expect((await writePack(startInstall(at.workspace), again.look.packs[0], null, NOW)).ok).toBe(true)
    again.close()
  })

  it.each(['shapes', 'icons'])('%s, reached by its name: nothing of the pack is taken and nothing is written', async (name) => {
    const at = bindery()
    const { pack, ok, files } = await lookedAndWritten(at, name, NO_PLACE)
    expect(pack.row.faults).toEqual([KIND_FOLDER_SAYS.packMoved])
    expect(pack.files).toEqual([])
    expect(said(pack)).not.toMatch(OF_THE_OTHER)
    expect(ok).toBe(false)
    expect(files).toEqual([])
  })
})

describe('the folder of extensions of a pack under whose name another folder is laid between the listing and its opening', () => {
  const idsOf = ({ members }: LookedPack): string[] => (members ?? []).map(({ member }) => member.extension.id)

  it('is passed over: no file of the other folder is opened, no view is said, and nothing of the pack is taken', () => {
    const at = bindery(BINDERY_WITH_VIEW, TANNERY_WITH_VIEW)
    let held: ReturnType<typeof lookHeld> | undefined
    let files: string[] = []
    withFolderLaid(at, 'extensions', undefined, () => {
      const seen = seenIn(() => (held = lookHeld(at.folder)))
      files = seen.opened.map(({ file }) => file)
    })
    if (!held || 'refused' in held.look) throw new Error('refused')
    const [pack] = held.look.packs
    expect(files.filter((file) => file.endsWith(END))).toEqual([])
    expect(idsOf(pack)).toEqual([])
    expect(pack.row.faults).toEqual([KIND_FOLDER_SAYS.packMoved])
    expect(pack.files).toEqual([])
    expect(said(pack)).not.toMatch(OF_THE_OTHER)
    held.close()
  })

  it('reached by its name: nothing of the pack is taken', () => {
    const at = bindery(BINDERY_WITH_VIEW, TANNERY_WITH_VIEW)
    let held: ReturnType<typeof lookHeld> | undefined
    withFolderLaid(at, 'extensions', NO_PLACE, () => (held = lookHeld(at.folder, NO_PLACE)))
    if (!held || 'refused' in held.look) throw new Error('refused')
    const [pack] = held.look.packs
    expect(pack.row.faults).toEqual([KIND_FOLDER_SAYS.packMoved])
    expect(said(pack)).not.toMatch(OF_THE_OTHER)
    held.close()
  })

  it('at rest: the view of the pack is said', () => {
    const at = bindery(BINDERY_WITH_VIEW, TANNERY_WITH_VIEW)
    const held = lookHeld(at.folder)
    if ('refused' in held.look) throw new Error('refused')
    expect(idsOf(held.look.packs[0])).toEqual(['x-quires'])
    expect(held.look.packs[0].card.left.filter((line) => line.includes('did not stay'))).toEqual([])
    held.close()
  })
})

describe('a pack inside a folder of packs under whose name another folder is laid between the listing and its opening', () => {
  /** A folder of two packs, "bindery" and "casing", and beside it a folder with the other pack under the name "bindery". */
  const shelf = (): ReturnType<typeof bindery> => {
    made += 1
    const around = path.join(root, `case-${made}`)
    const folder = lay(path.join(around, 'shelf'), { bindery: BINDERY, casing: { [PACK_FILE]: smallFile('Casing', 'icons'), icons: { 'board.svg': picture('#2f6fde') } } })
    return { folder, other: lay(path.join(around, 'beside'), { bindery: TANNERY }), workspace: lay(path.join(around, 'workspace'), {}), aside: path.join(around, 'aside') }
  }

  it('takes nothing of that pack and says so, and takes the pack beside it', async () => {
    const at = shelf()
    const before = openings()
    let held: ReturnType<typeof lookHeld> | undefined
    withFolderLaid(at, 'bindery', undefined, () => (held = lookHeld(at.folder)))
    if (!held || 'refused' in held.look) throw new Error('refused')
    const { several, packs } = held.look
    expect(several).toBe(true)
    expect(packs.map(({ row }) => [row.id, row.faults])).toEqual([['bindery', [KIND_FOLDER_SAYS.packMoved]], ['casing', []]])
    expect(packs[0].files).toEqual([])
    expect(packs.map(said).join()).not.toMatch(OF_THE_OTHER)
    expect((await writePack(startInstall(at.workspace), packs[1], null, NOW)).ok).toBe(true)
    held.close()
    expect(openings()).toBe(before)
    expect(written(at.workspace).filter(({ file, text }) => OF_THE_OTHER.test(file) || OF_THE_OTHER.test(text) || file.includes('bindery'))).toEqual([])
  })

  it('at rest: both packs are taken', () => {
    const at = shelf()
    const held = lookHeld(at.folder)
    if ('refused' in held.look) throw new Error('refused')
    expect(held.look.packs.map(({ row }) => [row.id, row.name, row.faults])).toEqual([['bindery', 'Bindery', []], ['casing', 'Casing', []]])
    held.close()
  })
})

describe('a pack at rest', () => {
  it.each<[string, string | null | undefined]>([['held open', undefined], ['reached by its name', NO_PLACE]])('%s: every folder is entered, none is passed over and the install writes each file that was listed', async (_road, heldOpen) => {
    const at = bindery()
    const held = lookHeld(at.folder, heldOpen)
    if ('refused' in held.look) throw new Error('refused')
    const [pack] = held.look.packs
    expect(pack.files.map(({ as }) => as).sort()).toEqual([PACK_FILE, 'icons/awl.svg', 'shapes/press.json'].sort())
    expect(pack.card.left.filter((line) => line.includes('did not stay'))).toEqual([])
    expect((await writePack(startInstall(at.workspace), pack, null, NOW)).ok).toBe(true)
    held.close()
    expect(written(at.workspace).map(({ file }) => path.basename(file))).toEqual(expect.arrayContaining([PACK_FILE, 'awl.svg', 'press.json']))
  })
})
