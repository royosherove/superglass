import { describe, expect, it } from 'vitest'
import { AS_FOLDER, AS_LINK, COMMIT, fileEntry, folderEntry, repositoryZip, TOP, zipOfEntries } from '../../solid/model/testing/repositoryZip'
import type { Held } from '../../solid/model/testing/repositoryZip'
import { directoryOf, ZIP_LIMITS } from '../../solid/model/zip'
import { endRecord, textBytes, watched, zipHalves, zipOf } from '../../solid/model/testing/zipFile'
import type { Packed } from '../../solid/model/testing/zipFile'
import { ARCHIVE_LIMITS, ARCHIVE_SAYS, readArchive, readArchiveTop } from './archive'
import type { ArchiveFolder, ArchiveRead } from './archive'
import { PACK_FILE, PACK_LIMITS } from './manifest'
import { judgeEntries } from './tree'

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>'

const read = async (holds: Held, folders: string[] = ['']): Promise<ArchiveRead> => readArchive(await repositoryZip(holds), folders)

/** The folders of a zip that was read. */
function foldersOf(answer: ArchiveRead): ArchiveFolder[] {
  if (!answer.ok) throw new Error(answer.why)
  return answer.folders
}

const said = (folder: ArchiveFolder): unknown[] => folder.entries.map(({ path, kind, bytes }) => [path, kind, bytes])

const textOf = (folder: ArchiveFolder, path: string): string | null => {
  const data = folder.entries.find((entry) => entry.path === path)?.data
  return data ? new TextDecoder().decode(data) : null
}

/** The names of the entries of which a byte was asked while a zip was read. */
async function unpackedOf(zip: Blob, folders: string[]): Promise<string[]> {
  const directory = await directoryOf(zip)
  if (!directory.ok) throw new Error(directory.why)
  const { file, asked } = watched(zip)
  await readArchive(file, folders)
  const names = new Set<string>()
  for (const [from] of asked.filter(([at]) => at < directory.at && at > 0)) {
    const entry = directory.entries.findLast((listed) => listed.at <= from)
    if (entry) names.add(new TextDecoder().decode(entry.name).slice(TOP.length + 1))
  }
  return [...names].sort()
}

const pack: Held = {
  [PACK_FILE]: '{}',
  'README.md': 'a page',
  icons: { 'b.svg': SVG, 'a.svg': `${SVG} ` },
  shapes: { 'router.json': '{"name":"Router"}', 'router.svg': SVG },
  examples: { 'one.json': '{}', icons: { 'deep.svg': SVG } },
  docs: {},
}

