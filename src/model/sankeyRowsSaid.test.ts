import { describe, expect, it } from 'vitest'
import { LINES_NAMED_AT_MOST, madeFromRows, rowsEnd, WHY_LEFT_OUT } from './sankeyRowsSaid'
import type { LeftOutWhy, RowLeftOut } from './sankeyTable'

const FOUR: RowLeftOut[] = [
  { line: 2, fault: 'large' },
  { line: 3, fault: 'itself' },
  { line: 5, fault: 'total' },
  { line: 8, fault: 'total' },
]

describe('what is said of the rows of a table that became a Sankey', () => {
  it('says how many rows the Sankey was made from, one row as one', () => {
    expect(madeFromRows(1)).toBe('Made a Sankey from 1 row.')
    expect(madeFromRows(2_000)).toBe('Made a Sankey from 2,000 rows.')
  })

  it('names one line that was left out, with why', () => {
    expect(madeFromRows(12, [{ line: 4, fault: 'cells' }])).toBe('Made a Sankey from 12 rows. Line 4 was left out: too few cells.')
  })

  it('names up to three lines by their numbers, and each reason once', () => {
    const three: RowLeftOut[] = [
      { line: 2, fault: 'name' },
      { line: 3, fault: 'number' },
      { line: 9, fault: 'number' },
    ]
    expect(three).toHaveLength(LINES_NAMED_AT_MOST)
    expect(rowsEnd(three)).toBe('. Lines 2, 3 and 9 were left out: no name, no amount.')
  })

  it('past three lines says how many, why, and the first', () => {
    expect(rowsEnd(FOUR)).toBe('. 4 lines were left out (an amount that is too large, from a bar to itself, a total), the first is line 2.')
  })

  it('says nothing of lines where none was left out', () => {
    expect(rowsEnd([])).toBe('.')
  })

  it('says that the text outside the table was left out, before the lines that were', () => {
    expect(madeFromRows(3, [], true)).toBe('Made a Sankey from 3 rows; the text outside the table was left out.')
    expect(madeFromRows(3, [{ line: 5, fault: 'total' }], true)).toBe('Made a Sankey from 3 rows; the text outside the table was left out. Line 5 was left out: a total.')
    expect(rowsEnd([], true)).toBe('; the text outside the table was left out.')
  })

  it('has words for every reason that the reader of a table gives, and none of them ends a sentence by itself', () => {
    const said: Readonly<Record<LeftOutWhy, string>> = WHY_LEFT_OUT
    for (const why of Object.values(said)) expect(why).toMatch(/^[a-z][a-z0-9 ]+$/)
  })
})
