import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ArchiveEntry } from '../../src/extend/packs/archive'
import { CARD_SAYS } from '../../src/extend/packs/card'
import { PACK_FILES_READ, PACK_LIMITS } from '../../src/extend/packs/manifest'
import type { PackRow } from '../../src/extend/packs/manifest'
import { NAME } from '../../src/name.mjs'
import { sha256Of } from '../linkedCopies'
import { readPack } from '../packs'
import type { ReadPack } from '../packs'
import { entriesOfFolder } from './folder'
import { bytesOfEntry, lookAt, LOOK_LIMITS } from './look'
import type { Looked, LookedPack } from './look'
import { filesRead, HELLO, lay, readsEverything, smallFile, SVG } from './testing/laid'
import type { Laid } from './testing/laid'

/** A shape's file that the app's reader takes, under any id. */
const SHAPE = fs.readFileSync(path.join(HELLO, 'shapes', 'router.json'), 'utf8')
/** A picture of as many bytes as a picture may have: a group, so that it is written as it came, and blanks. */
const FULL_ENDS = '<rect width="8" height="8"/></g></svg>'
const FULL = `${'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><g>'.padEnd(PACK_LIMITS.svgBytes - FULL_ENDS.length)}${FULL_ENDS}`
const [SMALL, OLD_SMALL] = PACK_FILES_READ
/** A mark that no person sees, and one that breaks a line: each made from its number. */
const UNSEEN = String.fromCharCode(0x200b)
const BREAK = String.fromCharCode(0x0a)

let root: string
let made = 0

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-look-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** A folder under a name, in a place of its own. */
function folderOf(name: string, holds: { [name: string]: Laid }): string {
  made += 1
  return lay(path.join(root, `case-${made}`, name), holds)
}

function looked(folder: string): Looked {
  const look = lookAt(folder)
  if ('refused' in look) throw new Error(`refused: ${look.refused}`)
  return look
}

/** The one pack that a folder is. */
function packOf(folder: string): LookedPack {
  const look = looked(folder)
  expect({ several: look.several, packs: look.packs.length }).toEqual({ several: false, packs: 1 })
  return look.packs[0]
}

/** What a person is shown of a pack, and given: `mark` moves with a file's time, and `left` is of the folder that was read. */
const shown = ({ id, name, about, release, icons, shapes, faults }: PackRow): Partial<PackRow> => ({ id, name, about, release, icons, shapes, faults })

/** The files of a pack that its reader took, by the paths they have in the pack; the small file apart. */
function takenBy(read: ReadPack): string[] {
  const inFolder = read.small ? 'icons/' : ''
  const drawn = [...read.shapes.files.values()].flatMap(({ picture }) => (picture ? [`shapes/${picture.file}`] : []))
  return [...[...read.pictures.values()].map(({ file }) => `${inFolder}${file}`), ...[...read.shapes.files.keys()].map((id) => `shapes/${id}.json`), ...drawn].sort()
}

/** The pack as the app's list reads it once the files that a look takes are written, each under the name the judge gave it. */
function given(pack: LookedPack): ReadPack {
  made += 1
  const folder = path.join(root, `given-${made}`, pack.row.id)
  fs.mkdirSync(folder, { recursive: true })
  for (const file of pack.files) {
    const to = path.join(folder, ...file.as.split('/'))
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.copyFileSync(file.entry.file, to)
  }
  return readPack(folder, pack.row.id)
}

/** Holds a look equal to the reader of what it would write: the same row, and every file written is one the reader takes. */
function expectGivenAsShown(pack: LookedPack): void {
  expect(pack.row.faults).toEqual([])
  const read = given(pack)
  expect(shown(read.row)).toEqual(shown(pack.row))
  expect(takenBy(read)).toEqual(pack.files.filter((file) => file.kind !== 'manifest').map((file) => file.as).sort())
  expect(pack.files.filter((file) => file.kind === 'manifest')).toHaveLength(read.small ? 1 : 0)
  expect(pack.card.faults).toEqual([])
}

