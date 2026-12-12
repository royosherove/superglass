import { afterEach, describe, expect, it, vi } from 'vitest'
import { lengthsMadeIn } from './testing/made'
import { deflated, endRecord, textBytes, watched, zipHalves, zipOf } from './testing/zipFile'
import type { Packed } from './testing/zipFile'
import { beginsAsZip, directoryOf, EntriesByName, entryNamed, namedInHead, unpack, ZIP_LIMITS } from './zip'
import type { Unpacked, ZipDirectory, ZipEntry } from './zip'

afterEach(() => {
  vi.unstubAllGlobals()
})

const blobOf = (...parts: Uint8Array[]): Blob => new Blob(parts as Array<Uint8Array<ArrayBuffer>>)

const nameOf = (bytes: Uint8Array): string => new TextDecoder().decode(bytes)

/** A zip of these entries whose end record says what a case makes it say. */
function zipSaying(entries: Packed[], says: (entries: number, bytes: number, at: number) => Uint8Array): Blob {
  const { body, directory } = zipHalves(entries)
  return blobOf(body, directory, says(entries.length, directory.length, body.length))
}

/** Reads a directory and writes down what was asked of the file and what was made by a length meanwhile. */
async function readWatched(zip: Blob): Promise<{ directory: ZipDirectory; asked: Array<[number, number]>; made: number[] }> {
  const { file, asked } = watched(zip)
  let directory: ZipDirectory = { ok: false, why: 'broken' }
  const made = await lengthsMadeIn(async () => {
    directory = await directoryOf(file)
  })
  return { directory, asked, made }
}

/** Unpacks the one entry of a zip: how it ended, and the bytes that were handed on. */
async function unpacked(entry: Packed, take: (bytes: Uint8Array) => boolean = () => true): Promise<{ ended: Unpacked; bytes: number; text: string }> {
  const zip = zipOf([entry])
  const directory = await directoryOf(zip)
  if (!directory.ok) throw new Error(directory.why)
  let bytes = 0
  let text = ''
  const ended = await unpack(zip, directory.at, directory.entries[0], (chunk) => {
    bytes += chunk.length
    if (text.length < 100) text += nameOf(chunk)
    return take(chunk)
  })
  return { ended, bytes, text }
}

describe('the directory of a zip', () => {
  const entries: Packed[] = [
    { name: 'first.txt', bytes: textBytes('one') },
    { name: 'folder/second.txt', bytes: textBytes('two two') },
  ]

  it('lists every entry by its name, from two slices of the file: its end and the directory', async () => {
    const zip = zipOf(entries)
    const { directory, asked } = await readWatched(zip)
    if (!directory.ok) throw new Error(directory.why)
    expect(directory.entries.map((entry) => nameOf(entry.name))).toEqual(['first.txt', 'folder/second.txt'])
    expect(directory.entries.map((entry) => entry.packed)).toEqual([3, 7])
    // A name is its own bytes: nothing of an entry keeps the directory's bytes in hand.
    expect(directory.entries[1].name.buffer.byteLength).toBe('folder/second.txt'.length)
    expect(asked).toEqual([
      [0, zip.size],
      [directory.at, zip.size - 22],
    ])
  })

  it('is found behind a comment, in the last 65,557 bytes of the file and no further back', async () => {
    const { body, directory } = zipHalves([{ name: 'long.txt', bytes: new Uint8Array(100_000) }, ...entries])
    const end = endRecord(3, directory.length, body.length)
    new DataView(end.buffer).setUint16(20, 7, true)
    const zip = blobOf(body, directory, end, textBytes('comment'))
    const read = await readWatched(zip)
    expect(read.directory).toMatchObject({ ok: true, at: body.length })
    expect(read.asked[0]).toEqual([zip.size - 65_557, zip.size])
  })

  it('finds an entry by its name, whichever case its letters came in', async () => {
    const directory = await directoryOf(zipOf(entries))
    if (!directory.ok) throw new Error(directory.why)
    expect(entryNamed(directory.entries, textBytes('Folder/SECOND.txt'))).toBe(directory.entries[1])
    expect(entryNamed(directory.entries, textBytes('folder/third.txt'))).toBeUndefined()
  })

  it('tells a file that begins as a zip does', async () => {
    expect(await beginsAsZip(zipOf(entries))).toBe(true)
    expect(await beginsAsZip(blobOf(textBytes('PK, and then no zip')))).toBe(false)
    expect(await beginsAsZip(blobOf(textBytes('PK')))).toBe(false)
  })
})