describe('the zip of a repository, read for the folders that were named', () => {
  it('hands the commit and, of a named folder, its top by name, then "icons", then "shapes": a file that a pack can hold with its bytes', async () => {
    const answer = await read({ LICENSE: 'free', uml: pack }, ['uml'])
    expect(answer).toMatchObject({ ok: true, commit: COMMIT })
    const [uml] = foldersOf(answer)
    expect([uml.folder, uml.held, uml.folders]).toEqual(['uml', true, ['docs', 'examples']])
    expect(said(uml)).toEqual([
      ['README.md', 'file', null],
      [PACK_FILE, 'file', 2],
      ['icons/a.svg', 'file', SVG.length + 1],
      ['icons/b.svg', 'file', SVG.length],
      ['shapes/router.json', 'file', 17],
      ['shapes/router.svg', 'file', SVG.length],
    ])
    expect([textOf(uml, 'icons/a.svg'), textOf(uml, 'shapes/router.json'), textOf(uml, 'README.md')]).toEqual([`${SVG} `, '{"name":"Router"}', null])
  })

  it('hands the top of the repository where no part is named, and every folder of it back by its name alone', async () => {
    const [top] = foldersOf(await read({ LICENSE: 'free', 'loose.svg': SVG, uml: pack, er: pack }))
    expect([top.held, top.folders]).toEqual([true, ['er', 'uml']])
    expect(said(top)).toEqual([
      ['LICENSE', 'file', null],
      ['loose.svg', 'file', SVG.length],
    ])
  })

  it('finds a deeper folder by its parts, and hands several folders in the order they were named', async () => {
    const folders = foldersOf(await read({ packs: { more: { uml: pack } }, er: { icons: { 'one.svg': SVG } } }, ['packs/more/uml', 'er']))
    expect(folders.map(({ folder, held, entries }) => [folder, held, entries.length])).toEqual([
      ['packs/more/uml', true, 6],
      ['er', true, 1],
    ])
  })

  it('says a folder that the zip does not hold for that folder alone: one that is not there, a file of that name, a name that only begins the same', async () => {
    const folders = foldersOf(await read({ er: { icons: { 'one.svg': SVG } }, erd: 'a file', umlx: pack }, ['bpmn', 'erd', 'uml', 'er/icons/one.svg', 'er']))
    expect(folders.map(({ folder, held, entries, folders: inside }) => [folder, held, entries.length, inside.length])).toEqual([
      ['bpmn', false, 0, 0],
      ['erd', false, 0, 0],
      ['uml', false, 0, 0],
      ['er/icons/one.svg', false, 0, 0],
      ['er', true, 1, 0],
    ])
  })

  it('reads a zip that lists no folder of its own as one that does', async () => {
    const zip = zipOfEntries([await fileEntry(`${TOP}/uml/icons/a.svg`, SVG), await fileEntry(`${TOP}/uml/${PACK_FILE}`, '{}'), await fileEntry(`${TOP}/uml/docs/page.md`, 'a page')])
    const [uml] = foldersOf(await readArchive(zip, ['uml']))
    expect([said(uml), uml.folders]).toEqual([
      [
        [PACK_FILE, 'file', 2],
        ['icons/a.svg', 'file', SVG.length],
      ],
      ['docs'],
    ])
  })

  it('hands the names in their order, however the zip lists them', async () => {
    const names = ['icons/b.svg', 'icons/B.svg', 'zeta.svg', 'icons/a.svg', 'Alpha.svg']
    const entries = await Promise.all(names.map((name) => fileEntry(`${TOP}/${name}`, SVG)))
    const one = foldersOf(await readArchive(zipOfEntries(entries), ['']))[0]
    const other = foldersOf(await readArchive(zipOfEntries([...entries].reverse()), ['']))[0]
    expect(one.entries.map((entry) => entry.path)).toEqual(['Alpha.svg', 'zeta.svg', 'icons/B.svg', 'icons/a.svg', 'icons/b.svg'])
    expect(other.entries.map((entry) => entry.path)).toEqual(one.entries.map((entry) => entry.path))
  })

  it('tells a link and a name of another kind by the mode of an entry that Unix made; a program is a plain file', async () => {
    const zip = zipOfEntries([
      { name: `${TOP}/icons/link.svg`, bytes: textBytes('a.svg'), says: 5, ...AS_LINK },
      { name: `${TOP}/icons/pipe.svg`, bytes: new Uint8Array(0), madeBy: 0x0317, attributes: 0x11a40000 },
      { name: `${TOP}/icons/run.svg`, bytes: textBytes(SVG), says: SVG.length, madeBy: 0x0317, attributes: 0x81ed0000 },
      { name: `${TOP}/icons/folder.svg`, bytes: new Uint8Array(0), ...AS_FOLDER },
      folderEntry(`${TOP}/icons/inner`),
      folderEntry(`${TOP}/${PACK_FILE}`),
    ])
    expect(said(foldersOf(await readArchive(zip, ['']))[0])).toEqual([
      [PACK_FILE, 'other', null],
      ['icons/folder.svg', 'other', null],
      ['icons/inner', 'other', null],
      ['icons/link.svg', 'link', null],
      ['icons/pipe.svg', 'other', null],
      ['icons/run.svg', 'file', SVG.length],
    ])
  })

  it('unpacks only the files that a pack can hold: no page, no link, no zip, nothing deeper and nothing of another folder', async () => {
    const zip = zipOfEntries([
      ...(await Promise.all(['README.md', 'icons/a.svg', 'icons/inner.zip', 'icons/deeper/b.svg', 'shapes/one.json', 'docs/c.svg', 'other/icons/d.svg'].map((name) => fileEntry(`${TOP}/uml/${name}`, SVG)))),
      { name: `${TOP}/uml/icons/link.svg`, bytes: textBytes('a.svg'), says: 5, ...AS_LINK },
      await fileEntry(`${TOP}/er/icons/e.svg`, SVG),
    ])
    expect(await unpackedOf(zip, ['uml'])).toEqual(['uml/icons/a.svg', 'uml/shapes/one.json'])
  })

  it('a zip inside is never opened: a file named as a zip is not unpacked, and a picture that begins as a zip is handed as the bytes of a picture', async () => {
    const inner = new Uint8Array(await zipOfEntries([await fileEntry(`${TOP}/icons/hidden.svg`, SVG)]).arrayBuffer())
    const stored = (name: string): Packed => ({ name: `${TOP}/${name}`, bytes: inner, says: inner.length })
    const zip = zipOfEntries([stored('icons/inner.zip'), stored('icons/picture.svg')])
    const [top] = foldersOf(await readArchive(zip, ['']))
    expect(said(top)).toEqual([
      ['icons/inner.zip', 'file', null],
      ['icons/picture.svg', 'file', inner.length],
    ])
    expect(top.entries[1].data).toEqual(inner)
    expect(await unpackedOf(zip, [''])).toEqual(['icons/picture.svg'])
  })

  it('a file at the bound of its kind is handed whole; one byte past it is said as one byte over, without its bytes', async () => {
    const icons = { 'at.svg': PACK_LIMITS.svgBytes, 'past.svg': PACK_LIMITS.svgBytes + 1, 'far.svg': 3 * PACK_LIMITS.svgBytes }
    const [top] = foldersOf(await read({ [PACK_FILE]: '{}', icons, shapes: { 'past.json': PACK_LIMITS.shapeBytes + 1 } }))
    expect(top.entries.map(({ path, bytes, data }) => [path, bytes, data?.length ?? null])).toEqual([
      [PACK_FILE, 2, 2],
      ['icons/at.svg', PACK_LIMITS.svgBytes, PACK_LIMITS.svgBytes],
      ['icons/far.svg', PACK_LIMITS.svgBytes + 1, null],
      ['icons/past.svg', PACK_LIMITS.svgBytes + 1, null],
      ['shapes/past.json', PACK_LIMITS.shapeBytes + 1, null],
    ])
    expect(judgeEntries(top.entries)).toMatchObject({ ok: true, left: { heavy: 3 } })
  })

  it('a folder of a zip is never cut short: a zip lists fewer entries than the names of a folder that are looked at', () => {
    expect(ZIP_LIMITS.entries).toBeLessThanOrEqual(PACK_LIMITS.names)
  })
})

