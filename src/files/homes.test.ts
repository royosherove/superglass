import { describe, expect, it } from 'vitest'
import { dataUrl } from './base64'
import { insideHomes } from './homes'
import { entry, factsOf } from './table'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 3])
const DATA = dataUrl('image/png', PNG)
const inside = () => ({ files: { f1: entry('photo.png', factsOf(PNG), { data: DATA }) } })
const inStore = () => ({ files: { f1: entry('photo.png', factsOf(PNG)) } })

describe('insideHomes: a file’s bytes inside a document, as the autosave knows a picture’s place', () => {
  it('names the place of bytes that are inside by the file’s hash, and misses nothing', () => {
    const [home, ...more] = [...insideHomes(inside())]
    expect(more).toEqual([])
    expect(home).toMatchObject({ key: `\nfile\n${factsOf(PNG).hash}`, picture: DATA, empty: false, wants: false })
  })

  it('takes the bytes out of the entry and leaves the entry, which then wants them back', () => {
    const doc = inside()
    for (const home of insideHomes(doc)) home.clear()
    expect(doc.files.f1).toEqual(entry('photo.png', factsOf(PNG)))
    expect([...insideHomes(doc)].map((home) => [home.picture, home.empty, home.wants])).toEqual([[undefined, false, true]])
  })

  it('puts back only bytes that are this file’s own: the same hash', () => {
    const doc = inStore()
    const [home] = [...insideHomes(doc)]
    expect(home.accepts(DATA)).toBe(true)
    expect(home.accepts(dataUrl('image/png', new Uint8Array([1, 2, 3])))).toBe(false)
    expect(home.accepts('https://example.com/photo.png')).toBe(false)
    expect(home.accepts(undefined)).toBe(false)
    home.put(DATA)
    expect(doc.files.f1.data).toBe(DATA)
  })

  it('finds no place in a document with no table', () => {
    expect([...insideHomes({})]).toEqual([])
  })
})
