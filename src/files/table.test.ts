import { describe, expect, it } from 'vitest'
import { dataUrl } from './base64'
import { FILE_LIMITS } from './limits'
import { sha256 } from './sha256'
import { addEntry, cleanName, entry, entryOf, factsOf, isFull, pastInside, readFiles, wholeName, type DocFile } from './table'
import { tableOf } from './tableTestkit'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
const PREVIEW = 'data:image/png;base64,iVBORw0KGgoAAAA='
const A_HASH = 'ab'.repeat(32)
/** More bytes than a drawing lays inside itself: only a drawing's file that another hand made brings them inside an entry. */
const LARGE = new Uint8Array(FILE_LIMITS.inside + 1).fill(0x5a)

/** What a reading said, beside what it kept. */
function read(value: unknown) {
  const notes: string[] = []
  return { files: readFiles(value, (note) => notes.push(note)), notes }
}

describe('cleanName: a file’s name is a stranger’s text', () => {
  it('keeps what follows the last slash of a path', () => {
    expect(cleanName('../../etc/passwd')).toBe('passwd')
    expect(cleanName('C:\\Users\\me\\photo.png')).toBe('photo.png')
  })

  it('cuts a name to 120 characters', () => {
    expect(cleanName('a'.repeat(300))).toHaveLength(FILE_LIMITS.name)
  })

  it('takes line breaks and control characters out', () => {
    expect(cleanName('one\r\ntwo\u0000\u2028.txt')).toBe('onetwo.txt')
  })

  it('gives a name to what has none', () => {
    expect([cleanName(''), cleanName('..'), cleanName('dir/'), cleanName(7)]).toEqual(['file', 'file', 'file', 'file'])
  })

  it('keeps the whole of a long name for what judges a file, cleaned as the name that is said', () => {
    const long = `dir/ ${'a'.repeat(300)}\u0000.env `
    expect(wholeName(long)).toBe(`${'a'.repeat(300)}.env`)
    expect(cleanName(long)).toBe('a'.repeat(FILE_LIMITS.name))
  })

  it('reads a name of 120 characters or fewer whole as it reads it cut', () => {
    for (const name of ['../../etc/passwd', 'C:\\Users\\me\\photo.png', 'one\r\ntwo\u0000\u2028.txt', '', '..', 'dir/', 7, 'a'.repeat(FILE_LIMITS.name)]) {
      expect(wholeName(name)).toBe(cleanName(name))
    }
  })
})

