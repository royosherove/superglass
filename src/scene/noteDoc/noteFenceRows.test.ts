import { describe, expect, it } from 'vitest'
import { blocksOfMarks } from '../../model/explanationMarks'
import { AS_NOTE } from '../../model/explanationRead'
import { HEADING_SCALES } from '../../model/noteDoc'
import type { ShapeFont } from '../../model/types'
import { rowInPieces } from './noteDocPieces'
import { CODE_SCALE, firstLineOf, noteDocRows } from './noteDocRows'

/** The row of a block of code on a note. Every line of code here is a made-up tally of crates. */

const TICKS = '```'
/** A blank as the monospace font keeps it: it neither breaks a line nor falls together with the blank beside it. */
const kept = (count: number): string => String.fromCodePoint(0xa0).repeat(count)
const rowsOf = (text: string, font?: ShapeFont) => noteDocRows(blocksOfMarks(text, [], AS_NOTE).blocks, font)
const fenced = (code: string): string => `${TICKS}\n${code}\n${TICKS}`

describe('the row of a block of code on a note', () => {
  it('is one row in the monospace font at the size of code: the blanks before a line and every run of blanks stand, a tab goes to the next stop of four columns, no fence, no runs, not bold', () => {
    const code = ['plums  **4**', '\tfigs', 'a\tb', 'ab\tc', 'abc\td', 'abcd\te', '   - dates'].join('\n')
    const columns = [`plums${kept(2)}**4**`, `${kept(4)}figs`, `a${kept(3)}b`, `ab${kept(2)}c`, 'abc d', `abcd${kept(4)}e`, `${kept(3)}- dates`].join('\n')
    expect(rowsOf(`${TICKS}tally\n${code}\n${TICKS}`)).toEqual([{ text: columns, scale: CODE_SCALE, bold: false, mono: true, tagLine: 'plums  **4**' }])
  })

  it('stands between the rows of the blocks around it, in its own font and size', () => {
    expect(rowsOf(`# Stock\n\n${fenced('plums 4')}\n\n- **ripe** ones`)).toEqual([
      { text: 'Stock', scale: HEADING_SCALES[0], bold: true },
      { text: 'plums 4', scale: CODE_SCALE, bold: false, mono: true },
      { text: '• ripe ones', scale: 1, bold: false, runs: [{ text: '• ' }, { text: 'ripe', strong: true }, { text: ' ones' }] },
    ])
  })

  it('keeps the blanks before its first line, and makes no line of the empty lines at its head and its foot', () => {
    expect(rowsOf(fenced('\n   \n    crates 12\n\n  lids   3  \n \n'))[0].text).toBe(`${kept(4)}crates 12\n\n${kept(2)}lids${kept(3)}3`)
  })

  it('is no row where the block holds tabs and blanks alone', () => {
    expect(rowsOf(fenced('\t\t\n   \n\t '))).toEqual([])
  })

  it('is at the most four times as long as its block: a tab is four blanks at the most', () => {
    const code = `${'\t'.repeat(50)}x`
    const [row] = rowsOf(fenced(code))
    expect(row.text).toBe(`${kept(200)}x`)
    expect(row.text.length).toBeLessThanOrEqual(4 * code.length)
  })

  it('is set at the size of the note in a note of the monospace font', () => {
    expect(rowsOf(fenced('a\tb\n  c'), 'mono')).toEqual([{ text: `a${kept(3)}b\n${kept(2)}c`, scale: 1, bold: false, mono: true }])
  })

  it('holds a letter that the monospace font lacks as it was typed', () => {
    const letter = String.fromCodePoint(0x05d0)
    expect(rowsOf(fenced(`crates  ${letter}`))).toEqual([{ text: `crates${kept(2)}${letter}`, scale: CODE_SCALE, bold: false, mono: true, tagLine: `crates  ${letter}` }])
  })

  it('is never laid as pieces: a page takes the row as it is', () => {
    const [row] = rowsOf(fenced('crates   12\n  lids 3'))
    expect(rowInPieces(row, { fontSize: 10, bold: false, italic: false }, 100)).toBe(row)
  })

  it('gives the tag its first line as before: in a note of the label font without the blanks before it and with plain blanks inside it, in a note of the monospace font as that font keeps them', () => {
    const typed = fenced('   crates   12\nlids 3')
    expect(firstLineOf(rowsOf(typed))).toBe('crates   12')
    expect(firstLineOf(rowsOf(typed, 'mono'))).toBe(`${kept(3)}crates${kept(3)}12`)
  })

  it('gives a note that begins with a block its first line of code as the words of its tag', () => {
    expect(firstLineOf(rowsOf(`${TICKS}\nplums 4\nfigs 3\n${TICKS}`))).toBe('plums 4')
  })

  it('leaves the rows of a document with no fence as they were', () => {
    expect(rowsOf('# Plan\n\nShip the **first** cut.\n\n1. one\n2. two\n\n`` and ~~ are words')).toEqual([
      { text: 'Plan', scale: HEADING_SCALES[0], bold: true },
      { text: 'Ship the first cut.', scale: 1, bold: false, runs: [{ text: 'Ship the ' }, { text: 'first', strong: true }, { text: ' cut.' }] },
      { text: '1. one\n2. two', scale: 1, bold: false },
      { text: '`` and ~~ are words', scale: 1, bold: false },
    ])
  })
})