describe('a zip that says more than it holds is refused before anything is made of what it says', () => {
  it('98 bytes that say 20,000,000 entries, as zip64 does: refused at once, from one slice', async () => {
    const zip64 = new Uint8Array(98)
    const view = new DataView(zip64.buffer)
    view.setUint32(0, 0x06064b50, true)
    view.setUint32(24, 20_000_000, true)
    view.setUint32(32, 20_000_000, true)
    view.setUint32(56, 0x07064b50, true)
    zip64.set(endRecord(0xffff, 0xffffffff, 0xffffffff), 76)
    const { directory, asked, made } = await readWatched(blobOf(zip64))
    expect(directory).toEqual({ ok: false, why: 'not-read' })
    expect(asked).toEqual([[0, 98]])
    expect(made).toEqual([])
  })

  it.each([
    ['65,535 entries', endRecord(0xffff, 46 * 0xffff, 0)],
    ['a directory of 4,294,967,295 bytes', endRecord(1, 0xffffffff, 0)],
    ['a directory that begins at byte 4,294,967,295', endRecord(1, 46, 0xffffffff)],
  ])('a record that says %s, the mark of zip64', async (_, end) => {
    const { directory, asked } = await readWatched(blobOf(end))
    expect(directory).toEqual({ ok: false, why: 'not-read' })
    expect(asked).toEqual([[0, 22]])
  })

  it('22 bytes that say 60,000 entries in a directory of no bytes: cut short, nothing made', async () => {
    const { directory, asked, made } = await readWatched(blobOf(endRecord(60_000, 0, 0)))
    expect(directory).toEqual({ ok: false, why: 'cut-short' })
    expect(asked).toEqual([[0, 22]])
    expect(made).toEqual([])
  })

  it('a directory that would end past the record that names it: cut short, and not asked for', async () => {
    const { directory, asked } = await readWatched(zipSaying([{ name: 'a', bytes: textBytes('a') }], (count, bytes, at) => endRecord(count, bytes + 1, at)))
    expect(directory).toEqual({ ok: false, why: 'cut-short' })
    expect(asked).toHaveLength(1)
  })

  it('a record that counts two entries over a directory of one: cut short, and the directory is not asked for', async () => {
    const { directory, asked } = await readWatched(zipSaying([{ name: 'a', bytes: textBytes('a') }], (_, bytes, at) => endRecord(2, bytes, at)))
    expect(directory).toEqual({ ok: false, why: 'cut-short' })
    expect(asked).toHaveLength(1)
  })

  it('a listed entry whose name would end past the directory: cut short', async () => {
    const { body, directory } = zipHalves([
      { name: 'a', bytes: textBytes('a') },
      { name: 'b', bytes: textBytes('b') },
    ])
    // The second entry is listed from byte 47; it now says that its name is 200 bytes long.
    new DataView(directory.buffer).setUint16(47 + 28, 200, true)
    expect(await directoryOf(blobOf(body, directory, endRecord(2, directory.length, body.length)))).toEqual({ ok: false, why: 'cut-short' })
  })

  it('more than 4,096 entries: too large, and the directory is not asked for', async () => {
    const many = Array.from({ length: ZIP_LIMITS.entries + 1 }, (_, n) => ({ name: `${n}`, bytes: new Uint8Array(0) }))
    const { directory, asked } = await readWatched(zipOf(many))
    expect(directory).toEqual({ ok: false, why: 'too-large' })
    expect(asked).toHaveLength(1)
    expect((await directoryOf(zipOf(many.slice(1)))).ok).toBe(true)
  })

  it('a directory of more than 2,097,152 bytes: too large, and not asked for', async () => {
    const { directory, asked } = await readWatched(blobOf(new Uint8Array(ZIP_LIMITS.directoryBytes + 1), endRecord(1, ZIP_LIMITS.directoryBytes + 1, 0)))
    expect(directory).toEqual({ ok: false, why: 'too-large' })
    expect(asked).toHaveLength(1)
  })

  it('a name of more than 255 bytes: not read', async () => {
    expect(await directoryOf(zipOf([{ name: 'n'.repeat(ZIP_LIMITS.nameBytes + 1), bytes: textBytes('a') }]))).toEqual({ ok: false, why: 'not-read' })
    expect((await directoryOf(zipOf([{ name: 'n'.repeat(ZIP_LIMITS.nameBytes), bytes: textBytes('a') }]))).ok).toBe(true)
  })

  it('a file that is no zip, and one shorter than a zip can be, of which nothing is asked', async () => {
    expect((await readWatched(blobOf(new Uint8Array(500)))).directory).toEqual({ ok: false, why: 'not-read' })
    const short = await readWatched(blobOf(new Uint8Array(21)))
    expect(short.directory).toEqual({ ok: false, why: 'not-read' })
    expect(short.asked).toEqual([])
  })
})

