import { describe, expect, it } from 'vitest'
import { cutButFor, namedAtOnce } from './named'

/** Twenty rows by their place in the ranking; the named ones are said by their places. */
const ROWS = Array.from({ length: 20 }, (_, at) => at)
const shown = (named: readonly number[], atOnce = 5): number[] => namedAtOnce(ROWS, (row) => named.includes(row), atOnce)

describe('a row past the bound of a search', () => {
  it('is cut unless it is one that stays, and a row that stays keeps its place behind the others', () => {
    expect(cutButFor(ROWS, 3, () => false)).toEqual([0, 1, 2])
    expect(cutButFor(ROWS, 3, (row) => row === 1 || row === 7 || row === 12)).toEqual([0, 1, 2, 7, 12])
  })
})

describe('the named rows among the rows shown at once', () => {
  it('no row moves where every named one stands among them already', () => {
    expect(shown([])).toEqual(ROWS)
    expect(shown([0, 4])).toEqual(ROWS)
  })

  it('a named row that stands later takes the last place, and the row that makes room stands directly behind', () => {
    expect(shown([9]).slice(0, 7)).toEqual([0, 1, 2, 3, 9, 4, 5])
  })

  it('the named keep their order, and a named row that stood among the first makes no room', () => {
    expect(shown([3, 4, 9, 15]).slice(0, 8)).toEqual([0, 3, 4, 9, 15, 1, 2, 5])
  })

  it('the first row stays where more are named than the rows hold: the others follow in their order', () => {
    expect(shown([6, 7, 8, 9, 10, 11]).slice(0, 9)).toEqual([0, 6, 7, 8, 9, 10, 11, 1, 2])
  })

  it('every row is there once, whatever is named', () => {
    expect(shown([2, 9, 19]).toSorted((a, b) => a - b)).toEqual(ROWS)
  })
})
