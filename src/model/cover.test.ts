import { describe, expect, it } from 'vitest'
import { COVER_LIMITS, coverOf, readCover, setCover, tidyCover } from './cover'
import type { Cover } from './cover'
import { cleanText } from './line'
import { regionFlag } from './testing/tagBlock'
import { markOf, MARKS_THAT_GO, withMarksThatGo } from './testing/unseenMarks'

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

  const FIELDS = ['for', 'by', 'intro'] as const
  /** What a label of a diagram keeps today: an override of direction, an isolate and a space of no width. */
  const AS_A_LABEL_KEEPS = [0x202e, 0x2066, 0x200b].map(markOf)

  it.each(FIELDS)('keeps in "%s" none of the marks that a text of a diagram loses, and of the others what a label keeps', (field) => {
    for (const mark of MARKS_THAT_GO) expect(tidyCover({ [field]: `North${mark}wind` })).toEqual({ [field]: 'Northwind' })
    for (const mark of AS_A_LABEL_KEEPS) expect(tidyCover({ [field]: `North${mark}wind` })).toEqual({ [field]: cleanText(`North${mark}wind`, 'label') })
  })

  it('reads the control that ends a line as a line break of the introduction and as a blank of who it is for and by', () => {
    const words = `North${markOf(0x85)}wind`
    expect(tidyCover({ for: words, by: words, intro: words })).toEqual({ for: 'North wind', by: 'North wind', intro: 'North\nwind' })
  })

  it('keeps a blank between two words where a vertical tab or a form feed stood, by the typed way and from a file, and says nothing of it', () => {
    for (const feed of [0x0b, 0x0c].map(markOf)) {
      const words = `North${feed}wind`
      expect(tidyCover({ for: words, by: words, intro: words })).toEqual({ for: 'North wind', by: 'North wind', intro: 'North wind' })
      expect(read({ for: words, intro: words })).toEqual({ cover: { for: 'North wind', intro: 'North wind' }, notes: [] })
    }
  })

  it('leaves a flag written with tag letters out whole where the limit would cut it, and no half of a pair at the end', () => {
    expect(tidyCover({ for: `${'x'.repeat(60)}${regionFlag('gbsct')}`, by: `${'x'.repeat(75)}${regionFlag('gbsct')}` })).toEqual({ for: `${'x'.repeat(60)}${regionFlag('gbsct')}`, by: 'x'.repeat(75) })
    expect(tidyCover({ for: `${'x'.repeat(79)}${markOf(0x1f600)}` })).toEqual({ for: 'x'.repeat(79) })
  })

  it('keeps a cover the second time as it kept it the first, to the letter, and says nothing of it then', () => {
    const texts = [
      withMarksThatGo(' North', 'wind '),
      `a${AS_A_LABEL_KEEPS.join('b')}c`,
      `${'x'.repeat(75)}${regionFlag('gbeng')}`,
      `${'x'.repeat(79)}${markOf(0x1f600)}`,
      `a ${markOf(0x07)}\r\n${markOf(0x1b)} b\t${markOf(0x2028)}c`,
      `a${markOf(0xdb40)}${markOf(0x1b)}${markOf(0xdc41)}b`,
      `${'y '.repeat(900)}${markOf(0x1f3f4)}${markOf(0xe0041)}`,
    ]
    for (const words of texts) {
      for (const field of FIELDS) {
        const once = tidyCover({ [field]: words })
        expect(tidyCover(once ?? {})).toEqual(once)
        expect(read(once)).toEqual({ cover: once, notes: [] })
      }
    }
  })

  it('says of a field of a file that held such marks one line among the repairs, with none of the words of the field', () => {
    const { cover, notes } = read({ for: withMarksThatGo('North', 'wind'), intro: `A${markOf(0xe0041)} factory.` })
    expect(cover).toEqual({ for: 'Northwind', intro: 'A factory.' })
    expect(notes).toEqual(['"for" of "cover" (Prepared for) contained control characters, which were removed.', '"intro" of "cover" (Introduction) contained control characters, which were removed.'])
  })

  it('says that a field was shortened only where the words that it keeps were cut', () => {
    const removed = '"by" of "cover" (Prepared by) contained control characters, which were removed.'
    expect(read({ by: `${'z'.repeat(70)}${markOf(0x07).repeat(20)}` })).toEqual({ cover: { by: 'z'.repeat(70) }, notes: [removed] })
    expect(read({ by: `${'z'.repeat(81)}${markOf(0x07)}` })).toEqual({ cover: { by: 'z'.repeat(80) }, notes: [removed, 'Shortened "by" of "cover" (Prepared by) to its 80 characters.'] })
  })

  it('never reads a field through a prototype', () => {
    expect(read(Object.create({ for: 'Inherited' }))).toEqual({ cover: undefined, notes: [] })
  })
})