describe('one entry of a zip is unpacked as a stream', () => {
  const words = 'a line of words that is said many times over. '.repeat(20_000)

  it('a stored entry gives its bytes as they are, by slices of 65,536', async () => {
    const zip = zipOf([{ name: 'words.txt', bytes: textBytes(words) }])
    const directory = await directoryOf(zip)
    if (!directory.ok) throw new Error(directory.why)
    const { file, asked } = watched(zip)
    const chunks: number[] = []
    expect(await unpack(file, directory.at, directory.entries[0], (bytes) => chunks.push(bytes.length) > 0)).toBe('whole')
    expect(chunks.reduce((sum, chunk) => sum + chunk, 0)).toBe(words.length)
    expect(Math.max(...asked.map(([from, to]) => to - from))).toBe(65_536)
  })

  it('a deflated entry gives what it was packed from', async () => {
    const packed = await deflated(textBytes(words))
    const { ended, bytes, text } = await unpacked({ name: 'words.txt', bytes: packed, packing: 8 })
    expect([ended, bytes]).toEqual(['whole', words.length])
    expect(text.startsWith('a line of words that is said many times over. a line')).toBe(true)
  })

  it('the unpacker is fed no more than 16,384 packed bytes at once: what one slice unpacks to is counted before the next is written', async () => {
    // Noise does not pack: 100,000 bytes of it are 100,000 and a few as deflate.
    let seed = 7
    const noise = Uint8Array.from({ length: 100_000 }, () => (seed = (seed * 48271) % 2147483647) & 255)
    const zip = zipOf([{ name: 'noise.bin', bytes: await deflated(noise), packing: 8 }])
    const directory = await directoryOf(zip)
    if (!directory.ok) throw new Error(directory.why)
    const { file, asked } = watched(zip)
    expect(await unpack(file, directory.at, directory.entries[0], () => true)).toBe('whole')
    expect(Math.max(...asked.map(([from, to]) => to - from))).toBe(16_384)
    expect(asked.length).toBeGreaterThan(6)
  })

  it('a browser with nothing to unpack deflate with: the deflated entry says so and is not asked for, a stored one is read', async () => {
    const zip = zipOf([
      { name: 'packed.txt', bytes: await deflated(textBytes(words)), packing: 8 },
      { name: 'stored.txt', bytes: textBytes(words) },
    ])
    const directory = await directoryOf(zip)
    if (!directory.ok) throw new Error(directory.why)
    vi.stubGlobal('DecompressionStream', undefined)
    const { file, asked } = watched(zip)
    expect(await unpack(file, directory.at, directory.entries[0], () => true)).toBe('no-unpacker')
    expect(asked).toHaveLength(1)
    expect(await unpack(zip, directory.at, directory.entries[1], () => true)).toBe('whole')
  })

  it('an entry that says it unpacks to 1 byte and unpacks to more than is read: stopped at the bound', async () => {
    const packed = await deflated(new Uint8Array(ZIP_LIMITS.unpackedBytes + 70_000))
    expect(packed.length).toBeLessThan(400_000)
    const { ended, bytes } = await unpacked({ name: 'model.xml', bytes: packed, packing: 8, says: 1 })
    expect(ended).toBe('too-large')
    // What was handed on is under the bound; the chunk that passed it was not handed on.
    expect(bytes).toBeLessThanOrEqual(ZIP_LIMITS.unpackedBytes)
    expect(bytes).toBeGreaterThan(ZIP_LIMITS.unpackedBytes - 1_048_576)
  })

  it('a stored entry is held to the same bound', async () => {
    // A file that is an entry's head and then nothing but noughts, made a slice at a time as it is asked for.
    const head = zipHalves([{ name: 'model.xml', bytes: new Uint8Array(0) }]).body
    const size = head.length + ZIP_LIMITS.unpackedBytes + 1
    const slice = (from: number, to: number): Blob => (from === 0 ? blobOf(head.subarray(0, to)) : blobOf(new Uint8Array(to - from)))
    let bytes = 0
    const entry = { name: textBytes('model.xml'), at: 0, packed: ZIP_LIMITS.unpackedBytes + 1, packing: 0, encrypted: false }
    const ended = await unpack({ size, slice } as unknown as Blob, size, entry, (chunk) => (bytes += chunk.length) > 0)
    expect([ended, bytes]).toEqual(['too-large', ZIP_LIMITS.unpackedBytes])
  })

  it('whoever takes the bytes can stop: no more of the file is asked for than was in hand', async () => {
    const zip = zipOf([{ name: 'words.txt', bytes: textBytes(words) }])
    const directory = await directoryOf(zip)
    if (!directory.ok) throw new Error(directory.why)
    const { file, asked } = watched(zip)
    expect(await unpack(file, directory.at, directory.entries[0], () => false)).toBe('stopped')
    expect(asked).toHaveLength(2)
  })

  it('a deflated entry that is stopped ends its stream', async () => {
    const { ended, bytes } = await unpacked({ name: 'words.txt', bytes: await deflated(textBytes(words)), packing: 8 }, () => false)
    expect(ended).toBe('stopped')
    expect(bytes).toBeLessThan(words.length)
  })

  it.each([
    ['an encrypted entry', { flags: 1 }],
    ['an entry packed in a way that is neither stored nor deflated', { packing: 12 }],
  ])('%s: not read, and nothing of it is asked for', async (_, how) => {
    const zip = zipOf([{ name: 'model.xml', bytes: textBytes(words), ...how }])
    const directory = await directoryOf(zip)
    if (!directory.ok) throw new Error(directory.why)
    const { file, asked } = watched(zip)
    expect(await unpack(file, directory.at, directory.entries[0], () => true)).toBe('not-read')
    expect(asked).toEqual([])
  })

  it('an entry whose bytes would run into the directory: cut short', async () => {
    const zip = zipOf([{ name: 'words.txt', bytes: textBytes(words) }])
    const directory = await directoryOf(zip)
    if (!directory.ok) throw new Error(directory.why)
    const longer = { ...directory.entries[0], packed: words.length + 1 }
    expect(await unpack(zip, directory.at, longer, () => true)).toBe('cut-short')
  })

  it('bytes that are no deflate: broken', async () => {
    const { ended } = await unpacked({ name: 'words.txt', bytes: textBytes(words), packing: 8 })
    expect(ended).toBe('broken')
  })

  it('a deflated entry that ends too soon: broken', async () => {
    const packed = await deflated(textBytes(words))
    const { ended } = await unpacked({ name: 'words.txt', bytes: packed.subarray(0, packed.length - 20), packing: 8 })
    expect(ended).toBe('broken')
  })

  it('a file that cannot be read to its end: broken, and the stream is ended', async () => {
    const zip = zipOf([{ name: 'words.txt', bytes: await deflated(textBytes(words)), packing: 8 }])
    const directory = await directoryOf(zip)
    if (!directory.ok) throw new Error(directory.why)
    let asks = 0
    const torn = { size: zip.size, slice: (from: number, to: number) => (++asks > 1 ? { arrayBuffer: () => Promise.reject(new Error('the file is gone')) } : zip.slice(from, to)) } as unknown as Blob
    expect(await unpack(torn, directory.at, directory.entries[0], () => true)).toBe('broken')
  })
})

