import { describe, expect, it } from 'vitest'
import { HEADING_HEIGHT, layoutRows, LIST_PADDING, ROW_HEIGHT, rowAt, scrollToReveal, visibleRange } from './layout'
import type { PaletteRow } from './model'

function rows(spec: string): PaletteRow[] {
  // 'h' = heading, 'c' = command
  return [...spec].map((ch, i) =>
    ch === 'h'
      ? { type: 'heading', key: `h${i}`, title: 'Group' }
      : {
          type: 'command',
          key: `c${i}`,
          command: { id: `c${i}`, title: 'Command', group: 'Edit', run: () => {} },
          enabled: true,
          checked: false,
          positions: [],
          showGroup: false,
          groupName: 'Edit',
        },
  )
}

describe('layoutRows', () => {
  it('stacks headings and commands at their own heights', () => {
    const layout = layoutRows(rows('hcch'))
    const first = LIST_PADDING
    expect(layout.tops).toEqual([first, first + HEADING_HEIGHT, first + HEADING_HEIGHT + ROW_HEIGHT, first + HEADING_HEIGHT + 2 * ROW_HEIGHT])
    expect(layout.total).toBe(2 * HEADING_HEIGHT + 2 * ROW_HEIGHT + 2 * LIST_PADDING)
    expect(layoutRows([]).total).toBe(0)
  })

  it('leaves room under the last row for a line at the end of the list, and moves no row for it', () => {
    const [layout, withLine] = [layoutRows(rows('cc')), layoutRows(rows('cc'), true)]
    expect(withLine).toEqual({ ...layout, total: layout.total + HEADING_HEIGHT })
    expect(layoutRows([], true).total).toBe(0)
  })
})

describe('visibleRange', () => {
  const list = rows('c'.repeat(400))
  const layout = layoutRows(list)

  it('draws only the rows near the visible part', () => {
    const top = visibleRange(layout, 0, 400)
    expect(top.start).toBe(0)
    expect(top.end).toBeLessThan(30)
    const middle = visibleRange(layout, 6400, 400)
    expect(middle.start).toBeGreaterThan(180)
    expect(middle.end - middle.start).toBeLessThan(40)
    // The visible rows are all among them.
    expect(layout.tops[middle.start]).toBeLessThanOrEqual(6400)
    expect(layout.tops[middle.end - 1] + ROW_HEIGHT).toBeGreaterThanOrEqual(6800)
  })

  it('reaches the end of the list', () => {
    expect(visibleRange(layout, layout.total - 400, 400).end).toBe(400)
  })

  it('draws nothing for an empty list', () => {
    expect(visibleRange(layoutRows([]), 0, 400)).toEqual({ start: 0, end: 0 })
  })
})

describe('scrollToReveal', () => {
  const list = rows('hcccccccccccccccccccchcccc')
  const layout = layoutRows(list)

  it('comes to rest under the line at the end of the list when the last row is in hand', () => {
    const withLine = layoutRows(list, true)
    expect(scrollToReveal(withLine, list, list.length - 1, 0, 400)).toBe(withLine.total - 400)
    expect(scrollToReveal(layout, list, list.length - 1, 0, 400)).toBe(layout.total - 400)
  })

  it('stays put when the row is already in view', () => {
    expect(scrollToReveal(layout, list, 2, 0, 400)).toBe(0)
  })

  it('scrolls down just far enough to show a row below', () => {
    const next = scrollToReveal(layout, list, 14, 0, 400)
    expect(next).toBe(layout.tops[14] + ROW_HEIGHT + LIST_PADDING - 400)
  })

  it('scrolls up to a row above, bringing its heading along', () => {
    expect(scrollToReveal(layout, list, 3, 500, 400)).toBe(layout.tops[3] - LIST_PADDING)
    expect(scrollToReveal(layout, list, 1, 500, 400)).toBe(0)
    expect(scrollToReveal(layout, list, 22, 0, 400)).toBe(layout.tops[22] + ROW_HEIGHT + LIST_PADDING - 400)
  })

  it('comes to rest at the very end of the list for the last row', () => {
    const last = list.length - 1
    expect(scrollToReveal(layout, list, last, 0, 400)).toBe(layout.total - 400)
  })

  it('ignores a row that is not there', () => {
    expect(scrollToReveal(layout, list, -1, 120, 400)).toBe(120)
  })
})

describe('rowAt', () => {
  const layout = layoutRows(rows('hcc'))

  it('finds the row at a height', () => {
    expect(rowAt(layout, LIST_PADDING)).toBe(0)
    expect(rowAt(layout, LIST_PADDING + HEADING_HEIGHT)).toBe(1)
    expect(rowAt(layout, LIST_PADDING + HEADING_HEIGHT + ROW_HEIGHT - 1)).toBe(1)
    expect(rowAt(layout, LIST_PADDING + HEADING_HEIGHT + ROW_HEIGHT)).toBe(2)
  })

  it('finds nothing in the padding or past the end', () => {
    expect(rowAt(layout, 0)).toBe(-1)
    expect(rowAt(layout, layout.total - 1)).toBe(-1)
    expect(rowAt(layout, 99999)).toBe(-1)
    expect(rowAt(layoutRows([]), 10)).toBe(-1)
  })
})
