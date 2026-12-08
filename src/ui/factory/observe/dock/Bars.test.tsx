// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TraceRow } from '../../../../factory/observe/trace'

/**
 * The bars of the Trace dock in a DOM without layout and with a canvas that draws nothing: when the canvas is
 * painted and when it is only moved, the row that steps back, and what follows the playhead while a run plays.
 * How it looks is checked in the running app.
 */

const clock = vi.hoisted(() => ({ time: 0 }))

vi.mock('../../../../factory', async () => {
  const { create } = await import('zustand')
  const useRun = create(() => ({ run: { ended: 100 } as { ended: number } | null, playing: false, time: 0 }))
  return { useRun, playhead: () => ({ time: clock.time }) }
})
vi.mock('../reading', () => ({ listing: () => null, pickedRow: () => null }))
vi.mock('../../../../scene/factory/itemBuffers', () => ({ REASON_GLYPHS: {} }))
vi.mock('../../../../scene/factory/itemMeshes', () => ({ strokeGlyph: () => {} }))

const { useRun } = await import('../../../../factory')
const { useObserve } = await import('../store')
/** The stand-in for the run's store takes what these tests need of a run, not a whole one. */
const setRun = (state: Record<string, unknown>): void => (useRun.setState as (state: unknown) => void)(state)
const { Bars } = await import('./Bars')
const { BARS_INSET } = await import('./layout')
const { PAINT_MARGIN } = await import('./paint')
const { barsDrawnWidth } = await import('./zoom')

const WIDTH = 696
const ROW = 24

function visit(index: number, start: number, end: number): TraceRow {
  return {
    id: `v${index}`,
    type: 'visit',
    parent: 'c1',
    children: [],
    depth: 1,
    case: 1,
    item: 1,
    station: `n${index}`,
    cameBy: null,
    lap: 1,
    call: false,
    kind: 'request',
    title: `Shape ${index}`,
    name: `Shape ${index}`,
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
  }
}

/** Sixty rows, each from the start of the run to its end. */
const ROWS: TraceRow[] = Array.from({ length: 60 }, (_, index) => visit(index, 0, 100))

let host: HTMLDivElement
let root: Root
let frames: Array<() => void> = []

const frame = (): void =>
  act(() => {
    const due = frames
    frames = []
    for (const callback of due) callback()
  })

function show(props: { rows?: TraceRow[]; first?: number; count?: number; faint?: readonly number[] }): void {
  act(() => root.render(<Bars rows={props.rows ?? ROWS} first={props.first ?? 0} count={props.count ?? 17} rowHeight={ROW} faint={props.faint} />))
}

const canvas = (): HTMLCanvasElement => host.querySelector('canvas') as HTMLCanvasElement
const paints = (): number => Number(canvas().dataset.paints)
/** Where a moment of the run is across the bars, as the layout puts it at fit. */
const xOf = (time: number): number => BARS_INSET.left + (time * (WIDTH - BARS_INSET.left - BARS_INSET.right)) / 100

beforeEach(() => {
  frames = []
  clock.time = 0
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => frames.push(callback))
  vi.stubGlobal('cancelAnimationFrame', () => {
    frames = []
  })
  // A canvas that takes every call and draws nothing, and elements that are 696 px wide.
  const context = new Proxy({}, { get: () => () => {}, set: () => true })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as never)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: WIDTH, bottom: 408, width: WIDTH, height: 408, toJSON: () => ({}) })
  setRun({ run: { ended: 100 }, playing: false, time: 0 })
  useObserve.setState({ bars: 'time', zoom: 1, offset: 0 })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Bars: when the canvas is painted', () => {
  it('has the rows in view and a few more on it, and is moved, not painted, while the list scrolls inside them', () => {
    show({ first: 0, count: 17 })
    expect(paints()).toBe(1)
    expect(canvas().dataset.first).toBe('0')
    expect(canvas().style.height).toBe(`${(17 + PAINT_MARGIN) * ROW}px`)
    // A row at a time, as the list does when it goes after the playhead.
    for (let first = 1; first <= PAINT_MARGIN; first++) {
      show({ first, count: 17 })
      expect(paints()).toBe(1)
      expect(canvas().style.top).toBe(`${-first * ROW}px`)
    }
    // The rows in view have left the rows the canvas has: it is painted once, around them.
    show({ first: PAINT_MARGIN + 1, count: 17 })
    expect(paints()).toBe(2)
    expect(canvas().dataset.first).toBe('1')
    expect(canvas().style.top).toBe(`${-PAINT_MARGIN * ROW}px`)
    // And back up inside them: moved again.
    show({ first: 5, count: 17 })
    expect(paints()).toBe(2)
    expect(canvas().style.top).toBe(`${-4 * ROW}px`)
  })

  it('a row more or less in view is no paint; a zoom is one', () => {
    show({ first: 3, count: 17 })
    show({ first: 3, count: 18 })
    show({ first: 4, count: 17 })
    expect(paints()).toBe(1)
    act(() => useObserve.setState({ zoom: 2, offset: 10 }))
    expect(paints()).toBe(2)
  })

  it('is not painted when the playhead moves, paused or playing', () => {
    show({})
    act(() => setRun({ time: 40 }))
    clock.time = 40
    frame()
    act(() => setRun({ playing: true }))
    for (const time of [41, 42, 43]) {
      clock.time = time
      frame()
    }
    expect(paints()).toBe(1)
    expect((host.querySelector('.observe-bars__playhead') as HTMLElement).style.transform).toBe(`translateX(${Math.round(xOf(43))}px)`)
  })
})