describe('a file that names its own entries: each is found by its name', () => {
  it('by exactly its bytes, in the case they are written in; of two entries of one name, the one the directory lists first', async () => {
    const directory = await directoryOf(zipOf(['3D/3dmodel.model', '3D/Objects/object_1.model', 'Metadata/plate_1.png', '3D/Objects/object_1.model'].map((name) => ({ name, bytes: textBytes(name) }))))
    if (!directory.ok) throw new Error(directory.why)
    const entries = new EntriesByName(directory.entries)
    expect(entries.named(textBytes('3D/Objects/object_1.model'))).toBe(directory.entries[1])
    expect(entries.named(textBytes('Metadata/plate_1.png'))).toBe(directory.entries[2])
    for (const other of ['3D/OBJECTS/object_1.model', '/3D/Objects/object_1.model', '3D/Objects/object_1.mode', '3D/Objects/object_1.model ', '']) expect(entries.named(textBytes(other))).toBeUndefined()
  })

  it('among 4,096 names it is found in 13 comparisons at the most, never by a walk of them all', () => {
    let read = 0
    /** A name that counts every byte that is read of it. */
    const counted = (name: Uint8Array): Uint8Array =>
      new Proxy(name, {
        get(bytes, key) {
          if (key !== 'length') read++
          return Reflect.get(bytes, key)
        },
      })
    // Names of 255 bytes that differ in their first two.
    const entry = (n: number): ZipEntry => ({ name: counted(new Uint8Array(ZIP_LIMITS.nameBytes).fill(0x61).fill(n >> 6, 0, 1).fill(n & 63, 1, 2)), at: n, packed: 0, packing: 0, encrypted: false })
    const listed = Array.from({ length: ZIP_LIMITS.entries }, (_, n) => entry(n))
    const entries = new EntriesByName(listed)
    read = 0
    expect(entries.named(new Uint8Array(ZIP_LIMITS.nameBytes).fill(0x61).fill(63, 0, 2))).toBe(listed[ZIP_LIMITS.entries - 1])
    // A few bytes tell two of these names apart; the name that is found is read whole where the walk meets it and where it is held at the end.
    expect(read).toBeLessThanOrEqual(13 * 3 + 2 * ZIP_LIMITS.nameBytes)
  })
})

