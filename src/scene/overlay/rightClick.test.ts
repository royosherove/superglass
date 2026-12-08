import { describe, expect, it } from 'vitest'
import { CLICK_TRAVEL } from '../../pointer/gestures'
import { CLICK_SLOP, createRightClickTracker } from './rightClick'
import type { PressEvent } from './rightClick'

function at(x: number, y: number, extra: Partial<PressEvent> = {}): PressEvent {
  return { pointerId: 1, button: 2, clientX: x, clientY: y, timeStamp: 0, ...extra }
}

describe('right-click tracker', () => {
  it('reports a click where the button came up', () => {
    const t = createRightClickTracker()
    expect(t.down(at(100, 100))).toBe(true)
    t.move(at(101, 102))
    expect(t.up(at(102, 101))).toEqual({ x: 102, y: 101 })
    expect(t.pressed()).toBe(false)
  })

  it('treats travel beyond the slop as a drag', () => {
    const t = createRightClickTracker()
    t.down(at(100, 100))
    expect(t.up(at(100 + CLICK_SLOP + 1, 100))).toBeNull()
  })

  it('remembers a drag even when the pointer comes back', () => {
    const t = createRightClickTracker()
    t.down(at(100, 100))
    t.move(at(160, 100))
    t.move(at(100, 100))
    expect(t.up(at(100, 100))).toBeNull()
  })

  it('ignores other buttons and other pointers', () => {
    const t = createRightClickTracker()
    expect(t.down(at(10, 10, { button: 0 }))).toBe(false)
    expect(t.up(at(10, 10, { button: 0 }))).toBeNull()

    t.down(at(10, 10))
    t.move(at(300, 300, { pointerId: 7 }))
    expect(t.up(at(10, 10, { pointerId: 7 }))).toBeNull()
    expect(t.up(at(10, 10))).toEqual({ x: 10, y: 10 })
  })

  it('drops a press that a left press interrupts', () => {
    const t = createRightClickTracker()
    t.down(at(10, 10))
    t.down(at(10, 10, { button: 0 }))
    expect(t.up(at(10, 10))).toBeNull()
  })

  it('forgets a cancelled press', () => {
    const t = createRightClickTracker()
    t.down(at(10, 10))
    t.cancel()
    expect(t.up(at(10, 10))).toBeNull()
  })

  it('owns the contextmenu event of its own press, on either platform', () => {
    const t = createRightClickTracker()
    expect(t.owns(0)).toBe(false)
    // macOS: the event arrives while the button is still down.
    t.down(at(10, 10, { timeStamp: 1000 }))
    expect(t.owns(1001)).toBe(true)
    // Windows / Linux: it arrives just after the button came up.
    t.up(at(10, 10, { timeStamp: 1100 }))
    expect(t.owns(1102)).toBe(true)
    // A later one (Ctrl-click on a Mac, the menu key) is someone else's.
    expect(t.owns(3000)).toBe(false)
  })
})

describe('the one figure of a click', () => {
  it('is the pointer’s: a press that travelled 4 px is a click, one of 5 px a drag', () => {
    expect(CLICK_SLOP).toBe(CLICK_TRAVEL)
    const t = createRightClickTracker()
    t.down(at(100, 100))
    expect(t.up(at(104, 100))).toEqual({ x: 104, y: 100 })
    t.down(at(100, 100))
    expect(t.up(at(105, 100))).toBeNull()
  })
})

describe('a press of another button that is a right press all the same', () => {
  const ctrlPress = (e: PressEvent) => e.button === 0 && e.ctrlKey === true

  it('is followed and answered when the button comes up in place', () => {
    const t = createRightClickTracker(CLICK_SLOP, ctrlPress)
    expect(t.down(at(100, 100, { button: 0, ctrlKey: true }))).toBe(true)
    expect(t.owns(0)).toBe(true)
    expect(t.up(at(101, 100, { button: 0, ctrlKey: true }))).toEqual({ x: 101, y: 100 })
  })

  it('opens nothing once it was dragged', () => {
    const t = createRightClickTracker(CLICK_SLOP, ctrlPress)
    t.down(at(100, 100, { button: 0, ctrlKey: true }))
    t.move(at(160, 130, { button: 0, ctrlKey: true }))
    expect(t.up(at(160, 130, { button: 0, ctrlKey: true }))).toBeNull()
  })

  it('leaves the plain left press alone, and a tracker made with no such press follows the right button only', () => {
    expect(createRightClickTracker(CLICK_SLOP, ctrlPress).down(at(100, 100, { button: 0 }))).toBe(false)
    expect(createRightClickTracker().down(at(100, 100, { button: 0, ctrlKey: true }))).toBe(false)
  })
})
