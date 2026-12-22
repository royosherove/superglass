import { describe, expect, it } from 'vitest'
import { blocksOfMarks } from '../../model/explanationMarks'
import { AS_NOTE } from '../../model/explanationRead'
import { HEADING_SCALES } from '../../model/noteDoc'
import { firstLineOf, noteDocRows } from './noteDocRows'

/** The row of a block of code on a note. Every line of code here is a made-up tally of crates. */

const TICKS = '```'
const rowsOf = (text: string) => noteDocRows(blocksOfMarks(text, [], AS_NOTE).blocks)

describe('the row of a block of code on a note', () => {
  it('is one row of plain words: its lines as they are, a tab one blank, no fence and no runs', () => {
    expect(rowsOf(`${TICKS}tally\nplums  **4**\n\tfigs\t3\n   - dates\n${TICKS}`)).toEqual([{ text: 'plums  **4**\n figs 3\n   - dates', scale: 1, bold: false }])
  })

  it('stands between the rows of the blocks around it, at the size of the note', () => {
    expect(rowsOf(`# Stock\n\n${TICKS}\nplums 4\n${TICKS}\n\n- **ripe** ones`)).toEqual([
      { text: 'Stock', scale: HEADING_SCALES[0], bold: true },
      { text: 'plums 4', scale: 1, bold: false },
      { text: '• ripe ones', scale: 1, bold: false, runs: [{ text: '• ' }, { text: 'ripe', strong: true }, { text: ' ones' }] },
    ])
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
