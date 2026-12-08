import { describe, expect, it } from 'vitest'
import {
  BARS_MIN,
  dockColumns,
  ENDED_ALL,
  ENDED_ALL_LEAST,
  ENDED_ONE,
  ENDED_ONE_LEAST,
  inWindow,
  maxScroll,
  NARROW_DOCK,
  pageRows,
  rowsInView,
  rowWindow,
  scrollToShow,
  stepAmong,
} from './window'

const list = (total: number, scrollTop: number, viewHeight = 144, rowHeight = 24) => ({ total, rowHeight, scrollTop, viewHeight })

describe('rowWindow', () => {
  it('has the rows that are in view, and no others', () => {
    expect(rowWindow(list(100, 0))).toEqual({ first: 0, count: 6 })
    expect(rowWindow(list(100, 240))).toEqual({ first: 10, count: 6 })
  })

  it('has a row of which only a part is in view', () => {
    // 12 px into row 10: rows 10 to 16 are seen, the first and the last in part.
    expect(rowWindow(list(100, 252))).toEqual({ first: 10, count: 7 })
    // One pixel of the next row.
    expect(rowWindow(list(100, 0, 145))).toEqual({ first: 0, count: 7 })
  })

  it('adds the rows asked for on each side, and stops at the ends of the list', () => {
    expect(rowWindow(list(100, 240), 4)).toEqual({ first: 6, count: 14 })
    expect(rowWindow(list(100, 0), 4)).toEqual({ first: 0, count: 10 })
    expect(rowWindow(list(100, 100 * 24 - 144), 4)).toEqual({ first: 90, count: 10 })
  })

  it('has every row of a list shorter than the view', () => {
    expect(rowWindow(list(3, 0))).toEqual({ first: 0, count: 3 })
    expect(rowWindow(list(3, 0), 6)).toEqual({ first: 0, count: 3 })
    expect(rowWindow(list(1, 0))).toEqual({ first: 0, count: 1 })
  })

  it('has nothing for an empty list', () => {
    expect(rowWindow(list(0, 0))).toEqual({ first: 0, count: 0 })
    expect(rowWindow(list(0, 500), 6)).toEqual({ first: 0, count: 0 })
    expect(rowWindow(list(-3, 0))).toEqual({ first: 0, count: 0 })
  })

  it('shows the rows at an end when the scroll is past it', () => {
    expect(rowWindow(list(100, -80))).toEqual({ first: 0, count: 6 })
    expect(rowWindow(list(100, 99999))).toEqual({ first: 94, count: 6 })
  })

  it('has the first row, and what is asked for beside it, before the view is measured', () => {
    expect(rowWindow(list(100, 0, 0))).toEqual({ first: 0, count: 1 })
    expect(rowWindow(list(100, 0, 0), 6)).toEqual({ first: 0, count: 7 })
  })

  it('takes numbers that are not numbers as nothing', () => {
    expect(rowWindow(list(100, Number.NaN))).toEqual({ first: 0, count: 6 })
    expect(rowWindow(list(100, 0, Number.NaN))).toEqual({ first: 0, count: 1 })
    expect(rowWindow({ total: 100, rowHeight: 0, scrollTop: 0, viewHeight: 144 })).toEqual({ first: 0, count: 0 })
  })

  it('never has more rows than the view and the two sides hold, however long the list', () => {
    for (const scrollTop of [0, 17, 4800, 60000, 5000 * 24 - 144]) {
      const page = rowWindow(list(5000, scrollTop), 6)
      expect(page.count).toBeLessThanOrEqual(7 + 12)
      expect(page.first + page.count).toBeLessThanOrEqual(5000)
      // Every row of which any part is in view is in the page.
      const firstSeen = Math.floor(scrollTop / 24)
      const lastSeen = Math.min(4999, Math.ceil((scrollTop + 144) / 24) - 1)
      expect(inWindow(firstSeen, page)).toBe(true)
      expect(inWindow(lastSeen, page)).toBe(true)
    }
  })
})

describe('inWindow', () => {
  it('is true from the first row of the page to its last', () => {
    const page = { first: 10, count: 6 }
    expect(inWindow(9, page)).toBe(false)
    expect(inWindow(10, page)).toBe(true)
    expect(inWindow(15, page)).toBe(true)
    expect(inWindow(16, page)).toBe(false)
  })
})