describe('the judge of a pack is handed the entries of a zip as it is handed those of a folder', () => {
  it('leaves a picture that Windows keeps for a device, which was never unpacked, and gets a folder of such a name back by its name alone', async () => {
    const [top] = foldersOf(await read({ [PACK_FILE]: '{}', icons: { 'con.svg': SVG, 'fine.svg': SVG }, aux: { 'one.svg': SVG } }))
    expect([said(top), top.folders]).toEqual([
      [
        [PACK_FILE, 'file', 2],
        ['icons/con.svg', 'file', null],
        ['icons/fine.svg', 'file', SVG.length],
      ],
      ['aux'],
    ])
    const judged = judgeEntries(top.entries)
    expect(judged).toMatchObject({ ok: true, left: { device: 1 } })
    expect(judged.ok && judged.files.map((file) => file.as)).toEqual([PACK_FILE, 'icons/fine.svg'])
  })

  it('a link in the place of the small file is handed as a link, never opened, and the judge takes nothing of that pack', async () => {
    const zip = zipOfEntries([{ name: `${TOP}/${PACK_FILE}`, bytes: textBytes('elsewhere.json'), says: 14, ...AS_LINK }, await fileEntry(`${TOP}/icons/a.svg`, SVG)])
    const [top] = foldersOf(await readArchive(zip, ['']))
    expect(said(top)).toEqual([
      [PACK_FILE, 'link', null],
      ['icons/a.svg', 'file', SVG.length],
    ])
    expect(judgeEntries(top.entries).ok).toBe(false)
    expect(await unpackedOf(zip, [''])).toEqual(['icons/a.svg'])
  })

  it('of two names that differ by their capitals alone the same one is taken, whichever the zip lists first', async () => {
    const twins = await Promise.all([PACK_FILE, 'icons/twin.svg', 'icons/Twin.svg'].map((name) => fileEntry(`${TOP}/${name}`, SVG)))
    const taken = async (entries: Packed[]): Promise<unknown> => {
      const judged = judgeEntries(foldersOf(await readArchive(zipOfEntries(entries), ['']))[0].entries)
      return judged.ok && [judged.files.map((file) => file.as), judged.left]
    }
    expect(await taken(twins)).toEqual([[PACK_FILE, 'icons/Twin.svg'], { twins: 1 }])
    expect(await taken([...twins].reverse())).toEqual(await taken(twins))
  })
})

