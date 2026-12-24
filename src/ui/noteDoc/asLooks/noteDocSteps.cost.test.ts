import { beforeEach, describe, expect, it, vi } from 'vitest'
import { itByTheClock, quickestOf, steadyMs } from '../../../testing/time'
import type { ExplanationBlock } from '../../../model/types'
import { linked } from './noteDocLinkStep'
import { asKind, BLOCKS_FULL, deleted, marked, newParagraph, NO_ROOM, typed } from './noteDocSteps'
import type { Caret, Stepped } from './noteDocSteps'
import { blocksOfNote, sign } from './noteDocStepsTexts'
import { endOf } from './noteDocStepsTestkit'
import { LISTS_12, PARAGRAPHS_150, THREE_WORDS, listsByTurns } from './noteLooksLongTexts'
import { laid, pasted } from './noteLooksTyping'

/** What the steps hand the one writer and the one reader of marks: how often, and how many characters. */
const handed = vi.hoisted(() => ({ writes: 0, reads: 0, characters: 0 }))

vi.mock('../../../model/explanationMarks', async (original) => {
  const real = await original<typeof import('../../../model/explanationMarks')>()
  return {
    ...real,
    marksOfBlocks: (...asked: Parameters<typeof real.marksOfBlocks>) => {
      handed.writes += 1
      return real.marksOfBlocks(...asked)
    },
    blocksOfMarks: (...asked: Parameters<typeof real.blocksOfMarks>) => {
      handed.reads += 1
      handed.characters += asked[0].length
      return real.blocksOfMarks(...asked)
    },
  }
})

const PARAGRAPH = 'Some *words* of a **note** with `code` in a line.'

/** A note of about `size` characters of Markdown, in paragraphs. */
const noteOf = (size: number): ExplanationBlock[] => blocksOfNote(Array.from({ length: Math.floor(size / (PARAGRAPH.length + 2)) }, () => PARAGRAPH).join('\n\n'))

const middle = { block: 20, item: 0, offset: 7 }
const STEPS: ReadonlyArray<readonly [name: string, step: (blocks: ExplanationBlock[]) => Stepped]> = [
  ['a letter typed', (blocks) => typed(blocks, middle, 'x')],
  ['Backspace', (blocks) => deleted(blocks, middle, 'back')],
  ['Enter', (blocks) => newParagraph(blocks, middle)],
  ['a mark over a range', (blocks) => marked(blocks, { from: { ...middle, offset: 0 }, to: { ...middle, offset: 4 } }, 'strong', true)],
  ['the kind of a line', (blocks) => asKind(blocks, middle, 'bullet')],
]

/** A mark typed by hand after the code of a paragraph, in its plain words, to the key before its last, and that last key. */
const plain = { ...middle, offset: 33 }
const CLOSES: ReadonlyArray<readonly [name: string, begun: string, last: string]> = [
  ['the second backtick of code', '`npm', '`'],
  ['the closing bracket of a link', '[the guide](https://notes.example/a', ')'],
]

describe('the cost of one step on a note as it looks', () => {
  beforeEach(() => {
    Object.assign(handed, { writes: 0, reads: 0, characters: 0 })
  })

  it.each(STEPS)('is the note written twice and read once, at any size: %s', (_name, step) => {
    for (const size of [2_500, 5_000, 9_900]) {
      const note = noteOf(size)
      Object.assign(handed, { writes: 0, reads: 0, characters: 0 })
      expect(step(note).ok).toBe(true)
      expect(handed).toMatchObject({ writes: 2, reads: 1 })
      expect(handed.characters).toBeGreaterThan(size * 0.9)
      expect(handed.characters).toBeLessThanOrEqual(size + 8)
    }
  })

  it('is the note written twice and read once for a letter typed in a note that holds a block of code, whatever the size of the block', () => {
    const row = 'ramp 100 an hour to cone 6, hold ten, cool closed.'
    for (const size of [2_500, 5_000, 9_900]) {
      const schedule = Array.from({ length: Math.floor(size / (row.length + 1)) }, () => row).join('\n')
      const note = blocksOfNote(`Kiln log\n\n${sign(0x60).repeat(3)}\n${schedule}\n${sign(0x60).repeat(3)}\n\nUnloaded`)
      expect(note.map((block) => block.block)).toEqual(['text', 'code', 'text'])
      Object.assign(handed, { writes: 0, reads: 0, characters: 0 })
      expect(typed(note, { block: 2, item: 0, offset: 8 }, 'x').ok).toBe(true)
      expect(handed).toMatchObject({ writes: 2, reads: 1 })
      expect(handed.characters).toBeGreaterThan(size * 0.9)
      expect(handed.characters).toBeLessThanOrEqual(size + 40)
    }
  })

  it.each(CLOSES)('is that of a letter for the key that closes a mark typed by hand: %s', (_name, begun, last) => {
    for (const size of [2_500, 5_000, 9_900]) {
      const open = typed(noteOf(size), plain, begun)
      if (!open.ok) throw new Error(open.why)
      Object.assign(handed, { writes: 0, reads: 0, characters: 0 })
      const closed = typed(open.blocks, open.caret, last)
      expect(closed.ok && closed.caret.bare).toBe(true)
      expect(handed).toMatchObject({ writes: 2, reads: 1 })
      expect(handed.characters).toBeLessThanOrEqual(size + 8 + begun.length + last.length)
    }
  })

  it('is the note written twice and read once for an address put on a range: the rule of the address and the look at what was read back write and read nothing more', () => {
    const address = 'https://notes.example/a'
    for (const size of [2_500, 5_000, 9_900]) {
      const note = noteOf(size)
      Object.assign(handed, { writes: 0, reads: 0, characters: 0 })
      expect(linked(note, { from: { ...middle, offset: 0 }, to: { ...middle, offset: 4 } }, address).ok).toBe(true)
      expect(handed).toMatchObject({ writes: 2, reads: 1 })
      expect(handed.characters).toBeGreaterThan(size * 0.9)
      // The address and the four signs that hold it are read with the note.
      expect(handed.characters).toBeLessThanOrEqual(size + 8 + address.length + 4)
    }
  })

  itByTheClock('grows with the size of the note and no faster: four times the note in under twelve times the time', () => {
    const timeAt = (size: number): number => {
      const note = noteOf(size)
      return quickestOf(5, () => typed(note, middle, 'x'), steadyMs)
    }
    expect(timeAt(9_900)).toBeLessThan(timeAt(2_475) * 12)
  })
})

