import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { CARD_SAYS } from '../../src/extend/packs/card'
import { LEFT_SAYS } from '../../src/extend/packs/leftSays'
import { PACK_FILE, PACK_LIMITS } from '../../src/extend/packs/manifest'
import type { PackRow } from '../../src/extend/packs/manifest'
import { leftSaid } from '../../src/extend/packs/tree'
import { fileEndsRead } from '../../src/model/fileEnds'
import { NAME } from '../../src/name.mjs'
import { repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import type { Held } from '../../src/solid/model/testing/repositoryZip'
import { bytesOf, readPack } from '../packs'
import { lookAt } from './look'
import { lookAtZip } from './lookZip'
import { lay, opened, smallFile, SVG } from './testing/laid'
import type { Laid } from './testing/laid'

/**
 * A pack in a folder of this computer that says that it brings extensions, as its two readers say it: the
 * reader of a pack that stands (a check, the list, the row of the tab) and the look before an install. Both
 * count the files of its folder "extensions" by their names, and neither opens one.
 */

const [END, EARLIER_END] = fileEndsRead('extension')
/** What a stranger's file of an extension might hold: no reader may ask for a byte of it. */
const NEVER_READ = '{ "format": "made-up", "content": "never read" }'
const KILN = JSON.stringify({ name: 'Kiln', hint: 'Fires what the wheel made', group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })
const notKnown = (key: string): string => `This pack brings ${JSON.stringify(key)}, which this ${NAME.display} does not know: it was left. Update ${NAME.display} to take it.`
const notAdded = LEFT_SAYS.extensionsNotAdded

let root: string
let made = 0

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-says-extensions-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

function folderOf(holds: { [name: string]: Laid }, name = 'pottery'): string {
  made += 1
  return lay(path.join(root, `case-${made}`, name), holds)
}

/** A pack "pottery" with one shape, which says that it brings shapes and `more`, and holds `extensions` in its folder of them. */
const withShape = (extensions: Laid | null, ...more: string[]): { [name: string]: Laid } => ({
  [PACK_FILE]: smallFile('Pottery', 'shapes', ...more),
  shapes: { 'kiln.json': KILN },
  ...(extensions !== null && { extensions }),
})

type Said = Pick<PackRow, 'shapes' | 'icons' | 'faults' | 'left'>
const said = ({ shapes, icons, faults, left }: PackRow): Said => ({ shapes, icons, faults, left })

/** The folder as the reader of a pack that stands says it. */
const standing = (folder: string): Said => said(readPack(folder, path.basename(folder)).row)

/** The folder as the look before an install says it: one pack. */
function atInstall(folder: string): Said {
  const look = lookAt(folder)
  if ('refused' in look) throw new Error(`refused: ${look.refused}`)
  expect({ several: look.several, packs: look.packs.length }).toEqual({ several: false, packs: 1 })
  return said(look.packs[0].row)
}

const both = (folder: string): Said[] => [standing(folder), atInstall(folder)]
const ofExtensions = (left: readonly string[]): string[] => left.filter((sentence) => sentence.includes('extension'))

describe('a pack of a folder of this computer that says that it brings extensions', () => {
  it('both readers say the one line with the count of 2, first in what was left, and take the shape and the picture', () => {
    const folder = folderOf({
      [PACK_FILE]: smallFile('Pottery', 'shapes', 'icons', 'extensions'),
      'beside.svg': SVG,
      shapes: { 'kiln.json': KILN },
      icons: { 'wheel.svg': SVG },
      extensions: { [`glaze${END}`]: NEVER_READ, [`firing${EARLIER_END}`]: NEVER_READ },
    })
    for (const row of both(folder)) {
      expect(row).toMatchObject({ shapes: ['kiln'], icons: ['wheel'], faults: [] })
      expect(row.left[0]).toBe(notAdded(2))
      expect(row.left).toContain(LEFT_SAYS.loose(1))
      expect(ofExtensions(row.left)).toEqual([notAdded(2)])
    }
  })

  it('says nothing of extensions where the pack holds no such folder: an installed pack has none', () => {
    for (const row of both(folderOf(withShape(null, 'extensions')))) expect(row).toEqual({ shapes: ['kiln'], icons: [], faults: [], left: [] })
  })

  it('a pack that brings nothing else has the one fault of a folder of extension files, with its count', () => {
    const folder = folderOf({ [PACK_FILE]: smallFile('Pottery', 'extensions'), extensions: { [`glaze${END}`]: NEVER_READ, [`firing${END}`]: NEVER_READ } })
    for (const row of both(folder)) expect(row).toEqual({ shapes: [], icons: [], faults: [CARD_SAYS.extensionFiles(2)], left: [] })
  })

  it('counts 12 files at the most and none past 200,000 bytes, and both readers say each bound in the same sentence', () => {
    const thirteen = Object.fromEntries(Array.from({ length: 13 }, (_, at) => [`view-${String(at).padStart(2, '0')}${END}`, at === 0 ? PACK_LIMITS.extensionBytes + 1 : PACK_LIMITS.extensionBytes]))
    for (const row of both(folderOf(withShape(thirteen, 'extensions')))) {
      expect(row.left).toEqual([notAdded(11), LEFT_SAYS.manyExtensions(1), LEFT_SAYS.heavyExtensions(1)])
    }
  })

  it('both readers count the same of a folder of hostile names and wait on no pipe; the look opens the three files that count, and the reader of a pack that stands none', () => {
    const hostile: { [name: string]: Laid } = {
      [`__proto__${END}`]: NEVER_READ,
      [`constructor${END}`]: NEVER_READ,
      [`zq${String.fromCharCode(10)}b${END}`]: NEVER_READ,
      [`zq${String.fromCharCode(8203)}b${END}`]: NEVER_READ,
      [`zq${String.fromCharCode(8238)}b${END}`]: NEVER_READ,
      [`zq${'n'.repeat(200)}${END}`]: NEVER_READ,
      [`zq-loud${END.toUpperCase()}`]: NEVER_READ,
      [`.zq-hidden${END}`]: NEVER_READ,
      'zq-notes.txt': NEVER_READ,
      [`zq-linked${END}`]: { link: `../${PACK_FILE}` },
      [`zq-folder${END}`]: { [`zq-inside${END}`]: NEVER_READ },
      [`zq-pipe${END}`]: 'fifo',
      [`Zq-twin${END}`]: NEVER_READ,
      [`zq-twin${END}`]: NEVER_READ,
    }
    const folder = folderOf(withShape(hostile, 'extensions'))
    const asked: string[] = []
    const counting = (file: string, most: number): Buffer | null => (asked.push(file), bytesOf(file, most))
    const rows: Said[] = []
    const byTheReader = opened(() => {
      rows.push(said(readPack(folder, 'pottery', counting).row))
    })
    const byTheLook = opened(() => {
      rows.push(atInstall(folder))
    })
    const [stands, looked] = rows
    // Every name of the folder holds the letters zq or is a name of every object: a file is opened through the folder as it is held, so it is known by its name.
    const ofTheFolder = (files: readonly string[]): string[] => files.map((file) => path.basename(file)).filter((name) => /zq|__proto__|constructor/i.test(name)).sort()
    expect(ofTheFolder([...asked, ...byTheReader.map(({ file }) => file)])).toEqual([])
    expect(ofTheFolder(byTheLook.map(({ file }) => file))).toEqual([`Zq-twin${END}`, `__proto__${END}`, `constructor${END}`])
    expect(stands.left).toEqual([notAdded(3)])
    expect(looked.left).toEqual([notAdded(3), ...leftSaid({ links: 1, unknown: 2, elsewhere: 3, long: 1, unseen: 3, twins: 1 })])
    // Every made-up name holds the letters zq, in some capitals: no sentence says a name.
    for (const sentence of [...stands.left, ...looked.left]) expect(sentence).not.toMatch(/zq|__proto__|constructor/i)
  })

  it.each<[string, Laid, string[]]>([
    ['a link to a folder of such files', { link: '../elsewhere' }, [LEFT_SAYS.links(1)]],
    ['a file', NEVER_READ, []],
  ])('counts nothing where "extensions" itself is %s', (_what, extensions, looked) => {
    const folder = folderOf(withShape(extensions, 'extensions'))
    lay(path.join(folder, '..', 'elsewhere'), { [`glaze${END}`]: NEVER_READ })
    expect(standing(folder).left).toEqual([])
    expect(atInstall(folder).left).toEqual(looked)
  })

  it('counts 12 of 10,000 names, and makes no count of a folder that holds one name more', { timeout: 240_000 }, () => {
    const many = Object.fromEntries(Array.from({ length: PACK_LIMITS.names }, (_, at) => [`view-${at}${END}`, '']))
    const folder = folderOf(withShape(many, 'extensions'))
    for (const row of both(folder)) expect(row.left).toEqual([notAdded(12), LEFT_SAYS.manyExtensions(PACK_LIMITS.names - 12)])
    fs.writeFileSync(path.join(folder, 'extensions', `one-more${END}`), '')
    for (const row of both(folder)) expect(row.left).toEqual([LEFT_SAYS.cut])
  })
})

describe('a pack that was taken before the key was read is taken as it was', () => {
  const EXTENSIONS: Laid = { [`glaze${END}`]: NEVER_READ, 'a-folder': { [`firing${END}`]: NEVER_READ }, [`linked${END}`]: { link: `../${PACK_FILE}` } }
  const butItsMark = (row: PackRow): PackRow => ({ ...row, mark: '' })
  const rowsOf = (folder: string): PackRow[] => {
    const look = lookAt(folder)
    if ('refused' in look) throw new Error(`refused: ${look.refused}`)
    return [readPack(folder, path.basename(folder)).row, look.packs[0].row].map(butItsMark)
  }

  it('a pack that does not say extensions and holds such a folder: the rows of a pack without the folder, not one line more', () => {
    expect(rowsOf(folderOf(withShape(EXTENSIONS)))).toEqual(rowsOf(folderOf(withShape(null))))
  })

  it.each([[7], ['one'], [null], [[{ contract: 1 }]], [{}], [{ contract: 0 }], [{ contract: 1.5 }]])('a pack that says %j under the key: the sentence of a kind that is not known, no fault and no count', (under) => {
    const small = JSON.stringify({ ...(JSON.parse(smallFile('Pottery', 'shapes')) as { brings: object }), brings: { shapes: { contract: 1 }, extensions: under } })
    for (const row of both(folderOf({ ...withShape(EXTENSIONS), [PACK_FILE]: small }))) expect(row).toEqual({ shapes: ['kiln'], icons: [], faults: [], left: [notKnown('extensions')] })
  })

  it('a folder with no small file that holds a folder "extensions": no file of that folder is counted', () => {
    const folder = folderOf({ 'wheel.svg': SVG, extensions: { [`glaze${END}`]: NEVER_READ } })
    expect(standing(folder)).toMatchObject({ icons: ['wheel'], faults: [] })
    expect(ofExtensions(standing(folder).left)).toEqual([])
  })

  it('a folder of packs in which one pack lies in a folder named "extensions": found as a pack', () => {
    const folder = folderOf({ extensions: withShape(null), glazes: withShape(null) }, 'shelf')
    const look = lookAt(folder)
    if ('refused' in look) throw new Error(`refused: ${look.refused}`)
    expect({ several: look.several, packs: look.packs.map(({ row }) => [row.id, row.shapes, row.faults, row.left]) }).toEqual({ several: true, packs: [['extensions', ['kiln'], [], []], ['glazes', ['kiln'], [], []]] })
  })

  it('a pack of a repository that says extensions: the count line and the sentence of the heavy file stand in its row, the file that the door refuses is said on its card, and a made-up key is a kind that is not known', async () => {
    const inZip = async (key: string): Promise<PackRow & { card: string[] }> => {
      const holds: Held = { [PACK_FILE]: smallFile('Pottery', 'shapes', key), shapes: { 'kiln.json': KILN }, extensions: { [`glaze${END}`]: NEVER_READ, [`wide${END}`]: PACK_LIMITS.extensionBytes + 1 } }
      const look = await lookAtZip(await repositoryZip({ pottery: holds }), ['pottery'], 'top')
      if ('refused' in look) throw new Error(`refused: ${look.refused}`)
      const [pottery] = look.folders
      if ('refused' in pottery) throw new Error(`refused: ${pottery.refused}`)
      return { ...butItsMark(pottery.packs[0].row), card: pottery.packs[0].card.left }
    }
    const row = await inZip('extensions')
    expect(row.left).toEqual([notAdded(1), LEFT_SAYS.heavyExtensions(1)])
    expect(row.card.slice(1)).toEqual(row.left)
    expect([row.card[0].startsWith(`"extensions/glaze${END}" was left: `), row.card[0].length <= PACK_LIMITS.sentence]).toEqual([true, true])
    const madeUp = await inZip('exhibitions')
    expect([madeUp.left, madeUp.card]).toEqual([[notKnown('exhibitions')], [notKnown('exhibitions')]])
  })
})
