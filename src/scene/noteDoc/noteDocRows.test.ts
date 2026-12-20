import { describe, expect, it } from 'vitest'
import { blocksOfMarks } from '../../model/explanationMarks'
import { AS_NOTE } from '../../model/explanationRead'
import { HEADING_SCALES } from '../../model/noteDoc'
import { firstLineOf, noteDocRows, PAGE_FLOOR, pageIsThin } from './noteDocRows'

const rowsOf = (text: string) => noteDocRows(blocksOfMarks(text, [], AS_NOTE).blocks)

describe('the rows of a note that is a document', () => {
  it('are a row a block: a heading larger and bold, a paragraph and a list at the size of the note, none with its marks', () => {
    expect(rowsOf('# Plan\n\nShip the **first** cut *today*.\n\n- one\n- two')).toEqual([
      { text: 'Plan', scale: HEADING_SCALES[0], bold: true },
      {
        text: 'Ship the first cut today.',
        scale: 1,
        bold: false,
        runs: [{ text: 'Ship the ' }, { text: 'first', strong: true }, { text: ' cut ' }, { text: 'today', em: true }, { text: '.' }],
      },
      { text: '• one\n• two', scale: 1, bold: false },
    ])
  })

  it('carry the runs of a row only where one of them is strong, slanted or code, and never where the words are drawn otherwise than read', () => {
    expect(rowsOf('See [the plan](https://example.com/plan) today.')[0].runs).toBeUndefined()
    expect(rowsOf('1. run `npm test`\n2. ship')[0].runs?.map((run) => run.text)).toEqual(['1. ', 'run ', 'npm test', '\n2. ', 'ship'])
    const hidden = String.fromCodePoint(0x200b)
    expect(rowsOf(`${hidden}A **strong** word`)[0]).toEqual({ text: 'A strong word', scale: 1, bold: false })
  })

  it('set a heading in one of three sizes by its hashes, each bold, and a deeper one as the third', () => {
    const typed = [1, 2, 3, 4, 6].map((count) => `${'#'.repeat(count)} Part`).join('\n\n')
    expect(rowsOf(typed)).toEqual([1.6, 1.3, 1.15, 1.15, 1.15].map((scale) => ({ text: 'Part', scale, bold: true })))
  })

  it('number the items of a numbered list from one', () => {
    expect(rowsOf('1. measure\n2. cut\n3. sand')).toEqual([{ text: '1. measure\n2. cut\n3. sand', scale: 1, bold: false }])
  })

  it('say after the words of a link where it leads, and show the address itself where the words read as one', () => {
    expect(rowsOf('Read [the guide](https://docs.example.org/start) first.')[0].text).toBe('Read the guide (docs.example.org) first.')
    expect(rowsOf('[www.bank.example](https://other.example/pay)')[0].text).toBe('other.example/pay')
  })

  it('show a picture by its address as words, never as a picture', () => {
    const rows = rowsOf('![a chart](https://pictures.example/chart.png)')
    expect(rows).toHaveLength(1)
    expect(rows[0].text).toContain('a chart')
    expect(rows[0]).toMatchObject({ scale: 1, bold: false })
  })

  it('leave out a block that has no words to draw', () => {
    // A mark that no font draws, alone on its line.
    expect(rowsOf(`${String.fromCodePoint(0x200b)}\n\nwords`).map((row) => row.text)).toEqual(['words'])
    expect(rowsOf('   ')).toEqual([])
  })

  it('keep the columns of a line in the monospace font', () => {
    expect(noteDocRows([{ block: 'text', runs: [{ text: 'a   b' }] }], 'mono')[0].text).toHaveLength(5)
    expect(noteDocRows([{ block: 'text', runs: [{ text: 'a   b' }] }])[0].text).toBe('a   b')
  })

  it('give the tag the first line of the first row', () => {
    expect(firstLineOf(rowsOf('# Plan\n\nwords'))).toBe('Plan')
    expect(firstLineOf(rowsOf('- one\n- two'))).toBe('• one')
    expect(firstLineOf([])).toBe('')
  })
})

describe('a page seen from far', () => {
  it('is thin where its lines are under the floor, and whole from the floor on', () => {
    expect(pageIsThin(PAGE_FLOOR - 1, false)).toBe(true)
    expect(pageIsThin(PAGE_FLOOR, false)).toBe(false)
    expect(pageIsThin(PAGE_FLOOR * 3, true)).toBe(false)
  })

  it('does not flicker at the floor: a thin page stays thin a little over it, a whole one whole a little under it', () => {
    expect(pageIsThin(PAGE_FLOOR + 0.1, true)).toBe(true)
    expect(pageIsThin(PAGE_FLOOR - 0.1, false)).toBe(false)
  })
})
