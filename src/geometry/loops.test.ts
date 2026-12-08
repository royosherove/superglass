import { describe, expect, it } from 'vitest'
import type { Vec2, Vec3 } from '../model/types'
import { keptBesideMoved, keptWithoutLoops, planOf, loopPlaces, movedEndLoopPlaces } from './loops'
import type { BentLine, LoopsWith } from './loops'

/**
 * Rule D's pure half (loops.ts) against a stand-in router: which bend points stay is held here; that the
 * document's router and the route of a carried end ask it is held where they do
 * (ui/connectors/handling/loops.test.ts, routing.point.test.ts).
 */

const at = (x: number, z: number): Vec3 => ({ x, y: 0, z })
const A: Vec2 = { x: 0, z: 0 }
const B: Vec2 = { x: 100, z: 0 }
const C: Vec2 = { x: 200, z: 0 }
const has = (bends: readonly Vec2[], p: Vec2): boolean => bends.some((b) => b.x === p.x && b.z === p.z)

/** A stand-in router whose line turns back once, at `place`, for as long as `loops` says so of the bend points. */
const turnsAt = (place: Vec2, loops: (bends: readonly Vec2[]) => boolean): LoopsWith => (bends) => (loops(bends) ? [{ ...place }] : [])

describe('where a route turns back on itself', () => {
  it('a leg that runs against the one before it, or against the one before a short leg, is a turn back; a wider turn is none', () => {
    expect(loopPlaces([at(0, 0), at(100, 0), at(60, 0), at(60, 50)], 28)).toEqual([{ x: 100, z: 0 }])
    expect(loopPlaces([at(0, 0), at(0, 40), at(28, 40), at(28, 0)], 28)).toEqual([{ x: 14, z: 40 }])
    expect(loopPlaces([at(0, 0), at(0, 40), at(29, 40), at(29, 0)], 28)).toEqual([])
    expect(loopPlaces([at(0, 0), at(0, 40), at(29, 40), at(29, 0)], 29)).toHaveLength(1)
  })

  it('the plan of a route takes points nearer than a unit for one place, and a point in a straight run for no corner', () => {
    const plan = planOf([at(0, 0), at(50, 0), at(100, 0), { x: 100, y: 80, z: 0.2 }, at(100, 60)])
    expect(plan.corners).toEqual([{ x: 0, z: 0 }, { x: 100, z: 0 }, { x: 100, z: 60 }])
    expect(plan.stations).toEqual([0, 100, 160])
  })
})