describe('the commit that a zip was made of is the comment that it ends with', () => {
  it('40 or 64 digits, handed in small letters', async () => {
    const big = 'ABCDEF0123456789ABCDEF0123456789ABCDEF01'
    expect(await readArchive(await repositoryZip({}, big), [])).toEqual({ ok: true, commit: big.toLowerCase(), folders: [] })
    expect(await readArchive(await repositoryZip({}, 'a'.repeat(64)), [])).toMatchObject({ ok: true, commit: 'a'.repeat(64) })
  })

  it.each([
    ['no comment', ''],
    ['39 digits', 'a'.repeat(39)],
    ['41 digits', 'a'.repeat(41)],
    ['a letter that is no digit', `${'a'.repeat(39)}g`],
    ['a line break after the digits', `${'a'.repeat(39)}\n`],
    ['words', 'this is the main branch of a repository.'],
  ])('%s: nothing is read', async (_, comment) => {
    expect(await readArchive(await repositoryZip({ icons: { 'a.svg': SVG } }, comment), [''])).toEqual({ ok: false, why: 'no-commit' })
  })
})

/** A zip in which every byte `from` is the byte `to`: for a name that no text can say. */
async function withByte(zip: Blob, from: number, to: number): Promise<Blob> {
  const bytes = new Uint8Array(await zip.arrayBuffer())
  return new Blob([bytes.map((byte) => (byte === from ? to : byte))])
}

describe('a zip that GitHub would not write of a repository is refused whole', () => {
  const picture = (name: string): Packed => ({ name, bytes: textBytes(SVG), says: SVG.length })

  it.each([
    ['an entry outside the one top folder', [picture(`${TOP}/icons/a.svg`), picture('other-main/icons/b.svg')]],
    ['a file beside the top folder', [picture('loose.svg')]],
    ['a name with a backslash', [picture(`${TOP}/icons\\a.svg`)]],
    ['a name with a NUL', [picture(`${TOP}/icons/a\0.svg`)]],
    ['a name that begins with a slash', [picture(`/${TOP}/icons/a.svg`)]],
    ['a name with an empty part', [picture(`${TOP}/icons//a.svg`)]],
    ['a name with a part that is a dot', [picture(`${TOP}/./icons/a.svg`)]],
    ['a name with a part that is two dots', [picture(`${TOP}/icons/../../a.svg`)]],
    ['the same name twice', [picture(`${TOP}/icons/a.svg`), picture(`${TOP}/icons/a.svg`)]],
    ['the same folder twice', [folderEntry(`${TOP}/icons`), folderEntry(`${TOP}/icons`)]],
    ['a name that is a file and a folder', [picture(`${TOP}/icons`), picture(`${TOP}/icons/a.svg`)]],
    ['a name that is a folder and then a file', [folderEntry(`${TOP}/icons`), picture(`${TOP}/icons`)]],
  ])('%s', async (_, entries) => {
    expect(await readArchive(zipOfEntries(entries), [''])).toEqual({ ok: false, why: 'not-as-made' })
  })

  it('a name that is no strict UTF-8', async () => {
    const zip = await withByte(zipOfEntries([picture(`${TOP}/icons/a~.svg`)]), 0x7e, 0xff)
    expect(await readArchive(zip, [''])).toEqual({ ok: false, why: 'not-as-made' })
  })

  it('a zip of no entries, and a top that is a file', async () => {
    expect(await readArchive(zipOf([], textBytes(COMMIT)), [''])).toEqual({ ok: false, why: 'not-as-made' })
    expect(await readArchive(zipOf([picture(TOP)], textBytes(COMMIT)), [''])).toEqual({ ok: false, why: 'not-as-made' })
  })

  it('a mark of byte order at the head of a name keeps two names apart', async () => {
    const [top] = foldersOf(await readArchive(zipOfEntries([picture(`${TOP}/a.svg`), picture(`${TOP}/\uFEFFa.svg`)]), ['']))
    expect(top.entries.map((entry) => entry.path)).toEqual(['a.svg', '\uFEFFa.svg'])
  })
})

