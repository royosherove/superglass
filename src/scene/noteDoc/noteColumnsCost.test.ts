import { beforeEach, describe, expect, it, vi } from 'vitest'
import { stepsOf } from '../../model/testing/readingSteps'
import type { ExplanationBlock, ShapeFont } from '../../model/types'
import { cutPage, DOTS } from './noteDocCut'
import { noteDocRows } from './noteDocRows'
import type { NoteDocRow } from './noteDocRows'

/*
 * What a block of code costs a note on the stage, counted and never timed: the steps that the rows take of its
 * text (`stepsOf`) and the letters that the layout walks while a page is cut. Twice the text takes twice as
 * much at the most.
 */

/** How many letters the layout was asked to walk. */
const layout = vi.hoisted(() => ({ letters: 0 }))

vi.mock('../nodes/textFit', async (original) => {
  const real = await original<typeof import('../nodes/textFit')>()
  const counted: typeof real.layoutText = (text, ...rest) => {
    layout.letters += text.length
    return real.layoutText(text, ...rest)
  }
  return { ...real, layoutText: counted }
})

/** The most characters that a note holds. */
const MOST = 10_000
const STYLE = { fontSize: 10, bold: false, italic: false }
const ROOM = { maxWidth: 100, maxHeight: 120 }
/** What the two ends of a text cost whatever its length: counted once in a text and twice in its two halves. */
const ENDS = 16

const block = (text: string): ExplanationBlock[] => [{ block: 'code', text }]

/** Blocks of so many characters that are all of one thing. */
const BLOCKS: [string, (count: number) => string][] = [
  ['tabs between two letters', (count) => `a${'\t'.repeat(count - 2)}b`],
  ['blanks between two letters', (count) => `a${' '.repeat(count - 2)}b`],
  ['lines of one letter', (count) => Array.from({ length: count / 2 }, () => 'a').join('\n')],
  ['letters on one line with no blank', (count) => 'a'.repeat(count)],
]

beforeEach(() => {
  layout.letters = 0
})

describe('the cost of a block of code on a note', () => {
  it.each(BLOCKS)('is in step with its text where its rows are made: 10,000 %s', (_name, of) => {
    const half = stepsOf(() => noteDocRows(block(of(MOST / 2))))
    const whole = stepsOf(() => noteDocRows(block(of(MOST))))
    expect(whole).toBeGreaterThan(0)
    expect(whole).toBeLessThanOrEqual(2 * half + ENDS)
  })

  it.each(BLOCKS)('makes a row of four times its text at the most: 10,000 %s', (_name, of) => {
    const [row] = noteDocRows(block(of(MOST)))
    expect(row.text.length).toBeLessThanOrEqual(4 * MOST)
  })

  it.each(BLOCKS)('is in step with its text where a page is cut: 10,000 %s', (_name, of) => {
    const lettersOf = (count: number): number => {
      layout.letters = 0
      const laid = cutPage(noteDocRows(block(of(count))), ROOM, STYLE, [])
      expect(laid).toHaveLength(1)
      return layout.letters
    }
    const half = lettersOf(MOST / 2)
    const whole = lettersOf(MOST)
    expect(whole).toBeGreaterThan(0)
    expect(whole).toBeLessThanOrEqual(2 * half)
  })

  it('makes no row of ten thousand tabs or blanks alone', () => {
    expect(noteDocRows(block('\t'.repeat(MOST)))).toEqual([])
    expect(noteDocRows(block(' '.repeat(MOST)))).toEqual([])
  })
})

/** The room of a stock note and the size of its words. */
const STOCK = { maxWidth: 134, maxHeight: 138 }
const STOCK_SIZE = 15
const NO_BREAK = String.fromCodePoint(0xa0)
/** How often a letter of a block is asked at the most, by the layout and by the walk before the dots. */
const A_LETTER = 5

/** The stock notes: a block of so many characters, each of one kind. */
const NOTES: [string, (count: number) => string][] = [
  ['tabs alone', (count) => '\t'.repeat(count)],
  ['blanks alone', (count) => ' '.repeat(count)],
  ['tabs between two letters', (count) => `a${'\t'.repeat(count - 2)}b`],
  ['no-break blanks between two letters', (count) => `a${NO_BREAK.repeat(count - 2)}b`],
  ['short lines, a fifth of its characters', (count) => Array.from({ length: count / 5 }, () => 'word').join('\n')],
  ['one line with no blank', (count) => 'a'.repeat(count)],
]
const FONTS: [string, ShapeFont | undefined][] = [
  ['the label font', undefined],
  ['the monospace font', 'mono'],
]