describe('maxScroll', () => {
  it('is what the list is taller than the view by', () => {
    expect(maxScroll(list(100, 0))).toBe(100 * 24 - 144)
    expect(maxScroll(list(3, 0))).toBe(0)
    expect(maxScroll(list(0, 0))).toBe(0)
  })
})

describe('scrollToShow', () => {
  it('stays where it is when the row is whole in view', () => {
    expect(scrollToShow(0, list(100, 0))).toBe(0)
    expect(scrollToShow(5, list(100, 0))).toBe(0)
    expect(scrollToShow(12, list(100, 240))).toBe(240)
  })

  it('puts a row that is below at the bottom edge', () => {
    expect(scrollToShow(6, list(100, 0))).toBe(24)
    expect(scrollToShow(50, list(100, 0))).toBe(51 * 24 - 144)
  })

  it('puts a row that is above at the top edge', () => {
    expect(scrollToShow(9, list(100, 240))).toBe(216)
    expect(scrollToShow(0, list(100, 240))).toBe(0)
  })

  it('brings a row that is cut by an edge whole into view', () => {
    // Row 10 is half above the top edge.
    expect(scrollToShow(10, list(100, 252))).toBe(240)
    // Row 16 is half below the bottom edge.
    expect(scrollToShow(16, list(100, 252))).toBe(17 * 24 - 144)
  })

  it('never scrolls past the ends, and leaves a list alone for a row it does not have', () => {
    expect(scrollToShow(99, list(100, 0))).toBe(100 * 24 - 144)
    expect(scrollToShow(100, list(100, 48))).toBe(48)
    expect(scrollToShow(-1, list(100, 48))).toBe(48)
    expect(scrollToShow(2, list(3, 0))).toBe(0)
    expect(scrollToShow(0, list(0, 0))).toBe(0)
  })

  it('shows the top of a row in a view lower than one row', () => {
    expect(scrollToShow(4, list(100, 0, 10))).toBe(4 * 24 + 24 - 10)
    expect(scrollToShow(4, list(100, 480, 10))).toBe(96)
  })
})

describe('pageRows', () => {
  const page = { first: 4, count: 5 }

  it('is the rows of the window, in order', () => {
    expect(pageRows(page)).toEqual([4, 5, 6, 7, 8])
    expect(pageRows(page, -1)).toEqual([4, 5, 6, 7, 8])
    expect(pageRows(page, 6)).toEqual([4, 5, 6, 7, 8])
    expect(pageRows({ first: 0, count: 0 })).toEqual([])
  })

  it('keeps one more row in the page, before the window when it is above it and after it when it is below', () => {
    expect(pageRows(page, 0)).toEqual([0, 4, 5, 6, 7, 8])
    expect(pageRows(page, 3)).toEqual([3, 4, 5, 6, 7, 8])
    expect(pageRows(page, 9)).toEqual([4, 5, 6, 7, 8, 9])
    expect(pageRows(page, 4000)).toEqual([4, 5, 6, 7, 8, 4000])
    expect(pageRows({ first: 0, count: 0 }, 2)).toEqual([2])
  })

  it('never has a row change places with another as the list scrolls past the kept one', () => {
    // The kept row is the first of the page from the moment the window leaves it, and stays the first.
    for (const keep of [0, 7, 30]) {
      for (let first = 0; first < 40; first++) {
        const rows = pageRows({ first, count: 18 }, keep)
        expect(rows).toEqual([...rows].sort((a, b) => a - b))
        expect(new Set(rows).size).toBe(rows.length)
        expect(rows).toContain(keep)
      }
    }
  })
})

describe('rowsInView', () => {
  it('counts whole rows, and never less than one', () => {
    expect(rowsInView(144, 24)).toBe(6)
    expect(rowsInView(167, 24)).toBe(6)
    expect(rowsInView(10, 24)).toBe(1)
    expect(rowsInView(0, 24)).toBe(1)
    expect(rowsInView(144, 0)).toBe(1)
  })
})

