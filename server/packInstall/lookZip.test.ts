import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ARCHIVE_SAYS, readArchive, readArchiveTop } from '../../src/extend/packs/archive'
import { PACK_FILE, PACK_LIMITS } from '../../src/extend/packs/manifest'
import { fileEndsRead } from '../../src/model/fileEnds'
import { COMMIT, repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import type { Held } from '../../src/solid/model/testing/repositoryZip'
import { lookAt, LOOK_LIMITS } from './look'
import type { Looked, LookedPack, MemoryPack } from './look'
import { lookAtZip } from './lookZip'
import type { ZipFolderLook } from './lookZip'
import { HELLO, lay, smallFile, SVG } from './testing/laid'
import { treeOf } from './testing/trees'

/** The look at the zip of a repository answers what the look at a folder of this computer answers of the same files. */

// Every reading of a zip is the reader's own; a row counts what it was asked for.
vi.mock('../../src/extend/packs/archive', async (original) => {
  const actual = await original<typeof import('../../src/extend/packs/archive')>()
  return { ...actual, readArchive: vi.fn(actual.readArchive), readArchiveTop: vi.fn(actual.readArchiveTop) }
})

/** The id that these rows give a pack at the top of a repository, and the name of the folder that a repository is laid in. */
const TOP_ID = 'top'
const MB = 1024 * 1024

let root: string
let made = 0

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-look-zip-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

afterEach(() => {
  vi.mocked(readArchive).mockClear()
  vi.mocked(readArchiveTop).mockClear()
})

/** A pack of one picture that says its name. */
const pack = (name: string): Held => ({ [PACK_FILE]: smallFile(name, 'icons'), icons: { 'a.svg': SVG } })

/** A pack of so many pictures, each as heavy as a picture may be. */
const heavy = (name: string, pictures: number): Held => ({ [PACK_FILE]: smallFile(name, 'icons'), icons: Object.fromEntries(Array.from({ length: pictures }, (_, at) => [`i${at}.svg`, PACK_LIMITS.svgBytes])) })

const numbered = (count: number, holds: (name: string) => Held, letter = 'p'): Held => Object.fromEntries(Array.from({ length: count }, (_, at) => `${letter}${String(at).padStart(3, '0')}`).map((name) => [name, holds(name)]))

/** What a look says; but the mark of a row, which moves with the time of a file, and where the files lie. */
const said = (look: Looked<LookedPack | MemoryPack>): unknown => ({
  several: look.several,
  notLookedAt: look.notLookedAt,
  passed: look.passed,
  said: look.said,
  packs: look.packs.map(({ row, card, small, files }) => ({ row: { ...row, mark: '' }, card, small, files: files.map(({ as, kind, sha256 }) => [as, kind, sha256]) })),
})

const idsOf = (look: ZipFolderLook): string[] => ('refused' in look ? [look.refused] : look.packs.map(({ row }) => row.id))
const faultsOf = (look: ZipFolderLook): string[][] => ('refused' in look ? [] : look.packs.map(({ row }) => row.faults))
const saidBy = (look: ZipFolderLook): string[] => ('refused' in look ? [look.refused] : look.said)

async function zipLook(repository: Held, folders: string[], topId: string | null = TOP_ID): Promise<ZipFolderLook[]> {
  const look = await lookAtZip(await repositoryZip(repository), folders, topId)
  if ('refused' in look) throw new Error(`refused: ${look.refused}`)
  expect(look.commit).toBe(COMMIT)
  return look.folders
}

/** One repository laid in a folder of this computer and made a zip: what the look of each says of the folder named. */
async function both(repository: Held, named: string): Promise<{ disk: unknown; zip: unknown }> {
  made += 1
  const disk = lookAt(path.join(lay(path.join(root, `case-${made}`, TOP_ID), repository), ...named.split('/')))
  // The top of a repository is looked at where no folder is named.
  const [zip] = await zipLook(repository, named === '' ? [] : [named])
  if ('refused' in disk || 'refused' in zip) throw new Error('the folder was not looked at')
  return { disk: said(disk), zip: said(zip) }
}

/** One small pack with everything a stranger's folder may hold. */
const STRANGE: Held = {
  [PACK_FILE]: '{}',
  'README.md': 'a page',
  'notes.txt': 'a file of another kind',
  'link.svg': { link: 'icons/a.svg' },
  icons: { 'a.svg': SVG, 'b.svg': `${SVG} `, 'Twin.svg': SVG, 'twin.svg': SVG, 'heavy.svg': PACK_LIMITS.svgBytes + 1, deeper: { 'c.svg': SVG } },
  shapes: { 'thing.json': '{"name":"Thing"}', 'thing.svg': SVG },
  more: { 'one.json': '{}' },
}

/** Names of folders that a list of packs passes over or that no disk of every kind keeps, each mark made from its number. */
const ESCAPE = String.fromCharCode(0x1b)
const HOSTILE: Held = { 'C:': pack('Colon'), 'ends.': pack('Dot'), '.hidden': pack('Hidden'), [`clear${ESCAPE}[2J`]: pack('Escape'), 'a|b': pack('Bar'), good: pack('Good') }

describe('one tree, laid in a folder and made a zip, is looked at the same', () => {
  it.each<[string, Held]>([
    ['the example pack', treeOf(HELLO)],
    ['a folder of three packs', { a: pack('A'), b: pack('B'), c: pack('C') }],
    ['a folder of pictures with no small file', { 'a.svg': SVG, 'b.svg': `${SVG} ` }],
    ['a pack with a fault in its small file', { [PACK_FILE]: 'no json', icons: { 'a.svg': SVG } }],
    ['a pack with a link, a file of another kind, a folder inside icons, two names that differ by capitals and a picture one byte past its bound', STRANGE],
    ['a folder of 13 packs, of which 12 are looked at', numbered(LOOK_LIMITS.packs + 1, pack)],
    ['a folder whose folders have names that no pack can have', HOSTILE],
  ])('%s', async (_, tree) => {
    const { disk, zip } = await both({ named: tree }, 'named')
    expect(zip).toEqual(disk)
  })

  it.skipIf(process.platform === 'win32' || process.platform === 'darwin')('two packs whose names a disk holds as one: the second is refused', async () => {
    const { disk, zip } = await both({ named: { Pack: pack('Upper'), pack: pack('Lower') } }, 'named')
    expect(zip).toEqual(disk)
    expect(JSON.stringify(zip)).toContain('Another pack of this folder, \\"Pack\\", has the same name on a disk')
  })

  it('the example pack of a zip has the row, the card and the files of the folder, and no folder of its own', async () => {
    const [look] = await zipLook({ hello: treeOf(HELLO) }, ['hello'])
    if ('refused' in look) throw new Error(look.refused)
    expect(look.packs.map(({ row, folder, files }) => [row.id, row.name, row.faults, folder, files.length])).toEqual([['hello', 'Hello pack', [], null, 7]])
  })

  it('a folder that is only a part of a pack is a folder of loose pictures', async () => {
    const { disk, zip } = await both({ uml: { [PACK_FILE]: smallFile('UML', 'icons', 'shapes'), shapes: { 'thing.json': '{"name":"Thing"}', 'thing.svg': SVG, 'other.svg': SVG } } }, 'uml/shapes')
    expect(zip).toEqual(disk)
    expect(zip).toMatchObject({ several: false, packs: [{ small: false, row: { id: 'shapes', icons: ['other', 'thing'] } }] })
  })

  it.each<[string, Held]>([
    ['one pack', pack('Top')],
    ['folders that each hold a pack file', { a: pack('A'), b: pack('B'), 'README.md': 'a page' }],
  ])('the top of a repository, for which no folder is named, is looked at as a folder of this computer that holds the same: %s', async (_, repository) => {
    const { disk, zip } = await both(repository, '')
    expect(zip).toEqual(disk)
  })

  it('no sentence of a look holds a mark of a name of the zip that is not shown', async () => {
    const [look] = await zipLook({ named: HOSTILE }, ['named'])
    expect(JSON.stringify(look)).not.toContain('\\u001b')
    expect(idsOf(look)).toEqual(['C:', 'a|b', 'ends.', 'good'])
  })
})

describe('what a zip says that a folder of this computer cannot', () => {
  it('a named folder that the zip does not hold is said for that folder alone', async () => {
    const looks = await zipLook({ uml: pack('UML'), er: pack('ER'), 'file.txt': 'a file' }, ['uml', 'nope', 'file.txt', 'er'])
    expect(looks.map(idsOf)).toEqual([['uml'], ['missing'], ['missing'], ['er']])
  })

  it('answers the word of the reader where it refuses the zip, at the first reading or at the second', async () => {
    const noZip = await lookAtZip(new Blob(['no zip at all']), ['uml'], TOP_ID)
    expect(noZip).toEqual({ refused: 'not-a-zip' })
    expect(await lookAtZip(await repositoryZip({ uml: pack('UML') }, 'no commit'), ['uml'], TOP_ID)).toEqual({ refused: 'no-commit' })
  })

  it('packs that pass 16 MB together: a folder of this computer leaves the third and reads the one after it, and a zip of them is refused whole, as one reading unpacks no more', async () => {
    const repository = { full: { a: heavy('A', 40), b: heavy('B', 40), c: heavy('C', 40), d: pack('D') } }
    made += 1
    const disk = lookAt(path.join(lay(path.join(root, `case-${made}`), repository), 'full'))
    expect('refused' in disk ? [] : [disk.packs.map(({ row }) => row.id), disk.said]).toEqual([['a', 'b', 'd'], ['One install reads 16 MB: 1 folder was not read: "c".']])
    const zip = await lookAtZip(await repositoryZip(repository), ['full'], TOP_ID)
    expect(zip).toEqual({ refused: 'too-much' })
    expect(ARCHIVE_SAYS['too-much']).toBe('What you named unpacks to more than 16 MB. One install reads no more than that.')
  })

  it('a small file past its bound is said by the bound alone: of a zip its bytes are not counted to their end', async () => {
    const tree = { [PACK_FILE]: PACK_LIMITS.manifestBytes + 5000, icons: { 'a.svg': SVG } }
    made += 1
    const disk = lookAt(lay(path.join(root, `case-${made}`, 'named'), tree))
    expect('refused' in disk ? [] : disk.packs.map(({ row }) => row.faults)).toEqual([['superglass-pack.json is 25,000 bytes; 20,000 is the most the small file may be.']])
    const [zip] = await zipLook({ named: tree }, ['named'])
    expect(faultsOf(zip)).toEqual([['superglass-pack.json is more than 20,000 bytes; that is the most the small file may be.']])
  })
})

describe('the bounds of one install are one, however many folders were named', () => {
  it('reads the zip twice at the most, and asks it only for the folders inside that a look enters: 12 of 300', async () => {
    const [look] = await zipLook({ many: numbered(300, () => ({ 'a.svg': SVG })) }, ['many'])
    expect(vi.mocked(readArchive).mock.calls.map(([, folders]) => folders)).toEqual([['many'], Array.from({ length: LOOK_LIMITS.packs }, (_, at) => `many/p${String(at).padStart(3, '0')}`)])
    expect([idsOf(look).length, saidBy(look)]).toEqual([LOOK_LIMITS.packs, ['288 more folders were not read: one install takes 12 packs. Install them from their own folders.']])
  })

  it('reads the zip once where every named folder has a small file', async () => {
    await zipLook({ a: pack('A'), b: pack('B') }, ['a', 'b'])
    expect(vi.mocked(readArchive)).toHaveBeenCalledTimes(1)
  })

  it('takes 12 packs over all the folders in the order they were named, and says what was not read', async () => {
    const looks = await zipLook({ a: numbered(8, pack), b: numbered(8, pack, 'q'), c: pack('C') }, ['a', 'b', 'c'])
    expect(vi.mocked(readArchive).mock.calls[1][1]).toHaveLength(LOOK_LIMITS.packs)
    expect(looks.map((look) => idsOf(look).length)).toEqual([8, 4, 0])
    expect(looks.map(saidBy)).toEqual([[], ['4 more folders were not read: one install takes 12 packs. Install them from their own folders.'], ['1 more folder was not read: one install takes 12 packs. Install it from its own folder.']])
  })

  it('counts the bytes of the files that would be written over all named folders, also where two readings unpacked them', async () => {
    const looks = await zipLook({ a: heavy('A', 40), more: { c: heavy('C', 20), d: heavy('D', 40), e: pack('E') } }, ['a', 'more'])
    expect(looks.map(idsOf)).toEqual([['a'], ['c', 'e']])
    expect(looks.map(saidBy)).toEqual([[], ['One install reads 16 MB: 1 folder was not read: "d".']])
  })

  it('a folder of packs that comes when the bytes of the install are taken is said as not read, never as a pack of nothing', async () => {
    const looks = await zipLook({ a: heavy('A', 40), b: heavy('B', 40), more: { c: heavy('C', 40) } }, ['a', 'b', 'more'])
    expect(looks.map(idsOf)).toEqual([['a'], ['b'], []])
    expect(saidBy(looks[2])).toEqual(['One install reads 16 MB: 1 folder was not read.'])
    expect(2 * 40 * PACK_LIMITS.svgBytes).toBeLessThan(16 * MB)
  })

  /** A folder that is one pack of a loose picture, though a folder inside it holds so many pictures more. */
  const looseWith = (pictures: number): Held => ({ 'a.svg': SVG, inside: Object.fromEntries(Array.from({ length: pictures }, (_, at) => [`i${at}.svg`, PACK_LIMITS.svgBytes])) })

  it('the bytes of folders that were looked at inside a folder which is one pack after all are not counted', async () => {
    const looks = await zipLook({ a: heavy('A', 20), x: looseWith(50), more: { c: heavy('C', 30) } }, ['a', 'x', 'more'])
    expect(looks.map(idsOf)).toEqual([['a'], ['x'], ['c']])
  })

  it('the bytes of the packs that were taken before such a folder are still counted after it', async () => {
    const looks = await zipLook({ a: heavy('A', 60), x: looseWith(1), more: { c: heavy('C', 30) } }, ['a', 'x', 'more'])
    expect(looks.map(idsOf)).toEqual([['a'], ['x'], []])
    expect(saidBy(looks[2])).toEqual(['One install reads 16 MB: 1 folder was not read.'])
  })

  it('two packs of one install whose names a disk holds as one are never both taken, also where they lie in two named folders', async () => {
    const looks = await zipLook({ x: { Pack: pack('Upper') }, y: { pack: pack('Lower') } }, ['x/Pack', 'y/pack'])
    expect(looks.map(idsOf)).toEqual([['Pack'], ['pack']])
    expect(looks.map(faultsOf)).toEqual([[[]], [['Another folder that was named holds a pack "Pack", which a disk keeps under the same name, so this pack is not taken.']]])
  })

  it('a folder of packs whose packs all have the names of packs that were taken before is still a folder of packs', async () => {
    const looks = await zipLook({ one: { uml: pack('First') }, two: { UML: pack('Second') } }, ['one', 'two'])
    expect(looks.map((look) => ['refused' in look ? null : look.several, idsOf(look), faultsOf(look).map((faults) => faults.length)])).toEqual([[true, ['uml'], [0]], [true, ['UML'], [1]]])
  })
})

describe('the top of a repository', () => {
  /** What a repository of code holds beside its packs: pictures, and folders with none of a pack's files or with pictures alone. */
  const CODE: Held = { 'README.md': 'a page', 'logo.svg': SVG, '.github': { workflows: { 'check.yml': 'on: push' } }, docs: { 'a.svg': SVG }, src: { icons: { 'b.svg': SVG } } }
  const readings = (): unknown => [vi.mocked(readArchiveTop).mock.calls.length, ...vi.mocked(readArchive).mock.calls.map(([, folders]) => folders)]

  it('holds the packs of the folders that hold a pack file, at the top and in its folder packs, in one order by their names; no other folder is a row or a sentence', async () => {
    const [look] = await zipLook({ ...CODE, zeta: pack('Zeta'), uml: pack('UML'), packs: { aws: pack('AWS'), notes: { 'a.svg': SVG }, deep: { er: pack('ER') } } }, [])
    expect('refused' in look ? look : [look.several, idsOf(look), look.packs.map(({ card }) => card.name), look.said, look.passed, look.notLookedAt]).toEqual([true, ['aws', 'uml', 'zeta'], ['AWS', 'UML', 'Zeta'], [], 0, 0])
    expect(readings()).toEqual([1, ['packs/aws', 'uml', 'zeta']])
  })

  it('is one pack where a pack file lies at the top, under the id that the caller hands: the folders inside are not looked at for packs', async () => {
    const [look] = await zipLook({ ...pack('Top'), uml: pack('UML'), packs: { aws: pack('AWS') } }, [])
    expect('refused' in look ? look : [look.several, idsOf(look)]).toEqual([false, [TOP_ID]])
    expect(readings()).toEqual([1, ['']])
  })

  it('is refused where it is one pack and the caller has no id for it, before a file is unpacked', async () => {
    expect(await zipLook(pack('Top'), [], null)).toEqual([{ refused: 'no-id' }])
    expect(readings()).toEqual([1])
  })

  it.each<[string, Held]>([
    ['pictures and shapes of its own and no pack file', { ...CODE, icons: { 'a.svg': SVG }, shapes: { 'thing.json': '{"name":"Thing"}' } }],
    ['a pack file two folders down alone', { more: { deep: pack('Deep') } }],
  ])('holds no pack: %s', async (_, repository) => {
    expect(await zipLook(repository, [])).toEqual([{ refused: 'no-pack' }])
    expect(readings()).toEqual([1])
  })

  it('holds no pack and says how many files of extensions lie at its top, after one reading of the top and none of a folder', async () => {
    const [END, EARLIER_END] = fileEndsRead('extension')
    const files = { [`tolls${END}`]: '{}', [`queues${EARLIER_END}`]: '{}', views: { [`gates${END}`]: '{}' } }
    expect(await zipLook({ ...CODE, ...files }, [])).toEqual([{ refused: 'no-pack', extensionFiles: 2 }])
    expect(readings()).toEqual([1])
  })

  it('lists 12 packs of 300, read in one reading of the zip, and says how many more hold a pack file', async () => {
    const [look] = await zipLook({ ...CODE, ...numbered(13, pack), packs: numbered(287, pack, 'q') }, [])
    expect([idsOf(look), saidBy(look)]).toEqual([Array.from({ length: LOOK_LIMITS.packs }, (_, at) => `p${String(at).padStart(3, '0')}`), ['288 more folders were not read: one install takes 12 packs. Install them from their own folders.']])
    expect(readings()).toEqual([1, Array.from({ length: LOOK_LIMITS.packs }, (_, at) => `p${String(at).padStart(3, '0')}`)])
  })

  it('unpacks and counts no file of a folder that holds no pack file', async () => {
    const pictures = Object.fromEntries(Array.from({ length: 40 }, (_, at) => [`i${at}.svg`, PACK_LIMITS.svgBytes]))
    const [look] = await zipLook({ a: pack('A'), heavy: { icons: pictures }, more: { icons: pictures }, icons: pictures }, [])
    expect([idsOf(look), saidBy(look)]).toEqual([['a'], []])
  })

  it('never takes two packs that a disk holds under one name: the first by name is taken, and the other says that the repository holds it', async () => {
    const [look] = await zipLook({ uml: pack('At the top'), UML: pack('In capitals'), packs: { uml: pack('In packs') } }, [])
    const twin = 'This repository holds another pack "UML", which a disk keeps under the same name, so this pack is not taken.'
    expect([idsOf(look), faultsOf(look)]).toEqual([['UML', 'uml', 'uml'], [[], [twin], [twin]]])
  })

  it('passes over a folder with a pack file whose name no pack can have, and counts it', async () => {
    const [look] = await zipLook(HOSTILE, [])
    expect(JSON.stringify(look)).not.toContain('\\u001b')
    expect('refused' in look ? look : [idsOf(look), look.passed, look.unseen]).toEqual([['C:', 'a|b', 'ends.', 'good'], 2, 1])
  })
})