/** Holds a look equal to the reader of the same folder, as it stands when it is copied into packs/ by hand. */
function expectAsCopied(folder: string, pack: LookedPack): void {
  expect(shown(pack.row)).toEqual(shown(readPack(folder, path.basename(folder)).row))
}

describe('a look at a folder and the reader of a pack that stands are one', () => {
  it('the example pack: what the look shows is what the app lists of the folder, and of what would be written', () => {
    const pack = packOf(HELLO)
    expect(shown(pack.row)).toEqual({ ...shown(pack.row), id: 'hello', name: 'Hello pack', icons: ['crate', 'lighthouse', 'router'], shapes: ['crate', 'router'], faults: [] })
    expect(pack.files.map((file) => file.as).sort()).toEqual([SMALL, 'icons/crate.svg', 'icons/lighthouse.svg', 'icons/router.svg', 'shapes/crate.json', 'shapes/router.json', 'shapes/router.svg'].sort())
    expect(pack.row.left).toEqual([])
    expect(pack.card).toMatchObject({ id: 'hello', name: 'Hello pack', author: 'Superglass', license: 'MIT' })
    expectAsCopied(HELLO, pack)
    expectGivenAsShown(pack)
  })

  it('two small files: the first by name is the pack\'s, and the other is never written', () => {
    const folder = folderOf('two', { [OLD_SMALL]: smallFile('Second', 'shapes'), [SMALL]: smallFile('First', 'icons'), icons: { 'a.svg': SVG }, shapes: { 'router.json': SHAPE } })
    const pack = packOf(folder)
    expect(shown(pack.row)).toMatchObject({ name: 'First', icons: ['a'], shapes: [] })
    expect(pack.files.map((file) => file.as)).toEqual([SMALL, 'icons/a.svg'])
    expectAsCopied(folder, pack)
    expectGivenAsShown(pack)
  })

  it('a kind that the small file does not bring is counted and never written', () => {
    const folder = folderOf('shapes-alone', { [SMALL]: smallFile('Shapes alone', 'shapes'), icons: { 'a.svg': SVG, 'b.svg': SVG }, shapes: { 'router.json': SHAPE, 'router.svg': SVG } })
    const pack = packOf(folder)
    expect(pack.files.map((file) => file.as)).toEqual([SMALL, 'shapes/router.json', 'shapes/router.svg'])
    expect(pack.row.left).toEqual(['2 files in "icons", "shapes" or "iconSet" were passed over: the pack does not say that it brings them.'])
    expectAsCopied(folder, pack)
    expectGivenAsShown(pack)
  })

  it('a file one byte over its bound is left by its size and never opened', () => {
    const folder = folderOf('heavy', {
      [SMALL]: smallFile('Heavy', 'icons', 'shapes'),
      icons: { 'full.svg': FULL, 'heavy.svg': PACK_LIMITS.svgBytes + 1, 'ok.svg': SVG },
      shapes: { 'heavy.json': PACK_LIMITS.shapeBytes + 1, 'router.json': SHAPE, 'router.svg': PACK_LIMITS.svgBytes + 1 },
    })
    let pack: LookedPack | undefined
    const files = filesRead(() => (pack = packOf(folder)))
    if (!pack) throw new Error('no pack')
    expect(shown(pack.row)).toMatchObject({ icons: ['full', 'ok'], shapes: ['router'] })
    expect(pack.row.left).toEqual(['3 files were left: a picture may be 200,000 bytes and a shape\'s file 8,000.'])
    // A look reads each file that it takes once, and nothing that is over its bound.
    expect(files.map(({ file }) => path.relative(folder, file)).sort()).toEqual([path.join('icons', 'full.svg'), path.join('icons', 'ok.svg'), path.join('shapes', 'router.json'), SMALL])
    expectAsCopied(folder, pack)
    expectGivenAsShown(pack)
  })

  it.skipIf(process.platform === 'win32')('hostile names: what the look takes the app lists, and it writes no name that only some disks keep', { timeout: 5_000 }, () => {
    const far = lay(path.join(root, 'far'), { 'far.svg': SVG, 'far.json': SHAPE })
    const folder = folderOf('hostile', {
      [SMALL]: smallFile('Hostile', 'icons', 'shapes'),
      'README.md': 'a page',
      'loose.svg': SVG,
      icons: {
        'ok.svg': SVG,
        'Twin.svg': SVG,
        'twin.svg': SVG,
        'NUL.svg': SVG,
        'a:b.svg': SVG,
        'a\\b.svg': SVG,
        'end .svg': SVG,
        [`un${UNSEEN}seen.svg`]: SVG,
        [`two${BREAK}lines.svg`]: SVG,
        [`${'a'.repeat(PACK_LIMITS.fileName + 1)}.svg`]: SVG,
        '.hidden.svg': SVG,
        'notes.txt': 'no picture',
        'link.svg': { link: path.join(far, 'far.svg') },
        'pipe.svg': 'fifo',
        inside: { 'deep.svg': SVG },
      },
      shapes: { 'router.json': SHAPE, 'Router.JSON': SHAPE, 'broken.json': '{', 'broken.svg': SVG, 'link.json': { link: path.join(far, 'far.json') }, 'pipe.json': 'fifo', 'lone.svg': SVG },
    })
    let pack: LookedPack | undefined
    const files = filesRead(() => (pack = packOf(folder)))
    if (!pack) throw new Error('no pack')
    expect(shown(pack.row)).toMatchObject({ name: 'Hostile', icons: ['Twin', 'ok'], shapes: ['router'], faults: [] })
    expect(pack.files.map((file) => file.as)).toEqual([SMALL, 'shapes/router.json', 'icons/Twin.svg', 'icons/ok.svg'])
    // Nothing but a plain file that is taken is opened, to be read and never to be written; no link and no pipe.
    expect(files.map(({ file }) => path.relative(folder, file)).sort()).toEqual([path.join('icons', 'Twin.svg'), path.join('icons', 'ok.svg'), path.join('shapes', 'broken.json'), path.join('shapes', 'router.json'), SMALL])
    expect(files.every(({ flags }) => typeof flags === 'number' && (flags & (fs.constants.O_WRONLY | fs.constants.O_RDWR | fs.constants.O_CREAT)) === 0 && (flags & fs.constants.O_NOFOLLOW) !== 0)).toBe(true)
    // A row says twelve sentences and how many more there were: the shape that its reader refused comes first, by its name.
    expect(pack.row.left).toEqual([
      expect.stringMatching(/^"shapes\/broken\.json" was left: /),
      '2 links were passed over: a pack brings its own files, and a link points at another place.',
      '3 names of a kind that is no file were passed over.',
      '2 files that are no part of a pack were passed over: a pack is superglass-pack.json, the pictures in "icons", the shapes in "shapes" and an icon set in "iconSet".',
      '1 file with a name of more than 80 characters was left.',
      '2 files were left: a name may not hold a character that is not seen or that breaks a line.',
      '2 files were left: a name may not hold < > : " / \\ | ? or *, which not every disk can keep.',
      '1 file was left: a name may not end in a dot or a blank.',
      '1 file was left: Windows keeps the name for a device.',
      '1 shape was left: a shape\'s file is named by its id, in lower-case letters, digits and hyphens.',
      '1 file was left: another file of the pack has the same name, or the same but for its capitals.',
      '1 .svg file beside superglass-pack.json was passed over: a pack with the small file keeps its pictures in its folder "icons".',
      'and 1 more.',
    ])
    expectGivenAsShown(pack)
  })

  it('a shape that the app\'s reader refuses is left in the reader\'s words, and its picture goes with no shape', () => {
    const folder = folderOf('broken', { [SMALL]: smallFile('Broken', 'shapes'), shapes: { 'broken.json': '{', 'broken.svg': SVG, 'router.json': SHAPE } })
    const pack = packOf(folder)
    expect(pack.files.map((file) => file.as)).toEqual([SMALL, 'shapes/router.json'])
    expect(pack.row.left).toEqual(readPack(folder, 'broken').row.left)
    expect(pack.row.left).toEqual([expect.stringMatching(/^"shapes\/broken\.json" was left: /), '1 picture in "shapes" was passed over: it goes with no shape that was taken.'])
    expectAsCopied(folder, pack)
    expectGivenAsShown(pack)
  })

  it('a folder of pictures with no small file, and a folder with nothing: as the app reads each in packs/', () => {
    const pictures = folderOf('My icons', { 'b.svg': SVG, 'A.SVG': SVG, 'notes.txt': 'no picture', docs: { 'page.md': 'a page' } })
    const pack = packOf(pictures)
    expect(shown(pack.row)).toMatchObject({ id: 'My icons', icons: ['A', 'b'], faults: [] })
    expect(pack.files.map((file) => file.as)).toEqual(['A.svg', 'b.svg'])
    expectAsCopied(pictures, pack)
    expectGivenAsShown(pack)

    const empty = folderOf('empty', { docs: { 'page.md': 'a page' } })
    expect(packOf(empty)).toMatchObject({ row: { faults: [CARD_SAYS.nothing] }, files: [] })
    expectAsCopied(empty, packOf(empty))
  })

  it('a pack that is refused is refused in the reader\'s own words, and nothing of it would be written', () => {
    const far = lay(path.join(root, 'far-small'), { [SMALL]: smallFile('Far', 'icons') })
    const refused: { [name: string]: { [name: string]: Laid } } = {
      'small-link': { [SMALL]: { link: path.join(far, SMALL) }, icons: { 'a.svg': SVG }, 'b.svg': SVG },
      'small-folder': { [SMALL]: { 'a.svg': SVG }, icons: { 'a.svg': SVG } },
      'small-heavy': { [SMALL]: PACK_LIMITS.manifestBytes + 1, icons: { 'a.svg': SVG } },
      'small-broken': { [SMALL]: '{ "format": ', icons: { 'a.svg': SVG } },
      'old-small-broken': { [OLD_SMALL]: '[]', icons: { 'a.svg': SVG } },
      [NAME.display]: { 'a.svg': SVG },
      NUL: { [SMALL]: smallFile('Device', 'icons'), icons: { 'a.svg': SVG } },
      ['n'.repeat(PACK_LIMITS.fileName + 1)]: { 'a.svg': SVG },
      'brings-nothing-taken': { [SMALL]: smallFile('Nothing', 'icons'), icons: { 'NUL.svg': SVG, 'a:b.svg': SVG } },
    }
    for (const [name, holds] of Object.entries(refused)) {
      const folder = folderOf(name, holds)
      const pack = packOf(folder)
      expect(pack.row.faults.length, name).toBeGreaterThan(0)
      expect(pack.files, name).toEqual([])
      expect(pack.card.faults, name).toEqual(pack.row.faults)
      // The last one is refused by the look alone: the app reads the two names that only some disks keep.
      if (name !== 'brings-nothing-taken') expectAsCopied(folder, pack)
    }
    expect(packOf(folderOf('small-link', refused['small-link'])).row.faults).toEqual([`${SMALL} is a link: a pack's small file is a plain file of its own.`])
    expect(packOf(folderOf('brings-nothing-taken', refused['brings-nothing-taken'])).row.faults).toEqual([CARD_SAYS.nothing])
  })

  it.skipIf(process.platform === 'win32')('a pipe where the small file should be: refused as no file, and the look does not wait on it', { timeout: 5_000 }, () => {
    const folder = folderOf('small-pipe', { [SMALL]: 'fifo', icons: { 'a.svg': SVG } })
    const pack = packOf(folder)
    expect(pack.row.faults).toEqual([`${SMALL} is no file: a pack's small file is a plain file of its own.`])
    expectAsCopied(folder, pack)
  })

  it.skipIf(readsEverything)('a small file and a folder that may not be read: said as the reader says them', () => {
    const shut = folderOf('shut-small', { [SMALL]: smallFile('Shut', 'icons'), icons: { 'a.svg': SVG } })
    fs.chmodSync(path.join(shut, SMALL), 0o000)
    expect(packOf(shut).row.faults).toEqual([`${SMALL} cannot be read.`])
    expectAsCopied(shut, packOf(shut))

    const closed = folderOf('closed', { 'a.svg': SVG })
    fs.chmodSync(closed, 0o000)
    try {
      expect(packOf(closed).row).toMatchObject({ faults: [CARD_SAYS.nothing], left: ['This folder cannot be listed: give yourself the right to read it.'] })
      expect(packOf(closed).row.left).toEqual(readPack(closed, 'closed').row.left)
    } finally {
      fs.chmodSync(closed, 0o700)
    }
  })

  it('keeps the SHA-256 of the bytes that it read of every file that would be written, and reads each of them once', () => {
    let pack: LookedPack | undefined
    const files = filesRead(() => (pack = packOf(HELLO)))
    expect(pack?.files.map(({ as, sha256 }) => [as, sha256])).toEqual(pack?.files.map(({ as, entry }) => [as, sha256Of(fs.readFileSync(entry.file))]))
    expect(files.map(({ file }) => file).sort()).toEqual(pack?.files.map(({ entry }) => entry.file).sort())
  })

  it.skipIf(readsEverything)('leaves out a picture that cannot be read and says so, and the rest of the pack is taken', () => {
    const folder = folderOf('shut-picture', { [SMALL]: smallFile('Shut picture', 'icons', 'shapes'), icons: { 'a.svg': SVG, 'b.svg': SVG }, shapes: { 'router.json': SHAPE, 'router.svg': SVG } })
    for (const shut of [path.join('icons', 'a.svg'), path.join('shapes', 'router.svg')]) fs.chmodSync(path.join(folder, shut), 0o000)
    const pack = packOf(folder)
    expect(shown(pack.row)).toMatchObject({ icons: ['b'], shapes: ['router'], faults: [] })
    expect(pack.files.map((file) => file.as)).toEqual([SMALL, 'shapes/router.json', 'icons/b.svg'])
    expect(pack.row.left).toEqual(['"icons/a.svg" cannot be read.', '"shapes/router.svg" cannot be read.'])
    expectGivenAsShown(pack)
  })

  it('reads no byte of a picture that grew after its folder was listed: it is left out and said', () => {
    const folder = folderOf('grown', { [SMALL]: smallFile('Grown', 'icons'), icons: { 'a.svg': SVG, 'b.svg': SVG } })
    const grown = path.join(folder, 'icons', 'a.svg')
    // The small file is opened after the folder was listed and before a picture is read.
    const real = fs.openSync
    fs.openSync = ((...asked: Parameters<typeof fs.openSync>) => {
      if (path.basename(String(asked[0])) === SMALL) fs.appendFileSync(grown, '<!-- more -->')
      return real(...asked)
    }) as typeof fs.openSync
    syncBuiltinESMExports()
    let pack: LookedPack
    try {
      pack = packOf(folder)
    } finally {
      fs.openSync = real
      syncBuiltinESMExports()
    }
    expect(pack.files.map((file) => file.as)).toEqual([SMALL, 'icons/b.svg'])
    expect(pack.row).toMatchObject({ icons: ['b'], faults: [], left: ['"icons/a.svg" cannot be read.'] })
  })

  it('shapes under a folder\'s name that cannot name them are left, as the app leaves them', () => {
    const folder = folderOf('My Pack', { [SMALL]: smallFile('Mine', 'icons', 'shapes'), icons: { 'a.svg': SVG }, shapes: { 'router.json': SHAPE, 'router.svg': SVG } })
    const pack = packOf(folder)
    expect(shown(pack.row)).toMatchObject({ icons: ['a'], shapes: [], faults: [] })
    expect(pack.files.map((file) => file.as)).toEqual([SMALL, 'icons/a.svg'])
    expect(pack.row.left).toEqual(readPack(folder, 'My Pack').row.left)
    expectAsCopied(folder, pack)
    expectGivenAsShown(pack)
  })
})

