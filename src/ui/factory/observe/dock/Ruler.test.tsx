// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TraceRow } from '../../../../factory/observe/trace'

/**
 * The ruler over the bars in a DOM without layout: what the slider says of itself, what its keys, the pointer
 * and the wheel ask for, where the labels at the right edge stand, and where the handle is when the playhead is
 * not in view. How it looks is checked in the running app.
 */

const held = vi.hoisted(() => ({
  time: 0,
  seek: (() => {}) as (time: number) => void,
  problems: [] as Array<{ time: number; say: string }>,
  beats: [] as Array<{ index: number; step?: string; start: number; title: string }>,
  stops: [] as Array<[number, number, unknown]>,
  inHand: 7 as number | null,
}))

vi.mock('../../../../factory', async () => {
  const { create } = await import('zustand')
  const useRun = create(() => ({
    run: null as unknown,
    playing: false,
    time: 0,
    seek: (time: number) => held.seek(time),
  }))
  return {
    useRun,
    playhead: () => ({ time: held.time }),
    formatClock: (_run: unknown, time: number) => `clock ${Math.round(time)}`,
    runReader: () => ({
      beats: () => held.beats,
      nextStop: (time: number, direction: number, work: unknown) => {
        held.stops.push([time, direction, work])
        return time + direction * 10
      },
    }),
  }
})
vi.mock('../reading', () => ({ listing: () => null, pickedRow: () => null, caseInHand: () => held.inHand, problems: () => held.problems }))
vi.mock('../../../../scene/factory/itemBuffers', () => ({ REASON_GLYPHS: {} }))
vi.mock('../../../../scene/factory/itemMeshes', () => ({ strokeGlyph: () => {} }))

const { useRun } = await import('../../../../factory')
const { useObserve } = await import('../store')
/** The stand-in for the run's store takes what these tests need of a run, not a whole one. */
const setRun = (state: Record<string, unknown>): void => (useRun.setState as (state: unknown) => void)(state)
const { BARS_INSET } = await import('./layout')
const { Ruler } = await import('./Ruler')
const { handsSpaceOn } = await import('../../../../commands/registry')
const { noteBarsDrawn } = await import('./zoom')

const WIDTH = 696
/** The run: 1000 s from Monday 09:00, with one mark of its own. */
const RUN = { ended: 1000, marks: [{ time: 400, kind: 'budget', say: 'The budget ran out.' }], scenario: { clock: { day: 0, hour: 9, lasts: 0, seed: 0 }, steps: [] as unknown[] } }

function visit(start: number, end: number): TraceRow {
  return {
    id: 'c1',
    type: 'work',
    parent: null,
    children: [],
    depth: 0,
    case: 1,
    item: 1,
    station: null,
    cameBy: null,
    lap: 1,
    call: false,
    kind: 'request',
    title: 'Request 1',
    name: 'Request 1',
    start,
    end,
    segments: [],
    waited: 0,
    held: 0,
    worked: 0,
    cost: 0,
    tokens: 0,
    costAll: 0.75,
    tokensAll: 0,
    recorded: false,
    spans: [],
  }
}

const WHOLE = [visit(0, 1000)]
/** Where a moment is across the ruler when the whole run is listed, at fit. */
const xOf = (time: number, width = WIDTH): number => BARS_INSET.left + (time * (width - BARS_INSET.left - BARS_INSET.right)) / 1000

let host: HTMLDivElement
let root: Root
let frames: Array<() => void> = []
let sought: number[] = []

const frame = (): void =>
  act(() => {
    const due = frames
    frames = []
    for (const callback of due) callback()
  })

function show(rows: TraceRow[] = WHOLE): HTMLElement {
  act(() => root.render(<Ruler rows={rows} />))
  return host.querySelector('.observe-bars-ruler') as HTMLElement
}

function key(ruler: HTMLElement, name: string, over: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...over })
  act(() => void ruler.dispatchEvent(event))
  return event
}

function pointer(target: Element, type: string, clientX: number): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, button: 0 })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  act(() => void target.dispatchEvent(event))
}

function wheel(ruler: HTMLElement, over: WheelEventInit): WheelEvent {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: 300, ...over })
  act(() => void ruler.dispatchEvent(event))
  return event
}

beforeEach(() => {
  frames = []
  sought = []
  held.time = 0
  held.seek = (time) => sought.push(time)
  held.problems = []
  held.beats = []
  held.stops = []
  held.inHand = 7
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => frames.push(callback))
  vi.stubGlobal('cancelAnimationFrame', () => {
    frames = []
  })
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: WIDTH, bottom: 22, width: WIDTH, height: 22, toJSON: () => ({}) })
  HTMLElement.prototype.setPointerCapture = () => {}
  setRun({ run: RUN, playing: false, time: 0 })
  useObserve.setState({ bars: 'time', zoom: 1, offset: 0 })
  noteBarsDrawn(null)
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

