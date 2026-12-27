import { describe, expect, it } from 'vitest'
import { fileEndsRead } from '../../model/fileEnds'
import { AS_FOLDER, AS_LINK, fileEntry, repositoryZip, TOP, zipOfEntries } from '../../solid/model/testing/repositoryZip'
import type { Held } from '../../solid/model/testing/repositoryZip'
import { textBytes, watched } from '../../solid/model/testing/zipFile'
import type { Packed } from '../../solid/model/testing/zipFile'
import { directoryOf } from '../../solid/model/zip'
import { ARCHIVE_LIMITS, readArchive } from './archive'
import type { ArchiveEntry, ArchiveFolder } from './archive'
import { PACK_FILE, PACK_LIMITS } from './manifest'

/**
 * The folder "extensions" of a pack in the zip of a repository, as its reader hands it: the names beside the
 * entries of the pack, and bytes for the files that count alone. Every bound is held by a count of the bytes
 * that the zip was asked for, never by a clock.
 */

const [END] = fileEndsRead('extension')
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle cx="4" cy="4" r="3"/></svg>'
const SMALL = '{ "name": "Looms" }'
const WEFT = '{ "made-up": "weft" }'
const WARP = '{ "made-up": "warp" }'
const BOUND = PACK_LIMITS.extensionBytes

const foldersOf = async (zip: Blob, folders: string[]): Promise<ArchiveFolder[]> => {
  const answer = await readArchive(zip, folders)
  if (!answer.ok) throw new Error(answer.why)
  return answer.folders
}

const whyOf = async (zip: Blob, folders: string[] = ['looms']): Promise<string> => {
  const answer = await readArchive(zip, folders)
  return answer.ok ? 'read' : answer.why
}

const textOf = (data: Uint8Array | null): string | null => (data === null ? null : new TextDecoder().decode(data))
const handed = (entries: readonly ArchiveEntry[]): unknown[] => entries.map(({ path, kind, bytes, data }) => [path, kind, bytes, textOf(data)])
const withBytes = (folder: ArchiveFolder): string[] => folder.extensions.filter(({ data }) => data !== null).map(({ name }) => name)

async function sha256(data: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data as Uint8Array<ArrayBuffer>))
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** What a reading answered before the folder "extensions" was entered: every folder without that field, its bytes by their length and their SHA-256, as one SHA-256. */
async function asBefore(folders: readonly ArchiveFolder[]): Promise<string> {
  const said = []
  for (const { folder, held, entries, folders: inside } of folders) {
    const files = []
    for (const { path, kind, bytes, name, data } of entries) files.push([path, kind, bytes, name, data === null ? null : [data.length, await sha256(data)]])
    said.push([folder, held, inside, files])
  }
  return sha256(textBytes(JSON.stringify(said)))
}

const bytesAsked = (asked: Array<[number, number]>): number => asked.reduce((sum, [from, to]) => sum + to - from, 0)

/** The names under the top folder of which a byte was asked while the folders were read, and how many bytes of the zip were asked for in all. */
async function askedOf(zip: Blob, folders: string[]): Promise<{ names: string[]; bytes: number; times: number }> {
  const directory = await directoryOf(zip)
  if (!directory.ok) throw new Error(directory.why)
  const { file, asked } = watched(zip)
  await readArchive(file, folders)
  const names = new Set<string>()
  for (const [from] of asked.filter(([at]) => at < directory.at && at > 0)) {
    const entry = directory.entries.findLast((listed) => listed.at <= from)
    if (entry) names.add(new TextDecoder().decode(entry.name).slice(TOP.length + 1))
  }
  return { names: [...names].sort(), bytes: bytesAsked(asked), times: asked.length }
}

const LOOMS: Held = { [PACK_FILE]: SMALL, icons: { 'shuttle.svg': SVG }, extensions: { [`x-weft${END}`]: WEFT, [`x-warp${END}`]: WARP } }

