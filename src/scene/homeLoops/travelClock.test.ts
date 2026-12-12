import { describe, expect, it } from 'vitest'
import { HOME_LOOP_TRAVEL } from './drawn'
import { createTravelClock, travelPace } from './travelClock'
import type { TravelClock } from './travelClock'

/** The clock of what travels round the loops: it goes by the watching while it plays, times the speed in use. */

const FRAME = 1 / 30

/** A clock that has begun to play: its first frame is behind it. */
function playing(speed = 1): TravelClock {
  const clock = createTravelClock()
  clock.step(true, speed, FRAME)
  return clock
}

/** Moves a clock on by this many frames of a thirtieth of a second while it plays. */
function watch(clock: TravelClock, frames: number, speed = 1): number {
  for (let frame = 0; frame < frames; frame++) clock.step(true, speed, FRAME)
  return clock.lap as number
}

describe('the clock of what travels round the loops', () => {
  it('a lap takes six seconds at speed 1', () => {
    expect(HOME_LOOP_TRAVEL).toMatchObject({ travellers: 3, lapSeconds: 6, mostPace: 4 })
    expect(watch(playing(), 90)).toBeCloseTo(0.5, 9)
    expect(watch(playing(), 179)).toBeCloseTo(179 / 180, 9)
  })

  it('once it plays, sixty steps of a thirtieth of a second move a traveller a third of a lap, and a step of nothing moves none', () => {
    const clock = playing()
    expect(watch(clock, 60)).toBeCloseTo(1 / 3, 9)
    const stood = clock.lap
    clock.step(true, 1, 0)
    expect(clock.lap).toBe(stood)
  })

  it('at 2x a lap takes half the time, and over 4x no less', () => {
    expect(watch(playing(2), 45, 2)).toBeCloseTo(0.5, 9)
    expect(watch(playing(0.25), 360, 0.25)).toBeCloseTo(0.5, 9)
    // A second and a half a lap at 4x; a run at 16x and a file that asks for 100 go no faster.
    expect(watch(playing(4), 15, 4)).toBeCloseTo(1 / 3, 9)
    expect(watch(playing(16), 15, 16)).toBeCloseTo(1 / 3, 9)
    expect(watch(playing(100), 15, 100)).toBeCloseTo(1 / 3, 9)
    expect([0.25, 1, 2, 4, 8, 16, 100].map(travelPace)).toEqual([0.25, 1, 2, 4, 4, 4, 4])
  })

  it('a speed that is no number moves nothing, and no number that is not finite is written', () => {
    for (const speed of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -2]) {
      expect(travelPace(speed)).toBe(0)
      expect(watch(playing(speed), 30, speed)).toBe(0)
    }
    const clock = playing()
    watch(clock, 7)
    const stood = clock.lap
    for (const delta of [Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      clock.step(true, 1, delta)
      expect(Number.isFinite(clock.lap)).toBe(true)
    }
    // A frame whose time is no number, has no end or runs backwards adds nothing.
    expect(clock.lap).toBe(stood)
  })

  it('when it begins to play the travellers stand at their first places', () => {
    const clock = createTravelClock()
    expect(clock.lap).toBeNull()
    // The first frame may bring all the time that the stage slept: it adds nothing.
    clock.step(true, 1, 40)
    expect(clock.lap).toBe(0)
    watch(clock, 50)
    clock.step(false, 1, FRAME)
    expect(clock.lap).toBeNull()
    // It begins anew each time it begins to play.
    clock.step(true, 1, FRAME)
    expect(clock.lap).toBe(0)
  })

  it('while nothing plays the clock says nothing, however many frames pass', () => {
    const clock = createTravelClock()
    for (let frame = 0; frame < 20; frame++) clock.step(false, 1, FRAME)
    expect(clock.lap).toBeNull()
  })

  it('a frame that took longer than a tenth of a second counts as a tenth', () => {
    const clock = playing()
    clock.step(true, 1, 3)
    expect(clock.lap).toBeCloseTo(0.1 / 6, 9)
  })

  it('in a story the travellers go on while a step rests: the clock is handed no time of a run', () => {
    // Whatever the run does with its own time, the clock goes on by the frames that are watched, lap after lap.
    const clock = playing()
    expect(watch(clock, 180 + 45)).toBeCloseTo(0.25, 9)
    expect(clock.step).toHaveLength(3)
  })
})