describe('readFiles: nothing of an entry is trusted', () => {
  it('reads no table as no table', () => {
    expect(read(undefined)).toEqual({ files: undefined, notes: [] })
  })

  it('writes the true type, size and hash over what an entry with bytes inside claims', () => {
    const lying = { name: 'photo.png', type: 'text/html', bytes: 5, hash: A_HASH, data: dataUrl('application/pdf', PNG) }
    const { files, notes } = read({ f1: lying })
    expect(files).toEqual({ f1: { name: 'photo.png', type: 'image/png', bytes: PNG.length, hash: sha256(PNG), data: dataUrl('image/png', PNG) } })
    expect(notes).toEqual([])
  })

  it('writes the true hash over what an entry claims whose bytes inside are more than a drawing lays inside itself', () => {
    const { files, notes } = read({ f1: { name: 'large.bin', bytes: LARGE.length, hash: A_HASH, data: dataUrl('application/octet-stream', LARGE) } })
    expect(files?.f1).toMatchObject({ bytes: LARGE.length, hash: sha256(LARGE) })
    expect(notes).toEqual([])
  })

  it('keeps the claims of an entry whose bytes are in the store, and a type only from the list', () => {
    const { files } = read({ f1: { name: 'a.pdf', type: 'application/pdf', bytes: 9, hash: A_HASH }, f2: { name: 'b.svg', type: 'image/svg+xml', bytes: 9, hash: A_HASH } })
    expect(files?.f1).toEqual({ name: 'a.pdf', type: 'application/pdf', bytes: 9, hash: A_HASH })
    expect(files?.f2.type).toBe('application/octet-stream')
  })

  it.each([
    ['no hash and no bytes inside', { name: 'x', type: 'image/png', bytes: 3 }],
    ['a hash that is a path', { name: 'x', type: 'image/png', bytes: 3, hash: '../../demo.superglass.json' }],
    ['a size that is no size', { name: 'x', type: 'image/png', bytes: -1, hash: A_HASH }],
    ['a size over a file’s bound', { name: 'x', type: 'image/png', bytes: FILE_LIMITS.file + 1, hash: A_HASH }],
    ['no object', 'f1'],
  ])('leaves out an entry with %s, and says so', (_what, raw) => {
    const { files, notes } = read({ f1: raw })
    expect(files).toEqual({})
    expect(notes).toHaveLength(1)
  })

  it('leaves out "data" that is not base64, and keeps the entry where its hash names a file', () => {
    const { files, notes } = read({ f1: { name: 'x', type: 'image/png', bytes: 3, hash: A_HASH, data: 'https://example.com/x.png' } })
    expect(files?.f1).toEqual({ name: 'x', type: 'image/png', bytes: 3, hash: A_HASH })
    expect(notes).toHaveLength(1)
  })

  it('makes the name plain text', () => {
    expect(read({ f1: { name: '../../etc/passwd\n', bytes: 3, hash: A_HASH } }).files?.f1.name).toBe('passwd')
  })

  it('keeps a small picture that is a PNG and leaves out any other', () => {
    const base = { name: 'x', bytes: 3, hash: A_HASH }
    expect(read({ f1: { ...base, preview: PREVIEW } }).files?.f1.preview).toBe(PREVIEW)
    for (const preview of ['data:image/svg+xml;base64,PHN2Zy8+', `${PREVIEW}${'A'.repeat(FILE_LIMITS.preview)}`, 'javascript:alert(1)', 7]) {
      const { files, notes } = read({ f1: { ...base, preview } })
      expect(files?.f1.preview).toBeUndefined()
      expect(notes).toHaveLength(1)
    }
  })

  it('keeps what is said of a model only where it is sound', () => {
    const base = { name: 'x', bytes: 3, hash: A_HASH }
    expect(read({ f1: { ...base, solid: { triangles: 12, box: [1, 2, 3], plain: true, extra: 1 } } }).files?.f1.solid).toEqual({ triangles: 12, box: [1, 2, 3], plain: true })
    for (const solid of [{ triangles: 0, box: [1, 2, 3] }, { triangles: 12, box: [1, 2] }, { triangles: 12, box: [1, -2, 3] }, { triangles: 1.5, box: [1, 2, 3] }, 'solid']) {
      expect(read({ f1: { ...base, solid } }).files?.f1.solid).toBeUndefined()
    }
  })

  it('takes a side of a model\'s box only from the least a 32-bit float holds, which is the least a form can say', () => {
    const base = { name: 'x', bytes: 3, hash: A_HASH }
    expect(read({ f1: { ...base, solid: { triangles: 1, box: [2 ** -149, 1, 1] } } }).files?.f1.solid?.box).toEqual([2 ** -149, 1, 1])
    for (const tiny of [1e-46, 1e-310, 5e-324]) {
      const { files, notes } = read({ f1: { ...base, solid: { triangles: 1, box: [tiny, tiny, tiny] } } })
      expect(files?.f1.solid).toBeUndefined()
      expect(notes).toHaveLength(1)
    }
  })

  it('keeps a model of as many triangles as a drawing keeps of one, and no claim of more', () => {
    const base = { name: 'x', bytes: 3, hash: A_HASH }
    expect(read({ f1: { ...base, solid: { triangles: 100_000, box: [1, 1, 1] } } }).files?.f1.solid?.triangles).toBe(100_000)
    expect(read({ f1: { ...base, solid: { triangles: 100_001, box: [1, 1, 1] } } }).files?.f1.solid).toBeUndefined()
  })

  it('leaves out an entry whose id is no id', () => {
    const entryRaw = { name: 'x', bytes: 3, hash: A_HASH }
    const { files, notes } = read(JSON.parse(`{"__proto__": ${JSON.stringify(entryRaw)}, "a b": ${JSON.stringify(entryRaw)}, "f1": ${JSON.stringify(entryRaw)}}`))
    expect(Object.keys(files ?? {})).toEqual(['f1'])
    expect(notes).toHaveLength(2)
  })

  it('ignores a table that is no object', () => {
    expect(read([1, 2])).toEqual({ files: undefined, notes: ['"files" was not an object; ignored.'] })
  })

  it('reads again what it read, unchanged', () => {
    const once = read({ f1: { name: 'photo.png', data: dataUrl('image/png', PNG), preview: PREVIEW, solid: { triangles: 2, box: [1, 1, 1] } } }).files
    expect(read(JSON.parse(JSON.stringify(once)))).toEqual({ files: once, notes: [] })
  })
})

