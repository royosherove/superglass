import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { TraceRow } from '../../../../factory/observe/trace'
import type { WorkRow } from '../../../../factory/observe/work'
import type { Listing } from '../reading'

/**
 * Zooming and scrolling along the bars (docs/design/ai-factory-observe.md, 3.4 "Zoom and scroll"): the
 * arithmetic on views written by hand, then the functions the dock and the commands call, on the view's real
 * store with a listing written by hand in place of the run's.
 */

const held = vi.hoisted(() => ({
  listing: null as unknown,
  picked: null as unknown,
  run: { ended: 2400 } as { ended: number } | null,
}))

vi.mock('../reading', () => ({
  listing: () => held.listing,
  pickedRow: () => held.picked,
}))

vi.mock('../../../../factory', () => ({
  useRun: { getState: () => ({ run: held.run }) },
}))

const { BARS_INSET, barScale } = await import('./layout')
const { useObserve } = await import('../store')
const zoom = await import('./zoom')
const { clampView, noteBarsFor, noteBarsWidth, onBarsWheel, scrollBars, scrolledBy, SHORTEST_BAR, wheelIntent, zoomAbout, zoomedAbout, zoomedTo, zoomFit, zoomRow, zoomStop } = zoom
const { barsDrawnWidth, FOLLOW_QUIET_MS, followBars, noteBarsDrawn, PAGE_LEAD, pagedTo, subscribeBarsDrawn } = zoom

const WIDE = 1000 + BARS_INSET.left + BARS_INSET.right
/** Forty minutes of bars, the shortest of them 50 ms, in a column whose axis is 1000 px. */
const FRAME = { span: 2400, shortest: 0.05, width: WIDE }

/** Where a moment is in a view, in pixels across the column. */
function xOf(view: { zoom: number; offset: number }, value: number, frame = FRAME): number {
  const { scale, x0 } = barScale({ lo: 0, hi: frame.span }, view.zoom, view.offset, frame.width)
  return x0 + value * scale
}

describe('zoomStop', () => {
  it('is the zoom at which the shortest bar is 8 px wide', () => {
    expect(zoomStop(FRAME)).toBeCloseTo((SHORTEST_BAR * 2400) / (0.05 * 1000), 9)
    const at = { zoom: zoomStop(FRAME), offset: 0 }
    expect(xOf(at, 0.05) - xOf(at, 0)).toBeCloseTo(8, 9)
  })

  it('is 1 when the shortest bar is 8 px or more at fit, or when nothing has a length', () => {
    expect(zoomStop({ span: 2400, shortest: 600, width: WIDE })).toBe(1)
    expect(zoomStop({ span: 2400, shortest: 0, width: WIDE })).toBe(1)
    expect(zoomStop({ span: 0, shortest: 0, width: WIDE })).toBe(1)
  })
})

describe('clampView', () => {
  it('keeps a zoom of at least 1 and an offset that leaves no gap at either end', () => {
    expect(clampView({ zoom: 0.5, offset: 300 }, FRAME)).toEqual({ zoom: 1, offset: 0 })
    expect(clampView({ zoom: 4, offset: -5 }, FRAME)).toEqual({ zoom: 4, offset: 0 })
    expect(clampView({ zoom: 4, offset: 9999 }, FRAME)).toEqual({ zoom: 4, offset: 1800 })
    expect(clampView({ zoom: Number.NaN, offset: Number.NaN }, FRAME)).toEqual({ zoom: 1, offset: 0 })
    expect(clampView({ zoom: 7, offset: 7 }, { span: 0, shortest: 0, width: WIDE })).toEqual({ zoom: 1, offset: 0 })
  })
})