describe('Ruler: a slider', () => {
  it('says what it is, its range and its value in words', () => {
    act(() => setRun({ time: 250 }))
    const ruler = show()
    expect(ruler.getAttribute('role')).toBe('slider')
    expect(ruler.tabIndex).toBe(0)
    expect(ruler.getAttribute('aria-label')).toBe('Time in the run')
    expect(ruler.getAttribute('aria-orientation')).toBe('horizontal')
    expect([ruler.getAttribute('aria-valuemin'), ruler.getAttribute('aria-valuemax'), ruler.getAttribute('aria-valuenow')]).toEqual(['0', '1000', '250'])
    expect(ruler.getAttribute('aria-valuetext')).toBe('clock 250')
  })

  it('Home and End go to the start and the end of the run; Left and Right to the previous and the next thing that happens to the piece of work in hand', () => {
    const ruler = show()
    held.time = 300
    expect(key(ruler, 'Home').defaultPrevented).toBe(true)
    key(ruler, 'End')
    key(ruler, 'ArrowRight')
    key(ruler, 'ArrowLeft')
    expect(sought).toEqual([0, 1000, 310, 290])
    expect(held.stops).toEqual([
      [300, 1, 7],
      [300, -1, 7],
    ])
  })

  it('leaves every other key, and its own keys with Ctrl or Cmd, to the stage', () => {
    const ruler = show()
    expect(key(ruler, 'p').defaultPrevented).toBe(false)
    expect(key(ruler, 'ArrowRight', { ctrlKey: true }).defaultPrevented).toBe(false)
    expect(key(ruler, 'Home', { metaKey: true }).defaultPrevented).toBe(false)
    expect(sought).toEqual([])
  })

  it('Space is the page’s too: the ruler hands it on, and it plays; the playhead stays where it is', () => {
    const ruler = show()
    expect(key(ruler, ' ').defaultPrevented).toBe(false)
    expect(handsSpaceOn(ruler)).toBe(true)
    expect(sought).toEqual([])
  })

  it('a press goes to the moment under the pointer, a drag follows it, and after the release nothing does', () => {
    const ruler = show()
    pointer(ruler, 'pointerdown', xOf(500))
    pointer(ruler, 'pointermove', xOf(620))
    pointer(ruler, 'pointerup', xOf(620))
    pointer(ruler, 'pointermove', xOf(900))
    expect(sought.map((time) => Math.round(time))).toEqual([500, 620])
  })

  it('a press past either end of the run goes to that end', () => {
    const ruler = show()
    pointer(ruler, 'pointerdown', 0)
    pointer(ruler, 'pointerup', 0)
    pointer(ruler, 'pointerdown', WIDTH)
    expect(sought).toEqual([0, 1000])
  })
})

describe('Ruler: the marks and the steps', () => {
  it('a mark of the run is in its tone, what went wrong is red, and a press on a mark goes to its moment exactly', () => {
    held.problems = [{ time: 123.456, say: 'Pull request 4 failed.' }]
    const ruler = show()
    const marks = [...ruler.querySelectorAll<HTMLElement>('.observe-bars-ruler__mark')]
    expect(marks.map((mark) => [mark.dataset.tone, mark.dataset.time])).toEqual([
      ['bad', '123.456'],
      ['warn', '400'],
    ])
    expect(marks[0].title).toBe('clock 123. Pull request 4 failed.')
    // Pressed a little to the side of its point: still its moment, not the one under the pointer.
    pointer(marks[0], 'pointerdown', xOf(123.456) + 3)
    expect(sought).toEqual([123.456])
  })

  it('in a told scenario each step has its number where it begins, and the one at the right edge stands to the left of its line', () => {
    held.beats = [
      { index: 0, step: 's1', start: 0, title: 'A ticket comes in' },
      { index: 1, step: 's2', start: 300, title: 'The agent plans' },
      { index: 2, start: 500, title: 'Not a step of the story' },
      { index: 13, step: 's14', start: 1000, title: 'It is merged' },
    ]
    act(() => setRun({ run: { ...RUN, scenario: { ...RUN.scenario, steps: [{}, {}] } } }))
    const ruler = show()
    expect(ruler.hasAttribute('data-told')).toBe(true)
    const steps = [...ruler.querySelectorAll<HTMLElement>('.observe-bars-ruler__step')]
    expect(steps.map((step) => [step.textContent, step.dataset.side ?? 'after', step.title])).toEqual([
      ['1', 'after', 'A ticket comes in'],
      ['2', 'after', 'The agent plans'],
      ['14', 'before', 'It is merged'],
    ])
    // To the left of its line: its right edge is on the line, 8 px in from the ruler's edge.
    expect(steps[2].style.transform).toContain('-100%')
    expect(steps[2].style.transform).toContain(`${xOf(1000) + 1}px`)
    expect(steps[1].style.transform).toBe(`translateX(${xOf(300)}px)`)
    pointer(steps[2], 'pointerdown', xOf(1000) - 6)
    expect(sought).toEqual([1000])
  })

  it('a number that is in the way of the last step gives way to it', () => {
    held.beats = [
      { index: 11, step: 's12', start: 975, title: 'Before the end' },
      { index: 12, step: 's13', start: 1000, title: 'The end' },
    ]
    act(() => setRun({ run: { ...RUN, scenario: { ...RUN.scenario, steps: [{}, {}] } } }))
    const ruler = show()
    expect([...ruler.querySelectorAll('.observe-bars-ruler__step')].map((step) => step.textContent)).toEqual(['13'])
  })

  it('a tick whose label would cross the right edge has it to its left, or stands alone where there is no room', () => {
    // 09:00 to 09:16:40: ticks every 2 min 30, the last of them 09:15 at 618 px of 696: its label fits.
    let ruler = show()
    const sides = (): string[] => [...ruler.querySelectorAll<HTMLElement>('.observe-bars-ruler__tick')].map((tick) => `${tick.textContent}:${tick.dataset.side ?? 'after'}`)
    expect(sides().at(-1)).toBe('09:15:after')
    // 1000 s that end at a tick: 09:00 to 09:20 in a run of 1200 s, with the last tick 8 px from the edge.
    act(() => setRun({ run: { ...RUN, ended: 1200 } }))
    ruler = show([visit(0, 1200)])
    expect(sides().at(-1)).toBe('09:20:before')
    expect(sides().slice(0, -1).every((side) => side.endsWith(':after'))).toBe(true)
  })
})