/** A note of one paragraph fewer than a note holds, and the caret at the end of its last line. */
const FULL = blocksOfNote(Array.from({ length: 199 }, (_, i) => `paragraph ${i} ${'w'.repeat(30)}`).join('\n\n'))
const AT_ITS_END: Caret = { block: 198, item: 0, offset: `paragraph 198 ${'w'.repeat(30)}`.length }
const SMALL = blocksOfNote('Ask the night shift')
const AT_SMALL_END: Caret = { block: 0, item: 0, offset: 19 }

/** Signs that draw nothing, or next to nothing, by their numbers: some are no words to a note, some are. */
const BLANK_SIGNS = [
  0x20, 0x9, 0xa0, 0x200b, 0x3000, 0x2028, 0xb, 0xc, 0x0, 0xfeff, 0x200e, 0x2060, 0x1f, 0x7f, 0x85, 0x180e, 0x200d, 0xad, 0x2800, 0x3164, 0x115f, 0xfe0f, 0x34f, 0x202e,
  0x1b, 0xfffd, 0xe0001, 0xd800,
]
const linesOf = (point: number, lines: number): string => `${sign(point)}\n`.repeat(lines)
describe('a text of many lines laid into the middle of a long line', () => {
  beforeEach(() => {
    handed.characters = 0
  })

  /** A paragraph of about 8,000 characters of plain words. */
  const LONG = blocksOfNote(`Lay ${'some words '.repeat(726)}here`)

  // The lines of marks fill the note before the last of them: they are refused, at the same small cost.
  it.each([
    ['x', true],
    ['**a**a**a', false],
    [`${sign(0x5c)}*`, true],
  ])('hands the reader the words after the caret a few times, not twice for every line: 190 lines of %s', (line, hasRoom) => {
    const text = Array.from({ length: 190 }, () => line).join('\n')
    const stepped = laid(LONG, { block: 0, item: 0, offset: 3 }, text)
    expect(stepped.ok).toBe(hasRoom)
    // The plain way hands them over twice a line and more: over 3,000,000 characters.
    expect(handed.characters).toBeLessThan(12 * 8_000 + 190 * 400)
  })
})

const MB5 = 5_000_000

