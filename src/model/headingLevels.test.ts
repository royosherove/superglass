import { describe, expect, it } from 'vitest'
import { orderedExplanation } from './explanation'
import { blocksOfMarks, marksOfBlocks } from './explanationMarks'
import { AS_NOTE, readExplanation } from './explanationRead'
import { HEADING_SCALES, headingScale, headingSize } from './noteDoc'
import { noteDocBlocks } from './noteDocBlocks'
import type { ExplanationBlock } from './types'

/** A heading as a file writes it, with whatever it says of its level. */
const written = (level: unknown): unknown[] => [{ block: 'heading', level, runs: [{ text: 'Gate' }] }]
/** The same heading as the reader keeps it where it keeps no level. */
const PLAIN = [{ block: 'heading', runs: [{ text: 'Gate' }] }]
const hashes = (count: number): string => '#'.repeat(count)
/** What is no level of a heading, each by its name: no whole number from 1 to 6. */
const NO_LEVEL: ReadonlyArray<readonly [string, unknown]> = [
  ['nought', 0],
  ['seven', 7],
  ['a text', '2'],
  ['a list', [2]],
  ['minus one', -1],
  ['one and a half', 1.5],
  ['a yes', true],
  ['an object', { valueOf: 2 }],
]
const NOT_A_LEVEL = 'Block 1: "level" is a whole number from 1 to 6, or left out. It was read as left out.'

describe('the level of a heading in a note', () => {
  it('is the number of its hashes: one hash says none, two to six say theirs', () => {
    const typed = [1, 2, 3, 4, 5, 6].map((count) => `${hashes(count)} Part ${count}`).join('\n\n')
    const { blocks, notes } = blocksOfMarks(typed, [], AS_NOTE)
    expect(notes).toEqual([])
    expect(blocks).toStrictEqual([
      { block: 'heading', runs: [{ text: 'Part 1' }] },
      { block: 'heading', runs: [{ text: 'Part 2' }], level: 2 },
      { block: 'heading', runs: [{ text: 'Part 3' }], level: 3 },
      { block: 'heading', runs: [{ text: 'Part 4' }], level: 4 },
      { block: 'heading', runs: [{ text: 'Part 5' }], level: 5 },
      { block: 'heading', runs: [{ text: 'Part 6' }], level: 6 },
    ])
  })

  it('is kept by the blocks that draw and find the note', () => {
    expect(noteDocBlocks('## Later\n\nwords')).toStrictEqual([
      { block: 'heading', runs: [{ text: 'Later' }], level: 2 },
      { block: 'text', runs: [{ text: 'words' }] },
    ])
  })

  it.each([1, 2, 3, 4, 5, 6])('is written back as it was typed: %i hashes', (count) => {
    const typed = `${hashes(count)} A **bold** plan\n\nthen words`
    expect(marksOfBlocks(blocksOfMarks(typed, [], AS_NOTE).blocks)).toBe(typed)
  })

  it.each([0, 1, 7, -1, 1.5, 1e9, Number.NaN, 'two'])('is written back with one hash where blocks that no reader read say %s', (level) => {
    const held = [{ block: 'heading', runs: [{ text: 'Gate' }], level }] as ExplanationBlock[]
    expect(marksOfBlocks(held)).toBe('# Gate')
  })

  it('is not read past six hashes: seven are words', () => {
    expect(blocksOfMarks(`${hashes(7)} Deep`, [], AS_NOTE).blocks).toStrictEqual([{ block: 'text', runs: [{ text: `${hashes(7)} Deep` }] }])
  })

  it.each([2, 3, 4, 5, 6])('is kept where blocks that say %i are read as a note', (level) => {
    expect(readExplanation(written(level), AS_NOTE)).toStrictEqual({ blocks: [{ block: 'heading', runs: [{ text: 'Gate' }], level }], notes: [], unknown: [] })
  })

  it('is the first where blocks read as a note say one, or say none', () => {
    expect(readExplanation(written(1), AS_NOTE)).toStrictEqual({ blocks: PLAIN, notes: [], unknown: [] })
    expect(readExplanation(PLAIN, AS_NOTE)).toStrictEqual({ blocks: PLAIN, notes: [], unknown: [] })
  })

  it.each(NO_LEVEL)('is left out and said where blocks read as a note say %s', (_name, level) => {
    expect(readExplanation(written(level), AS_NOTE)).toStrictEqual({ blocks: PLAIN, notes: [NOT_A_LEVEL], unknown: [] })
  })

  it('is left out in silence where it is written as null, as every property that says nothing', () => {
    expect(readExplanation(written(null), AS_NOTE)).toStrictEqual({ blocks: PLAIN, notes: [], unknown: [] })
  })

  it('is a property this app does not know on a block that is no heading', () => {
    const read = readExplanation([{ block: 'text', level: 2, runs: [{ text: 'words' }] }], AS_NOTE)
    expect(read).toStrictEqual({ blocks: [{ block: 'text', runs: [{ text: 'words' }] }], notes: [], unknown: [{ on: 'a block of a note', key: 'level' }] })
  })
})

describe('a heading of an explanation', () => {
  it('is one heading however many hashes it is typed with, and is written back with one', () => {
    const typed = [1, 2, 3, 6].map((count) => `${hashes(count)} Part`).join('\n\n')
    const { blocks, notes } = blocksOfMarks(typed)
    expect(notes).toEqual([])
    expect(blocks).toStrictEqual(Array.from({ length: 4 }, () => ({ block: 'heading', runs: [{ text: 'Part' }] })))
    expect(marksOfBlocks(blocks)).toBe(Array.from({ length: 4 }, () => '# Part').join('\n\n'))
  })

  it.each([...NO_LEVEL, ['null', null], ['one', 1], ['two', 2], ['three', 3], ['four', 4]] as const)('in a file that says a level of %s is read without it, and the property is said', (_name, level) => {
    expect(readExplanation(written(level))).toStrictEqual({ blocks: PLAIN, notes: [], unknown: [{ on: 'a block of an explanation', key: 'level' }] })
  })

  it('is written into a file without a level, whatever a store holds of one', () => {
    const held = { id: 'x_gate', blocks: [{ block: 'heading' as const, runs: [{ text: 'Gate' }], level: 2 as const }] }
    expect(orderedExplanation(held)).toStrictEqual({ id: 'x_gate', blocks: PLAIN })
  })
})

describe('the three sizes of a heading', () => {
  it('are 1.6, 1.3 and 1.15 of the text they stand in', () => {
    expect(HEADING_SCALES).toEqual([1.6, 1.3, 1.15])
  })

  it.each([
    [undefined, 1, 1.6],
    [2, 2, 1.3],
    [3, 3, 1.15],
    [4, 3, 1.15],
    [5, 3, 1.15],
    [6, 3, 1.15],
  ] as const)('a heading of level %s is set in size %i, %f of the text: a deeper one as the third', (level, size, scale) => {
    expect(headingSize(level)).toBe(size)
    expect(headingScale(level)).toBe(scale)
  })
})