describe('zoomedAbout', () => {
  it('keeps what is under the point where it is, at three different points', () => {
    for (const at of [0.2, 0.5, 0.85]) {
      const before = { zoom: 2, offset: 300 }
      const pixel = at * WIDE
      const under = (pixel - xOf(before, 0)) / (xOf(before, 1) - xOf(before, 0))
      const after = zoomedAbout(before, 3, at, FRAME)
      expect(after.zoom).toBeCloseTo(6, 9)
      expect(xOf(after, under)).toBeCloseTo(pixel, 6)
    }
  })

  it('stops where the shortest bar is 8 px', () => {
    const stop = zoomStop(FRAME)
    expect(zoomedAbout({ zoom: 300, offset: 1000 }, 10, 0.5, FRAME).zoom).toBeCloseTo(stop, 9)
    expect(zoomedAbout({ zoom: stop, offset: 1000 }, 2, 0.5, FRAME).zoom).toBeCloseTo(stop, 9)
  })

  it('from closer than the stop (after zooming to a row) it stays as close, and only zooms out', () => {
    const close = { zoom: 20_000, offset: 1200 }
    expect(zoomedAbout(close, 2, 0.5, FRAME).zoom).toBe(20_000)
    expect(zoomedAbout(close, 0.5, 0.5, FRAME).zoom).toBe(10_000)
  })

  it('all the way out is fit: zoom 1 and nothing scrolled', () => {
    expect(zoomedAbout({ zoom: 3, offset: 900 }, 0.01, 0.7, FRAME)).toEqual({ zoom: 1, offset: 0 })
  })

  it('never leaves a gap at an end: zooming out about the right edge near the start stays at the start', () => {
    const after = zoomedAbout({ zoom: 4, offset: 0 }, 0.5, 1, FRAME)
    expect(after.zoom).toBe(2)
    expect(after.offset).toBe(0)
  })

  it('a factor that is not one is no zoom', () => {
    expect(zoomedAbout({ zoom: 2, offset: 300 }, Number.NaN, 0.5, FRAME)).toEqual({ zoom: 2, offset: 300 })
    expect(zoomedAbout({ zoom: 2, offset: 300 }, 0, 0.5, FRAME)).toEqual({ zoom: 2, offset: 300 })
  })
})

describe('scrolledBy', () => {
  it('moves by a share of the width', () => {
    const before = { zoom: 4, offset: 600 }
    const after = scrolledBy(before, 0.5, FRAME)
    expect(after.zoom).toBe(4)
    // What was in the middle of the column is at its left edge now.
    expect(xOf(after, 0) - xOf(before, 0)).toBeCloseTo(-WIDE / 2, 6)
    expect(scrolledBy(after, -0.5, FRAME).offset).toBeCloseTo(600, 9)
  })

  it('stops at both ends, and at fit there is nowhere to go', () => {
    expect(scrolledBy({ zoom: 4, offset: 600 }, -9, FRAME).offset).toBe(0)
    expect(scrolledBy({ zoom: 4, offset: 600 }, 9, FRAME).offset).toBe(1800)
    expect(scrolledBy({ zoom: 1, offset: 0 }, 0.5, FRAME)).toEqual({ zoom: 1, offset: 0 })
  })
})

describe('zoomedTo', () => {
  it('makes a stretch fill the width', () => {
    const view = zoomedTo(1, 121, FRAME)
    expect(view).toEqual({ zoom: 20, offset: 1 })
    expect(xOf(view, 1)).toBeCloseTo(BARS_INSET.left, 9)
    expect(xOf(view, 121)).toBeCloseTo(WIDE - BARS_INSET.right, 9)
  })

  it('goes as close as the row needs, past where the wheel stops', () => {
    const view = zoomedTo(700, 700.05, FRAME)
    expect(view.zoom).toBeGreaterThan(zoomStop(FRAME))
    expect(xOf(view, 700.05) - xOf(view, 700)).toBeCloseTo(1000, 3)
  })

  it('a stretch of no length is put in the middle, as close as the wheel goes', () => {
    const view = zoomedTo(1200, 1200, FRAME)
    expect(view.zoom).toBeCloseTo(zoomStop(FRAME), 9)
    expect(xOf(view, 1200)).toBeCloseTo(BARS_INSET.left + 500, 6)
  })

  it('at the very end it stays inside the bars', () => {
    const view = zoomedTo(2400, 2400, FRAME)
    expect(view.offset).toBeCloseTo(2400 * (1 - 1 / view.zoom), 9)
  })

  it('nothing with a length: fit', () => {
    expect(zoomedTo(0, 0, { span: 0, shortest: 0, width: WIDE })).toEqual({ zoom: 1, offset: 0 })
  })
})