describe('Ruler: the handle, the width and the wheel', () => {
  it('the handle is where the playhead is', () => {
    held.time = 500
    const ruler = show()
    const handle = ruler.querySelector('.observe-bars-ruler__handle') as HTMLElement
    expect(handle.style.transform).toBe(`translateX(${xOf(500)}px)`)
    expect(handle.dataset.edge).toBeUndefined()
    held.time = 600
    act(() => setRun({ time: 600 }))
    frame()
    expect(handle.style.transform).toBe(`translateX(${xOf(600)}px)`)
  })

  it('a playhead outside what is listed keeps its handle at the edge it left by', () => {
    // What is listed is from 400 s to 600 s of the run.
    held.time = 0
    const ruler = show([visit(400, 600)])
    const handle = ruler.querySelector('.observe-bars-ruler__handle') as HTMLElement
    expect([handle.style.transform, handle.dataset.edge, handle.style.visibility]).toEqual(['translateX(0px)', 'before', ''])
    held.time = 1000
    act(() => setRun({ time: 1000 }))
    frame()
    expect([handle.style.transform, handle.dataset.edge]).toEqual([`translateX(${WIDTH - 1}px)`, 'after'])
    held.time = 500
    act(() => setRun({ time: 500 }))
    frame()
    expect(handle.dataset.edge).toBeUndefined()
  })

  it('is as wide as the bars where they are narrower than its place: its axis is theirs', () => {
    const ruler = show()
    expect(ruler.style.width).toBe('')
    act(() => noteBarsDrawn(681))
    expect(ruler.style.width).toBe('681px')
    held.time = 1000
    act(() => setRun({ time: 1000 }))
    frame()
    expect((ruler.querySelector('.observe-bars-ruler__handle') as HTMLElement).style.transform).toBe(`translateX(${xOf(1000, 681)}px)`)
    // A press at the bars' right end is the end of the run.
    pointer(ruler, 'pointerdown', xOf(1000, 681))
    expect(sought.map((time) => Math.round(time))).toEqual([1000])
    act(() => noteBarsDrawn(null))
    expect(ruler.style.width).toBe('')
  })

  it('takes the wheel with Ctrl, Cmd or Shift and a sideways scroll, as the bars do, and leaves a plain wheel alone', () => {
    const ruler = show()
    expect(wheel(ruler, { deltaY: -100, ctrlKey: true }).defaultPrevented).toBe(true)
    expect(wheel(ruler, { deltaY: -100, metaKey: true }).defaultPrevented).toBe(true)
    expect(wheel(ruler, { deltaY: 60, shiftKey: true }).defaultPrevented).toBe(true)
    expect(wheel(ruler, { deltaX: 60, deltaY: 2 }).defaultPrevented).toBe(true)
    expect(wheel(ruler, { deltaY: 60 }).defaultPrevented).toBe(false)
  })

  it('by cost it shows ticks only: no slider, no handle, no marks', () => {
    act(() => useObserve.setState({ bars: 'cost' }))
    const ruler = show()
    expect(ruler.getAttribute('role')).toBeNull()
    expect(ruler.hasAttribute('tabindex')).toBe(false)
    expect(ruler.querySelector('.observe-bars-ruler__handle')).toBeNull()
    expect(ruler.querySelector('.observe-bars-ruler__mark')).toBeNull()
    expect([...ruler.querySelectorAll('.observe-bars-ruler__tick')].map((tick) => tick.textContent)).toEqual(['$0', '$0.20', '$0.40', '$0.60'])
    // The wheel still zooms the bars from here.
    expect(wheel(ruler, { deltaY: -100, ctrlKey: true }).defaultPrevented).toBe(true)
  })
})