describe('where the line of a moved end turns back on itself and did not before', () => {
  const STUB = 28
  const BEND: Vec2 = { x: 300, z: 0 }
  /** East to the bend point and on, 100 units south into a shape: no turn back, by any count. */
  const was: BentLine = { points: [at(0, 0), at(300, 0), at(400, 0), at(400, 100)], bends: [BEND] }
  /** East to the bend point, 60 units south, and back west: two tracks 60 units apart. */
  const outAndBack = [at(0, 0), at(300, 0), at(300, 60), at(100, 60)]

  it('a line that runs out to a bend point and comes back beside itself turns back at that bend point, however wide the turn', () => {
    expect(loopPlaces(outAndBack, STUB)).toEqual([])
    expect(movedEndLoopPlaces({ points: outAndBack, bends: [BEND] }, was, STUB)).toEqual([BEND])
  })

  it("the same turn past no bend point the line still has is none: the router's own turn into a side", () => {
    expect(movedEndLoopPlaces({ points: outAndBack, bends: [] }, was, STUB)).toEqual([])
    expect(movedEndLoopPlaces({ points: outAndBack, bends: [{ x: 150, z: 0 }] }, was, STUB)).toEqual([])
  })

  it('a turn back no wider than the stub is one with no bend point near it, as for every line', () => {
    const hook = [at(0, 0), at(300, 0), at(300, 20), at(100, 20)]
    expect(movedEndLoopPlaces({ points: hook, bends: [] }, was, STUB)).toEqual(loopPlaces(hook, STUB))
    expect(loopPlaces(hook, STUB)).toEqual([{ x: 300, z: 10 }])
  })

  it('a hump the line had before the move is not said again: it begins at the corner it began at and runs on the way it ran', () => {
    const corners: Vec2[] = [{ x: 100, z: -80 }, { x: 200, z: -80 }]
    const hump: BentLine = { points: [at(0, 0), at(100, 0), at(100, -80), at(200, -80), at(200, 0), at(400, 0)], bends: corners }
    // The end moved on: the hump's far side is longer and ends elsewhere, and it is the hump a person drew.
    const movedOn = [at(0, 0), at(100, 0), at(100, -80), at(200, -80), at(200, 60), at(400, 60)]
    expect(movedEndLoopPlaces({ points: movedOn, bends: corners }, hump, STUB)).toEqual([])
    // Asked of a line that had no hump, the same line turns back at the hump's first corner.
    expect(movedEndLoopPlaces({ points: movedOn, bends: corners }, was, STUB)).toEqual([corners[0]])
  })

  it('a wide turn the line had is a new one once the move has squeezed it to a stub or less: a loop by the count of every line', () => {
    const corners: Vec2[] = [{ x: -300, z: 0 }, { x: -300, z: 100 }]
    // Before: west to a bend point, 100 units south to the next, and 60 back east into a shape.
    const hooked: BentLine = { points: [at(0, 0), at(-300, 0), at(-300, 100), at(-240, 100)], bends: corners }
    expect(movedEndLoopPlaces(hooked, hooked, STUB)).toEqual([])
    // After: from the first bend point the line steps 20 units south and comes back east beside itself.
    const squeezed: BentLine = { points: [at(0, 0), at(-300, 0), at(-300, 20), at(400, 20)], bends: [corners[0]] }
    expect(movedEndLoopPlaces(squeezed, hooked, STUB)).toEqual([{ x: -300, z: 10 }])
  })

  it('a turn back the move took away makes no room for a new one: what is kept is kept turn by turn, not by their number', () => {
    const bend: Vec2 = { x: 0, z: 20 }
    // Before: a dip of 10 units beside the shape at the moved end, one turn back by rule D's count.
    const dipped: BentLine = { points: [at(0, 0), at(0, 20), at(10, 20), at(10, -80)], bends: [bend] }
    expect(loopPlaces(dipped.points, STUB)).toHaveLength(1)
    // After: the dip is gone, and from the same bend point the line comes back the other way.
    const back: BentLine = { points: [at(0, 0), at(0, 20), at(-100, 20), at(-100, -80)], bends: [bend] }
    expect(movedEndLoopPlaces(back, dipped, STUB)).toEqual([bend])
    expect(movedEndLoopPlaces(dipped, dipped, STUB)).toEqual([])
  })
})

describe('the bend points a connector keeps so that its line does not turn back', () => {
  it('a line that turns back no more often than it did keeps every bend point, as copies', () => {
    const kept = keptWithoutLoops([A, B, C], turnsAt(B, () => true), 1)
    expect(kept).toEqual([A, B, C])
    expect(kept[0]).not.toBe(A)
  })

  it('the bend point nearest the first turn goes first', () => {
    expect(keptWithoutLoops([A, B, C], turnsAt(B, (bends) => has(bends, B)), 0)).toEqual([A, C])
  })

  it('named an end, the bend points go in the order the route passes them from that end', () => {
    const whileThree = turnsAt(B, (bends) => bends.length >= 3)
    expect(keptWithoutLoops([A, B, C], whileThree, 0, 'source')).toEqual([B, C])
    expect(keptWithoutLoops([A, B, C], whileThree, 0, 'target')).toEqual([A, B])
  })

  it('where one going does not lower the count the next goes too, and they are given up together', () => {
    expect(keptWithoutLoops([A, B, C], turnsAt(A, (bends) => bends.length >= 2), 0)).toEqual([C])
  })

  it('where the count never gets lower every bend point stays', () => {
    expect(keptWithoutLoops([A, B, C], turnsAt(A, () => true), 0)).toEqual([A, B, C])
  })
})

describe('beside an end that moved', () => {
  it('the bend points beside it go first', () => {
    const whileThree = turnsAt(A, (bends) => bends.length >= 3)
    expect(keptBesideMoved([A, B, C], whileThree, 0, 'target')).toEqual([A, B])
    expect(keptBesideMoved([A, B, C], whileThree, 0, 'source')).toEqual([B, C])
  })

  it('where none of them lowers the count the one nearest the turn is asked, as after a removal', () => {
    // Only with the middle one gone, and the other two there, does the line stop turning back.
    const untilMiddleGone = turnsAt(B, (bends) => has(bends, B) || bends.length < 2)
    expect(keptWithoutLoops([A, B, C], untilMiddleGone, 0, 'source')).toEqual([A, B, C])
    expect(keptBesideMoved([A, B, C], untilMiddleGone, 0, 'source')).toEqual([A, C])
  })
})
