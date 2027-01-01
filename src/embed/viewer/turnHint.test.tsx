// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bridge } from '../../scene/bridge'
import type { CameraApi } from '../../scene/bridge'
import { aReaderLooks, handedToTheStage } from '../../scene/readersStage'
import { LEAST_FRAME_FOR_CUBE } from '../../scene/stage/cubeShown'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { useCardStands } from './card/shapeCard'
import { drawingOfTwoLevels } from './insideTestkit'
import { LINE_LEAVES, ROOM_FOR_INSIDE_TOO, ROOM_FOR_THE_LINE, TurnHint } from './turnHint'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

let root: Root
/** Where the camera of the stand-in stands, as degrees round the drawing. */
let round = 0
const LONGEST = { width: 868, height: 480 }

const line = () => document.querySelector('[role="note"]')?.textContent ?? null
const button = () => document.querySelector<HTMLButtonElement>('button')
const press = () => act(() => button()?.click())
const frameOf = ({ width, height }: { width: number; height: number }) =>
  act(() => {
    Object.assign(window, { innerWidth: width, innerHeight: height })
    window.dispatchEvent(new Event('resize'))
    vi.advanceTimersToNextFrame()
  })
const pointer = (kind: string, pointerType: string, on: EventTarget) => act(() => void on.dispatchEvent(Object.assign(new Event(kind, { bubbles: true }), { pointerType })))
/** A drag that turns the view by so many degrees. */
function turns(degrees: number, gesture: 'orbit' | 'pan' = 'orbit'): void {
  act(() => useUI.getState().setGesture(gesture))
  round += degrees
  act(() => useUI.getState().setGesture(null))
}

beforeEach(() => {
  vi.useFakeTimers()
  aReaderLooks()
  round = 0
  bridge.camera = { getPose: () => ({ position: [Math.sin((round * Math.PI) / 180) * 100, 0, Math.cos((round * Math.PI) / 180) * 100], target: [0, 0, 0], projection: 'perspective', zoom: 1 }) } as unknown as CameraApi
  useUI.getState().setViewMode('3d')
  frameOf(LONGEST)
  root = createRoot(document.body.appendChild(document.createElement('div')))
  act(() => root.render(<TurnHint />))
})
afterEach(() => {
  act(() => root.unmount())
  vi.useRealTimers()
  document.body.replaceChildren()
  bridge.camera = null
  vi.unstubAllGlobals()
  useUI.getState().setViewMode('2d')
})

