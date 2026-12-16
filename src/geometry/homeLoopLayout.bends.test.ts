import { describe, expect, it } from 'vitest'
import { HOME_LOOP_BENDS, putHomeLoop } from '../model/homeLoop'
import type { ArchDocument, HomeLoop, HomeLoopBendPoint } from '../model/types'
import { HOME_LOOP_RULES, layoutHomeLoops, ringPoint, ringRun, shownSpans, stretchesBetween } from './homeLoopLayout'
import type { LaidHomeLoop } from './homeLoopLayout'
import { drawingOf, movedTo, passing } from './testing/homeLoops'
import type { Placed } from './testing/homeLoops'

/** Where the line of a loop lies whose sides are bent by points (`outBends`, `backBends`). */

const HOME: Placed = { id: 'h', x: 0, z: 0 }
const EAST: Placed = { id: 'e', x: 400, z: 0 }
const WAY_OUT = Math.PI
const WAY_BACK = 2 * Math.PI
const DEGREE = Math.PI / 180

/** The same drawing, its shapes the very objects, whose loop `id` holds this beside its keys. */
function holding(doc: ArchDocument, held: Partial<HomeLoop>, id = 'h>e'): ArchDocument {
  const after = { ...doc }
  putHomeLoop(after, { ...(doc.loops?.[id] as HomeLoop), ...held })
  return after
}
const plain = (shapes: Placed[] = [HOME, EAST]): ArchDocument => drawingOf(shapes, [[shapes[0].id, shapes[1].id]])
const laid = (doc: ArchDocument, id = 'h>e'): LaidHomeLoop => layoutHomeLoops(doc).get(id) as LaidHomeLoop
/** How far from the straight way between its tips the line of a laid loop lies at an angle. */
const acrossAt = (one: LaidHomeLoop, a: number): number => {
  const { x, z } = ringPoint(one, a)
  return Math.abs((x - one.centre.x) * one.across.x + (z - one.centre.z) * one.across.z)
}
const numbersOf = (one: LaidHomeLoop): number[] => [one.centre, one.along, one.across, one.homeTip, one.endTip].flatMap((v) => [v.x, v.z]).concat(one.rx, one.ry, one.length, one.natural, one.bend?.longer ?? 1, ...(one.bend?.knots ?? []).flatMap((knot) => [knot.a, knot.width]))

describe('a side of a loop that one point bends', () => {
  // A loop with half its length 232 that says no width, one point at a third of its way out, pulled 60 further out than the plain side lies there.
  const long = () => plain([HOME, { ...EAST, x: 536 }])
  const was = laid(long())
  const at = 1 / 3
  const there = WAY_OUT + Math.acos(1 - 2 * at)
  const by = (acrossAt(was, there) + 60) / acrossAt(was, there)
  const bent = laid(holding(long(), { outBends: [{ at, by }] }))
  const further = (a: number) => acrossAt(bent, a) - acrossAt(was, a)

  it('the loop is the one of the numbers: half its length 232, half its width 134.56, the plain side 126.864 from the straight way at the point', () => {
    expect([was.rx, was.ry.toFixed(2)]).toEqual([232, '134.56'])
    expect(acrossAt(was, there)).toBeCloseTo(126.864, 3)
  })

  it('the line lies further out by 31.6 at 45 degrees, by 60.0 at the point, by 58.3 at the middle of the side and by 16.6 at 135 degrees', () => {
    const numbers = [WAY_OUT + 45 * DEGREE, there, WAY_OUT + 90 * DEGREE, WAY_OUT + 135 * DEGREE].map((a) => further(a).toFixed(1))
    expect(numbers).toEqual(['31.6', '60.0', '58.3', '16.6'])
  })

  it('the factor is furthest from 1 at the point, and the distance itself is greatest a little after it', () => {
    const factor = (a: number) => acrossAt(bent, a) / acrossAt(was, a)
    for (let step = 1; step < 180; step++) expect(factor(WAY_OUT + step * DEGREE)).toBeLessThanOrEqual(by + 1e-12)
    expect(factor(there)).toBeCloseTo(by, 12)
    expect(further(WAY_OUT + 78 * DEGREE).toFixed(1)).toBe('61.4')
  })

  it('the other side and both tips lie to the number where they lay, and the loop is as long and as wide as it was', () => {
    for (let step = 0; step <= 180; step++) expect(ringPoint(bent, WAY_BACK + step * DEGREE)).toEqual(ringPoint(was, WAY_BACK + step * DEGREE))
    expect(ringPoint(bent, WAY_OUT)).toEqual(ringPoint(was, WAY_OUT))
    const { bend, ...frame } = bent
    expect(frame).toEqual(was)
    expect(bend?.longer).toBeGreaterThan(1)
  })

  it('the line has no corner: where it runs turns by less than three degrees from one degree of the side to the next', () => {
    let before = ringRun(bent, WAY_OUT)
    for (let step = 1; step <= 180; step++) {
      const run = { ...ringRun(bent, WAY_OUT + step * DEGREE) }
      const turn = Math.abs(Math.atan2(before.x * run.z - before.z * run.x, before.x * run.x + before.z * run.z))
      expect(turn).toBeLessThan(3 * DEGREE)
      before = run
    }
  })

  it('the bend names the point: its trip, its place in the list and its angle, with empty lists of shapes', () => {
    expect(bent.bend).toMatchObject({ out: [], back: [], points: [{ trip: 'out', place: 0, a: there }] })
    expect(bent.bend?.knots).toEqual([{ a: WAY_OUT, width: 1 }, { a: there, width: by }, { a: WAY_BACK, width: 1 }, { a: WAY_BACK + Math.PI, width: 1 }])
  })

  it('a point of the way back stands as far from the tip at the end as one of the way out from the tip at the home', () => {
    const back = laid(holding(long(), { backBends: [{ at, by }] }))
    expect(back.bend?.points).toEqual([{ trip: 'back', place: 0, a: WAY_BACK + Math.acos(1 - 2 * at) }])
    expect(acrossAt(back, WAY_BACK + Math.acos(1 - 2 * at)) - acrossAt(was, there)).toBeCloseTo(60, 9)
  })
})

