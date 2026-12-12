import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { GONE_MS, GO_MS, GROW_MS, NO_RAY_MS, POP_MS, REST_MS, SLOW_FRAME_MS, SPECK, TURN_MS, TURN_RESTS_MS, TURN_STEP_MS } from './measures'
import { glideAt, goSize, grownPart, lastStep, nextStepIn, popSize, slowFrame, turnAngle, turnedAfter, turnRests, turns } from './motion'
import type { DrawnAt } from './place'

describe('how the small model comes and goes, by the clock', () => {
  it('it comes in 240 ms from nothing to its size, past it by a little and back', () => {
    expect(POP_MS).toBe(240)
    expect(popSize(0, false)).toBe(SPECK)
    const sizes = Array.from({ length: POP_MS }, (_, ms) => popSize(ms, false) ?? 1)
    const most = Math.max(...sizes)
    expect(most).toBeGreaterThan(1.05)
    expect(most).toBeLessThan(1.1)
    // Past its size in the second half, and back.
    expect(sizes.indexOf(most)).toBeGreaterThan(POP_MS / 2)
    expect(popSize(POP_MS - 1, false)).toBeCloseTo(1, 3)
    expect(popSize(POP_MS, false)).toBeNull()
    expect(popSize(60_000, false)).toBeNull()
  })

  it('it goes in 120 ms, faster toward the end, and is then off the stage', () => {
    expect(GO_MS).toBe(120)
    expect(goSize(0, false)).toBe(1)
    expect(goSize(60, false)).toBeCloseTo(0.75)
    expect(goSize(GO_MS - 1, false)).toBeGreaterThan(0)
    expect(goSize(GO_MS, false)).toBeNull()
    expect(goSize(60_000, false)).toBeNull()
  })

  it('it is never drawn at a size of nought', () => {
    expect(SPECK).toBeGreaterThan(0)
    expect(popSize(-5, false)).toBe(SPECK)
    expect(goSize(GO_MS - 0.001, false)).toBe(SPECK)
  })

  it('with less motion asked it is whole in one frame, does not turn, is grown in one frame and gone in one frame', () => {
    expect(popSize(0, true)).toBeNull()
    expect([grownPart(0, 1, 0, true), grownPart(1, 0, 0, true)]).toEqual([1, 0])
    expect(turns(popSize(0, true), true)).toBe(false)
    expect(goSize(0, true)).toBeNull()
  })

  it('on a slow stage it comes whole and is grown and gone in one frame, and its turn ends with the second slow step in a row', () => {
    expect(SLOW_FRAME_MS).toBe(50)
    expect([slowFrame(50), slowFrame(50.1)]).toEqual([false, true])
    // The movement that begins after a slow frame is handed that as less motion.
    expect(popSize(0, slowFrame(51))).toBeNull()
    expect(grownPart(0, 1, 0, slowFrame(51))).toBe(1)
    expect(goSize(0, slowFrame(51))).toBeNull()
    // One late frame does not stop a turn.
    expect([lastStep(51, 8), lastStep(8, 51), lastStep(51, 51)]).toEqual([false, false, true])
  })

  it('the pop is over before the model takes a press, and a going is over before a next rest falls due', () => {
    expect(POP_MS).toBeLessThanOrEqual(NO_RAY_MS)
    expect(GONE_MS + GO_MS).toBeLessThanOrEqual(REST_MS)
  })
})

describe('how the small model turns, by the clock', () => {
  it('it turns clockwise as seen from above, one turn in 20 seconds, and begins when it has come', () => {
    expect(TURN_MS).toBe(20_000)
    expect(turnAngle(0)).toBeCloseTo(0)
    expect(turnAngle(5000)).toBeCloseTo(-Math.PI / 2)
    expect(turnAngle(20_000)).toBeCloseTo(-2 * Math.PI)
    // A point east of the axis goes south first: +x toward +z, as three turns a thing by `rotation.y`.
    const east = new Vector3(1, 0, 0).applyAxisAngle(new Vector3(0, 1, 0), turnAngle(1000))
    expect(east.z).toBeGreaterThan(0)
    expect(east.x).toBeLessThan(1)
    // Not while it swells into place.
    expect([turns(popSize(100, false), false), turns(popSize(POP_MS, false), false)]).toEqual([false, true])
  })

  it('after a gap it turns on from the angle it had', () => {
    // Steps of 33 ms add what passed; a step that comes after a gap adds no more than a slow frame takes.
    expect(turnedAfter(1000, 33)).toBe(1033)
    expect(turnedAfter(1000, 0)).toBe(1000)
    expect(turnedAfter(1000, 600_000)).toBe(1000 + SLOW_FRAME_MS)
    expect(turnAngle(turnedAfter(1000, 600_000)) - turnAngle(1000)).toBeCloseTo((-2 * Math.PI * SLOW_FRAME_MS) / TURN_MS)
  })

  it('a step of the turn comes no sooner than 30 ms after the frame before began, and no sooner than three times what that frame took after it ended', () => {
    expect(TURN_STEP_MS).toBe(30)
    // After a frame of 4 ms: 26 ms after its end. After a frame of 9 ms: 27. After one of 20: 60.
    expect([nextStepIn(4), nextStepIn(9), nextStepIn(20)]).toEqual([26, 27, 60])
    // So the turn takes a quarter of the main thread at the most, whatever a frame costs.
    for (const took of [1, 7.5, 12, 40]) expect(took / (took + nextStepIn(took))).toBeLessThanOrEqual(0.25)
  })

  it('the turn rests once the pointer has not moved for a minute', () => {
    expect(TURN_RESTS_MS).toBe(60_000)
    expect([turnRests(59_999), turnRests(60_000)]).toEqual([false, true])
  })
})