describe('pagedTo', () => {
  it('a place that is in view leaves the view as it is', () => {
    const at = { zoom: 4, offset: 600 }
    expect(pagedTo(at, 600, FRAME)).toEqual(at)
    expect(pagedTo(at, 900, FRAME)).toEqual(at)
    // The right edge of the column is still in view: the room kept clear after the end of the axis.
    expect(pagedTo(at, 1200, FRAME)).toEqual(at)
  })

  it('a place past the right edge turns the page: it is a tenth of the width in from the left edge', () => {
    const at = { zoom: 4, offset: 600 }
    const to = pagedTo(at, 1300, FRAME)
    expect(to.zoom).toBe(4)
    expect(xOf(to, 1300)).toBeCloseTo(PAGE_LEAD * WIDE, 6)
  })

  it('a place before the left edge is brought back the same way', () => {
    const to = pagedTo({ zoom: 4, offset: 600 }, 400, FRAME)
    expect(xOf(to, 400)).toBeCloseTo(PAGE_LEAD * WIDE, 6)
  })

  it('never leaves a gap at an end, and at fit there is no page to turn', () => {
    expect(pagedTo({ zoom: 4, offset: 600 }, 2399, FRAME)).toEqual({ zoom: 4, offset: 1800 })
    expect(pagedTo({ zoom: 4, offset: 600 }, 10, FRAME)).toEqual({ zoom: 4, offset: 0 })
    expect(pagedTo({ zoom: 1, offset: 0 }, 5000, FRAME)).toEqual({ zoom: 1, offset: 0 })
    expect(pagedTo({ zoom: 4, offset: 600 }, Number.NaN, FRAME)).toEqual({ zoom: 4, offset: 600 })
  })
})

describe('wheelIntent', () => {
  const wheel = (over: Partial<WheelEvent>) => ({ deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, shiftKey: false, ...over })

  it('Ctrl or Cmd with the wheel zooms: up is in, down is out', () => {
    const zoomIn = wheelIntent(wheel({ ctrlKey: true, deltaY: -20 }))
    const zoomOut = wheelIntent(wheel({ metaKey: true, deltaY: 20 }))
    expect(zoomIn).toEqual({ zoom: Math.exp(0.2) })
    expect(zoomOut).toEqual({ zoom: Math.exp(-0.2) })
  })

  it('a pinch arrives as a wheel with Ctrl and small steps', () => {
    const pinch = wheelIntent(wheel({ ctrlKey: true, deltaY: -3 }))
    expect(pinch && 'zoom' in pinch && pinch.zoom).toBeCloseTo(1.0305, 3)
  })

  it('one notch of a wheel never zooms by more than its reach, whatever the mouse reports', () => {
    const notch = wheelIntent(wheel({ ctrlKey: true, deltaY: -400 }))
    const lines = wheelIntent(wheel({ ctrlKey: true, deltaY: -3, deltaMode: 1 }))
    expect(notch).toEqual({ zoom: Math.exp(0.5) })
    expect(lines).toEqual({ zoom: Math.exp(0.48) })
  })

  it('Shift with the wheel moves along, whichever way the browser reports it', () => {
    expect(wheelIntent(wheel({ shiftKey: true, deltaY: 120 }))).toEqual({ scroll: 120 })
    expect(wheelIntent(wheel({ shiftKey: true, deltaX: -120 }))).toEqual({ scroll: -120 })
  })

  it('a sideways scroll moves along; a scroll that goes more down than sideways is the list', () => {
    expect(wheelIntent(wheel({ deltaX: 30, deltaY: 4 }))).toEqual({ scroll: 30 })
    expect(wheelIntent(wheel({ deltaX: 4, deltaY: 30 }))).toBeNull()
    expect(wheelIntent(wheel({ deltaY: 100 }))).toBeNull()
    expect(wheelIntent(wheel({}))).toBeNull()
  })
})

/* --------------------------------------------------- on the view's store */

function visit(id: string, start: number, end: number, over: Partial<TraceRow> = {}): TraceRow {
  return {
    id,
    type: 'visit',
    parent: 'c1',
    children: [],
    depth: 1,
    case: 1,
    item: 1,
    station: id,
    cameBy: null,
    lap: 1,
    call: false,
    kind: 'request',
    title: id,
    name: id,
    start,
    end,
    segments: end > start ? [{ kind: 'work', start, end }] : [],
    waited: 0,
    held: 0,
    worked: end - start,
    cost: 0,
    tokens: 0,
    costAll: 0,
    tokensAll: 0,
    recorded: false,
    spans: [],
    ...over,
  }
}

