import { describe, expect, it } from 'vitest'
import { opened } from '../drawio/testing/file'
import { becomes } from '../drop/plan'
import { tell, TELL_BYTES } from '../drop/tell'
import type { Told } from '../drop/tell'
import { typeOfBytes } from '../files/kinds'
import { readable } from '../fromFile/readable'
import type { ImportFormat, ImportSample } from './format'
import { FORMATS } from './formats'
import { headsOf } from './testing/rows'

/** The sample of every format, found by its folder: a format that is laid brings its own and is held here by itself. */
const FOUND = import.meta.glob<{ sample: ImportSample }>('./*/testing/sample.ts', { eager: true })
const SAMPLES = new Map(Object.entries(FOUND).map(([path, { sample }]) => [path.split('/')[1], sample]))
const ROWS: readonly ImportFormat[] = FORMATS
/** The folders that bring a row of their own, in the list or not yet. */
const ROW_FILES = new Set(Object.keys(import.meta.glob('./*/format.ts')).map((path) => path.split('/')[1]))
const sampleOf = (row: ImportFormat): ImportSample => SAMPLES.get(row.word) as ImportSample

describe('the sample of every format of the list', () => {
  it('is there for every row, and for no folder that brings no row of its own; the first is draw.io\'s', () => {
    // A reader lands before its line of the list: its folder then holds its row and its sample, and the list not yet.
    for (const row of ROWS) expect(SAMPLES.has(row.word), row.word).toBe(true)
    expect([...SAMPLES.keys()].filter((folder) => !ROW_FILES.has(folder))).toEqual([])
    expect(ROWS[0].word).toBe('drawio')
  })

  it.each(ROWS)('of $name: is named by an ending of its row, is no larger than its bound, and names a word of its own', (row) => {
    const { name, bytes, word, shapes, connectors } = sampleOf(row)
    expect(row.endings.some((ending) => name.endsWith(ending))).toBe(true)
    expect(bytes.length).toBeGreaterThan(0)
    expect(bytes.length).toBeLessThanOrEqual(row.fileBytes)
    expect(word).toMatch(/^[A-Za-z]{6,}$/)
    expect(shapes + connectors).toBeGreaterThan(0)
  })

  it.each(ROWS)('of $name: is told its word by the one teller, under its own name and under a name that says nothing where its bytes tell', (row) => {
    const { name, bytes } = sampleOf(row)
    const head = bytes.subarray(0, TELL_BYTES)
    expect(tell(head, bytes.length, name)).toBe(row.word)
    if (row.head !== undefined || !row.nameTells) expect(tell(head, bytes.length, 'file')).toBe(row.word)
  })

  it.each(ROWS)('of $name: becomes a diagram that is opened', (row) => {
    expect(becomes(row.word as Told)).toBe('document')
  })

  it.each(ROWS)('of $name: kept as a file, it can be handed to an agent where the format is plain text, and is said to be no plain text where it is not', (row) => {
    const { name, bytes } = sampleOf(row)
    const told = tell(bytes.subarray(0, TELL_BYTES), bytes.length, name)
    expect(readable(typeOfBytes(bytes), told)).toBe(row.plainText ? 'offer' : 'notText')
  })

  it('no two heads say yes to one sample', () => {
    for (const row of ROWS) expect(headsOf(sampleOf(row).bytes, ROWS).filter((word) => word !== row.word)).toEqual([])
  })

  it('draw.io\'s sample holds the shapes and the connectors that it says, and its word in a label', async () => {
    const { name, bytes, shapes, connectors, word } = sampleOf(ROWS[0])
    const read = await opened(bytes, name)
    expect([read.counts.shapes, read.counts.connectors]).toEqual([shapes, connectors])
    expect(read.labels.join(' ')).toContain(word)
  })
})