describe('the bounds of one install are asked before the work that they bound', () => {
  const picture = (name: string): Packed => ({ name: `${TOP}/${name}`, bytes: textBytes(SVG), says: SVG.length })
  const filler = (bytes: number): Packed => ({ name: `${TOP}/docs/filler.bin`, bytes: new Uint8Array(bytes) })
  const whyOf = async (zip: Blob, folders: string[] = ['']): Promise<string> => {
    const answer = await readArchive(zip, folders)
    return answer.ok ? 'read' : answer.why
  }

  it('a zip of 10 MB is read; of a zip of one byte more not one byte is asked for', async () => {
    const room = ARCHIVE_LIMITS.zipBytes - zipOfEntries([filler(0), picture('icons/a.svg')]).size
    const atBound = zipOfEntries([filler(room), picture('icons/a.svg')])
    expect([atBound.size, await whyOf(atBound)]).toEqual([ARCHIVE_LIMITS.zipBytes, 'read'])
    const { file, asked } = watched(zipOfEntries([filler(room + 1), picture('icons/a.svg')]))
    expect([file.size, await whyOf(file), asked]).toEqual([ARCHIVE_LIMITS.zipBytes + 1, 'too-large', []])
  })

  it('a zip of 4,096 entries is read; of one more, none', async () => {
    const others = (count: number): Packed[] => Array.from({ length: count }, (_, n) => picture(`docs/${n}.svg`))
    expect(await whyOf(zipOfEntries(others(ZIP_LIMITS.entries - 1)))).toBe('read')
    expect(await whyOf(zipOfEntries(others(ZIP_LIMITS.entries)))).toBe('too-many-files')
  })

  it('a name of 255 bytes is read; a zip with a name of one byte more is refused in words of its own', async () => {
    const named = (bytes: number): Packed => picture(`icons/${'n'.repeat(bytes - TOP.length - '/icons/.svg'.length)}.svg`)
    expect([textBytes(named(ZIP_LIMITS.nameBytes).name).length, await whyOf(zipOfEntries([named(ZIP_LIMITS.nameBytes)]))]).toEqual([ZIP_LIMITS.nameBytes, 'read'])
    expect(await whyOf(zipOfEntries([named(ZIP_LIMITS.nameBytes + 1)]))).toBe('long-name')
  })

  /** Pictures of nothing that unpack to so many bytes in all, none of them past the bound of a picture. */
  const pictures = (bytes: number): Held => {
    const whole = Math.floor(bytes / PACK_LIMITS.svgBytes)
    return { ...Object.fromEntries(Array.from({ length: whole }, (_, n) => [`p${n}.svg`, PACK_LIMITS.svgBytes])), 'rest.svg': bytes - whole * PACK_LIMITS.svgBytes }
  }

  it('16 MB are unpacked of one zip; where the named folders unpack to one byte more, nothing is handed', async () => {
    const atBound = await read({ icons: pictures(ARCHIVE_LIMITS.unpackedBytes) })
    expect(foldersOf(atBound)[0].entries.reduce((sum, entry) => sum + (entry.data?.length ?? 0), 0)).toBe(ARCHIVE_LIMITS.unpackedBytes)
    expect(await read({ icons: pictures(ARCHIVE_LIMITS.unpackedBytes), shapes: { 'one.svg': 1 } })).toEqual({ ok: false, why: 'too-much' })
  })

  it('the bytes of a second named folder count with those of the first, and so do the bytes of files that are left as too heavy', async () => {
    const half = pictures(ARCHIVE_LIMITS.unpackedBytes / 2)
    expect((await read({ one: { icons: half }, two: { icons: half } }, ['one', 'two'])).ok).toBe(true)
    expect(await read({ one: { icons: half }, two: { icons: { ...half, 'more.svg': 1 } } }, ['one', 'two'])).toEqual({ ok: false, why: 'too-much' })
    const heavy = Object.fromEntries(Array.from({ length: Math.ceil(ARCHIVE_LIMITS.unpackedBytes / PACK_LIMITS.svgBytes) }, (_, n) => [`p${n}.svg`, PACK_LIMITS.svgBytes + 1]))
    expect(await read({ icons: heavy })).toEqual({ ok: false, why: 'too-much' })
  })

  it('a file that unpacks a thousand to one is stopped past its bound: its packed bytes are not asked for to their end', async () => {
    const bomb = await fileEntry(`${TOP}/icons/bomb.svg`, 256 * 1024 * 1024)
    const { file, asked } = watched(zipOfEntries([bomb]))
    const [top] = foldersOf(await readArchive(file, ['']))
    expect(top.entries.map(({ path, bytes, data }) => [path, bytes, data])).toEqual([['icons/bomb.svg', PACK_LIMITS.svgBytes + 1, null]])
    // Asked before a packed byte: the end of the zip, its directory, and the head of the entry twice.
    const packed = asked.slice(4).reduce((sum, [from, to]) => sum + to - from, 0)
    expect(packed).toBeLessThan(bomb.bytes.length / 2)
  })

  it('says each bound in the sentence of its refusal', () => {
    expect([ARCHIVE_SAYS['too-large'], ARCHIVE_SAYS['too-many-files'], ARCHIVE_SAYS['long-name'], ARCHIVE_SAYS['too-much']].map((sentence) => /10 MB|4,096|255|16 MB/.exec(sentence)?.[0])).toEqual(['10 MB', '4,096', '255', '16 MB'])
    expect(Object.values(ARCHIVE_SAYS).filter((sentence) => /[\n\r]/.test(sentence) || !/[.]$/.test(sentence))).toEqual([])
  })
})