describe('addEntry: the same bytes twice are one entry', () => {
  const photo: DocFile = entry('photo.png', factsOf(PNG))

  it('gives the first file the id f1', () => {
    expect(addEntry(undefined, photo)).toEqual({ files: { f1: photo }, id: 'f1', known: false })
  })

  it('finds the same hash again, whatever the name, and adds nothing', () => {
    const table = addEntry(undefined, photo)!.files
    const again = addEntry(table, entry('copy of photo.png', factsOf(PNG)))
    expect(again).toEqual({ files: table, id: 'f1', known: true })
  })

  it('lays a file as an entry of its own beside an entry that came with more bytes inside than a drawing lays inside itself and said the file\'s hash of them: the hash that a drawing\'s file says is never taken for its bytes', () => {
    const table = readFiles({ f1: { name: 'large.bin', bytes: LARGE.length, hash: photo.hash, data: dataUrl('application/octet-stream', LARGE) } }, () => undefined)
    expect(addEntry(table, photo)).toEqual({ files: { ...table, f2: photo }, id: 'f2', known: false })
  })

  it('numbers a new file after the highest number in use', () => {
    const other = entry('other.bin', factsOf(new Uint8Array([9])))
    expect(addEntry({ f1: photo, f7: photo, mine: photo }, other)!.id).toBe('f8')
  })

  it('leaves the table it was given as it was', () => {
    const table = { f1: photo }
    addEntry(table, entry('other.bin', factsOf(new Uint8Array([9]))))
    expect(Object.keys(table)).toEqual(['f1'])
  })
})

describe('addEntry at a full table', () => {
  const full = tableOf(FILE_LIMITS.entries)

  it('answers no for a file that would be one entry more', () => {
    expect(addEntry(full, entry('photo.png', factsOf(PNG)))).toBeNull()
  })

  it('still finds a file that the table holds', () => {
    expect(addEntry(full, full.f7)).toEqual({ files: full, id: 'f7', known: true })
  })
})

describe('addEntry in a table that entries were let go of', () => {
  const photo = entry('photo.png', factsOf(PNG))
  const { f1, f9 } = tableOf(9)

  it('gives an id above every id of the table as it was: ids only rise, and none is given a second time', () => {
    expect(addEntry({ f1 }, photo, { f1, f9 })?.id).toBe('f10')
    expect(addEntry({ f1, f9 }, photo, { f1 })?.id).toBe('f10')
  })

  it('takes no entry more where the table as it was held the last id that a table numbers', () => {
    const top = { f1, f999999999: f9 }
    expect(addEntry({ f1 }, photo, top)).toBeNull()
    expect(isFull({ f1 }, top)).toBe(true)
  })
})

describe('a table whose highest id is the last that it numbers', () => {
  const top = { f999999999: entry('read.txt', { type: 'text/plain', bytes: 1, hash: A_HASH }) }
  const photo = entry('photo.png', factsOf(PNG))

  it('takes no entry more, and says that it is full: the id after the last would be given to each file that follows', () => {
    expect(addEntry(top, photo)).toBeNull()
    expect(isFull(top)).toBe(true)
  })

  it('still finds a file that it holds, and one id under the last it gives that id', () => {
    expect(addEntry(top, top.f999999999)).toEqual({ files: top, id: 'f999999999', known: true })
    expect(addEntry({ f999999998: top.f999999999 }, photo)?.id).toBe('f999999999')
  })
})

describe('isFull: a table that holds every entry a reader keeps', () => {
  it('is full at the bound, not one entry under it, and never where there is no table', () => {
    expect(isFull(tableOf(FILE_LIMITS.entries))).toBe(true)
    expect(isFull(tableOf(FILE_LIMITS.entries - 1))).toBe(false)
    expect(isFull(undefined)).toBe(false)
  })

  it('is read again whole and with no word, and one entry more is not', () => {
    const notes: string[] = []
    expect(Object.keys(readFiles(tableOf(FILE_LIMITS.entries), (note) => notes.push(note)) ?? {})).toHaveLength(FILE_LIMITS.entries)
    expect(notes).toEqual([])
    expect(Object.keys(readFiles(tableOf(FILE_LIMITS.entries + 1), (note) => notes.push(note)) ?? {})).toHaveLength(FILE_LIMITS.entries)
    expect(notes).toHaveLength(1)
  })
})

describe('entryOf', () => {
  it('finds an entry by its id and nothing by a name every object has', () => {
    const doc = { files: { f1: entry('photo.png', factsOf(PNG)) } }
    expect(entryOf(doc, 'f1')?.name).toBe('photo.png')
    expect(entryOf(doc, 'toString')).toBeUndefined()
    expect(entryOf(doc, undefined)).toBeUndefined()
    expect(entryOf({}, 'f1')).toBeUndefined()
  })
})

describe('pastInside: all that a drawing keeps inside itself, to the byte', () => {
  it('takes a file that fills the drawing to its last byte, and refuses one byte more', () => {
    const room = 10
    const files = { f1: entry('kept.txt', { type: 'text/plain', bytes: FILE_LIMITS.insideAll - room, hash: 'a'.repeat(64) }, { data: dataUrl('text/plain', new Uint8Array(0)) }) }
    expect(pastInside(files, { hash: 'b'.repeat(64), bytes: room })).toBe(false)
    expect(pastInside(files, { hash: 'b'.repeat(64), bytes: room + 1 })).toBe(true)
  })
})
