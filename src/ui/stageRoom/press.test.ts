// @vitest-environment jsdom
import type { RootStore } from '@react-three/fiber'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bridge } from '../../scene/bridge'
import { hearPresses } from './press'

let canvas: HTMLCanvasElement
let bar: HTMLElement
let stop: () => void
const heard = { pressedAt: vi.fn(), heldOffCanvas: vi.fn(), pointerMoved: vi.fn(), letGoAt: vi.fn() }
/** The stage's corner in the window, for these cases. */
const CORNER = { x: 52, y: 80 }

/** A pointer's event as the browser sends it: jsdom has no PointerEvent, and none of its own offsets. */
function pointer(type: string, at: { offsetX: number; offsetY: number } | { clientX: number; clientY: number }): Event {
  return Object.assign(new Event(type, { bubbles: true }), at)
}

beforeEach(() => {
  document.body.innerHTML = '<canvas></canvas><div role="toolbar"></div>'
  canvas = document.querySelector('canvas') as HTMLCanvasElement
  bar = document.querySelector('[role="toolbar"]') as HTMLElement
  bridge.store = { getState: () => ({ gl: { domElement: canvas } }) } as unknown as RootStore
  heard.pressedAt.mockClear()
  heard.heldOffCanvas.mockClear()
  heard.pointerMoved.mockClear()
  heard.letGoAt.mockClear()
  stop = hearPresses(heard, (move) => ({ x: move.clientX - CORNER.x, y: move.clientY - CORNER.y }))
})

afterEach(() => {
  stop()
  bridge.store = null
})

describe('the press on the drawing, told to the room', () => {
  it('tells a press on the canvas where it fell, in pixels of the stage', () => {
    canvas.dispatchEvent(pointer('pointerdown', { offsetX: 460, offsetY: 230 }))
    expect(heard.pressedAt).toHaveBeenCalledWith({ x: 460, y: 230 })
  })

  it('hears it before the canvas’s own listener does: the room knows of the press before the selection it makes', () => {
    const order: string[] = []
    heard.pressedAt.mockImplementation(() => order.push('room'))
    canvas.addEventListener('pointerdown', () => order.push('canvas'))
    canvas.dispatchEvent(pointer('pointerdown', { offsetX: 1, offsetY: 1 }))
    expect(order).toEqual(['room', 'canvas'])
  })

  it('ends the hold as a letting go does when a touch is cancelled or the window loses the keyboard: the room never hears that hand let go', () => {
    bar.dispatchEvent(pointer('pointercancel', { offsetX: 5, offsetY: 5 }))
    expect(heard.letGoAt).toHaveBeenCalledExactlyOnceWith(null)
    window.dispatchEvent(new Event('blur'))
    expect(heard.letGoAt).toHaveBeenCalledTimes(2)
    stop()
    window.dispatchEvent(new Event('blur'))
    expect(heard.letGoAt).toHaveBeenCalledTimes(2)
  })

  it('tells no press on a bar or a card of the stage: only the canvas is the drawing', () => {
    bar.dispatchEvent(pointer('pointerdown', { offsetX: 5, offsetY: 5 }))
    expect(heard.pressedAt).not.toHaveBeenCalled()
    // The room is told that a hand holds something of the page: it does not rest until it is let go.
    expect(heard.heldOffCanvas).toHaveBeenCalledOnce()
  })

  it('tells every move of the pointer, wherever it is, with the place the move itself says, in pixels of the stage', () => {
    bar.dispatchEvent(pointer('pointermove', { clientX: 57, clientY: 85 }))
    canvas.dispatchEvent(pointer('pointermove', { clientX: 352, clientY: 200 }))
    expect(heard.pointerMoved.mock.calls).toEqual([[{ x: 5, y: 5 }], [{ x: 300, y: 120 }]])
  })

  it('tells the move before the stage’s own handler has heard it: what that handler writes is not yet the pointer', () => {
    const order: string[] = []
    heard.pointerMoved.mockImplementation(() => order.push('room'))
    canvas.addEventListener('pointermove', () => order.push('stage'))
    canvas.dispatchEvent(pointer('pointermove', { clientX: 352, clientY: 200 }))
    expect(order).toEqual(['room', 'stage'])
  })

  it('tells where the hand is let go, wherever it is, in pixels of the stage', () => {
    document.body.dispatchEvent(pointer('pointerup', { clientX: 639, clientY: 346 }))
    expect(heard.letGoAt).toHaveBeenCalledExactlyOnceWith({ x: 587, y: 266 })
  })

  it('tells where the hand is let go on the canvas by the event’s own place: no reading of the page is needed', () => {
    canvas.dispatchEvent(pointer('pointerup', { offsetX: 587, offsetY: 266 }))
    expect(heard.letGoAt).toHaveBeenCalledExactlyOnceWith({ x: 587, y: 266 })
  })

  it('hears nothing once it has stopped', () => {
    stop()
    canvas.dispatchEvent(pointer('pointerdown', { offsetX: 460, offsetY: 230 }))
    canvas.dispatchEvent(pointer('pointermove', { offsetX: 461, offsetY: 230 }))
    expect(heard.pressedAt).not.toHaveBeenCalled()
    expect(heard.pointerMoved).not.toHaveBeenCalled()
  })
})