describe('Bars: a row that has stepped back', () => {
  it('has a veil of its own over its bar, at 60 or at 40, and the canvas is not painted for it', () => {
    show({ first: 2, count: 4, faint: [0, 60, 40, 0] })
    const veils = [...host.querySelectorAll<HTMLElement>('.observe-bars__faint')]
    expect(veils.map((veil) => [veil.dataset.faint, veil.style.top, veil.style.height])).toEqual([
      ['60', `${ROW}px`, `${ROW}px`],
      ['40', `${2 * ROW}px`, `${ROW}px`],
    ])
    expect(paints()).toBe(1)
    // The same values in a new list, then other values, as pieces of work enter: still no paint.
    show({ first: 2, count: 4, faint: [0, 60, 40, 0] })
    show({ first: 2, count: 4, faint: [0, 0, 0, 40] })
    expect(paints()).toBe(1)
    expect([...host.querySelectorAll<HTMLElement>('.observe-bars__faint')].map((veil) => veil.style.top)).toEqual([`${3 * ROW}px`])
  })

  it('with no word of it, and for a row that is not in view, there is none', () => {
    show({ first: 0, count: 2 })
    expect(host.querySelector('.observe-bars__faint')).toBeNull()
    show({ first: 0, count: 2, faint: [0, 0, 60, 7] })
    expect(host.querySelector('.observe-bars__faint')).toBeNull()
  })
})

describe('Bars: while a run plays', () => {
  /** Row 0 lasts the whole run, row 1 is from 60 to 80, row 2 from 10 to 20, row 3 takes no time at 50. */
  const rows = [visit(0, 0, 100), visit(1, 60, 80), visit(2, 10, 20), visit(3, 50, 50)]
  const ends = (): string[] => [...host.querySelectorAll<HTMLElement>('.observe-bars__end')].map((end) => end.style.display)

  it('a bar the playhead is inside ends at the line: its row has its cover on, from the line to the right', () => {
    clock.time = 50
    act(() => setRun({ playing: true, time: 50 }))
    show({ rows, first: 0, count: 4 })
    expect(ends()).toEqual(['block', '', '', ''])
    const at = `translateX(${Math.round(xOf(50))}px)`
    expect((host.querySelector('.observe-bars__ends') as HTMLElement).style.transform).toBe(at)
    expect((host.querySelector('.observe-bars__veil') as HTMLElement).style.transform).toBe(at)
    expect(host.querySelector('.observe-bars__ends')?.hasAttribute('data-on')).toBe(true)
    expect(host.querySelector('.observe-bars')?.hasAttribute('data-playing')).toBe(true)
    // On to 70: the playhead is inside rows 0 and 1; row 2 is over.
    clock.time = 70
    frame()
    expect(ends()).toEqual(['block', 'block', '', ''])
    expect(paints()).toBe(1)
  })

  it('the covers are those of the rows in view, also after the list has scrolled a row', () => {
    clock.time = 70
    act(() => setRun({ playing: true, time: 70 }))
    show({ rows, first: 1, count: 3 })
    expect(ends()).toEqual(['block', '', ''])
    show({ rows, first: 0, count: 3 })
    expect(ends()).toEqual(['block', 'block', ''])
  })

  it('paused, the veil and the covers are off', () => {
    clock.time = 50
    show({ rows, first: 0, count: 4 })
    expect(host.querySelector('.observe-bars__veil')?.hasAttribute('data-on')).toBe(false)
    expect(host.querySelector('.observe-bars__ends')?.hasAttribute('data-on')).toBe(false)
    expect(host.querySelector('.observe-bars')?.hasAttribute('data-playing')).toBe(false)
  })

  it('a playhead that is not in view has no line, and the veil stops at the edge', () => {
    clock.time = 150
    show({ rows, first: 0, count: 4 })
    const line = host.querySelector('.observe-bars__playhead') as HTMLElement
    expect(line.style.visibility).toBe('hidden')
    expect((host.querySelector('.observe-bars__veil') as HTMLElement).style.transform).toBe(`translateX(${WIDTH}px)`)
  })

  it('by cost there is no playhead, no veil and no cover: the axis is not time', () => {
    act(() => useObserve.setState({ bars: 'cost' }))
    show({ rows, first: 0, count: 4 })
    expect(host.querySelector('.observe-bars__playhead')).toBeNull()
    expect(host.querySelector('.observe-bars__veil')).toBeNull()
    expect(host.querySelector('.observe-bars__ends')).toBeNull()
    expect(host.querySelector('.observe-bars')?.getAttribute('data-measure')).toBe('cost')
  })
})

describe('Bars: what it tells the ruler', () => {
  it('its width while it is on the screen, and that it has left', () => {
    show({})
    expect(barsDrawnWidth()).toBe(WIDTH)
    act(() => root.unmount())
    expect(barsDrawnWidth()).toBeNull()
    root = createRoot(host)
  })
})