describe('the line that says how to turn the view', () => {
  it('stands in the 3D view and not in the flat one', () => {
    const in3d = line()
    act(() => useUI.getState().setViewMode('2d'))
    expect([in3d, document.querySelector('[data-turn-hint]')]).toEqual(['To turn the diagram, hold Alt and drag, or right-drag. Or drag the cube.', null])
  })

  it('goes at a press on its button, and the question mark that is left has the line for its hint and brings it back', () => {
    const first = [button()?.getAttribute('aria-label'), button()?.getAttribute('aria-expanded'), button()?.textContent]
    press()
    const closed = [line(), button()?.getAttribute('aria-label'), button()?.getAttribute('aria-expanded'), button()?.textContent, button()?.title]
    press()
    expect([first, closed, line() !== null]).toEqual([['Close this hint', 'true', '×'], [null, 'How to turn the diagram', 'false', '?', 'To turn the diagram, hold Alt and drag, or right-drag. Or drag the cube.'], true])
  })

  it('goes once a drag has turned the view: not at a drag that moves it, nor at a slip of the hand, nor at what a finger turns before the browser takes it to scroll the page', () => {
    turns(40, 'pan')
    turns(3)
    pointer('pointercancel', 'touch', window)
    turns(20)
    pointer('pointerdown', 'mouse', window)
    const before = line() !== null
    turns(12)
    expect([before, line()]).toEqual([true, null])
  })

  it('goes once the cube has turned the view, and hands the stage nothing once it is gone from the page', () => {
    act(() => handedToTheStage().cubeTurned?.())
    const after = line()
    act(() => root.unmount())
    expect([after, handedToTheStage().cubeTurned]).toEqual([null, undefined])
    root = createRoot(document.body)
  })

  it('goes by itself after a while where it was asked to, and then the question mark brings it back to stay; left alone it stands', () => {
    act(() => vi.advanceTimersByTime(LINE_LEAVES))
    const leftAlone = line() !== null
    // In the flat view it is not in sight, and its time does not run.
    act(() => useUI.getState().setViewMode('2d'))
    act(() => root.render(<TurnHint leaves />))
    act(() => vi.advanceTimersByTime(LINE_LEAVES))
    act(() => useUI.getState().setViewMode('3d'))
    act(() => vi.advanceTimersByTime(LINE_LEAVES - 1))
    const before = line() !== null
    act(() => vi.advanceTimersByTime(1))
    const after = line()
    press()
    act(() => vi.advanceTimersByTime(LINE_LEAVES))
    expect([leftAlone, before, after, line() !== null]).toEqual([true, true, null, true])
  })

  it('stays away in the flat view and back in 3D', () => {
    turns(12)
    act(() => useUI.getState().setViewMode('2d'))
    act(() => useUI.getState().setViewMode('3d'))
    expect(line()).toBeNull()
  })

  it('says it for a finger once one came down, and for a mouse once one is over the frame', () => {
    pointer('pointerdown', 'touch', window)
    const finger = line()
    pointer('pointermove', 'mouse', document.documentElement)
    expect([finger, line()?.includes('right-drag')]).toEqual(['To turn the diagram, drag one finger sideways. Or tap the cube.', true])
  })

  it('says how to go inside only while a shape of the open diagram holds a diagram', () => {
    const before = useDoc.getState().doc
    act(() => useDoc.getState().setDocument(drawingOfTwoLevels()))
    expect(line()).toMatch(/Or drag the cube\. Click a shape with a small mark in its corner to see inside it\.$/)
    pointer('pointerdown', 'touch', window)
    expect(line()).toMatch(/Tap a shape with a small mark/)
    act(() => useDoc.getState().setDocument(before))
    expect(line()).not.toContain('mark')
  })

  it('in a frame too low for both says unasked how to turn the view alone, and how to go inside too once the question mark is pressed', () => {
    act(() => useDoc.getState().setDocument(drawingOfTwoLevels()))
    const inside = () => line()?.includes('small mark') ?? null
    frameOf({ width: 868, height: ROOM_FOR_INSIDE_TOO })
    const high = inside()
    frameOf({ width: 868, height: ROOM_FOR_INSIDE_TOO - 1 })
    const low = inside()
    press()
    const hint = button()?.title.includes('small mark')
    press()
    expect([high, low, hint, inside()]).toEqual([true, false, true, true])
  })

  it('in a small frame waits to be asked, and in one with no room for the cube is not there', () => {
    frameOf({ width: ROOM_FOR_THE_LINE.width - 1, height: 400 })
    const narrow = [line(), button()?.textContent]
    frameOf({ width: 400, height: ROOM_FOR_THE_LINE.height - 1 })
    const low = line()
    press()
    const asked = line() !== null
    frameOf({ width: LEAST_FRAME_FOR_CUBE.width - 1, height: 400 })
    expect([narrow, low, asked, button()]).toEqual([[null, '?'], null, true, null])
  })

  it('is not drawn while the card of a shape stands, and is back once the card has gone', () => {
    const drawn = () => document.querySelector<HTMLElement>('[data-turn-hint]')?.parentElement?.style.visibility !== 'hidden'
    act(() => useCardStands.setState({ stands: true }))
    const under = drawn()
    act(() => useCardStands.setState({ stands: false }))
    const back = drawn()
    // The keyboard on its button keeps it: hidden, the button would lose the keyboard.
    vi.spyOn(Element.prototype, 'matches').mockImplementation((asked) => asked === ':focus-visible')
    act(() => button()?.focus())
    act(() => useCardStands.setState({ stands: true }))
    const held = [drawn(), document.activeElement === button()]
    act(() => useCardStands.setState({ stands: false }))
    vi.restoreAllMocks()
    expect([under, back, held]).toEqual([false, true, [true, true]])
  })

  it('lets every press but the one on its button through to the drawing', () => {
    const plate = document.querySelector<HTMLElement>('[data-turn-hint]')
    expect([plate?.parentElement?.style.pointerEvents, plate?.style.pointerEvents, button()?.style.pointerEvents]).toEqual(['none', '', 'auto'])
  })
})
