import { describe, expect, it } from 'vitest'
import { rowsThatFit } from './wholeRows'

/** The lower edges of rows of 20 px that stand 4 px apart. */
const rows = (count: number): number[] => Array.from({ length: count }, (_, at) => at * 24 + 20)

describe('how many rows of a card are drawn where it has not room for all', () => {
  it('draws every row where the last one ends within the room, to the pixel', () => {
    expect([rowsThatFit(rows(5), 116, 24), rowsThatFit(rows(5), 200, 24), rowsThatFit([], 10, 24)]).toEqual([5, 5, 0])
  })

  it('draws only whole rows where they do not all fit, and leaves room under them for the row that says more is there', () => {
    // 115 px: the fifth row ends at 116. Four rows end at 92, and the sign needs 24 more: three rows and the sign.
    expect(rowsThatFit(rows(5), 115, 24)).toBe(3)
    expect(rowsThatFit(rows(5), 92 + 24, 24)).toBe(5)
    expect(rowsThatFit(rows(9), 92 + 24, 24)).toBe(4)
  })

  it('draws the first row whatever the room', () => {
    expect(rowsThatFit(rows(5), 10, 24)).toBe(1)
  })
})