describe('a look at a folder of packs', () => {
  const pack = (name: string): { [name: string]: Laid } => ({ [SMALL]: smallFile(name, 'icons'), icons: { 'a.svg': SVG } })

  it('says why a folder is not looked at: nothing there, a link, a file', () => {
    const folder = folderOf('there', { 'file.txt': 'a file', link: { link: '.' } })
    expect(lookAt(path.join(folder, 'not-there'))).toEqual({ refused: 'missing' })
    expect(lookAt(path.join(folder, 'link'))).toEqual({ refused: 'link' })
    expect(lookAt(path.join(folder, 'file.txt'))).toEqual({ refused: 'file' })
  })

  it.skipIf(process.platform === 'win32')('refuses a link as a link also where a slash is typed at its end', () => {
    const far = lay(path.join(root, 'far-typed'), pack('Far'))
    const folder = folderOf('typed', { link: { link: far } })
    expect(lookAt(`${path.join(folder, 'link')}${path.sep}`)).toEqual({ refused: 'link' })
  })

  it('reads a folder that is typed with a dot or two dots at its end under the folder\'s own name', () => {
    const folder = folderOf('dotted', pack('Dotted'))
    expect(packOf(`${folder}${path.sep}.`).row).toMatchObject({ id: 'dotted', name: 'Dotted', faults: [] })
    expect(packOf(`${path.join(folder, 'icons')}${path.sep}..`).row).toMatchObject({ id: 'dotted', name: 'Dotted', faults: [] })
  })

  it('gives a pack after a pack by name, each as its own folder reads, and passes over a name that no pack can have', () => {
    const folder = folderOf('root', { 'README.md': 'a page', beta: pack('Beta'), alpha: pack('Alpha'), '.git': pack('Hidden'), 'a:b': pack('Drive'), [`two${BREAK}lines`]: pack('Lines'), plain: { 'notes.txt': 'no pack' } })
    const look = looked(folder)
    expect(look).toMatchObject({ several: true, notLookedAt: 0, passed: 2, unseen: 1, said: ['2 folders were passed over: a name that begins with a dot, or that cannot be said on one line, is not read as a pack.'] })
    expect(look.packs.map(({ row }) => [row.id, row.name, row.faults])).toEqual([
      ['a:b', 'a:b', [CARD_SAYS.signs]],
      ['alpha', 'Alpha', []],
      ['beta', 'Beta', []],
      ['plain', 'plain', [CARD_SAYS.nothing]],
    ])
    for (const each of look.packs.slice(1, 3)) {
      expectAsCopied(path.join(folder, each.row.id), each)
      expectGivenAsShown(each)
    }
  })

  it.skipIf(process.platform === 'win32')('refuses a pack whose folder has a name that not every disk can keep, typed alone and in a folder of packs alike, and opens no file of it', () => {
    const refused: [string, string][] = [['a*b', CARD_SAYS.signs], ['a:b', CARD_SAYS.signs], ['a?b', CARD_SAYS.signs], ['p ', CARD_SAYS.ending], ['p.', CARD_SAYS.ending]]
    const folder = folderOf('some', { good: pack('Good'), ...Object.fromEntries(refused.map(([name]) => [name, pack(name)])) })
    let inside: Looked | undefined
    const files = filesRead(() => (inside = looked(folder)))
    expect(inside?.packs.map(({ row, files: written }) => [row.id, row.faults, written.length])).toEqual([...refused.slice(0, 3).map(([name, fault]) => [name, [fault], 0]), ['good', [], 2], ...refused.slice(3).map(([name, fault]) => [name, [fault], 0])])
    expect(files.map(({ file }) => path.relative(folder, file))).toEqual([path.join('good', SMALL), path.join('good', 'icons', 'a.svg')])
    for (const [name, fault] of refused) {
      const alone = packOf(path.join(folder, name))
      expect([alone.row.id, alone.row.faults, alone.files], name).toEqual([name, [fault], []])
    }
  })

  it('gives no row to a typed folder whose name a list of packs passes over, and says why in the list\'s own sentence', () => {
    const none = (sentence: string): Looked => ({ several: false, packs: [], notLookedAt: 0, passed: 1, unseen: 0, said: [sentence] })
    expect(looked(folderOf('.hidden', pack('Hidden')))).toEqual(none(CARD_SAYS.dot))
    expect(looked(folderOf(`S${UNSEEN}hapes`, { 'a.svg': SVG }))).toEqual(none(CARD_SAYS.unseen))
    expect(looked(folderOf(`two${BREAK}lines`, pack('Lines')))).toEqual(none(CARD_SAYS.unseen))
    expect(looked(folderOf('.several', { one: pack('One'), two: pack('Two') })).packs.map(({ row }) => row.id)).toEqual(['one', 'two'])
  })

  it.skipIf(process.platform === 'win32')('follows no link where a pack\'s folder should be, and says how many there were', () => {
    const far = lay(path.join(root, 'far-pack'), pack('Far'))
    const look = looked(folderOf('linked', { near: pack('Near'), away: { link: far } }))
    expect(look.packs.map(({ row }) => row.id)).toEqual(['near'])
    expect(look.said).toEqual(['1 link was passed over: a pack brings its own files, and a link points at another place.'])
  })

  it('refuses whole a folder with more than 10,000 names at its top and opens no file of it: which names a disk lists first decides nothing', () => {
    const others = Object.fromEntries(Array.from({ length: PACK_LIMITS.names + 1 }, (_, at) => [`n${at}.txt`, '']))
    const folder = folderOf('vast', { ...pack('Vast'), 'loose.svg': SVG, ...others })
    let look: Looked | undefined
    const files = filesRead(() => (look = looked(folder)))
    expect(look).toMatchObject({ several: false, packs: [{ row: { id: 'vast', icons: [], shapes: [], faults: ['This folder holds more than 10,000 names at its top, so it was not looked at.'] }, files: [] }] })
    expect(files).toEqual([])
  })

  it.skipIf(process.platform === 'win32' || process.platform === 'darwin')('takes the first by name of two packs that are one name on a disk that folds capitals or the forms of a letter, and opens no file of the other', () => {
    const [accented, accent, longS] = [0xe9, 0x301, 0x17f].map((code) => String.fromCodePoint(code))
    const twins = { Pack: pack('Upper'), pack: pack('Lower'), [`cafe${accent}`]: pack('Two forms'), [`caf${accented}`]: pack('One form'), mass: pack('Round s'), [`ma${longS}s`]: pack('Long s') }
    const folder = folderOf('twins', twins)
    let look: Looked | undefined
    const files = filesRead(() => (look = looked(folder)))
    expect(look?.packs.map(({ row, files: written }) => [row.name, row.faults.length, written.length])).toEqual([['Upper', 0, 2], ['Two forms', 0, 2], [`caf${accented}`, 1, 0], ['Round s', 0, 2], [`ma${longS}s`, 1, 0], ['pack', 1, 0]])
    expect(look?.packs.at(-1)?.row.faults).toEqual(['Another pack of this folder, "Pack", has the same name on a disk that does not tell capitals or two forms of a letter apart, so this pack is not taken.'])
    expect(files.map(({ file }) => path.relative(folder, file))).toEqual(['Pack', `cafe${accent}`, 'mass'].flatMap((name) => [path.join(name, SMALL), path.join(name, 'icons', 'a.svg')]))
  })

  it('looks at 12 packs and says how many folders more there are', () => {
    const names = Array.from({ length: LOOK_LIMITS.packs + 3 }, (_, at) => `p${String(at).padStart(2, '0')}`)
    const look = looked(folderOf('fifteen', Object.fromEntries(names.map((name) => [name, pack(name)]))))
    expect(look.packs.map(({ row }) => row.id)).toEqual(names.slice(0, LOOK_LIMITS.packs))
    expect({ notLookedAt: look.notLookedAt, said: look.said }).toEqual({ notLookedAt: 3, said: ['3 more folders were not read: one install takes 12 packs. Install them from their own folders.'] })
  })

  it('leaves the pack that would take it past 16 MB, asked of the sizes before a file of that pack is read, names it, and reads the ones after it that fit', () => {
    const full = (name: string): { [name: string]: Laid } => ({ [SMALL]: smallFile(name, 'icons'), icons: Object.fromEntries(Array.from({ length: 40 }, (_, at) => [`i${at}.svg`, PACK_LIMITS.svgBytes])) })
    const folder = folderOf('full', { a: full('A'), b: full('B'), c: full('C'), d: pack('D') })
    let look: Looked | undefined
    const files = filesRead(() => (look = looked(folder)))
    expect(look?.packs.map(({ row }) => row.id)).toEqual(['a', 'b', 'd'])
    expect({ notLookedAt: look?.notLookedAt, said: look?.said }).toEqual({ notLookedAt: 1, said: ['One install reads 16 MB: 1 folder was not read: "c".'] })
    expect(files.map(({ file }) => path.relative(folder, file)).filter((file) => file.startsWith('c'))).toEqual([path.join('c', SMALL)])
  })

  it('names three of the folders that did not fit, and counts the rest', () => {
    const full = { [SMALL]: smallFile('Full', 'icons'), icons: Object.fromEntries(Array.from({ length: 80 }, (_, at) => [`i${at}.svg`, PACK_LIMITS.svgBytes])) }
    const look = looked(folderOf('heavies', Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f'].map((name) => [name, full]))))
    expect([look.packs.length, look.notLookedAt, look.said]).toEqual([1, 5, ['One install reads 16 MB: 5 folders were not read: "b", "c", "d" and 2 more.']])
  })
})

describe('the bytes of a file of a look come from one place', () => {
  it('of a folder of this computer the file is opened, within its bound; held to its listing, a file that was written since is not read', () => {
    const folder = folderOf('loose', { 'a.svg': SVG })
    const [entry] = entriesOfFolder(folder).entries
    expect([bytesOfEntry(entry, SVG.length)?.toString(), bytesOfEntry(entry, SVG.length, true)?.toString()]).toEqual([SVG, SVG])
    expect(bytesOfEntry(entry, SVG.length - 1)).toBeNull()

    fs.writeFileSync(path.join(folder, 'a.svg'), `${SVG} `)
    expect([bytesOfEntry(entry, SVG.length + 1)?.toString(), bytesOfEntry(entry, SVG.length + 1, true)]).toEqual([`${SVG} `, null])
  })

  it('of memory the bytes in hand, as a copy of them; none past the bound, and none of a file that was not unpacked', () => {
    const data = new TextEncoder().encode(SVG)
    const entry: ArchiveEntry = { path: 'icons/a.svg', kind: 'file', bytes: data.length, name: 'a.svg', data }
    const bytes = bytesOfEntry(entry, data.length, true)
    data[0] = 0
    expect([bytes?.toString(), bytesOfEntry(entry, data.length)?.toString() === SVG]).toEqual([SVG, false])
    expect([bytesOfEntry(entry, data.length - 1), bytesOfEntry({ ...entry, data: null }, data.length)]).toEqual([null, null])
  })
})