describe('the cost of a text laid into a note as it looks', () => {
  beforeEach(() => {
    Object.assign(handed, { writes: 0, reads: 0, characters: 0 })
  })

  it.each(BLANK_SIGNS)('is a handful of steps for 400 lines of one sign that draws nothing, in a note with room for one line: U+%s', (point) => {
    const stepped = laid(FULL, AT_ITS_END, linesOf(point, 400))
    expect(handed.reads).toBeLessThanOrEqual(5)
    if (!stepped.ok) expect(stepped.why).toBe(BLOCKS_FULL)
    else expect(stepped.blocks.length).toBe(FULL.length)
  })

  it('is no step at all for a text longer than a note holds: it is refused before it is read', () => {
    expect(laid(FULL, AT_ITS_END, '\n'.repeat(MB5))).toEqual({ ok: false, why: NO_ROOM })
    expect(handed).toMatchObject({ writes: 0, reads: 0 })
  })

  it('is one step for a paste of line breaks alone, however long: what a note holds of it is read, and nothing that is seen is left out', () => {
    const { stepped, cut } = pasted(FULL, AT_ITS_END, '\n'.repeat(MB5))
    expect(cut).toBe(false)
    expect(stepped).toMatchObject({ ok: true, blocks: FULL, caret: { block: 198, opens: 'text' } })
    expect(handed.reads).toBe(1)
    expect(pasted(SMALL, AT_SMALL_END, ' again')).toMatchObject({ cut: false, stepped: { ok: true } })
  })

  itByTheClock('is under two seconds for any paste: 5 MB of line breaks, 5 MB of lines of each sign that draws nothing, 20 KB into a full note', () => {
    const pastes: Array<[name: string, text: string]> = [['line feeds', '\n'.repeat(MB5)], ['carriage returns', '\r'.repeat(MB5)], ...BLANK_SIGNS.map((point): [string, string] => [`U+${point.toString(16)}`, linesOf(point, MB5 / 2)])]
    for (const [name, text] of pastes) {
      for (const [note, at] of [[FULL, AT_ITS_END], [SMALL, AT_SMALL_END]] as const) expect(quickestOf(1, () => pasted(note, at, text)), `5 MB of ${name}`).toBeLessThan(2000)
    }
    expect(quickestOf(1, () => pasted(FULL, AT_ITS_END, linesOf(0x20, 10_000)))).toBeLessThan(2000)
    expect(quickestOf(1, () => pasted([], { block: -1, item: 0, offset: 0, opens: 'text' }, 'a\n'.repeat(MB5 / 2)))).toBeLessThan(2000)
  })

  const NOTES = [['three words', blocksOfNote(THREE_WORDS)], ['150 paragraphs', blocksOfNote(PARAGRAPHS_150)], ['twelve lists of a hundred items', blocksOfNote(LISTS_12)]] as const
  const [[, SHORT]] = NOTES
  /** So many lines of one letter, as lists of a hundred by turns, begun on a line of their own. */
  const shortLines = (lines: number): string => `\n${listsByTurns(lines)}`

  it('reads the whole note a few times for a text of many lines, and each line by itself: the characters read grow with the lines, not with their square', () => {
    const readFor = (lines: number): number => {
      Object.assign(handed, { writes: 0, reads: 0, characters: 0 })
      expect(laid(SHORT, endOf(SHORT), shortLines(lines))).toMatchObject({ ok: true })
      return handed.characters
    }
    const [few, many] = [readFor(300), readFor(1_200)]
    // Four times the lines: sixteen times the characters where every line reads the whole note.
    expect(many).toBeLessThan(few * 6)
    expect(many).toBeLessThan(60_000)
  })

  itByTheClock('is under two seconds for 2,400 short lines of words, laid as lists, whatever the note holds already, and for 1,600 that a note has room for', () => {
    for (const [name, note] of NOTES) {
      expect(quickestOf(1, () => expect(laid(note, endOf(note), shortLines(2_400))).toEqual({ ok: false, why: NO_ROOM })), `into a note of ${name}`).toBeLessThan(2000)
    }
    expect(quickestOf(1, () => expect(laid(SHORT, endOf(SHORT), shortLines(1_600))).toMatchObject({ ok: true }))).toBeLessThan(2000)
  })
})

describe('the cost of a pasted text that holds blocks of code', () => {
  const TICKS = sign(0x60).repeat(3)
  /** A block of 150 lines that is `size` letters long. */
  const blockOf = (size: number): string => Array.from({ length: 150 }, () => 'x'.repeat(Math.floor(size / 150) - 1)).join('\n')

  it('is that of one pasted line of words for one block of 150 lines, whatever its size: the note written three times and read twice', () => {
    for (const size of [2_500, 5_000, 9_900]) {
      Object.assign(handed, { writes: 0, reads: 0, characters: 0 })
      expect(pasted(SMALL, AT_SMALL_END, ' again').stepped.ok).toBe(true)
      const words = { writes: handed.writes, reads: handed.reads }
      Object.assign(handed, { writes: 0, reads: 0, characters: 0 })
      const { stepped } = pasted(SMALL, AT_SMALL_END, `\n${TICKS}\n${blockOf(size)}\n${TICKS}`)
      expect(stepped).toMatchObject({ ok: true, blocks: [{ block: 'text' }, { block: 'code', text: blockOf(size) }] })
      expect(handed).toMatchObject(words)
      expect(handed).toMatchObject({ writes: 3, reads: 2 })
    }
  })

  it('is no step at all for a text of more blocks than a note holds: it is refused before a step is taken', () => {
    Object.assign(handed, { writes: 0, reads: 0, characters: 0 })
    expect(pasted(SMALL, AT_SMALL_END, `\n${TICKS}\nx\n${TICKS}`.repeat(201)).stepped).toEqual({ ok: false, why: BLOCKS_FULL })
    expect(handed).toMatchObject({ writes: 0, reads: 0 })
  })

  it('is two writes and a read for each block at the most where the note is full at the last block of a text', () => {
    Object.assign(handed, { writes: 0, reads: 0, characters: 0 })
    expect(pasted(SMALL, AT_SMALL_END, `\n${TICKS}\nx\n${TICKS}`.repeat(200)).stepped).toEqual({ ok: false, why: BLOCKS_FULL })
    expect(handed.writes).toBeLessThanOrEqual(400)
    expect(handed.reads).toBeLessThanOrEqual(200)
  })
})