describe('a reader that unpacks several entries of one file says how many bytes are left', () => {
  const bytes = textBytes('a line of words that is said many times over. '.repeat(20_000))

  it.each([
    ['stored', async (): Promise<Packed> => ({ name: 'words.txt', bytes })],
    ['deflated', async (): Promise<Packed> => ({ name: 'words.txt', bytes: await deflated(bytes), packing: 8 })],
  ])('a %s entry of exactly so many is unpacked whole; of one more, it is stopped before the bound is passed', async (_, packed) => {
    const zip = zipOf([await packed()])
    const directory = await directoryOf(zip)
    if (!directory.ok) throw new Error(directory.why)
    let handed = 0
    const take = (chunk: Uint8Array): boolean => (handed += chunk.length) > 0
    expect(await unpack(zip, directory.at, directory.entries[0], take, bytes.length)).toBe('whole')
    expect(handed).toBe(bytes.length)
    handed = 0
    expect(await unpack(zip, directory.at, directory.entries[0], take, bytes.length - 1)).toBe('too-large')
    expect(handed).toBeLessThan(bytes.length)
  })
})

describe('what a directory says more of a zip and of its entries', () => {
  it('hands the comment that the zip ends with as its bytes, and no bytes where it has none', async () => {
    const entries: Packed[] = [{ name: 'first.txt', bytes: textBytes('one') }]
    const commented = await directoryOf(zipOf(entries, textBytes('a comment')))
    const bare = await directoryOf(zipOf(entries))
    if (!commented.ok || !bare.ok) throw new Error('not read')
    expect([nameOf(commented.comment), bare.comment.length]).toEqual(['a comment', 0])
  })

  it('hands of a listed entry what made it, its attributes and the size it says', async () => {
    const directory = await directoryOf(zipOf([{ name: 'link', bytes: textBytes('there'), says: 5, madeBy: 0x0317, attributes: 0xa1ff0000 }, { name: 'plain.txt', bytes: textBytes('one') }]))
    if (!directory.ok) throw new Error(directory.why)
    expect(directory.entries.map(({ madeBy, attributes, says }) => [madeBy, attributes, says])).toEqual([
      [0x0317, 0xa1ff0000, 5],
      [0, 0, 0],
    ])
  })

  it('lists a name of more than 255 bytes for a reader that asks for longer names', async () => {
    const zip = zipOf([{ name: 'n'.repeat(ZIP_LIMITS.nameBytes + 1), bytes: textBytes('a') }])
    const longer = await directoryOf(zip, ZIP_LIMITS.nameBytes + 1)
    if (!longer.ok) throw new Error(longer.why)
    expect(longer.entries[0].name.length).toBe(ZIP_LIMITS.nameBytes + 1)
    expect(await directoryOf(zip, ZIP_LIMITS.nameBytes)).toEqual({ ok: false, why: 'not-read' })
  })

  it("tells whether an entry's own head bears the name the directory lists it by", async () => {
    const zip = zipOf([
      { name: 'first.txt', bytes: textBytes('one') },
      { name: 'second.txt', bytes: textBytes('two'), headName: 'other1.txt' },
      { name: 'third.txt', bytes: textBytes('three'), headName: 'third.txt.longer' },
    ])
    const directory = await directoryOf(zip)
    if (!directory.ok) throw new Error(directory.why)
    expect(await Promise.all(directory.entries.map((entry) => namedInHead(zip, entry)))).toEqual([true, false, false])
  })

  it("an entry that begins where no entry's head stands bears no name", async () => {
    const zip = zipOf([{ name: 'first.txt', bytes: textBytes('one') }])
    const entry = { name: textBytes('first.txt'), at: zip.size - 4, packed: 0, packing: 0, encrypted: false }
    expect(await namedInHead(zip, entry)).toBe(false)
  })
})
