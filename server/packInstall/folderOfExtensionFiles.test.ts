import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readArchive } from '../../src/extend/packs/archive'
import { CARD_SAYS } from '../../src/extend/packs/card'
import { LEFT_SAYS } from '../../src/extend/packs/leftSays'
import { PACK_FILE, PACK_LIMITS } from '../../src/extend/packs/manifest'
import type { PackRow } from '../../src/extend/packs/manifest'
import { leftSaid } from '../../src/extend/packs/tree'
import { fileEndsRead } from '../../src/model/fileEnds'
import { repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import type { Held } from '../../src/solid/model/testing/repositoryZip'
import { bytesOf, readPack } from '../packs'
import { lookAt } from './look'
import { lookAtZip } from './lookZip'
import { filesRead, lay, smallFile, SVG } from './testing/laid'
import type { Laid } from './testing/laid'

/**
 * A folder that holds the files of extensions and no pack, as the two readers of a folder say it: the reader of a
 * pack that stands (a check, the list, the row of the tab) and the look before an install.
 */

const [END, EARLIER_END] = fileEndsRead('extension')
/** What a stranger's file of an extension might hold: no reader may ask for a byte of it. */
const VIEW = '{ "format": "made-up", "content": "never read" }'
const NOT_SVG = (many: number): string => `${many} ${many === 1 ? 'file that is' : 'files that are'} not .svg ${many === 1 ? 'was' : 'were'} passed over: a pack's pictures are SVG.`
const BREAK = String.fromCharCode(0x0a)
const UNSEEN = String.fromCharCode(0x200b)
/** The text of a picture that an install cannot write, and what a look says of a picture with that text. */
const NO_PICTURE = 'no picture'
const notWritten = (name: string): string => LEFT_SAYS.notWritten([{ file: `"${name}"`, why: 'text' }])

let root: string
let made = 0

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'folder-of-extension-files-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

function folderOf(name: string, holds: { [name: string]: Laid }): string {
  made += 1
  return lay(path.join(root, `case-${made}`, name), holds)
}

type Said = Pick<PackRow, 'icons' | 'faults' | 'left'>
const said = ({ icons, faults, left }: PackRow): Said => ({ icons, faults, left })

/** The folder as the reader of a pack that stands says it. */
const standing = (folder: string): Said => said(readPack(folder, path.basename(folder)).row)

/** The folder as the look before an install says it: one pack. */
function atInstall(folder: string): Said {
  const look = lookAt(folder)
  if ('refused' in look) throw new Error(`refused: ${look.refused}`)
  expect({ several: look.several, packs: look.packs.length }).toEqual({ several: false, packs: 1 })
  return said(look.packs[0].row)
}

describe('a folder that holds only the files of extensions', () => {
  it('two of them: both readers say the one sentence, and no line of what was left names them', () => {
    const folder = folderOf('views', { [`costs${END}`]: VIEW, [`reviews${END}`]: VIEW })
    const alone = { icons: [], faults: [CARD_SAYS.extensionFiles(2)], left: [] }
    expect(standing(folder)).toEqual(alone)
    expect(atInstall(folder)).toEqual(alone)
  })

  it('one of them: the singular', () => {
    const folder = folderOf('views', { [`costs${END}`]: VIEW })
    expect(standing(folder).faults).toEqual([CARD_SAYS.extensionFiles(1)])
    expect(atInstall(folder).faults).toEqual([CARD_SAYS.extensionFiles(1)])
  })

  it('a file under the earlier ending counts as one under the ending of today', () => {
    const folder = folderOf('views', { [`costs${EARLIER_END}`]: VIEW, [`reviews${END}`]: VIEW })
    expect(standing(folder).faults).toEqual([CARD_SAYS.extensionFiles(2)])
    expect(atInstall(folder).faults).toEqual([CARD_SAYS.extensionFiles(2)])
  })

  it('with a page, a folder and a link beside them: each reader says of those what it said before, and nothing of the files of extensions', () => {
    const folder = folderOf('views', { [`costs${END}`]: VIEW, [`reviews${END}`]: VIEW, 'README.md': 'a page', docs: { 'more.md': 'a page' }, linked: { link: 'README.md' } })
    expect(standing(folder)).toEqual({ icons: [], faults: [CARD_SAYS.extensionFiles(2)], left: [LEFT_SAYS.links(1), '1 folder inside was passed over: pictures are taken from the folder itself, not from folders inside it.', NOT_SVG(1)] })
    expect(atInstall(folder)).toEqual({ icons: [], faults: [CARD_SAYS.extensionFiles(2)], left: leftSaid({ links: 1, elsewhere: 1 }) })
  })

  it('no byte of such a file is asked for, by either reader', () => {
    const folder = folderOf('views', { [`costs${END}`]: VIEW, [`reviews${END}`]: VIEW, 'README.md': 'a page' })
    const asked: string[] = []
    const through = filesRead(() => {
      readPack(folder, 'views', (file, most, seen) => (asked.push(file), bytesOf(file, most, seen)))
      lookAt(folder)
    })
    expect(asked).toEqual([])
    expect(through.map(({ file }) => path.basename(file))).toEqual([])
  })
})

describe('what the count of such files does not turn', () => {
  it('a folder that holds neither a pack nor such a file says what it said', () => {
    const folder = folderOf('plain', { 'README.md': 'a page' })
    expect(standing(folder)).toEqual({ icons: [], faults: [CARD_SAYS.nothing], left: [NOT_SVG(1)] })
    expect(atInstall(folder)).toEqual({ icons: [], faults: [CARD_SAYS.nothing], left: leftSaid({ elsewhere: 1 }) })
  })

  it('a folder of pictures with such files beside them is taken, and they are counted among what was left as before', () => {
    const folder = folderOf('lamps', { 'lamp.svg': SVG, [`costs${END}`]: VIEW, [`reviews${END}`]: VIEW })
    expect(standing(folder)).toEqual({ icons: ['lamp'], faults: [], left: [NOT_SVG(2)] })
    expect(atInstall(folder)).toEqual({ icons: ['lamp'], faults: [], left: leftSaid({ elsewhere: 2 }) })
  })

  it('a pack with a small file and such a file at its top is taken without a word', () => {
    const folder = folderOf('lamps', { [PACK_FILE]: smallFile('Lamps', 'icons'), icons: { 'lamp.svg': SVG }, [`costs${END}`]: VIEW })
    const taken = { icons: ['lamp'], faults: [], left: [] }
    expect(standing(folder)).toEqual(taken)
    expect(atInstall(folder)).toEqual(taken)
  })

  it('a pack with a small file that brings nothing, and such a file at its top: the fault of a pack that brings nothing', () => {
    const folder = folderOf('empty', { [PACK_FILE]: smallFile('Empty', 'icons'), icons: {}, [`costs${END}`]: VIEW })
    expect(standing(folder).faults).toEqual([CARD_SAYS.nothing])
    expect(atInstall(folder).faults).toEqual([CARD_SAYS.nothing])
  })

  it('a picture whose name holds the ending before .svg is a picture', () => {
    const folder = folderOf('lamps', { [`costs${END}.svg`]: SVG })
    expect(standing(folder)).toEqual({ icons: [`costs${END}`], faults: [], left: [] })
    expect(atInstall(folder)).toEqual({ icons: [`costs${END}`], faults: [], left: [] })
  })

  it('a file with the ending in the folder of the shapes is left as a shape whose name is no id', () => {
    const folder = folderOf('shaped', { [PACK_FILE]: smallFile('Shaped', 'shapes'), shapes: { [`costs${END}`]: VIEW } })
    expect(standing(folder).faults).toEqual([CARD_SAYS.nothing])
    expect(atInstall(folder)).toEqual({ icons: [], faults: [CARD_SAYS.nothing], left: leftSaid({ 'shape-id': 1 }) })
  })

  it('a folder of packs with such a file at its top is a folder of packs', () => {
    const folder = folderOf('several', { [`costs${END}`]: VIEW, lamps: { [PACK_FILE]: smallFile('Lamps', 'icons'), icons: { 'lamp.svg': SVG } } })
    const look = lookAt(folder)
    if ('refused' in look) throw new Error(`refused: ${look.refused}`)
    expect({ several: look.several, packs: look.packs.map(({ row }) => [row.id, row.faults]) }).toEqual({ several: true, packs: [['lamps', []]] })
  })
})

describe('the names of a stranger', () => {
  it('a name that begins with a dot, a link and a folder that bear the ending are not counted, and the folder says what it said', () => {
    const folder = folderOf('views', { [END]: VIEW, [`.kept${END}`]: VIEW, [`linked${END}`]: { link: 'nowhere' }, [`inside${END}`]: { 'a.txt': 'a page' } })
    expect(standing(folder).faults).toEqual([CARD_SAYS.nothing])
    expect(atInstall(folder).faults).toEqual([CARD_SAYS.nothing])
  })

  it('no name reaches a sentence: the files are counted, whatever stands before the ending', () => {
    const names = [`two${BREAK}lines`, `not${UNSEEN}seen`, 'n'.repeat(200), '__proto__', 'constructor', '<b>bold']
    const folder = folderOf('views', Object.fromEntries(names.map((name) => [`${name}${END}`, VIEW])))
    for (const row of [standing(folder), atInstall(folder)]) {
      expect(row).toEqual({ icons: [], faults: [CARD_SAYS.extensionFiles(names.length)], left: [] })
    }
  })

  it('a top with more names than are looked at: each reader says what it said, and neither counts a part of a folder', () => {
    const folder = folderOf('many', {})
    for (let at = 0; at <= PACK_LIMITS.names; at += 1) fs.writeFileSync(path.join(folder, `v${at}${END}`), '')
    expect(standing(folder)).toEqual({ icons: [], faults: [CARD_SAYS.nothing], left: [LEFT_SAYS.cut, NOT_SVG(PACK_LIMITS.names).replace('10000', '10,000')] })
    expect(atInstall(folder)).toEqual({ icons: [], faults: ['This folder holds more than 10,000 names at its top, so it was not looked at.'], left: [] })
  })
})

/** A number from 0 up to `below`, the next of a row that a seed makes: the same folders at every run. */
function seeded(seed: number): (below: number) => number {
  let state = seed
  return (below) => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648
    return Math.floor((state / 2_147_483_648) * below)
  }
}

