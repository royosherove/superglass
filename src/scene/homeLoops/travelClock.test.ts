import { describe, expect, it } from 'vitest'
import { HOME_LOOP_TRAVEL } from './drawn'
import { createTravelClock, travelPace } from './travelClock'
import type { TravelClock } from './travelClock'

/** The clock of what travels round the loops: it goes by the watching while it plays, and says to a loop how far round its own lap that brings it. */

const FRAME = 1 / 30
/** The seconds of the lap that the rows watch, and the least that a lap takes at any speed. */
const SIX = HOME_LOOP_TRAVEL.lapSeconds
const { leastLap } = HOME_LOOP_TRAVEL

/** A clock that has begun to play: its first frame is behind it. */
function playing(speed = 1): TravelClock {
  const clock = createTravelClock()
  clock.step(true, speed, FRAME)
  return clock
}

/** Moves a clock on by this many frames of a thirtieth of a second while it plays: how much of a lap of six seconds is then behind. */
function watch(clock: TravelClock, frames: number, speed = 1): number {
  for (let frame = 0; frame < frames; frame++) clock.step(true, speed, FRAME)
  return clock.lapOf(SIX)
}

describe('the clock of what travels round the loops', () => {
  it('a loop of a lap of six seconds is round in six seconds at speed 1', () => {
    expect(HOME_LOOP_TRAVEL).toMatchObject({ travellers: 3, lapSeconds: 6, mostPace: 4 })
    expect(watch(playing(), 90)).toBeCloseTo(0.5, 9)
    expect(watch(playing(), 179)).toBeCloseTo(179 / 180, 9)
  })

  it('a loop of fewer seconds is further round its lap after the same watching, each by its own seconds', () => {
    const clock = playing()
    watch(clock, 60)
    expect(clock.lapOf(4)).toBeCloseTo(0.5, 9)
    expect(clock.lapOf(8)).toBeCloseTo(0.25, 9)
    expect(clock.lapOf(16)).toBeCloseTo(0.125, 9)
    // A lap that is over begins again: three seconds are a lap and a half of two.
    watch(clock, 30)
    expect(clock.lapOf(2)).toBeCloseTo(0.5, 9)
  })

  it('once it plays, sixty steps of a thirtieth of a second move a traveller a third of a lap, and a step of nothing moves none', () => {
    const clock = playing()
    expect(watch(clock, 60)).toBeCloseTo(1 / 3, 9)
    const stood = clock.lapOf(SIX)
    clock.step(true, 1, 0)
    expect(clock.lapOf(SIX)).toBe(stood)
  })

  it('at 2x every lap takes half its seconds, and over 4x no less', () => {
    expect(watch(playing(2), 45, 2)).toBeCloseTo(0.5, 9)
    expect(playingFor(45, 2).lapOf(12)).toBeCloseTo(0.25, 9)
    expect(watch(playing(0.25), 360, 0.25)).toBeCloseTo(0.5, 9)
    // A second and a half a lap at 4x; a run at 16x and a file that asks for 100 go no faster.
    expect(watch(playing(4), 15, 4)).toBeCloseTo(1 / 3, 9)
    expect(watch(playing(16), 15, 16)).toBeCloseTo(1 / 3, 9)
    expect(watch(playing(100), 15, 100)).toBeCloseTo(1 / 3, 9)
    expect([0.25, 1, 2, 4, 8, 16, 100].map(travelPace)).toEqual([0.25, 1, 2, 4, 4, 4, 4])
  })

  it('no speed makes a lap quicker than the least: at 4x a loop of two seconds is round in the least, and after a change of speed it goes on from where it stood', () => {
    expect(leastLap).toBeLessThan(2)
    // Half of the least watched at 4x: half a lap, where a quarter of two seconds would have been a lap and more.
    const frames = Math.round((leastLap / 2) * 30)
    const clock = playingFor(frames, 4)
    expect(clock.lapOf(2)).toBeCloseTo(frames / 30 / leastLap, 9)
    // A loop whose lap at that speed is still over the least keeps its own seconds.
    expect(clock.lapOf(4 * leastLap + 4)).toBeCloseTo((frames / 30) * 4 / (4 * leastLap + 4), 9)
    // Slower again, the loop moves on by the one frame and does not leap.
    const stood = clock.lapOf(2)
    clock.step(true, 1, FRAME)
    expect(clock.lapOf(2) - stood).toBeCloseTo(FRAME / 2, 9)
    clock.step(true, 0.25, FRAME)
    expect(clock.lapOf(2) - stood).toBeCloseTo(FRAME / 2 + FRAME / 8, 9)
  })

  it('a speed that is no number moves nothing, and no number that is not finite is written', () => {
    for (const speed of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -2]) {
      expect(travelPace(speed)).toBe(0)
      expect(watch(playing(speed), 30, speed)).toBe(0)
    }
    const clock = playing()
    watch(clock, 7)
    const stood = clock.lapOf(SIX)
    for (const delta of [Number.NaN, Number.POSITIVE_INFINITY, -1]) {
      clock.step(true, 1, delta)
      expect(Number.isFinite(clock.lapOf(SIX))).toBe(true)
    }
    // A frame whose time is no number, has no end or runs backwards adds nothing.
    expect(clock.lapOf(SIX)).toBe(stood)
  })

  it('when it begins to play the travellers stand at their first places', () => {
    const clock = createTravelClock()
    expect(clock.plays).toBe(false)
    // The first frame may bring all the time that the stage slept: it adds nothing.
    clock.step(true, 1, 40)
    expect(clock.plays).toBe(true)
    expect([2, SIX, 16].map(clock.lapOf)).toEqual([0, 0, 0])
    watch(clock, 50)
    clock.step(false, 1, FRAME)
    expect(clock.plays).toBe(false)
    // It begins anew each time it begins to play.
    clock.step(true, 1, FRAME)
    expect([2, SIX, 16].map(clock.lapOf)).toEqual([0, 0, 0])
  })

  it('while nothing plays the clock says nothing, however many frames pass', () => {
    const clock = createTravelClock()
    for (let frame = 0; frame < 20; frame++) clock.step(false, 1, FRAME)
    expect(clock.plays).toBe(false)
    expect(clock.lapOf(SIX)).toBe(0)
  })

  it('a frame that took longer than a tenth of a second counts as a tenth', () => {
    const clock = playing()
    clock.step(true, 1, 3)
    expect(clock.lapOf(SIX)).toBeCloseTo(0.1 / 6, 9)
  })

  it('in a story the travellers go on while a step rests: the clock is handed no time of a run', () => {
    // Whatever the run does with its own time, the clock goes on by the frames that are watched, lap after lap.
    const clock = playing()
    expect(watch(clock, 180 + 45)).toBeCloseTo(0.25, 9)
    expect(clock.step).toHaveLength(3)
  })

  it('the seconds watched at several speeds add up, each at its own speed, however the speeds take turns', () => {
    const clock = playing()
    for (let round = 0; round < 500; round++) for (const speed of [0.25, 0.5, 1, 2, 4, 16]) clock.step(true, speed, FRAME)
    // 500 frames at each of five paces (16x goes as 4x): a loop of six seconds has gone this far, to a part in a million.
    const seconds = 500 * FRAME * (0.25 + 0.5 + 1 + 2 + 4 + 4)
    expect(clock.lapOf(SIX)).toBeCloseTo((seconds / 6) % 1, 6)
  })
})

/** A clock that has played for this many frames at one speed. */
function playingFor(frames: number, speed: number): TravelClock {
  const clock = playing(speed)
  watch(clock, frames, speed)
  return clock
}
