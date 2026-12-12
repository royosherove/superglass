import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GRACE_MS } from '../chrome/toastTiming'
import { CARD_STAYS_MS, cardClock } from './clock'

/** The clock of the card, moved by the test runner's timers: no row waits. */

let ended = 0
const end = (): void => {
  ended += 1
}
/** A clock that goes: made, and let go of. */
function going() {
  const clock = cardClock(end)
  clock.hold(false)
  return clock
}

beforeEach(() => {
  ended = 0
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('the clock of the card', () => {
  it('stays ten seconds', () => {
    expect(CARD_STAYS_MS).toBe(10_000)
  })

  it('ends at ten seconds and not before, once', () => {
    going()
    vi.advanceTimersByTime(CARD_STAYS_MS - 1)
    expect(ended).toBe(0)
    vi.advanceTimersByTime(1)
    expect(ended).toBe(1)
    vi.advanceTimersByTime(CARD_STAYS_MS * 3)
    expect(ended).toBe(1)
  })

  it('stays ended: held and let go of after its end, it ends no second time', () => {
    const clock = going()
    vi.advanceTimersByTime(CARD_STAYS_MS)
    clock.hold(true)
    clock.hold(false)
    vi.advanceTimersByTime(CARD_STAYS_MS * 3)
    expect(ended).toBe(1)
  })

  it('stands until it is let go of: a clock that was made and is still held never ends', () => {
    cardClock(end)
    vi.advanceTimersByTime(CARD_STAYS_MS * 3)
    expect(ended).toBe(0)
  })

  it('stands while it is held and goes on from where it stood', () => {
    const clock = going()
    vi.advanceTimersByTime(4000)
    clock.hold(true)
    vi.advanceTimersByTime(60_000)
    expect(ended).toBe(0)
    expect(clock.left()).toBeCloseTo(0.6)
    clock.hold(false)
    vi.advanceTimersByTime(5999)
    expect(ended).toBe(0)
    vi.advanceTimersByTime(1)
    expect(ended).toBe(1)
  })

  it('goes on after a hold with never less than the grace of the messages', () => {
    const clock = going()
    vi.advanceTimersByTime(CARD_STAYS_MS - 200)
    clock.hold(true)
    clock.hold(false)
    expect(clock.left()).toBeCloseTo(GRACE_MS / CARD_STAYS_MS)
    vi.advanceTimersByTime(GRACE_MS - 1)
    expect(ended).toBe(0)
    vi.advanceTimersByTime(1)
    expect(ended).toBe(1)
  })

  it('says the share of its time that is left, for the bar: whole, half, none', () => {
    const clock = going()
    expect(clock.left()).toBe(1)
    vi.advanceTimersByTime(CARD_STAYS_MS / 2)
    expect(clock.left()).toBeCloseTo(0.5)
    vi.advanceTimersByTime(CARD_STAYS_MS / 2)
    expect(clock.left()).toBe(0)
  })

  it('is not moved by a hold that is said twice, nor by a letting go that is said twice', () => {
    const clock = going()
    vi.advanceTimersByTime(3000)
    clock.hold(false)
    clock.hold(true)
    clock.hold(true)
    vi.advanceTimersByTime(3000)
    clock.hold(false)
    clock.hold(false)
    vi.advanceTimersByTime(6999)
    expect(ended).toBe(0)
    vi.advanceTimersByTime(1)
    expect(ended).toBe(1)
  })
})