const ROWS: TraceRow[] = [
  visit('c1', 0, 2400, { type: 'work', parent: null, depth: 0, station: null, costAll: 0.75 }),
  visit('chief', 1, 121, { costAll: 0.25 }),
  visit('gateway', 700, 700.05),
  visit('pull', 1200, 1200),
  visit('cd', 1260, 2400, { costAll: 0.5 }),
]

function listed(rows: TraceRow[] = ROWS): Listing {
  return { scope: 'one', cases: [], work: [], rows, left: 0, empty: null }
}

function view(): { zoom: number; offset: number } {
  const { zoom: z, offset } = useObserve.getState()
  return { zoom: z, offset }
}

/** The bars' column on the screen, and a wheel event over it: these tests run without a page. */
const COLUMN = { left: 600, top: 700, width: WIDE, height: 200 } as DOMRect

function wheelAt(over: Partial<WheelEvent>): WheelEvent {
  return { deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, shiftKey: false, clientX: 0, ...over } as WheelEvent
}

function pick(row: string | null): void {
  useObserve.setState({ picked: row === null ? null : { case: 1, row } })
}

describe('the commands and the wheel, on the store', () => {
  beforeEach(() => {
    held.listing = listed()
    held.picked = null
    held.run = { ended: 2400 }
    useObserve.setState({ bars: 'time', zoom: 1, offset: 0, picked: null })
    noteBarsWidth(WIDE)
    zoomFit()
  })

  it('zoomRow: the picked row fills the width; again, back to what it was', () => {
    useObserve.setState({ zoom: 2, offset: 300 })
    pick('chief')
    zoomRow()
    expect(view()).toEqual({ zoom: 20, offset: 1 })
    expect(xOf(view(), 1)).toBeCloseTo(BARS_INSET.left, 9)
    expect(xOf(view(), 121)).toBeCloseTo(WIDE - BARS_INSET.right, 9)
    zoomRow()
    expect(view()).toEqual({ zoom: 2, offset: 300 })
    // And once more: to the row again.
    zoomRow()
    expect(view()).toEqual({ zoom: 20, offset: 1 })
  })

  it('zoomRow after the bars were moved by hand zooms to the row again, and then goes back to where they were moved to', () => {
    pick('chief')
    zoomRow()
    scrollBars(1)
    const moved = view()
    expect(moved.offset).toBeGreaterThan(1)
    zoomRow()
    expect(view()).toEqual({ zoom: 20, offset: 1 })
    zoomRow()
    expect(view()).toEqual(moved)
  })

  it('zoomRow on another row is a zoom to that row, not a way back', () => {
    pick('chief')
    zoomRow()
    pick('cd')
    zoomRow()
    expect(view().offset).toBeCloseTo(1260, 9)
    expect(view().zoom).toBeCloseTo(2400 / 1140, 9)
    zoomRow()
    expect(view()).toEqual({ zoom: 20, offset: 1 })
  })

  it('zoomRow on a row of no time puts it in the middle, as close as the wheel goes', () => {
    pick('pull')
    zoomRow()
    expect(view().zoom).toBeCloseTo(zoomStop(FRAME), 6)
    expect(xOf(view(), 1200)).toBeCloseTo(BARS_INSET.left + 500, 4)
  })

  it('zoomRow on the shortest bar makes it fill the width, past where the wheel stops', () => {
    pick('gateway')
    zoomRow()
    expect(view().zoom).toBeGreaterThan(zoomStop(FRAME))
    expect(xOf(view(), 700.05) - xOf(view(), 700)).toBeCloseTo(1000, 2)
    // From there the wheel does not zoom in, and zooms out smoothly.
    const close = view().zoom
    zoomAbout(2, 0.5)
    expect(view().zoom).toBe(close)
    zoomAbout(0.5, 0.5)
    expect(view().zoom).toBeCloseTo(close / 2, 6)
  })

  it('zoomRow with nothing picked, or with a row that is not listed, does nothing', () => {
    useObserve.setState({ zoom: 2, offset: 300 })
    zoomRow()
    expect(view()).toEqual({ zoom: 2, offset: 300 })
    pick('not-listed')
    zoomRow()
    expect(view()).toEqual({ zoom: 2, offset: 300 })
  })

  it('zoomRow on a call that is folded away zooms to the fold that stands for it', () => {
    held.picked = ROWS[4]
    pick('v9:hidden:1')
    zoomRow()
    expect(view().offset).toBeCloseTo(1260, 9)
  })

  it('zoomRow in the list of all work zooms to the picked piece of work', () => {
    const work = (caseId: number, born: number, ended: number): WorkRow => ({
      case: caseId,
      number: caseId,
      name: `Request ${caseId}`,
      kind: 'request',
      fate: 'done',
      outcome: 'done',
      endedAt: null,
      born,
      ended,
      took: ended - born,
      waited: 0,
      cost: 0,
      tokens: 0,
      laps: 0,
      touches: 0,
      calls: 0,
      has: { failure: false, wait: false, person: false, call: false, memory: false },
      segments: [{ kind: 'work', start: born, end: ended }],
    })
    // The bars of the list are drawn from its strips (`work`); what the list says (`cases`) is not asked here.
    held.listing = { scope: 'all', cases: [], work: [work(7, 0, 600), work(9, 600, 2400)], rows: [], left: 0, empty: null } satisfies Listing
    useObserve.setState({ picked: { case: 9, row: 'c9' } })
    zoomRow()
    expect(view()).toEqual({ zoom: 2400 / 1800, offset: 600 })
  })

  it('zoomRow by cost: the picked row fills the width on the money axis', () => {
    useObserve.setState({ bars: 'cost' })
    pick('cd')
    zoomRow()
    expect(view().zoom).toBeCloseTo(0.75 / 0.5, 9)
    expect(view().offset).toBeCloseTo(0.25, 9)
    zoomRow()
    expect(view()).toEqual({ zoom: 1, offset: 0 })
  })

  it('zoomFit is zoom 1, and forgets the way back', () => {
    pick('chief')
    zoomRow()
    zoomFit()
    expect(view()).toEqual({ zoom: 1, offset: 0 })
    zoomRow()
    expect(view()).toEqual({ zoom: 20, offset: 1 })
    zoomRow()
    expect(view()).toEqual({ zoom: 1, offset: 0 })
  })

  it('zoomAbout keeps the point where it is and stops at the stop', () => {
    zoomAbout(4, 0.5)
    const middle = (0.5 * WIDE - BARS_INSET.left) * (2400 / 1000)
    expect(view().zoom).toBe(4)
    expect(xOf(view(), middle)).toBeCloseTo(0.5 * WIDE, 6)
    zoomAbout(1e6, 0.5)
    expect(view().zoom).toBeCloseTo(zoomStop(FRAME), 6)
    expect(xOf(view(), middle)).toBeCloseTo(0.5 * WIDE, 3)
  })

  it('scrollBars moves along by a share of the width', () => {
    zoomAbout(4, 0)
    scrollBars(0.5)
    expect(view().offset).toBeCloseTo((0.5 * WIDE * 2400) / (1000 * 4), 9)
    scrollBars(-10)
    expect(view().offset).toBe(0)
  })

  it('the commands zoom for the column that is on the screen', () => {
    noteBarsWidth(500 + BARS_INSET.left + BARS_INSET.right)
    zoomAbout(1e9, 0.5)
    expect(view().zoom).toBeCloseTo((SHORTEST_BAR * 2400) / (0.05 * 500), 6)
  })

  it('with no run there is nothing to zoom', () => {
    held.listing = null
    useObserve.setState({ zoom: 2, offset: 300 })
    zoomAbout(2, 0.5)
    scrollBars(0.5)
    zoomRow()
    expect(view()).toEqual({ zoom: 2, offset: 300 })
  })

  it('onBarsWheel: Ctrl with the wheel zooms about the pointer and takes the event', () => {
    const pointer = 600 + 0.3 * WIDE
    const under = (0.3 * WIDE - BARS_INSET.left) * (2400 / 1000)
    const took = onBarsWheel(wheelAt({ deltaY: -40, ctrlKey: true, clientX: pointer }), COLUMN)
    expect(took).toBe(true)
    expect(view().zoom).toBeCloseTo(Math.exp(0.4), 9)
    expect(600 + xOf(view(), under)).toBeCloseTo(pointer, 6)
  })

  it('onBarsWheel: Shift with the wheel and a sideways scroll move along; a plain wheel is left to the list', () => {
    zoomAbout(4, 0)
    expect(onBarsWheel(wheelAt({ deltaY: 253, shiftKey: true, clientX: 700 }), COLUMN)).toBe(true)
    const along = view().offset
    expect(along).toBeCloseTo((253 * 2400) / (1000 * 4), 6)
    expect(onBarsWheel(wheelAt({ deltaX: -253, deltaY: 2, clientX: 700 }), COLUMN)).toBe(true)
    expect(view().offset).toBeCloseTo(0, 6)
    expect(onBarsWheel(wheelAt({ deltaY: 120, clientX: 700 }), COLUMN)).toBe(false)
    expect(view()).toEqual({ zoom: 4, offset: 0 })
  })

  it('followBars: zoomed in, a playhead that has left the bars turns the page; one that is in view does not', () => {
    vi.useFakeTimers()
    try {
      // Well after the fit every test begins with: that was the person, and the bars stay put for three seconds after it.
      const later = Date.now() + 60_000
      vi.setSystemTime(later)
      useObserve.setState({ zoom: 4, offset: 600 })
      expect(followBars(900)).toBe(false)
      expect(view()).toEqual({ zoom: 4, offset: 600 })
      vi.setSystemTime(later + 1000)
      expect(followBars(1300)).toBe(true)
      expect(view().zoom).toBe(4)
      expect(xOf(view(), 1300)).toBeCloseTo(PAGE_LEAD * WIDE, 6)
    } finally {
      vi.useRealTimers()
    }
  })

  it('followBars: not for three seconds after the person zooms or moves along the bars', () => {
    vi.useFakeTimers()
    try {
      const later = Date.now() + 120_000
      vi.setSystemTime(later)
      zoomAbout(4, 0)
      expect(followBars(1300)).toBe(false)
      vi.setSystemTime(later + FOLLOW_QUIET_MS - 1)
      expect(followBars(1300)).toBe(false)
      vi.setSystemTime(later + FOLLOW_QUIET_MS)
      expect(followBars(1300)).toBe(true)
      // The wheel is the person too.
      onBarsWheel(wheelAt({ deltaY: 100, shiftKey: true, clientX: 700 }), COLUMN)
      const moved = view()
      expect(followBars(100)).toBe(false)
      expect(view()).toEqual(moved)
    } finally {
      vi.useRealTimers()
    }
  })

  it('followBars: at fit, by cost and with no run there is no page to turn', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(Date.now() + 180_000)
      expect(followBars(5000)).toBe(false)
      useObserve.setState({ bars: 'cost', zoom: 4, offset: 0.1 })
      expect(followBars(1300)).toBe(false)
      useObserve.setState({ bars: 'time', zoom: 4, offset: 600 })
      held.listing = null
      expect(followBars(1300)).toBe(false)
      expect(view()).toEqual({ zoom: 4, offset: 600 })
    } finally {
      vi.useRealTimers()
    }
  })

  it('noteBarsDrawn: the width of the bars on the screen is told to whoever listens, and the commands zoom for it', () => {
    const heard: Array<number | null> = []
    const stop = subscribeBarsDrawn(() => heard.push(barsDrawnWidth()))
    noteBarsDrawn(681)
    noteBarsDrawn(681)
    noteBarsDrawn(0)
    noteBarsDrawn(500 + BARS_INSET.left + BARS_INSET.right)
    expect(heard).toEqual([681, null, 500 + BARS_INSET.left + BARS_INSET.right])
    zoomAbout(1e9, 0.5)
    expect(view().zoom).toBeCloseTo((SHORTEST_BAR * 2400) / (0.05 * 500), 6)
    stop()
    noteBarsDrawn(null)
    expect(heard).toHaveLength(3)
    expect(barsDrawnWidth()).toBeNull()
  })

  it('noteBarsFor: another piece of work or another measure starts at fit; the same one keeps its zoom', () => {
    noteBarsFor('time:c1')
    useObserve.setState({ zoom: 6, offset: 400 })
    noteBarsFor('time:c1')
    expect(view()).toEqual({ zoom: 6, offset: 400 })
    noteBarsFor('time:c2')
    expect(view()).toEqual({ zoom: 1, offset: 0 })
    useObserve.setState({ zoom: 6, offset: 400 })
    noteBarsFor('cost:c2')
    expect(view()).toEqual({ zoom: 1, offset: 0 })
  })
})
