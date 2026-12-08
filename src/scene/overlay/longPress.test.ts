import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLongPressTracker, LONG_PRESS_MS, LONG_PRESS_SLOP } from './longPress'
import type { HoldEvent } from './longPress'

function finger(patch: Partial<HoldEvent> = {}): HoldEvent {
  return { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, clientX: 200, clientY: 120, timeStamp: 0, ...patch }
}

describe('a finger held still on the stage', () => {
  let held: Array<{ x: number; y: number }> = []
  const tracker = () => createLongPressTracker((at) => held.push(at))

  beforeEach(() => {
    vi.useFakeTimers()
    held = []
  })
  afterEach(() => vi.useRealTimers())

  it('asks for the menu where it went down, once it has been held long enough', () => {
    const t = tracker()
    expect(t.down(finger())).toBe(true)
    vi.advanceTimersByTime(LONG_PRESS_MS - 1)
    expect(held).toEqual([])
    vi.advanceTimersByTime(1)
    expect(held).toEqual([{ x: 200, y: 120 }])
    expect(t.holding()).toBe(false)
    // Once only, however long it stays down.
    vi.advanceTimersByTime(5000)
    expect(held).toHaveLength(1)
  })

  it('works for a pen, and leaves a mouse alone', () => {
    const t = tracker()
    expect(t.down(finger({ pointerType: 'pen' }))).toBe(true)
    t.cancel()
    expect(t.down(finger({ pointerType: 'mouse' }))).toBe(false)
    vi.advanceTimersByTime(LONG_PRESS_MS * 2)
    expect(held).toEqual([])
  })

  it('is a tap when the finger lifts first', () => {
    const t = tracker()
    t.down(finger())
    vi.advanceTimersByTime(200)
    t.up(finger({ timeStamp: 200 }))
    vi.advanceTimersByTime(LONG_PRESS_MS)
    expect(held).toEqual([])
  })

  it('is a drag when the finger travels, but a finger is never perfectly still', () => {
    const t = tracker()
    t.down(finger())
    t.move(finger({ clientX: 200 + LONG_PRESS_SLOP - 1 }))
    expect(t.holding()).toBe(true)
    t.move(finger({ clientX: 200 + LONG_PRESS_SLOP + 1 }))
    expect(t.holding()).toBe(false)
    vi.advanceTimersByTime(LONG_PRESS_MS)
    expect(held).toEqual([])
  })

  it('ignores another pointer moving, and gives way to a second finger', () => {
    const t = tracker()
    t.down(finger())
    t.move(finger({ pointerId: 9, clientX: 900 }))
    expect(t.holding()).toBe(true)
    // A second finger joins: that is a pinch, not a long press.
    expect(t.down(finger({ pointerId: 8, isPrimary: false, clientX: 400 }))).toBe(false)
    vi.advanceTimersByTime(LONG_PRESS_MS)
    expect(held).toEqual([])
  })

  it('is forgotten when the press is cancelled', () => {
    const t = tracker()
    t.down(finger())
    t.cancel()
    vi.advanceTimersByTime(LONG_PRESS_MS)
    expect(held).toEqual([])
  })

  it("knows the browser's own event for a press it has answered, held or just lifted", () => {
    const t = tracker()
    t.down(finger())
    // Not answered yet: the browser's event is the one that opens the menu.
    expect(t.owns(300)).toBe(false)
    vi.advanceTimersByTime(LONG_PRESS_MS)
    expect(t.owns(520)).toBe(true)
    expect(t.owns(4000)).toBe(true)
    t.up(finger({ timeStamp: 5000 }))
    expect(t.owns(5200)).toBe(true)
    expect(t.owns(5600)).toBe(false)
    // The next press starts clean.
    t.down(finger({ timeStamp: 5100 }))
    expect(t.owns(5150)).toBe(false)
  })
})