describe('one reading unpacks a file once, and its unpacker is fed no more bytes than the zip is long', () => {
  /** Empty blocks of a packed stream, so many bytes of them: they unpack to nothing. */
  const emptyBlocks = (bytes: number): Uint8Array => {
    const stream = new Uint8Array(bytes - (bytes % 5))
    for (let at = 3; at < stream.length; at += 5) stream.set([0xff, 0xff], at)
    stream[stream.length - 5] = 1
    return stream
  }

  /** A zip that no archiver writes: every name has a head of its own, and each head says that its packed bytes are the one stream after all the heads. */
  function onOneStream(names: readonly string[], stream: Uint8Array): Blob {
    const entries = [folderEntry(TOP), ...names.map((name): Packed => ({ name: `${TOP}/${name}`, bytes: new Uint8Array(0), packing: 8 }))]
    const { body, directory } = zipHalves(entries)
    const [heads, listed] = [new DataView(body.buffer), new DataView(directory.buffer)]
    let [head, row] = [0, 0]
    for (const [at, entry] of entries.entries()) {
      const name = textBytes(entry.name).length
      if (at > 0) {
        heads.setUint16(head + 28, body.length - (head + 30 + name), true)
        listed.setUint32(row + 20, stream.length, true)
      }
      head += 30 + name
      row += 46 + name
    }
    const end = endRecord(entries.length, directory.length, body.length + stream.length)
    new DataView(end.buffer).setUint16(20, COMMIT.length, true)
    return new Blob([body, stream, directory, end, textBytes(COMMIT)] as Array<Uint8Array<ArrayBuffer>>)
  }

  const bytesAsked = (asked: Array<[number, number]>): number => asked.reduce((sum, [from, to]) => sum + to - from, 0)

  it('names that share one packed stream are refused, and the zip is asked for fewer bytes than twice its size', async () => {
    const stream = emptyBlocks(1024 * 1024)
    expect((await readArchive(onOneStream(['icons/p.svg'], stream), [''])).ok).toBe(true)
    const { file, asked } = watched(onOneStream(Array.from({ length: 200 }, (_, n) => `icons/p${n}.svg`), stream))
    expect(await readArchive(file, [''])).toEqual({ ok: false, why: 'lies' })
    expect(bytesAsked(asked)).toBeLessThan(2 * file.size)
  })

  it('a pack that is asked twice, or beside its own folder of pictures, is read: the packed bytes of a file count once', async () => {
    const picture = (name: string): Packed => ({ name: `${TOP}/p/icons/${name}`, bytes: textBytes(SVG.padEnd(150_000)), says: 150_000 })
    const zip = zipOfEntries([picture('a.svg'), picture('b.svg')])
    for (const folders of [['p', 'p'], ['p', 'p/icons']]) {
      const answer = await readArchive(zip, folders)
      expect([folders, foldersOf(answer).map((folder) => folder.entries.map(({ data }) => data?.length))]).toEqual([folders, [[150_000, 150_000], [150_000, 150_000]]])
    }
  })

  it('a file of 9.9 MB packed whose folder is asked a hundred times is unpacked once: the zip is asked for what one asking asks', async () => {
    const zip = zipOfEntries([{ name: `${TOP}/p/icons/a.svg`, bytes: emptyBlocks(9_900_000), packing: 8 }])
    const [once, often] = [watched(zip), watched(zip)]
    await readArchive(once.file, ['p'])
    const answer = await readArchive(often.file, Array.from({ length: 100 }, () => 'p'))
    expect(foldersOf(answer).map((folder) => folder.entries.map(({ bytes }) => bytes))).toEqual(Array.from({ length: 100 }, () => [0]))
    expect(often.asked.length).toBe(once.asked.length)
  })

  it('a file that is handed twice counts twice toward the bytes of one install', async () => {
    const half = Object.fromEntries(Array.from({ length: 42 }, (_, n) => [`p${n}.svg`, PACK_LIMITS.svgBytes]))
    expect((await read({ p: { icons: half } }, ['p'])).ok).toBe(true)
    expect(await read({ p: { icons: half } }, ['p', 'p'])).toEqual({ ok: false, why: 'too-much' })
  })
})