describe('what a point does not do', () => {
  const points: HomeLoopBendPoint[] = [{ at: 0.3, by: 3 }, { at: 0.7, by: 0.4 }]

  it('a loop that says no point has the entry of before, key for key, and no bend', () => {
    expect(Object.keys(laid(plain()))).toEqual(['id', 'home', 'end', 'centre', 'along', 'across', 'rx', 'length', 'natural', 'homeTip', 'endTip', 'ry', 'crowded', 'crowdedBy', 'crowdedAt', 'unseen'])
    const through = passing(drawingOf([HOME, EAST, { id: 'p', x: 200, z: -200 }], [['h', 'e']]), 'h>e', 'h', ['p'])
    expect(Object.keys(laid(through).bend ?? {})).toEqual(['knots', 'out', 'back', 'longer'])
  })

  it('it sizes no loop and moves no neighbour: width, room and what shows are those of the plain loop', () => {
    const shapes: Placed[] = [HOME, EAST, { id: 'n', x: 380, z: -160 }]
    const two = drawingOf(shapes, [['h', 'e'], ['h', 'n']])
    const bentTwo = layoutHomeLoops(holding(two, { outBends: points, backBends: points }))
    for (const [id, was] of layoutHomeLoops(two)) {
      const { bend, ...now } = bentTwo.get(id) as LaidHomeLoop
      expect(now).toEqual(was)
      expect(bend === undefined).toBe(id !== 'h>e')
    }
  })

  it('a ring round its pair reads none, also while it draws in', () => {
    for (const x of [0, 30, 130]) {
      const shapes: Placed[] = [HOME, { id: 'on', x, z: 0, layer: 'upper' }]
      const ring = drawingOf(shapes, [['h', 'on']])
      expect(laid(holding(ring, { outBends: points, backBends: points }, 'h>on'), 'h>on')).toEqual(laid(ring, 'h>on'))
    }
  })

  it('it adds no stretch: a bent side is drawn in one stretch from the one shape to the other, as the plain side is', () => {
    const was = plain()
    const doc = holding(was, { outBends: points, backBends: points })
    const [home, end] = [doc.nodes.h, doc.nodes.e]
    const [bent, straight] = [shownSpans(laid(doc), home, end), shownSpans(laid(was), home, end)]
    expect([bent.wayOut.length, bent.wayBack.length]).toEqual([straight.wayOut.length, straight.wayBack.length])
    expect([bent.wayOut.length, bent.wayBack.length]).toEqual([1, 1])
    for (const wayOut of [true, false]) {
      const [first, last] = wayOut ? [home, end] : [end, home]
      expect(stretchesBetween(laid(doc), home, end, wayOut).map(({ leaves, lands }) => [leaves, lands])).toEqual([[first, last]])
    }
  })

  it('a hidden trip keeps its points in the entry: they show when it is drawn again', () => {
    const hidden = laid(holding(plain(), { outBends: points, hidden: 'out' }))
    expect(hidden.bend?.points?.map((point) => point.place)).toEqual([0, 1])
  })
})

describe('the points of a loop are held by value', () => {
  it('the same points in a new list give the very entry of before, and another `by` alone gives a new one', () => {
    const doc = holding(plain(), { outBends: [{ at: 0.3, by: 2 }], backBends: [{ at: 0.6, by: 0.5 }] })
    const first = laid(doc)
    expect(laid(holding(doc, { outBends: [{ at: 0.3, by: 2 }], backBends: [{ at: 0.6, by: 0.5 }] }))).toBe(first)
    const other = laid(holding(doc, { outBends: [{ at: 0.3, by: 2.5 }] }))
    expect(other).not.toBe(first)
    expect(other.bend?.knots[1].width).toBe(2.5)
    expect(laid(holding(doc, { outBends: undefined, backBends: undefined })).bend).toBeUndefined()
  })

  it('the points ride with the loop: a shape moves and the bent side is laid anew at the same share of its way', () => {
    const doc = holding(plain(), { outBends: [{ at: 0.3, by: 2 }] })
    const moved = laid(movedTo(doc, 'e', 700, 300))
    expect(moved.bend?.points).toEqual(laid(doc).bend?.points)
    expect(moved.bend?.knots[1].width).toBe(2)
  })
})