describe('the folder "extensions" of a pack in the zip of a repository', () => {
  it('hands a file of a view and a file of a rule with their bytes, in the order of the names; the entries are those of before and "extensions" is still among the folders', async () => {
    const [looms] = await foldersOf(await repositoryZip({ looms: LOOMS }), ['looms'])
    expect(await asBefore([looms])).toBe('8b2c009e5644ccfd7ca6296dd16cf740baa8dbfb77832a58d717c0f8c4aa730c')
    expect(handed(looms.extensions)).toEqual([
      [`extensions/x-warp${END}`, 'file', WARP.length, WARP],
      [`extensions/x-weft${END}`, 'file', WEFT.length, WEFT],
    ])
    expect(looms.folders).toEqual(['extensions'])
    expect(handed(looms.entries)).toEqual([[PACK_FILE, 'file', SMALL.length, SMALL], ['icons/shuttle.svg', 'file', SVG.length, SVG]])
  })

  it('keeps no name of "extensions" of a folder with no small file, nor of the top of a repository that is no pack: the zip is asked for what it was asked before', async () => {
    const { [PACK_FILE]: _, ...pictures } = LOOMS
    const zip = await repositoryZip({ looms: pictures, extensions: { [`x-stray${END}`]: WEFT } })
    expect(await askedOf(zip, ['looms', ''])).toEqual({ names: ['looms/icons/shuttle.svg'], bytes: 2399, times: 5 })
    const read = await foldersOf(zip, ['looms', ''])
    expect(read.map(({ extensions, folders }) => [extensions, folders])).toEqual([[[], ['extensions']], [[], ['extensions', 'looms']]])
  })

  it.each([
    ['a link', { link: 'icons' }],
    ['a file', WEFT],
  ])('enters nothing where %s stands under the name "extensions"', async (_, under) => {
    const [looms] = await foldersOf(await repositoryZip({ looms: { ...LOOMS, extensions: under } }), ['looms'])
    expect([looms.extensions, looms.folders, looms.entries.find(({ path }) => path === 'extensions')?.data]).toEqual([[], [], null])
  })

  it('hands every name that does not count by its name and its kind, asks for no byte of it, and of two names that a disk keeps as one unpacks the first', async () => {
    const inFolder = (name: string): string => `${TOP}/looms/extensions/${name}`
    const zip = zipOfEntries([
      await fileEntry(`${TOP}/looms/${PACK_FILE}`, SMALL),
      { name: inFolder(`zq-linked${END}`), bytes: textBytes('elsewhere'), says: 9, ...AS_LINK },
      { name: `${inFolder(`zq-folder${END}`)}/`, bytes: new Uint8Array(0), ...AS_FOLDER },
      await fileEntry(inFolder(`zq-deep/zq-inside${END}`), WEFT),
      await fileEntry(inFolder('zq-notes.txt'), WEFT),
      await fileEntry(inFolder(`.zq-hidden${END}`), WEFT),
      await fileEntry(inFolder(`con${END}`), WEFT),
      await fileEntry(inFolder(`zq${'n'.repeat(PACK_LIMITS.fileName - 1)}${END}`), WEFT),
      await fileEntry(inFolder(`Zq-twin${END}`), WARP),
      await fileEntry(inFolder(`zq-twin${END}`), WEFT),
      await fileEntry(inFolder(`zq-${String.fromCharCode(233)}${END}`), WARP),
      await fileEntry(inFolder(`zq-e${String.fromCharCode(769)}${END}`), WEFT),
    ])
    const [looms] = await foldersOf(zip, ['looms'])
    expect(looms.extensions.map(({ name, kind, bytes }) => [name.replace(END, ''), kind, bytes])).toEqual([
      ['.zq-hidden', 'file', null],
      ['Zq-twin', 'file', WARP.length],
      ['con', 'file', null],
      ['zq-deep', 'other', null],
      [`zq-e${String.fromCharCode(769)}`, 'file', WEFT.length],
      ['zq-folder', 'other', null],
      ['zq-linked', 'link', null],
      ['zq-notes.txt', 'file', null],
      ['zq-twin', 'file', null],
      [`zq-${String.fromCharCode(233)}`, 'file', null],
      [`zq${'n'.repeat(PACK_LIMITS.fileName - 1)}`, 'file', null],
    ])
    expect(withBytes(looms)).toEqual([`Zq-twin${END}`, `zq-e${String.fromCharCode(769)}${END}`])
    expect((await askedOf(zip, ['looms'])).names).toEqual([`looms/extensions/Zq-twin${END}`, `looms/extensions/zq-e${String.fromCharCode(769)}${END}`, `looms/${PACK_FILE}`])
  })

  it('unpacks twelve of 1,000 files of the right name and hands 988 by their names', { timeout: 120_000 }, async () => {
    const many = Object.fromEntries(Array.from({ length: 1_000 }, (_, n) => [`x-${String(n).padStart(4, '0')}${END}`, WEFT]))
    const zip = await repositoryZip({ looms: { [PACK_FILE]: SMALL, extensions: many } })
    const [looms] = await foldersOf(zip, ['looms'])
    expect([looms.extensions.length, withBytes(looms).length, looms.extensions.filter(({ bytes }) => bytes === null).length]).toEqual([1_000, PACK_LIMITS.extensionFiles, 988])
    const asked = await askedOf(zip, ['looms'])
    expect(asked.names.length).toBe(1 + PACK_LIMITS.extensionFiles)
    expect(asked.bytes).toBeLessThan(2 * zip.size)
  })

  it('asks for no byte of a file whose directory says 50 MB, and stops a file that says 900 bytes and unpacks a thousand to one at its bound', async () => {
    const vast: Packed = { name: `${TOP}/looms/extensions/x-vast${END}`, bytes: textBytes(WEFT), says: 50 * 1024 * 1024 }
    const bomb: Packed = { ...(await fileEntry(`${TOP}/looms/extensions/x-bomb${END}`, 4 * 1024 * 1024)), says: 900 }
    const zip = zipOfEntries([await fileEntry(`${TOP}/looms/${PACK_FILE}`, SMALL), vast, bomb])
    const [looms] = await foldersOf(zip, ['looms'])
    expect(handed(looms.extensions)).toEqual([
      [`extensions/x-bomb${END}`, 'file', BOUND + 1, null],
      [`extensions/x-vast${END}`, 'file', BOUND + 1, null],
    ])
    expect((await askedOf(zip, ['looms'])).names).toEqual([`looms/extensions/x-bomb${END}`, `looms/${PACK_FILE}`])
  })

  it('refuses the zip whole where a file of "extensions" is longer or shorter than its directory says, as for any file', async () => {
    const lying = (says: number): Packed[] => [{ name: `${TOP}/looms/${PACK_FILE}`, bytes: textBytes(SMALL), says: SMALL.length }, { name: `${TOP}/looms/extensions/x-weft${END}`, bytes: textBytes(WEFT), says }]
    expect([await whyOf(zipOfEntries(lying(WEFT.length))), await whyOf(zipOfEntries(lying(WEFT.length - 1))), await whyOf(zipOfEntries(lying(WEFT.length + 1)))]).toEqual(['read', 'lies', 'lies'])
  })

  it.each([
    ['two dots', `extensions/../x-weft${END}`],
    ['a backslash', `extensions/x-${String.fromCharCode(92)}weft${END}`],
    ['a NUL', `extensions/x-${String.fromCharCode(0)}weft${END}`],
  ])('refuses a zip with %s in a path inside "extensions" before a byte is unpacked', async (_, name) => {
    const zip = zipOfEntries([await fileEntry(`${TOP}/looms/${PACK_FILE}`, SMALL), await fileEntry(`${TOP}/looms/${name}`, WEFT)])
    expect(await whyOf(zip)).toBe('not-as-made')
    expect((await askedOf(zip, ['looms'])).names).toEqual([])
  })

  it('unpacks the files of "extensions" of a folder that is asked a hundred times once: the zip is asked as often as for two askings', async () => {
    const zip = await repositoryZip({ looms: { [PACK_FILE]: SMALL, extensions: LOOMS.extensions } })
    const often = Array.from({ length: 100 }, () => 'looms')
    const read = await foldersOf(zip, often)
    expect(read.map(withBytes)).toEqual(often.map(() => [`x-warp${END}`, `x-weft${END}`]))
    expect((await askedOf(zip, often)).times).toBe((await askedOf(zip, ['looms', 'looms'])).times)
  })

  it('reads twelve packs whose pictures unpack to 15.6 MB and that each hold twelve files of 200,000 bytes: the entries are those of before, and files of "extensions" hold bytes only while the 16 MB have room', { timeout: 240_000 }, async () => {
    const pictures = 82
    const names = Array.from({ length: 12 }, (_, n) => `loom-${String(n).padStart(2, '0')}`)
    const pack = (n: number): Held => ({
      [PACK_FILE]: SMALL,
      icons: Object.fromEntries(Array.from({ length: n < 10 ? 7 : 6 }, (_, p) => [`p${p}.svg`, PACK_LIMITS.svgBytes])),
      extensions: Object.fromEntries(Array.from({ length: 12 }, (_, x) => [`x-${String(x).padStart(2, '0')}${END}`, BOUND])),
    })
    const zip = await repositoryZip(Object.fromEntries(names.map((name, n) => [name, pack(n)])))
    const read = await foldersOf(zip, names)
    expect(await asBefore(read)).toBe('41e59b36c989d35aca0ca1b5f3427d9ab790684ed701138ba1eaedefda4feaad')
    const ofPictures = pictures * PACK_LIMITS.svgBytes + names.length * SMALL.length
    const room = Math.floor((ARCHIVE_LIMITS.unpackedBytes - ofPictures) / BOUND)
    expect([ofPictures > 15.6 * 1024 * 1024, room]).toEqual([true, 1])
    expect(read.map((folder) => withBytes(folder).length)).toEqual([room, ...Array.from({ length: 11 }, () => 0)])
    expect(read.flatMap(({ extensions }) => extensions).every(({ bytes }) => bytes === BOUND)).toBe(true)
    expect(read.reduce((sum, { entries }) => sum + entries.reduce((of, { data }) => of + (data?.length ?? 0), 0), 0)).toBe(ofPictures)
  })
})