describe('a zip that says one thing of a file and holds another is refused whole', () => {
  const svg = textBytes(SVG)
  const picture = (says: Partial<Packed>): Packed => ({ name: `${TOP}/icons/a.svg`, bytes: svg, says: svg.length, ...says })

  it.each([
    ['a file that unpacks to fewer bytes than the directory says', picture({ says: svg.length + 1 })],
    ['a file that unpacks to more bytes than the directory says', picture({ says: svg.length - 1 })],
    ['a file whose own head names another file than the directory does', picture({ headName: `${TOP}/icons/b.svg` })],
    ['packed bytes that cannot be unpacked', picture({ packing: 8 })],
  ])('%s', async (_, entry) => {
    expect(await readArchive(zipOfEntries([entry]), [''])).toEqual({ ok: false, why: 'lies' })
  })

  it('packed bytes that would run into the directory', async () => {
    const { body, directory } = zipHalves([folderEntry(TOP), picture({})])
    new DataView(directory.buffer).setUint32(directory.length - (46 + textBytes(picture({}).name).length) + 20, 1_000_000, true)
    const end = endRecord(2, directory.length, body.length)
    new DataView(end.buffer).setUint16(20, COMMIT.length, true)
    const zip = new Blob([body, directory, end, textBytes(COMMIT)] as Array<Uint8Array<ArrayBuffer>>)
    expect(await readArchive(zip, [''])).toEqual({ ok: false, why: 'lies' })
  })

  it('such a file in a folder that was not named is never opened, so the zip is read', async () => {
    const zip = zipOfEntries([{ ...picture({ says: 1 }), name: `${TOP}/other/icons/a.svg` }, picture({})])
    expect(foldersOf(await readArchive(zip, ['icons']))[0].entries.map((entry) => entry.path)).toEqual(['a.svg'])
  })
})

