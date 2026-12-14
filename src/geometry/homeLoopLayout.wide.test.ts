import { describe, expect, it } from 'vitest'
import { patchedHomeLoop, putHomeLoop } from '../model/homeLoop'
import type { ArchDocument, HomeLoop } from '../model/types'
import { HOME_LOOP_RULES, layoutHomeLoops } from './homeLoopLayout'
import type { LaidHomeLoop } from './homeLoopLayout'
import { drawingOf, movedTo } from './testing/homeLoops'
import type { Placed } from './testing/homeLoops'

/** Where a loop lies that says how wide it is (`wide`): half its width over half its length. */

const HOME: Placed = { id: 'h', x: 0, z: 0 }
const EAST: Placed = { id: 'e', x: 400, z: 0 }

/** The same drawing, its shapes the very objects, with the loop `id` this wide; null gives it the usual width again. */
function widened(doc: ArchDocument, id: string, wide: number | null): ArchDocument {
  const after = { ...doc }
  putHomeLoop(after, patchedHomeLoop(doc, id, { wide }) as HomeLoop)
  return after
}

/** A drawing of these shapes with a loop from the first to each of the others, the loop to the second this wide. */
const drawing = (wide: number | null, shapes: Placed[] = [HOME, EAST]): ArchDocument => widened(drawingOf(shapes, shapes.slice(1).map((end) => [shapes[0].id, end.id] as const)), `${shapes[0].id}>${shapes[1].id}`, wide)

const laid = (doc: ArchDocument, id = 'h>e'): LaidHomeLoop => layoutHomeLoops(doc).get(id) as LaidHomeLoop
const numbersOf = (one: LaidHomeLoop): number[] => [one.centre, one.along, one.across, one.homeTip, one.endTip].flatMap((v) => [v.x, v.z]).concat(one.rx, one.ry, one.length, one.natural)

describe('where a loop lies that says how wide it is', () => {
  it('a width of 1 is a full circle: half its width is half its length, however long it is', () => {
    for (const far of [400, 1500]) {
      const circle = laid(drawing(1, [HOME, { ...EAST, x: far }]))
      expect(circle.ry).toBe(circle.rx)
      expect(circle).toMatchObject({ natural: circle.rx, crowded: false, unseen: false })
    }
    expect(laid(drawing(1, [HOME, { ...EAST, x: 1500 }])).ry).toBeGreaterThan(HOME_LOOP_RULES.maxHalfWidth)
  })

  it('a width between is that share of half its length, and only the width differs from the loop that says none', () => {
    const plain = laid(drawing(null))
    const half = laid(drawing(0.5))
    expect(half.ry).toBe(0.5 * half.rx)
    expect(half).toEqual({ ...plain, ry: half.ry, natural: half.ry })
  })

  it('a thin width on a loop whose half length is under 240 is laid at the least half width', () => {
    const thin = laid(drawing(0.05))
    expect(thin.rx).toBeLessThan(240)
    expect([thin.ry, thin.natural]).toEqual([HOME_LOOP_RULES.minHalfWidth, HOME_LOOP_RULES.minHalfWidth])
    expect(laid(drawing(0.000001)).ry).toBe(HOME_LOOP_RULES.minHalfWidth)
    const long = laid(drawing(0.05, [HOME, { ...EAST, x: 2000 }]))
    expect(long.ry).toBe(0.05 * long.rx)
    expect(long.ry).toBeGreaterThan(HOME_LOOP_RULES.minHalfWidth)
  })

  it('the width follows the two shapes: a circle stays a circle when one of them moves', () => {
    const doc = drawing(1)
    const moved = laid(movedTo(doc, 'e', 700, 300))
    expect(moved.rx).not.toBe(laid(doc).rx)
    expect(moved.ry).toBe(moved.rx)
  })

  it('a width that alone changed lays the loop anew, the same width again hands back the very entry, and null gives the entry of a loop that says none', () => {
    const doc = drawingOf([HOME, EAST, { id: 'x', x: 900, z: 600 }, { id: 'y', x: 1300, z: 600 }], [['h', 'e'], ['x', 'y']])
    const plain = layoutHomeLoops(doc)
    const circle = widened(doc, 'h>e', 1)
    const wide = layoutHomeLoops(circle)
    expect(wide.get('h>e')).not.toBe(plain.get('h>e'))
    expect(wide.get('h>e')?.ry).toBe(wide.get('h>e')?.rx)
    expect(wide.get('x>y')).toBe(plain.get('x>y'))
    expect(layoutHomeLoops(circle).get('h>e')).toBe(wide.get('h>e'))
    expect(layoutHomeLoops(widened(circle, 'h>e', 1)).get('h>e')).toBe(wide.get('h>e'))
    const thinner = layoutHomeLoops(widened(circle, 'h>e', 0.9)).get('h>e')
    expect(thinner).not.toBe(wide.get('h>e'))
    expect(thinner?.ry).toBeCloseTo(0.9 * (thinner?.rx ?? 0), 9)
    expect(layoutHomeLoops(widened(circle, 'h>e', null)).get('h>e')).toEqual(plain.get('h>e'))
  })

  it('a ring round its pair reads no width, also while it draws in', () => {
    // At one place, a little apart, and parted but not yet by the distance over which the ring draws in.
    for (const x of [0, 30, 130]) {
      const shapes: Placed[] = [HOME, { id: 'on', x, z: 0, layer: 'upper' }]
      for (const wide of [1, 0.05]) expect(laid(drawing(wide, shapes), 'h>on')).toEqual(laid(drawing(null, shapes), 'h>on'))
    }
  })

  it('every number of the entry is finite for the thinnest width and for a circle on a very long loop, and for a circle on the shortest loop', () => {
    const cases: [wide: number, far: number][] = [[0.000001, 100000], [1, 100000], [1, 1]]
    for (const [wide, far] of cases) {
      const one = laid(drawing(wide, [HOME, { ...EAST, x: far }]))
      expect(numbersOf(one).every(Number.isFinite)).toBe(true)
      expect(one.ry).toBeGreaterThanOrEqual(HOME_LOOP_RULES.minHalfWidth)
      expect(one.ry).toBeLessThanOrEqual(Math.max(one.rx, HOME_LOOP_RULES.minHalfWidth))
    }
  })

  it('a wide loop beside a neighbour at its home gives way as a plain one does: it only gets thinner, and names the same neighbour', () => {
    const shapes: Placed[] = [HOME, EAST, { id: 'n', x: 380, z: -90 }]
    const plain = layoutHomeLoops(drawing(null, shapes))
    const wide = layoutHomeLoops(drawing(1, shapes))
    const [plainEast, wideEast] = [plain.get('h>e') as LaidHomeLoop, wide.get('h>e') as LaidHomeLoop]
    expect(plainEast.ry).toBeLessThan(plainEast.natural)
    expect(wideEast.natural).toBe(wideEast.rx)
    expect(wideEast.ry).toBeLessThan(wideEast.natural)
    expect([wideEast.crowded, wideEast.crowdedBy, wideEast.crowdedAt]).toEqual([plainEast.crowded, plainEast.crowdedBy, plainEast.crowdedAt])
    expect(wideEast.ry).toBeCloseTo(plainEast.ry, 6)
  })
})