describe('dockColumns', () => {
  it('is the design at 1600 x 1000: every column, the wide name', () => {
    // 1600 less the rail (52) and the side panel (296). In a trace Ended has room for the longest outcome's words.
    expect(dockColumns(1252, 'one')).toEqual({ name: 280, ended: 144, took: 64, cost: 64, tokens: 64, bars: 636, left: 616, width: 1252, least: 796 })
  })

  it('gives the list a wider Ended, because it also says where', () => {
    const columns = dockColumns(1252, 'all')
    expect(columns.ended).toBe(170)
    expect(columns.left).toBe(642)
    expect(columns.bars).toBe(610)
  })

  it('lets Tokens go under 1100 px, and then narrows the name under 1000 px', () => {
    expect(dockColumns(1100, 'one').tokens).toBe(64)
    expect(dockColumns(1099, 'one').tokens).toBe(0)
    expect(dockColumns(1099, 'one').name).toBe(280)
    expect(dockColumns(1000, 'one').name).toBe(280)
    expect(dockColumns(999, 'one').name).toBe(232)
  })

  it('is the design at 1280 x 720: no tokens, the narrow name', () => {
    expect(dockColumns(932, 'all')).toEqual({ name: 232, ended: 170, took: 64, cost: 64, tokens: 0, bars: 402, left: 530, width: 932, least: 720 })
    expect(dockColumns(932, 'one')).toEqual({ name: 232, ended: 144, took: 64, cost: 64, tokens: 0, bars: 428, left: 504, width: 932, least: 684 })
  })

  it('gives Ended in a trace room for "sent back with changes" where the bars can spare it, and never under 84 px', () => {
    // The words are 117 px wide at the dock's type and the cell has 8 px of padding on each side.
    expect(ENDED_ONE).toBeGreaterThanOrEqual(117 + 16)
    for (const width of [932, 1000, 1100, 1252, 2400]) expect(dockColumns(width, 'one').ended).toBe(ENDED_ONE)
    // Narrower, the bars keep their least and Ended has what is over, down to its own least.
    expect(dockColumns(744, 'one')).toMatchObject({ ended: ENDED_ONE, bars: BARS_MIN, width: 744 })
    expect(dockColumns(720, 'one')).toMatchObject({ ended: 120, bars: BARS_MIN, width: 720 })
    expect(dockColumns(684, 'one')).toMatchObject({ ended: ENDED_ONE_LEAST, bars: BARS_MIN, width: 684 })
    expect(dockColumns(600, 'one')).toMatchObject({ ended: ENDED_ONE_LEAST, bars: BARS_MIN, width: 684 })
  })

  it('fits a window of 1,100 px, which leaves the dock 752: in the list Ended gives the bars what they are short of', () => {
    // 1100 less the rail (52) and the side panel (296): the dock was 770 px there and scrolled sideways.
    expect(dockColumns(752, 'all')).toEqual({ name: 232, ended: 152, took: 64, cost: 64, tokens: 0, bars: BARS_MIN, left: 512, width: 752, least: 720 })
    expect(dockColumns(752, 'one')).toMatchObject({ ended: ENDED_ONE, bars: 248, width: 752 })
    // Down to its least and no further: from there the dock keeps its least and scrolls sideways.
    expect(dockColumns(720, 'all')).toMatchObject({ ended: ENDED_ALL_LEAST, bars: BARS_MIN, width: 720 })
    expect(dockColumns(700, 'all')).toMatchObject({ ended: ENDED_ALL_LEAST, bars: BARS_MIN, width: 720 })
    // With room for both, the list's Ended is whole.
    for (const width of [770, 932, 1252]) expect(dockColumns(width, 'all').ended).toBe(ENDED_ALL)
  })

  it('never gives the bars less than their least, so a very narrow dock is wider than its room', () => {
    const columns = dockColumns(500, 'all')
    expect(columns.bars).toBe(BARS_MIN)
    expect(columns.width).toBe(232 + ENDED_ALL_LEAST + 128 + BARS_MIN)
    expect(dockColumns(0, 'one').width).toBe(444 + BARS_MIN)
    expect(dockColumns(Number.NaN, 'one').width).toBe(444 + BARS_MIN)
  })

  it('asks of its place only the least it can be drawn in, whatever room it has now', () => {
    // At 1600 x 1000 the dock has 1252 px: what it asks for is far less, so it can be given less.
    expect(dockColumns(1252, 'one').least).toBe(280 + ENDED_ONE_LEAST + 192 + BARS_MIN)
    expect(dockColumns(1252, 'all').least).toBe(280 + ENDED_ALL_LEAST + 192 + BARS_MIN)
    for (const width of [0, 640, 932, 999, 1000, 1099, 1100, 1252, 2400]) {
      for (const scope of ['all', 'one'] as const) {
        const c = dockColumns(width, scope)
        expect(c.least).toBe(c.name + (scope === 'all' ? ENDED_ALL_LEAST : ENDED_ONE_LEAST) + c.took + c.cost + c.tokens + BARS_MIN)
        expect(c.least).toBeLessThanOrEqual(c.width)
        // Never as much as the width at which the name widens or Tokens comes: asking for it cannot hold a column in.
        expect(c.least).toBeLessThan(NARROW_DOCK)
      }
    }
  })

  it('follows its place down as well as up: measured wide and then given less room, it is as wide as one opened there', () => {
    // The dock is as wide as its place, or as its least where the place is narrower; it measures itself and asks again.
    const settle = (place: number, from: number, scope: 'all' | 'one'): number => {
      let width = from
      for (let turn = 0; turn < 4; turn++) width = Math.max(place, dockColumns(width, scope).least)
      return width
    }
    for (const scope of ['all', 'one'] as const) {
      for (let place = 0; place <= 2400; place += 7) {
        const opened = Math.max(place, dockColumns(place, scope).least)
        expect(settle(place, 1252, scope)).toBe(opened)
        expect(settle(place, 2400, scope)).toBe(opened)
        expect(settle(place, 0, scope)).toBe(opened)
      }
    }
    // The two sizes of the design, the second reached from the first: 932 px, the narrow name, no Tokens.
    expect(settle(932, 1252, 'one')).toBe(932)
    expect(dockColumns(settle(932, 1252, 'one'), 'one')).toMatchObject({ name: 232, tokens: 0, bars: 428 })
    // A window of 1,100 px leaves the dock 752: it is as wide as its place, the list as well as a trace.
    expect(settle(752, 1252, 'one')).toBe(752)
    expect(settle(752, 1252, 'all')).toBe(752)
    // A window of 1000 px leaves the dock 652: it keeps its least and scrolls sideways.
    expect(settle(652, 1252, 'one')).toBe(684)
    expect(settle(652, 1252, 'all')).toBe(720)
  })

  it('always adds up, and the dock is as wide as its place whenever that is its least or more', () => {
    for (let width = 0; width <= 2400; width += 4) {
      for (const scope of ['all', 'one'] as const) {
        const c = dockColumns(width, scope)
        expect(c.name + c.ended + c.took + c.cost + c.tokens).toBe(c.left)
        expect(c.left + c.bars).toBe(c.width)
        expect(c.width).toBe(Math.max(width, c.least))
        expect(c.bars).toBeGreaterThanOrEqual(BARS_MIN)
      }
    }
  })
})

describe('stepAmong', () => {
  const places = [3, 7, 12]

  it('goes to the next one after the picked row, and the one before it', () => {
    expect(stepAmong(places, 3, 1)).toBe(7)
    expect(stepAmong(places, 7, -1)).toBe(3)
    expect(stepAmong(places, 5, 1)).toBe(7)
    expect(stepAmong(places, 5, -1)).toBe(3)
  })

  it('goes round at either end', () => {
    expect(stepAmong(places, 12, 1)).toBe(3)
    expect(stepAmong(places, 40, 1)).toBe(3)
    expect(stepAmong(places, 3, -1)).toBe(12)
    expect(stepAmong(places, 0, -1)).toBe(12)
  })

  it('starts at the first going on and at the last going back when nothing is picked', () => {
    expect(stepAmong(places, -1, 1)).toBe(3)
    expect(stepAmong(places, -1, -1)).toBe(12)
  })

  it('stays on the only one, and is -1 for none', () => {
    expect(stepAmong([4], 4, 1)).toBe(4)
    expect(stepAmong([4], 4, -1)).toBe(4)
    expect(stepAmong([], 4, 1)).toBe(-1)
    expect(stepAmong([], -1, -1)).toBe(-1)
  })
})
