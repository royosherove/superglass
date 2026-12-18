import { describe, expect, it } from 'vitest'
import { opened } from '../drawio/testing/file'
import { becomes } from '../drop/plan'
import { LISTS, tell, TELL_BYTES } from '../drop/tell'
import type { Told } from '../drop/tell'
import { typeOfBytes } from '../files/kinds'
import { readable } from '../fromFile/readable'
import type { ImportFormat, ImportSample } from './format'
import { FORMATS } from './formats'
import type { NeverRead } from './neverRead'
import { askedThrice, asksOf, faultsOfLists, formatRow, headsOf, slowAsks, WORST_HEADS } from './testing/rows'
import { itByTheClock } from '../testing/time'

/** The sample of every format, found by its folder: a format that is laid brings its own and is held here by itself. */
const FOUND = import.meta.glob<{ sample: ImportSample }>('./*/testing/sample.ts', { eager: true })
const SAMPLES = new Map(Object.entries(FOUND).map(([path, { sample }]) => [path.split('/')[1], sample]))
const ROWS: readonly ImportFormat[] = FORMATS
/** Every row that a folder lays: the rows of the list first, then the rows of the readers that wait for their line. A folder exports its row under its own name. */
const LAID_FOUND = import.meta.glob<Record<string, ImportFormat>>('./*/format.ts', { eager: true })
const LAID_ROWS = Object.entries(LAID_FOUND).map(([path, rows]) => rows[path.split('/')[1]])
const LAID: readonly ImportFormat[] = [...ROWS, ...LAID_ROWS.filter((row) => !ROWS.includes(row))]
/** The lists of the app with the rows that wait: what a stranger's file meets once each line has joined. */
const ALL = { formats: LAID, neverRead: LISTS.neverRead }
const sampleOf = (row: ImportFormat): ImportSample => SAMPLES.get(row.word) as ImportSample

describe('the sample of every format of the list', () => {
  it('is there for every row that a folder lays, in the list or waiting for its line, and for no other folder; the first of the list is draw.io\'s', () => {
    expect([...SAMPLES.keys()].sort()).toEqual(LAID_ROWS.map((row) => row.word).sort())
    expect(LAID).toHaveLength(LAID_ROWS.length)
    expect(ROWS[0].word).toBe('drawio')
  })

  it.each(ROWS)('of $name: is named by an ending of its row, is no larger than its bound, and names a word of its own', (row) => {
    const { name, bytes, word, shapes, connectors } = sampleOf(row)
    expect([...row.endings, ...(row.toldAlso ?? [])].some((ending) => name.endsWith(ending))).toBe(true)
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

/** A file of the test's own that is told and never read. */
const never = (word: string, tells: Partial<NeverRead> = {}): NeverRead => ({ word, endings: [], why: 'is a file that is not read', ...tells })

describe('the rows of both lists, as the file of a stranger meets them', () => {
  it('take no word and no ending that is the teller\'s own, and no word of the other list', () => {
    expect(faultsOfLists(ALL)).toEqual([])
  })

  it.each([
    [[formatRow('diagram')], [], ['the word diagram is the teller\'s own']],
    [[formatRow('chart')], [never('unknown'), never('stl')], ['the word unknown is the teller\'s own', 'the word stl is the teller\'s own']],
    [[formatRow('chart')], [never('chart')], ['the word chart is in both lists']],
    [[formatRow('chart', { endings: ['.svg'], toldAlso: ['.old.png'] })], [], ['the ending .svg of chart is the teller\'s own', 'the ending .old.png of chart is the teller\'s own']],
    [[formatRow('chart', { endings: ['.json'] })], [never('old', { endings: ['.3mf'] })], ['the ending .json of chart is the teller\'s own', 'the ending .3mf of old is the teller\'s own']],
  ])('finds the faults of lists of a test\'s own: %#', (formats, neverRead, faults) => {
    expect(faultsOfLists({ formats, neverRead })).toEqual(faults)
  })

  it('holds a table of worst heads, each as long as the head that the teller looks at or one letter short of a whole pair', () => {
    expect(WORST_HEADS.length).toBeGreaterThan(1000)
    expect(new Set(WORST_HEADS).size).toBe(WORST_HEADS.length)
    for (const head of WORST_HEADS) expect(head.length > TELL_BYTES - 16 && head.length <= TELL_BYTES, JSON.stringify(head.slice(0, 20))).toBe(true)
  })

  it('answer one thing to one head, asked three times: every head, zip, type, bytes and name of both lists, on every worst head', () => {
    const asks = asksOf(ALL)
    expect(asks.length).toBeGreaterThanOrEqual(LAID.filter((row) => row.head).length * 2)
    expect(askedThrice(asks)).toEqual({ unsteady: [], answers: asks.length * WORST_HEADS.length * 3 })
  })

  it('finds the row of a test\'s own that keeps a place between two askings, and asks every function of a row', () => {
    const kept = /^a/g
    const sticky = formatRow('sticky', { head: (text) => kept.test(text), zip: () => true, heldAs: () => false })
    const old = never('old', { bytes: () => false, head: () => true, name: () => false })
    const asks = asksOf({ formats: [sticky, formatRow('plain')], neverRead: [old] })
    expect(asks.map(({ of }) => of)).toEqual(['sticky.head', 'sticky.head (cut)', 'sticky.zip', 'sticky.heldAs', 'old.bytes', 'old.head', 'old.name'])
    expect(askedThrice(asks, ['a to b', 'b to a'])).toEqual({ unsteady: ['sticky.head', 'sticky.head (cut)'], answers: 42 })
  })

  // The two rows by the clock are skipped where CI is set. They run in the check before a landing, which has a bound
  // around it. headsAsSource.test.ts holds the patterns of the same rows as source, and runs everywhere.
  itByTheClock('answer every worst head within a few thousandths of a second: no head, zip, type, bytes or name of a list walks back over a stranger\'s letters', () => {
    expect(slowAsks(asksOf(ALL), 5)).toEqual([])
  })

  itByTheClock('finds the row of a test\'s own whose pattern goes back over a run of one letter', () => {
    // Measured on the wave's machine: about 30 ms for the run of 120 letters; a head that only walks takes under a hundredth of one.
    const goesBack = formatRow('back', { head: (text) => /a*a*a*c/.test(text) })
    const walks = formatRow('walks', { head: (text) => text.startsWith('chart ') })
    expect(slowAsks(asksOf({ formats: [goesBack, walks], neverRead: [] }), 5, [`${'a'.repeat(120)}!`])).toEqual(['back.head', 'back.head (cut)'])
  })
})
