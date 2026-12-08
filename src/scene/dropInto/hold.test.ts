import { describe, expect, it } from 'vitest'
import { createRest, DROP_HOLD_MS, dropSlop } from './hold'
import type { After, Point } from './hold'

/** A clock a test moves by hand: every call of `after` is kept until its time has come or it is taken back. */
function fakeClock(): { after: After; pass(ms: number): void; waiting(): number } {
  let now = 0
  let calls: Array<{ at: number; then: () => void }> = []
  return {
    after(ms, then) {
      const call = { at: now + ms, then }
      calls.push(call)
      return () => {
        calls = calls.filter((one) => one !== call)
      }
    },
    pass(ms) {
      now += ms
      const due = calls.filter((call) => call.at <= now)
      calls = calls.filter((call) => call.at > now)
      due.forEach((call) => call.then())
    },
    waiting: () => calls.length,
  }
}

/** Plays samples, each `[ms since the one before, x, y]`, then waits `after` ms: the points that were rested at. */
function rests(samples: ReadonlyArray<[number, number, number]>, after = 0, slop = dropSlop('mouse')): Point[] {
  const clock = fakeClock()
  const found: Point[] = []
  const rest = createRest(clock.after, slop, (at) => found.push(at))
  for (const [ms, x, y] of samples) {
    clock.pass(ms)
    rest.move({ x, y })
  }
  clock.pass(after)
  return found
}

describe('a dragged shape that rests', () => {
  it('rests where the pointer has been still for the whole time, and not a millisecond sooner', () => {
    expect(rests([[0, 100, 100]], DROP_HOLD_MS - 1)).toEqual([])
    expect(rests([[0, 100, 100]], DROP_HOLD_MS)).toEqual([{ x: 100, y: 100 }])
  })

  it('a tremble of 3 px is a rest, at the point the pointer stands at when its time is up', () => {
    const tremble: Array<[number, number, number]> = [[0, 100, 100], [100, 103, 100], [100, 100, 97], [100, 102, 102]]
    expect(rests(tremble, DROP_HOLD_MS - 300)).toEqual([{ x: 102, y: 102 }])
  })

  it('a hand that slows into its stop rests where it stopped, not where it began to slow', () => {
    const slowing: Array<[number, number, number]> = [[0, 60, 100], [16, 90, 100], [16, 96.5, 100], [16, 99.5, 100], [16, 100, 100]]
    expect(rests(slowing, DROP_HOLD_MS)).toEqual([{ x: 100, y: 100 }])
  })

  it('a hand that creeps a pixel at a time never rests', () => {
    const creep = Array.from({ length: 60 }, (_, i): [number, number, number] => [50, 100 + i, 100])
    expect(rests(creep)).toEqual([])
  })

  it('a pass across the stage never rests', () => {
    const pass = Array.from({ length: 40 }, (_, i): [number, number, number] => [16, 100 + i * 12, 100])
    expect(rests(pass)).toEqual([])
  })

  it('a move beyond the slop starts the clock anew: a second rest after moving on', () => {
    expect(rests([[0, 100, 100], [DROP_HOLD_MS, 300, 100]], DROP_HOLD_MS - 1)).toEqual([{ x: 100, y: 100 }])
    expect(rests([[0, 100, 100], [DROP_HOLD_MS, 300, 100]], DROP_HOLD_MS)).toEqual([{ x: 100, y: 100 }, { x: 300, y: 100 }])
  })

  it('rests once: a pointer that stays where it rested is not told again', () => {
    expect(rests([[0, 100, 100], [DROP_HOLD_MS, 101, 100]], 5 * DROP_HOLD_MS)).toEqual([{ x: 100, y: 100 }])
  })

  it('a finger may wander twice as far as a mouse', () => {
    const wander: Array<[number, number, number]> = [[0, 100, 100], [200, 107, 100]]
    expect(rests(wander, DROP_HOLD_MS - 200, dropSlop('touch'))).toEqual([{ x: 107, y: 100 }])
    expect(rests(wander, DROP_HOLD_MS - 200, dropSlop('mouse'))).toEqual([])
  })

  it('stopped, it leaves no call on the clock and rests no more until the next move', () => {
    const clock = fakeClock()
    const found: Point[] = []
    const rest = createRest(clock.after, 4, (at) => found.push(at))
    rest.move({ x: 1, y: 1 })
    rest.stop()
    expect(clock.waiting()).toBe(0)
    clock.pass(DROP_HOLD_MS)
    expect(found).toEqual([])
    rest.move({ x: 1, y: 1 })
    clock.pass(DROP_HOLD_MS)
    expect(found).toEqual([{ x: 1, y: 1 }])
  })
})
