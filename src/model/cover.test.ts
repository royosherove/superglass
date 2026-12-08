import { describe, expect, it } from 'vitest'
import { COVER_LIMITS, coverOf, readCover, setCover, tidyCover } from './cover'
import type { Cover } from './cover'

const read = (raw: unknown): { cover: Cover | undefined; notes: string[] } => {
  const notes: string[] = []
  return { cover: readCover(raw, (note) => notes.push(note)), notes }
}

describe('the cover of the design document', () => {
  it('is an empty object for a document that has none', () => {
    expect(coverOf({ name: 'A drawing' })).toEqual({})
  })

  it('keeps each typed field trimmed and leaves an empty one out', () => {
    expect(tidyCover({ for: '  Northwind  ', by: '', intro: ' Two\r\nlines.  ' })).toEqual({ for: 'Northwind', intro: 'Two\nlines.' })
  })

  it('is absent where nothing but white space was typed', () => {
    expect(tidyCover({ for: ' ', by: '\n' })).toBeUndefined()
  })

  it('writes one line for who it is for and by, whatever was pasted', () => {
    expect(tidyCover({ for: 'North\nwind', by: 'R.\tExample' })).toEqual({ for: 'North wind', by: 'R. Example' })
  })

  it('cuts a field at its limit', () => {
    const cover = tidyCover({ for: 'x'.repeat(200), intro: 'y'.repeat(2000) })
    expect(cover?.for).toHaveLength(COVER_LIMITS.for)
    expect(cover?.intro).toHaveLength(COVER_LIMITS.intro)
  })

  it('sets the field on a document and takes it away when the words are gone', () => {
    const doc: { name: string; cover?: Cover } = { name: 'A drawing' }
    setCover(doc, { for: 'Northwind' })
    expect(doc.cover).toEqual({ for: 'Northwind' })
    setCover(doc, { for: '' })
    expect('cover' in doc).toBe(false)
  })

  it('reads a file\'s cover without a warning', () => {
    expect(read({ for: 'Northwind', by: 'R. Example', intro: 'A factory.' })).toEqual({ cover: { for: 'Northwind', by: 'R. Example', intro: 'A factory.' }, notes: [] })
  })

  it('reads no cover from a file that has none', () => {
    expect(read(undefined)).toEqual({ cover: undefined, notes: [] })
  })

  it('leaves out what is no object, and says so', () => {
    const { cover, notes } = read(['Northwind'])
    expect(cover).toBeUndefined()
    expect(notes).toHaveLength(1)
  })

  it('leaves out a field that is no text, and says which', () => {
    const { cover, notes } = read({ for: 7, by: 'R. Example' })
    expect(cover).toEqual({ by: 'R. Example' })
    expect(notes).toEqual(['Left out "for" of "cover" (Prepared for): it is not text.'])
  })

  it('shortens a field past its limit, and says so', () => {
    const { cover, notes } = read({ by: 'z'.repeat(81) })
    expect(cover?.by).toHaveLength(80)
    expect(notes).toEqual(['Shortened "by" of "cover" (Prepared by) to its 80 characters.'])
  })

  it('never reads a field through a prototype', () => {
    expect(read(Object.create({ for: 'Inherited' }))).toEqual({ cover: undefined, notes: [] })
  })
})
