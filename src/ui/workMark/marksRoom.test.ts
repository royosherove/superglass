import { describe, expect, it } from 'vitest'
import { LEGEND_LINE, LEGEND_WAITS_ROW } from '../factory/legendContent'
import { LIST_LINE, listFitsWithMarks, MARK_ROW_HEIGHT, MARK_ROWS_MOST, marksRows, marksShown } from './marksRoom'

describe('the rows the legend has for marks where it is short of room', () => {
  it('holds two rows under Simulate’s card in a window of 1280 by 720, and none under Bottleneck’s', () => {
    expect(marksRows(92)).toBe(2)
    expect(marksRows(67)).toBe(0)
    expect(marksRows(61)).toBe(0)
  })

  it('counts a row only where it is whole beside the title’s line and the block of what work waits for as one row', () => {
    const least = LEGEND_LINE + LEGEND_WAITS_ROW
    expect(marksRows(least + MARK_ROW_HEIGHT - 1)).toBe(0)
    expect(marksRows(least + MARK_ROW_HEIGHT)).toBe(1)
    expect(marksRows(least + 2 * MARK_ROW_HEIGHT - 1)).toBe(1)
  })

  it('never takes more than three rows, and none of a room that is not measured', () => {
    expect(marksRows(400)).toBe(MARK_ROWS_MOST)
    expect(marksRows(0)).toBe(0)
  })
})

describe('what the lens lists, above the marks’ rows', () => {
  it('is drawn where the room has a whole line for it beside them, and not as a strip where it has less', () => {
    // Under Simulate's card at 1280 by 720 (92 px) two rows of marks leave 1 px, and one row 17 px: no list.
    expect(listFitsWithMarks(92, 2)).toBe(false)
    expect(listFitsWithMarks(92, 1)).toBe(false)
    const least = LEGEND_LINE + LEGEND_WAITS_ROW + MARK_ROW_HEIGHT + LIST_LINE
    expect(listFitsWithMarks(least - 1, 1)).toBe(false)
    expect(listFitsWithMarks(least, 1)).toBe(true)
    expect(listFitsWithMarks(400, 3)).toBe(true)
  })
})

describe('the marks that are shown whole in those rows', () => {
  /** Lines 100 px wide with 8 px between them in a list of 220 px: two on a row. */
  const boxes = (count: number) => Array.from({ length: count }, (_, i) => ({ top: Math.floor(i / 2) * MARK_ROW_HEIGHT, right: (i % 2) * 108 + 100 }))

  it('shows all of them where they fit, with no count', () => {
    expect(marksShown(boxes(3), 2, 220, 70)).toBe(3)
    expect(marksShown(boxes(4), 2, 220, 70)).toBe(4)
  })

  it('leaves the end of the last row to the count of the rest', () => {
    // Eight marks in two rows: the fourth would lie under "and 5 more".
    expect(marksShown(boxes(8), 2, 220, 70)).toBe(3)
    // A count that is narrow enough to stand after the fourth takes nothing more.
    expect(marksShown(boxes(8), 2, 220, 10)).toBe(4)
  })

  it('shows none where even the first row is the count’s', () => {
    expect(marksShown([{ top: 0, right: 200 }, { top: MARK_ROW_HEIGHT, right: 200 }], 1, 220, 70)).toBe(0)
  })
})