describe('points beside shapes that the side passes', () => {
  const shapes: Placed[] = [HOME, EAST, { id: 'p', x: 200, z: -200 }]
  const through = () => passing(drawingOf(shapes, [['h', 'e']]), 'h>e', 'h', ['p'])
  const knotsOf = (doc: ArchDocument) => laid(doc).bend?.knots ?? []

  it('the knots of the shapes stay as they are and each point is one knot more, in the order of the angles', () => {
    const was = knotsOf(through())
    const now = laid(holding(through(), { outBends: [{ at: 0.25, by: 2 }], backBends: [{ at: 0.5, by: 0.5 }] }))
    const mine = [{ a: WAY_OUT + Math.acos(0.5), width: 2 }, { a: WAY_BACK + Math.PI / 2, width: 0.5 }]
    expect(now.bend?.knots).toEqual([...was, ...mine].sort((one, other) => one.a - other.a))
    expect(now.bend?.points).toEqual([{ trip: 'out', place: 0, a: mine[0].a }, { trip: 'back', place: 0, a: mine[1].a }])
    expect(now.bend?.out.map((shape) => shape.id)).toEqual(['p'])
  })

  it('a point nearer than a twelfth of a half turn to a knot that the shapes give is not laid and not named', () => {
    // The shape stands at the middle of the way out; its knots of ease stand at 45 and at 135 degrees.
    for (const at of [0.5, 0.45, HOME_LOOP_BENDS.least, 0.2, HOME_LOOP_BENDS.last]) {
      const now = laid(holding(through(), { outBends: [{ at, by: 3 }] }))
      expect(now.bend?.knots).toEqual(knotsOf(through()))
      expect('points' in (now.bend ?? {})).toBe(false)
    }
    const beside = laid(holding(through(), { outBends: [{ at: 0.5, by: 3 }, { at: 0.7, by: 3 }] }))
    expect(beside.bend?.points).toEqual([{ trip: 'out', place: 1, a: WAY_OUT + Math.acos(1 - 2 * 0.7) }])
  })
})

describe('however far a point asks the line out', () => {
  const reachOf = (one: LaidHomeLoop) => one.rx * Math.hypot(1, HOME_LOOP_RULES.bendReach)
  // Six places of a side that stand 17 degrees apart: as many as a side holds.
  const most: HomeLoopBendPoint[] = [46, 63, 80, 97, 114, 131].map((degrees) => ({ at: (1 - Math.cos(degrees * DEGREE)) / 2, by: Number.MAX_VALUE }))

  it.each<[string, Partial<HomeLoop>, number]>([
    ['a loop of the least width', { wide: 0.000001 }, 400],
    ['a loop 100,000 long', {}, 100_000],
    ['a full circle', { wide: 1 }, 400],
  ])('%s: every number of the laid loop is finite and every place of the side lies within the reach of a bent loop', (_, held, far) => {
    const one = laid(holding(plain([HOME, { ...EAST, x: far }]), { ...held, outBends: most, backBends: most }))
    expect(numbersOf(one).every(Number.isFinite)).toBe(true)
    expect(one.bend?.points).toHaveLength(12)
    for (let step = 0; step <= 720; step++) {
      const { x, z } = ringPoint(one, WAY_OUT + (step * Math.PI) / 360)
      expect(Math.hypot(x - one.centre.x, z - one.centre.z)).toBeLessThanOrEqual(reachOf(one) * (1 + 1e-12))
      expect(acrossAt(one, WAY_OUT + (step * Math.PI) / 360)).toBeLessThanOrEqual(HOME_LOOP_RULES.bendReach * one.rx * (1 + 1e-12))
    }
  })

  it('a point never carries the line across the straight way: the smallest `by` lays it where a loop of the least width lies', () => {
    const one = laid(holding(plain(), { outBends: [{ at: 0.5, by: Number.MIN_VALUE }] }))
    expect(acrossAt(one, 1.5 * Math.PI)).toBeCloseTo(HOME_LOOP_RULES.minHalfWidth, 9)
    const { x, z } = ringPoint(one, 1.5 * Math.PI)
    // The way out lies on the side against `across`.
    expect((x - one.centre.x) * one.across.x + (z - one.centre.z) * one.across.z).toBeLessThan(0)
  })

  it('the bounds of `at` follow the angle of ease of a passed shape', () => {
    expect(HOME_LOOP_BENDS.ease).toBe(HOME_LOOP_RULES.bendEase)
  })
})