describe('how the small model grows in hand, by the clock', () => {
  it('in hand it moves to its grown place in 180 ms, and back from wherever it is, with no jump', () => {
    expect(GROW_MS).toBe(180)
    expect(grownPart(0, 1, 0, false)).toBe(0)
    expect(grownPart(0, 1, 90, false)).toBeCloseTo(0.875)
    expect(grownPart(0, 1, GROW_MS, false)).toBe(1)
    // It slows down and never passes its grown place.
    const way = Array.from({ length: GROW_MS + 1 }, (_, ms) => grownPart(0, 1, ms, false))
    expect(way.every((part, ms) => part <= 1 && (ms === 0 || part >= way[ms - 1]))).toBe(true)
    // A hand that leaves half-way: back from where it is, in the same time.
    const half = grownPart(0, 1, 90, false)
    expect(grownPart(half, 0, 0, false)).toBe(half)
    expect(grownPart(half, 0, 90, false)).toBeCloseTo(half / 8)
    expect(grownPart(half, 0, GROW_MS, false)).toBe(0)
  })
})

describe('how the small model glides to another side of its shape, by the clock', () => {
  /** Where a model is drawn: its origin, its size, and its foot 10 units under its origin. */
  const drawnAt = (x: number, y: number, scale: number): DrawnAt => ({ position: { x, y, z: 0 }, scale, foot: { x, y: y - 10, z: 0 } })
  const OVER = drawnAt(0, 100, 0.2)
  const UNDER = drawnAt(40, -120, 0.3)
  /** How far along the straight way from `OVER` to `UNDER` a place is, by its height. */
  const partOf = (at: DrawnAt | null): number => ((at ?? UNDER).position.y - OVER.position.y) / (UNDER.position.y - OVER.position.y)

  it('when it takes another side it is where it was drawn, and after 180 ms it stands at its place and asks no further frame', () => {
    expect(glideAt(OVER, UNDER, 0, false)).toEqual(OVER)
    expect(glideAt(OVER, UNDER, GROW_MS - 1, false)).not.toBeNull()
    expect(glideAt(OVER, UNDER, GROW_MS, false)).toBeNull()
    expect(glideAt(OVER, UNDER, 10 * GROW_MS, false)).toBeNull()
  })

  it('it goes a straight way, place, size and foot together, slowing down as the growth in hand does, never past its place', () => {
    for (const ms of [GROW_MS / 4, GROW_MS / 2, (3 * GROW_MS) / 4]) {
      const at = glideAt(OVER, UNDER, ms, false)!
      const part = partOf(at)
      expect(part).toBeCloseTo(grownPart(0, 1, ms, false))
      expect(at.position.x).toBeCloseTo(40 * part)
      expect(at.scale).toBeCloseTo(0.2 + 0.1 * part)
      expect(at.foot).toEqual({ x: at.position.x, y: at.position.y - 10, z: 0 })
    }
    // After a quarter of the time it is past the middle of its way, after half of it seven eighths along.
    expect([GROW_MS / 4, GROW_MS / 2, (3 * GROW_MS) / 4].map((ms) => partOf(glideAt(OVER, UNDER, ms, false)))).toEqual([0.578125, 0.875, 0.984375])
    const way = Array.from({ length: GROW_MS + 1 }, (_, ms) => partOf(glideAt(OVER, UNDER, ms, false)))
    expect(way.every((part, ms) => part <= 1 && (ms === 0 || part >= way[ms - 1]))).toBe(true)
  })

  it('it ends where its place is in that frame: a place that moves while it glides is the place it goes to', () => {
    const lower = drawnAt(40, -220, 0.3)
    expect(glideAt(OVER, lower, GROW_MS / 2, false)?.position.y).toBeCloseTo(100 - 320 * 0.875)
  })

  it('a second change of side begins where it is drawn, with no jump', () => {
    const halfWay = glideAt(OVER, UNDER, GROW_MS / 2, false)!
    expect(glideAt(halfWay, OVER, 0, false)).toEqual(halfWay)
  })

  it('where less motion is asked it stands at its place at once', () => {
    expect(glideAt(OVER, UNDER, 0, true)).toBeNull()
  })
})
