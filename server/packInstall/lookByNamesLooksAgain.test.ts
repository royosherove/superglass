import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { registerBuiltInKinds } from '../../src/extend/builtInKinds'
import { workOf } from '../../src/extend/kinds'
import { PACK_FILE, PACK_LIMITS } from '../../src/extend/packs/manifest'
import { firings } from '../../src/extend/packs/testing/potteryMembers'
import { kindsWithRow } from '../../src/extend/ways'
import { fileEndsRead } from '../../src/model/fileEnds'
import { KIND_FOLDER_SAYS } from '../packs'
import { lookAt, lookHeld } from './look'
import type { Looked, LookedPack } from './look'
import { lay, seenIn, smallFile } from './testing/laid'
import type { Laid } from './testing/laid'
import { startInstall, WRITE_SAYS, writePack } from './write'

/**
 * On a system that names nothing that a process holds open, a look reaches the folder of a pack by its names
 * and looks at it again when its last file was read, and the writer looks once more before it writes: a pack
 * whose folder, or a folder of it that was read, is not the folder first seen is not taken, and not written.
 * A second look, with the folder at rest, takes it.
 */

const [END] = fileEndsRead('extension')
const picture = (fill: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="${fill}"/></svg>`
const shape = (name: string, hint: string): string => JSON.stringify({ name, hint, group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })

/** A pack "Carding" with a shape, a picture and a view. */
const CARDING: { [name: string]: Laid } = {
  [PACK_FILE]: smallFile('Carding', 'shapes', 'icons', 'extensions'),
  shapes: { 'comb.json': shape('Comb', 'Draws the fibres straight') },
  icons: { 'tuft.svg': picture('#2f6fde') },
  extensions: { [`x-rolags${END}`]: JSON.stringify(firings('x-rolags', 'Rolags')) },
}
/** Another pack under the same names of files, with other words in each. */
const BLEACHING: { [name: string]: Laid } = {
  [PACK_FILE]: smallFile('Bleaching', 'shapes', 'icons', 'extensions'),
  shapes: { 'comb.json': shape('Trough', 'Whitens cloth with lye') },
  icons: { 'tuft.svg': picture('#b3261e') },
  extensions: { [`x-rolags${END}`]: JSON.stringify(firings('x-lyes', 'Lyes')) },
}
const OF_THE_OTHER = /Bleaching|Trough|lye|b3261e/i
const NOW = new Date(Date.UTC(2031, 4, 6))
/** The place that names what a process holds open, taken away. */
const NO_PLACE = null

let root: string
let made = 0

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'carding-by-names-'))
  registerBuiltInKinds()
  await Promise.all(kindsWithRow().map((kind) => workOf(kind.id)))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** A case of its own: the pack "carding", the other pack beside it, and an empty workspace. */
function carding(): { folder: string; other: string; workspace: string } {
  made += 1
  const around = path.join(root, `case-${made}`)
  return { folder: lay(path.join(around, 'from', 'carding'), CARDING), other: lay(path.join(around, 'beside'), BLEACHING), workspace: lay(path.join(around, 'ws'), {}) }
}

/** Lays the other pack under the name of `folder`, which is put aside. */
const swap = (folder: string, other: string): void => {
  fs.renameSync(folder, `${folder}-first`)
  fs.renameSync(other, folder)
}

const packsOf = (look: ReturnType<typeof lookAt>): LookedPack[] => {
  if ('refused' in look) throw new Error(`refused: ${look.refused}`)
  return (look as Looked).packs
}

/** A look that holds its folders by their names, with what lets them go. */
function held(folder: string): { pack: LookedPack; close: () => void } {
  const { look, close } = lookHeld(folder, NO_PLACE)
  return { pack: packsOf(look)[0], close }
}

const said = ({ row, card, members, files }: LookedPack): string => JSON.stringify({ row, card, members, files: files.map(({ as, sha256, writes }) => ({ as, sha256, writes })) })
const isSmallFile = (file: string): boolean => path.basename(file) === PACK_FILE
const writtenNames = (workspace: string): string[] => (fs.existsSync(path.join(workspace, 'packs')) ? fs.readdirSync(path.join(workspace, 'packs')).filter((name) => !name.startsWith('.')) : [])

describe('a look that reaches the folder of a pack by its names', () => {
  it('opens no folder, and says a pack at rest as the look that holds its folder open says it', () => {
    const { folder } = carding()
    let byNames: LookedPack[] = []
    const seen = seenIn(() => (byNames = packsOf(lookAt(folder, NO_PLACE))))
    expect(seen.opened.filter(({ file }) => file === folder)).toEqual([])
    expect(seen.listed).toContain(folder)
    expect(byNames.map(said)).toEqual(packsOf(lookAt(folder)).map(said))
    expect(byNames[0].row.faults).toEqual([])
  })

  it.each<[string, (file: string, earlier: readonly string[]) => boolean]>([
    ['between the listing and the small file', (file) => isSmallFile(file)],
    ['between the small file and its folder of extensions', (_file, earlier) => earlier.some(isSmallFile)],
    ['before its first shape', (file) => path.basename(file) === 'comb.json'],
    ['between its last picture and its first file of extensions', (file) => file.endsWith(END)],
  ])('takes nothing of a pack where another folder is laid under the name of its folder %s, and says so in one sentence', (_step, at) => {
    const { folder, other } = carding()
    const earlier: string[] = []
    let done = false
    let packs: LookedPack[] = []
    seenIn(
      () => (packs = packsOf(lookAt(folder, NO_PLACE))),
      (file) => {
        if (!done && at(file, earlier)) {
          done = true
          swap(folder, other)
        }
        earlier.push(file)
      },
    )
    expect(done).toBe(true)
    expect(packs).toHaveLength(1)
    expect(packs[0].row.faults).toEqual([KIND_FOLDER_SAYS.packMoved])
    expect(packs[0].files).toEqual([])
    expect(packs[0].members).toBeUndefined()
    expect(said(packs[0])).not.toMatch(OF_THE_OTHER)
    expect(said(packs[0])).not.toMatch(/Comb|Rolags/)
    // A second look, with the folder at rest, takes the pack that stands there.
    expect(packsOf(lookAt(folder, NO_PLACE))[0].row).toMatchObject({ name: 'Bleaching', faults: [] })
  })

  it('takes the other packs of a folder of packs where the folder of one of them did not stay', () => {
    const { folder, other } = carding()
    lay(path.join(path.dirname(folder), 'combing'), CARDING)
    let done = false
    let packs: LookedPack[] = []
    seenIn(
      () => (packs = packsOf(lookAt(path.dirname(folder), NO_PLACE))),
      (file) => {
        if (!done && file === path.join(folder, 'shapes', 'comb.json')) {
          done = true
          swap(folder, other)
        }
      },
    )
    expect(done).toBe(true)
    expect(packs.map(({ row }) => [row.id, row.faults])).toEqual([
      ['carding', [KIND_FOLDER_SAYS.packMoved]],
      ['combing', []],
    ])
  })

  it('says the sentence in fixed words that have room in the row of a pack', () => {
    expect(KIND_FOLDER_SAYS.packMoved).toBe('The folder of this pack did not stay the folder that was looked at while it was read: nothing of it is taken. Run the command again.')
    expect(KIND_FOLDER_SAYS.packMoved.length).toBeLessThan(PACK_LIMITS.sentence / 4)
  })
})

describe('the writer of a pack whose folder a look holds by its names', () => {
  it('writes nothing where another folder is laid under the name of the folder between the look and the write; a second look and write install the pack', async () => {
    const { folder, other, workspace } = carding()
    const first = held(folder)
    swap(folder, other)
    expect(await writePack(startInstall(workspace), first.pack, null, NOW)).toEqual({ ok: false, said: WRITE_SAYS.changed })
    first.close()
    expect(writtenNames(workspace)).toEqual([])
    const second = held(folder)
    expect(await writePack(startInstall(workspace), second.pack, null, NOW)).toMatchObject({ ok: true })
    second.close()
    expect(writtenNames(workspace)).toEqual(['carding'])
    expect(JSON.parse(fs.readFileSync(path.join(workspace, 'packs', 'carding', PACK_FILE), 'utf8')).name).toBe('Bleaching')
  })

  it.each<[string, (folder: string) => void]>([
    ['a name is laid into its folder', (folder) => fs.writeFileSync(path.join(folder, 'notes.txt'), 'a note of the maker')],
    ['a name is taken out of its folder of pictures', (folder) => fs.renameSync(path.join(folder, 'icons', 'tuft.svg'), path.join(folder, 'tuft.svg'))],
  ])('writes nothing where %s between the look and the write, and says to run the command again; a second look and write install the pack', async (_what, change) => {
    const { folder, workspace } = carding()
    const first = held(folder)
    change(folder)
    expect(await writePack(startInstall(workspace), first.pack, null, NOW)).toEqual({ ok: false, said: WRITE_SAYS.changed })
    first.close()
    expect(WRITE_SAYS.changed).toMatch(/Run the command again/)
    expect(writtenNames(workspace)).toEqual([])
    const second = held(folder)
    expect(second.pack.row.faults).toEqual([])
    expect(await writePack(startInstall(workspace), second.pack, null, NOW)).toMatchObject({ ok: true })
    second.close()
    expect(writtenNames(workspace)).toEqual(['carding'])
  })

  it('writes a pack of a folder at rest, of a look that still holds it and of a look that let it go', async () => {
    const { folder, workspace } = carding()
    const still = held(folder)
    expect(await writePack(startInstall(workspace), still.pack, null, NOW)).toMatchObject({ ok: true })
    still.close()
    const other = carding()
    const [letGo] = packsOf(lookAt(other.folder, NO_PLACE))
    expect(await writePack(startInstall(other.workspace), letGo, null, NOW)).toMatchObject({ ok: true })
    expect(writtenNames(other.workspace)).toEqual(['carding'])
  })
})
