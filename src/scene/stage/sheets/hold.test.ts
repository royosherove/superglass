import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHoldTracker, HOLD_MS, HOLD_SLOP } from './hold'
import type { PressEvent } from './hold'

const press = (x = 100, y = 100, extra: Partial<PressEvent> = {}): PressEvent => ({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: y, ...extra })

describe('press and hold a layer: the timing', () => {
  let log: string[] = []
  const tracker = () =>
    createHoldTracker<string>({
      begin: (target) => log.push(`begin ${target}`),
      end: (target, at) => log.push(at ? `end ${target} at ${at.x},${at.y}` : `end ${target}, lost`),
    })

  beforeEach(() => {
    log = []
    vi.useFakeTimers()
  })
  afterEach(() => vi.useRealTimers())

  it('is 350 ms and 4 px', () => {
    expect(HOLD_MS).toBe(350)
    expect(HOLD_SLOP).toBe(4)
  })

  it('begins when the button has been down for 350 ms, and not a moment before', () => {
    const hold = tracker()
    expect(hold.down(press(), 'agents')).toBe(true)
    vi.advanceTimersByTime(HOLD_MS - 1)
    expect(log).toEqual([])
    expect(hold.held()).toBeNull()
    vi.advanceTimersByTime(1)
    expect(log).toEqual(['begin agents'])
    expect(hold.held()).toBe('agents')
  })

  it('a press let go before then is the click it always was: nothing begins, nothing ends', () => {
    const hold = tracker()
    hold.down(press(), 'agents')
    vi.advanceTimersByTime(200)
    expect(hold.up(press())).toBe('press')
    vi.advanceTimersByTime(1000)
    expect(log).toEqual([])
    expect(hold.watching()).toBe(false)
  })

  it('a press that moves 4 px before the time is up is a drag, never a hold', () => {
    const hold = tracker()
    hold.down(press(100, 100), 'agents')
    vi.advanceTimersByTime(100)
    hold.move(press(100, 104))
    vi.advanceTimersByTime(1000)
    expect(log).toEqual([])
    expect(hold.held()).toBeNull()
    expect(hold.up(press(100, 140))).toBeNull()
  })

  it('a press that moves less than 4 px is still held', () => {
    const hold = tracker()
    hold.down(press(100, 100), 'agents')
    hold.move(press(102, 102))
    vi.advanceTimersByTime(HOLD_MS)
    expect(log).toEqual(['begin agents'])
  })

  it('once it has begun the pointer goes where it likes, and letting go ends it where the pointer is', () => {
    const hold = tracker()
    hold.down(press(100, 100), 'agents')
    vi.advanceTimersByTime(HOLD_MS)
    hold.move(press(180, 40))
    expect(hold.held()).toBe('agents')
    expect(hold.up(press(180, 40))).toBe('hold')
    expect(log).toEqual(['begin agents', 'end agents at 180,40'])
    expect(hold.held()).toBeNull()
  })

  it('a hold that is lost ends with nowhere to keep it', () => {
    const hold = tracker()
    hold.down(press(), 'agents')
    vi.advanceTimersByTime(HOLD_MS)
    hold.cancel()
    expect(log).toEqual(['begin agents', 'end agents, lost'])
    // and a press that is lost before it became a hold ends with nothing said
    hold.down(press(), 'tools')
    hold.cancel()
    vi.advanceTimersByTime(1000)
    expect(log).toEqual(['begin agents', 'end agents, lost'])
  })

  it('times only the main button of a mouse: a finger or a pen held still asks for the menu, as before', () => {
    const hold = tracker()
    expect(hold.down(press(1, 1, { pointerType: 'touch' }), 'agents')).toBe(false)
    expect(hold.down(press(1, 1, { pointerType: 'pen' }), 'agents')).toBe(false)
    expect(hold.down(press(1, 1, { button: 2 }), 'agents')).toBe(false)
    vi.advanceTimersByTime(1000)
    expect(log).toEqual([])
  })

  it('is not ended by another pointer', () => {
    const hold = tracker()
    hold.down(press(), 'agents')
    vi.advanceTimersByTime(HOLD_MS)
    expect(hold.up(press(0, 0, { pointerId: 2 }))).toBeNull()
    expect(hold.held()).toBe('agents')
  })
})