describe('the two readers of a folder', () => {
  it('say the same fault of a hundred made folders, to the letter', () => {
    const next = seeded(2978)
    let alone = 0
    for (let at = 0; at < 100; at += 1) {
      const holds: { [name: string]: Laid } = {}
      const files = next(6)
      for (let file = 0; file < files; file += 1) holds[`view${file}${next(2) === 0 ? END : EARLIER_END}`] = VIEW
      const small = next(3) === 0
      const pictures = Object.fromEntries(Array.from({ length: next(3) }, (_, picture) => [`p${picture}.svg`, SVG]))
      if (small) Object.assign(holds, { [PACK_FILE]: smallFile(`Made ${at}`, 'icons'), icons: pictures })
      else Object.assign(holds, pictures)
      if (next(2) === 0) holds.docs = { 'page.md': 'a page' }
      if (next(2) === 0) holds[next(2) === 0 ? '.hidden' : `.hidden${END}`] = VIEW
      const folder = folderOf(`made${at}`, holds)
      const fault = standing(folder).faults
      expect(atInstall(folder).faults, JSON.stringify(Object.keys(holds))).toEqual(fault)
      if (fault[0] === CARD_SAYS.extensionFiles(files)) alone += 1
    }
    expect(alone).toBeGreaterThan(10)
  })

  it('differ on a picture that an install cannot write, with such a file beside it: the reader of a standing pack opens no picture, and the look says that the pack brings nothing', () => {
    const folder = folderOf('lamps', { 'lamp.svg': NO_PICTURE, [`costs${END}`]: VIEW })
    expect(standing(folder)).toMatchObject({ icons: ['lamp'], faults: [] })
    expect(atInstall(folder)).toEqual({ icons: [], faults: [CARD_SAYS.nothing], left: [notWritten('lamp.svg'), ...leftSaid({ elsewhere: 1 })] })
  })
})