describe('what is no zip of a repository at all', () => {
  const top = zipHalves([folderEntry(TOP)])

  it.each([
    ['a page in the place of a zip', new Blob(['<html>Not Found</html>']), 'not-a-zip'],
    ['no bytes', new Blob([]), 'not-a-zip'],
    ['a directory that says more entries than its bytes hold', new Blob([top.body, top.directory, endRecord(2, top.directory.length, top.body.length)] as Array<Uint8Array<ArrayBuffer>>), 'cut-short'],
    ['an encrypted file', zipOfEntries([{ name: `${TOP}/icons/a.svg`, bytes: textBytes(SVG), says: SVG.length, flags: 1 }]), 'not-as-made'],
    ['a file packed in a way that is neither stored nor deflate', zipOfEntries([{ name: `${TOP}/icons/a.svg`, bytes: textBytes(SVG), says: SVG.length, packing: 12 }]), 'not-as-made'],
  ])('%s', async (_, zip, why) => {
    expect(await readArchive(zip, [''])).toEqual({ ok: false, why })
  })
})

describe('the top of a repository is read by the names of its zip alone', () => {
  const PACK = { [PACK_FILE]: '{}', icons: { 'a.svg': SVG } }
  const CODE: Held = { 'README.md': 'a page', 'a.svg': SVG, icons: { 'b.svg': SVG }, docs: { 'c.svg': SVG }, src: { deep: PACK } }

  it('says the folders that hold a pack file at their own top: the folders of the top and those of its folder packs, by name', async () => {
    const top = await readArchiveTop(await repositoryZip({ ...CODE, uml: PACK, '.github': PACK, packs: { aws: PACK, notes: { 'a.txt': 'a note' }, deep: { er: PACK } } }))
    expect(top).toEqual({ ok: true, commit: COMMIT, own: false, folders: ['.github', 'packs/aws', 'uml'], extensionFiles: 0 })
  })

  it('says that a name of a pack file stands at the top, whatever stands under it', async () => {
    for (const holds of [{ ...CODE, ...PACK }, { ...CODE, [PACK_FILE]: { 'a.txt': 'a folder of that name' } }, { [PACK_FILE]: { link: 'README.md' } }]) expect(await readArchiveTop(await repositoryZip(holds))).toMatchObject({ own: true })
    expect(await readArchiveTop(await repositoryZip(CODE))).toEqual({ ok: true, commit: COMMIT, own: false, folders: [], extensionFiles: 0 })
  })

  it('unpacks nothing: no byte of a file is asked for', async () => {
    const zip = await repositoryZip({ ...CODE, uml: PACK, packs: { aws: PACK } })
    const directory = await directoryOf(zip)
    if (!directory.ok) throw new Error(directory.why)
    const { file, asked } = watched(zip)
    expect(await readArchiveTop(file)).toMatchObject({ folders: ['packs/aws', 'uml'] })
    expect(asked.filter(([at]) => at < directory.at && at > 0)).toEqual([])
  })

  it('refuses a zip as the reading of its folders does', async () => {
    const noCommit = await repositoryZip(CODE, 'no commit')
    expect(await readArchiveTop(noCommit)).toEqual(await readArchive(noCommit, ['']))
    expect(await readArchiveTop(new Blob(['no zip at all']))).toEqual({ ok: false, why: 'not-a-zip' })
  })
})