const { exec } = RegExp.prototype

/** The letters that the pattern of what does not stand before the dots is asked of while `cutting` runs: a letter a step where the end is walked. */
function walkedBeforeDots(cutting: () => void): number {
  let letters = 0
  RegExp.prototype.exec = function (this: RegExp, text: string): RegExpExecArray | null {
    if (this.source.includes('.,;:')) letters += text.length
    return exec.call(this, text)
  }
  try {
    cutting()
  } finally {
    RegExp.prototype.exec = exec
  }
  return letters
}

describe.each(FONTS)('the cost of cutting a stock note of %s', (_font, font) => {
  /** What a page of one block of `count` characters asks: the letters of the layout and the steps before the dots. */
  const costOf = (of: (count: number) => string, count: number): { layout: number; walked: number } => {
    const rows = noteDocRows(block(of(count)), font)
    layout.letters = 0
    const walked = walkedBeforeDots(() => cutPage(rows, STOCK, { ...STYLE, fontSize: STOCK_SIZE, font }, []))
    return { layout: layout.letters, walked }
  }

  it.each(NOTES)('asks each letter a few times at the most: 10,000 %s', (_name, of) => {
    const { layout: asked, walked } = costOf(of, MOST)
    expect(asked).toBeLessThanOrEqual(A_LETTER * MOST)
    expect(walked).toBeLessThanOrEqual(A_LETTER * MOST)
  })

  it.each(NOTES)('costs twice at the most for twice the text: 10,000 %s', (_name, of) => {
    const half = costOf(of, MOST / 2)
    const whole = costOf(of, MOST)
    expect(whole.layout).toBeLessThanOrEqual(2 * half.layout + ENDS)
    expect(whole.walked).toBeLessThanOrEqual(2 * half.walked + ENDS)
  })

  it.each([NOTES[2], NOTES[3]])('lays the first letter and the dots, and no blank before the dots: 10,000 %s', (_name, of) => {
    const laid = cutPage(noteDocRows(block(of(MOST)), font), STOCK, { ...STYLE, fontSize: STOCK_SIZE, font }, [])
    expect(laid.map(({ row }) => row.text)).toEqual([`a${DOTS}`])
  })
})

describe('the cost of a stock note whose four pictures are made smaller', () => {
  const picture = (width: number, height: number): NoteDocRow => ({ text: '(picture)', scale: 1, bold: false, picture: { src: '', measure: { width, height } } })
  /** More than a stock note holds at their own sizes with a line under them: the largest is made smaller. */
  const PICTURES = [picture(120, 90), picture(120, 8), picture(120, 8), picture(120, 8)]

  /** The letters that the layout walks where a text of `count` characters stands before the picture at `place`, or after them all. */
  const costOf = (of: (count: number) => string, count: number, place: number): number => {
    const words = noteDocRows(block(of(count)))
    layout.letters = 0
    cutPage([...PICTURES.slice(0, place), ...words, ...PICTURES.slice(place)], STOCK, { ...STYLE, fontSize: STOCK_SIZE }, [])
    return layout.letters
  }

  it('makes them smaller where the words leave them the room', () => {
    const laid = cutPage([...PICTURES, ...noteDocRows(block('word '.repeat(MOST / 5)))], STOCK, { ...STYLE, fontSize: STOCK_SIZE }, [])
    expect(laid.filter(({ row }) => row.picture).map(({ by }) => by !== undefined)).toEqual([true, true, true, true])
  })

  it.each(NOTES.flatMap(([name, of]) => [0, 1, 3, 4].map((place) => [name, place, of] as const)))('asks each letter a few times at the most, and costs twice at the most for twice the text: 10,000 %s with %i pictures above it', (_name, place, of) => {
    const whole = costOf(of, MOST, place)
    expect(whole).toBeLessThanOrEqual(A_LETTER * MOST)
    expect(whole).toBeLessThanOrEqual(2 * costOf(of, MOST / 2, place) + ENDS)
  })
})