/** The one pack that a look finds in a folder of a zip. */
async function inZip(holds: Held): Promise<Said> {
  const look = await lookAtZip(await repositoryZip({ lamps: holds }), ['lamps'], 'top')
  if ('refused' in look) throw new Error(`refused: ${look.refused}`)
  const [lamps] = look.folders
  if ('refused' in lamps) throw new Error(`refused: ${lamps.refused}`)
  expect(lamps.packs).toHaveLength(1)
  return said(lamps.packs[0].row)
}

describe.each<[string, (holds: { [name: string]: string }) => Said | Promise<Said>]>([
  ['on the disk', (holds) => atInstall(folderOf('lamps', holds))],
  ['of a zip', inZip],
])('a look at a folder %s that holds a picture that an install cannot write', (_where, lookOf) => {
  it('with a file of an extension beside it: the pack brings nothing, the picture is named and the file is counted among what was left', async () => {
    expect(await lookOf({ 'lamp.svg': NO_PICTURE, [`costs${END}`]: VIEW })).toEqual({ icons: [], faults: [CARD_SAYS.nothing], left: [notWritten('lamp.svg'), ...leftSaid({ elsewhere: 1 })] })
  })

  it('with a picture that it can write and a file of an extension beside it: the other picture is taken', async () => {
    expect(await lookOf({ 'lamp.svg': SVG, 'wick.svg': NO_PICTURE, [`costs${END}`]: VIEW })).toEqual({ icons: ['lamp'], faults: [], left: [notWritten('wick.svg'), ...leftSaid({ elsewhere: 1 })] })
  })

  it('and nothing else: the pack brings nothing', async () => {
    expect(await lookOf({ 'lamp.svg': NO_PICTURE })).toEqual({ icons: [], faults: [CARD_SAYS.nothing], left: [notWritten('lamp.svg')] })
  })

  it('says of files of extensions alone where they go', async () => {
    expect(await lookOf({ [`costs${END}`]: VIEW, [`reviews${EARLIER_END}`]: VIEW })).toEqual({ icons: [], faults: [CARD_SAYS.extensionFiles(2)], left: [] })
  })
})

describe('a folder of a zip that holds only the files of extensions', () => {
  const REPOSITORY = { views: { [`costs${END}`]: VIEW, [`reviews${END}`]: VIEW } }

  it('is left out with the one sentence', async () => {
    const look = await lookAtZip(await repositoryZip(REPOSITORY), ['views'], 'top')
    if ('refused' in look) throw new Error(`refused: ${look.refused}`)
    const [views] = look.folders
    if ('refused' in views) throw new Error(`refused: ${views.refused}`)
    expect(views.packs.map(({ row, files }) => [row.id, row.faults, row.left, files])).toEqual([['views', [CARD_SAYS.extensionFiles(2)], [], []]])
  })

  it('unpacks no byte of them', async () => {
    const read = await readArchive(await repositoryZip(REPOSITORY), ['views'])
    if (!read.ok) throw new Error(read.why)
    expect(read.folders[0].entries.map(({ name, data }) => [name, data])).toEqual([
      [`costs${END}`, null],
      [`reviews${END}`, null],
    ])
  })
})
