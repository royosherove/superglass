import { describe, expect, it } from 'vitest'
import { freehandHead } from '../../freehand/head'
import { FREEHAND } from '../../freehand/line'
import { strokesOf as cut } from '../../freehand/pieces'
import { freehandRun } from '../../freehand/run'
import { measurePath, nearestDistance, pointAtDistance, tangentAtDistance } from '../../geometry/path'
import type { RoutedEdge } from '../../geometry/routeTypes'
import { exactRoutes } from '../../geometry/routing'
import type { Vec3 } from '../../model/types'
import { loadSample, SAMPLES } from '../../samples'
import { layoutEdge, stillEnds } from './layout'
import type { EdgeGeometryStyle, LayoutOptions } from './layout'

/*
 * The line of a connector as a hand draws it on the stage: the pen is asked for the same stretches of the route
 * that the exact line is drawn on, so everything else of the connector stands where it stood.
 */

/** A route along the given drawn path, labelled at its middle. */
function routeAlong(samples: Vec3[], id = 'e-line'): RoutedEdge {
  const path = measurePath(samples)
  return {
    id,
    points: samples,
    samples,
    length: path.length,
    pointAt: (t) => pointAtDistance(path, t * path.length),
    tangentAt: (t) => tangentAtDistance(path, t * path.length),
    labelAt: pointAtDistance(path, path.length / 2),
    sourceSide: 'e',
    targetSide: 'w',
  }
}

/** 400 along x, then 300 along z, level. */
const BENT = routeAlong([
  { x: 0, y: 12, z: 0 },
  { x: 400, y: 12, z: 0 },
  { x: 400, y: 12, z: 300 },
])
/** 300 along x, 240 up, 300 along x. */
const CLIMBING = routeAlong([
  { x: 0, y: 12, z: 0 },
  { x: 300, y: 12, z: 0 },
  { x: 300, y: 252, z: 0 },
  { x: 600, y: 252, z: 0 },
])

const ARROW: EdgeGeometryStyle = { width: 2.5, dash: 'solid', arrowStart: 'none', arrowEnd: 'arrow' }
const BARE: LayoutOptions = { sheets: [], label: null }
const LABELLED: LayoutOptions = { sheets: [], label: { halfWidth: 30, halfHeight: 8 } }

/** The strokes of a line: its pairs of points, joined where one pair begins where the pair before ended. */
function strokesOf(segments: readonly Vec3[]): Vec3[][] {
  const strokes: Vec3[][] = []
  for (let i = 0; i + 1 < segments.length; i += 2) {
    const last = strokes[strokes.length - 1]
    if (last && last[last.length - 1] === segments[i]) last.push(segments[i + 1])
    else strokes.push([segments[i], segments[i + 1]])
  }
  return strokes
}

const lengthOf = (stroke: readonly Vec3[]): number => stroke.slice(1).reduce((sum, at, k) => sum + Math.hypot(at.x - stroke[k].x, at.y - stroke[k].y, at.z - stroke[k].z), 0)

describe('the line of a connector by hand on the stage', () => {
  it('goes over a solid line twice, between the stations of the exact line, and never strays further than the push of the pen', () => {
    const exact = layoutEdge(BENT, ARROW, BARE)
    const drawn = layoutEdge(BENT, ARROW, { ...BARE, byHand: 2 })
    const strokes = strokesOf(drawn.segments)
    expect(strokesOf(exact.segments)).toHaveLength(1)
    expect(strokes).toHaveLength(2)
    for (const stroke of strokes) {
      const stations = stroke.map((at) => nearestDistance(exact.path, at))
      const off = stroke.map((at, k) => Math.hypot(at.x - pointAtDistance(exact.path, stations[k]).x, at.z - pointAtDistance(exact.path, stations[k]).z))
      expect(Math.max(...off)).toBeLessThanOrEqual(FREEHAND.runAmp + 1e-9)
      expect(Math.max(...off)).toBeGreaterThan(0.5)
      expect(stroke.every((at) => at.y === 12)).toBe(true)
      // It begins and ends where the exact line does: at the shape, and where the arrowhead takes over.
      const [first, last] = [exact.segments[0], exact.segments[exact.segments.length - 1]]
      expect(Math.hypot(stroke[0].x - first.x, stroke[0].z - first.z)).toBeLessThanOrEqual(FREEHAND.runAmp)
      expect(Math.hypot(stroke[stroke.length - 1].x - last.x, stroke[stroke.length - 1].z - last.z)).toBeLessThanOrEqual(FREEHAND.runAmp)
    }
    // The second stroke is another stroke, near the first.
    expect(strokes[1]).not.toEqual(strokes[0])
  })

  it('leaves the heads, the label, its gap, the dashes, the pick target and the length of the line where the exact drawing has them', () => {
    const exact = layoutEdge(BENT, ARROW, LABELLED)
    const { segments, drawnLength, ...rest } = layoutEdge(BENT, ARROW, { ...LABELLED, byHand: 2 })
    const { segments: ruled, drawnLength: ruledLength, ...exactRest } = exact
    expect(rest).toEqual(exactRest)
    // Two pieces either side of the label, each gone over twice; the length is that of one pass, within a hundredth of
    // the ruled line's (a corner that the pen cuts is a little shorter, a wobble a little longer).
    expect(strokesOf(ruled)).toHaveLength(2)
    expect(strokesOf(segments)).toHaveLength(4)
    expect(Math.abs(drawnLength - ruledLength)).toBeLessThan(ruledLength * 0.01)
    expect(drawnLength).not.toBe(ruledLength)
    expect(drawnLength).toBeCloseTo(strokesOf(segments).slice(0, 2).reduce((sum, stroke) => sum + lengthOf(stroke), 0), 6)
  })

  it.each(['dashed', 'dotted'] as const)('draws a %s line once, with the pattern of the exact line', (dash) => {
    const style = { ...ARROW, dash }
    const drawn = layoutEdge(BENT, style, { ...BARE, byHand: 2 })
    expect(strokesOf(drawn.segments)).toHaveLength(1)
    expect(drawn.segments).toEqual(layoutEdge(BENT, style, { ...BARE, byHand: 1 }).segments)
    expect(drawn.dash).not.toBeNull()
    expect(drawn.dash?.round).toBe(layoutEdge(BENT, style, BARE).dash?.round)
  })

  it('draws one pass of a heavy drawing as the first of the two passes of a light one', () => {
    const once = layoutEdge(BENT, ARROW, { ...BARE, byHand: 1 }).segments
    const twice = layoutEdge(BENT, ARROW, { ...BARE, byHand: 2 }).segments
    expect(twice.slice(0, once.length)).toEqual(once)
    expect(twice.length).toBe(once.length * 2)
  })

  it('keeps its wobble while the connector draws itself: what was drawn stays to the bit as the line grows', () => {
    const shorter = strokesOf(layoutEdge(BENT, ARROW, { ...BARE, byHand: 2, reveal: 0.35 }).segments)
    const longer = strokesOf(layoutEdge(BENT, ARROW, { ...BARE, byHand: 2, reveal: 0.8 }).segments)
    expect(shorter).toHaveLength(2)
    for (const [k, stroke] of shorter.entries()) {
      // All but the point where the shorter line stops is a point of the longer one, in its place.
      expect(stroke.length).toBeGreaterThan(8)
      expect(longer[k].slice(0, stroke.length - 1)).toEqual(stroke.slice(0, -1))
    }
  })

  it('draws a connector with one end shown once, on the first pass of the whole line, with its fade', () => {
    const half = { shown: 'source' as const, flat: true, spread: 0, sheet: 0 }
    const drawn = layoutEdge(BENT, ARROW, { ...BARE, byHand: 2, half })
    const whole = strokesOf(layoutEdge(BENT, { ...ARROW, arrowEnd: 'none' }, { ...BARE, byHand: 1 }).segments)[0]
    const strokes = strokesOf(drawn.segments)
    expect(strokes).toHaveLength(1)
    expect(drawn.ramp).not.toBeNull()
    expect(strokes[0].length).toBeGreaterThan(4)
    expect(strokes[0].slice(0, -1)).toEqual(whole.slice(0, strokes[0].length - 1))
  })

  it('keeps a riser straight: between two heights the line stands on end where the route does', () => {
    const drawn = layoutEdge(CLIMBING, { ...ARROW, arrowEnd: 'none' }, { ...BARE, byHand: 2 })
    for (const stroke of strokesOf(drawn.segments)) {
      const rising = stroke.filter((at) => at.y > 13 && at.y < 251)
      expect(rising.length).toBeGreaterThan(8)
      expect(new Set(rising.map((at) => `${at.x} ${at.z}`)).size).toBe(1)
    }
  })

  it('gives another connector on the same route another line, and the same connector the same line again', () => {
    const one = layoutEdge(BENT, ARROW, { ...BARE, byHand: 2 }).segments
    expect(layoutEdge(BENT, ARROW, { ...BARE, byHand: 2 }).segments).toEqual(one)
    expect(layoutEdge(routeAlong(BENT.samples, 'e-other'), ARROW, { ...BARE, byHand: 2 }).segments).not.toEqual(one)
  })

  it('draws the exact line for whoever names no pen: the pairs of today', () => {
    const ruled = strokesOf(layoutEdge(BENT, ARROW, BARE).segments)
    expect(ruled).toHaveLength(1)
    expect(ruled[0]).toHaveLength(3)
  })

  it('lays 300 units of line in 18 pieces a pass: 36 for a solid line in a light drawing', () => {
    const straight = routeAlong([
      { x: 0, y: 12, z: 0 },
      { x: 300, y: 12, z: 0 },
    ])
    const style: EdgeGeometryStyle = { ...ARROW, arrowEnd: 'none' }
    expect(layoutEdge(straight, style, { ...BARE, byHand: 1 }).segments).toHaveLength(2 * 18)
    expect(layoutEdge(straight, style, { ...BARE, byHand: 2 }).segments).toHaveLength(2 * 36)
  })
})

/** A drawing whose lines and arrowheads are by hand, in two passes. */
const OPEN: LayoutOptions = { ...BARE, byHand: 2, openHeads: true }
/** 300 along x, then 240 up: its end stands on end. */
const RISING = routeAlong([
  { x: 0, y: 12, z: 0 },
  { x: 300, y: 12, z: 0 },
  { x: 300, y: 252, z: 0 },
])
/** Where BENT ends. */
const TIP = { x: 400, y: 12, z: 300 }

const fromTip = (at: Vec3): number => Math.hypot(at.x - TIP.x, at.z - TIP.z)

describe('the arrowhead of a connector by hand on the stage', () => {
  it('is two strokes from the tip, each gone over twice, as more pieces of the line, and the line runs to the tip', () => {
    const solid = layoutEdge(BENT, ARROW, { ...BARE, byHand: 2 })
    const drawn = layoutEdge(BENT, ARROW, OPEN)
    expect(drawn.heads).toEqual([{ ...solid.heads[0], byHand: true }])
    const strokes = strokesOf(drawn.segments)
    // The two passes of the line, then the two strokes of the head, each twice.
    expect(strokes).toHaveLength(6)
    for (const line of strokes.slice(0, 2)) expect(fromTip(line[line.length - 1])).toBeLessThan(1e-6)
    expect(fromTip(solid.segments[solid.segments.length - 1])).toBeGreaterThan(8)
    const [head] = drawn.heads
    const pen = cut(freehandHead('e-line', 'end', TIP.x, TIP.z, head.direction.x, head.direction.z, head.length))
    expect(strokes.slice(2).map((stroke) => stroke.flatMap((at) => [at.x, at.z]))).toEqual(pen.map((stroke) => Array.from(stroke)))
    expect(strokes.slice(2).every((stroke) => stroke.every((at) => at.y === TIP.y))).toBe(true)
    // Each stroke leaves the tip and stays within the head; the length said is that of the line alone.
    for (const stroke of strokes.slice(2)) {
      expect(fromTip(stroke[0])).toBeLessThan(1)
      expect(Math.max(...stroke.map(fromTip))).toBeLessThan(head.length + 1)
      expect(fromTip(stroke[stroke.length - 1])).toBeGreaterThan(head.length * 0.8)
    }
    expect(drawn.drawnLength).toBeCloseTo(lengthOf(strokes[0]), 6)
    expect(drawn.dash).toBeNull()
  })

  it('lays a head in 12 pieces a pass: 24 more pairs for a light drawing, 12 for a heavy one, and the heavy strokes are the first of the light ones', () => {
    const twice = layoutEdge(BENT, { ...ARROW, arrowEnd: 'none' }, OPEN).segments.length
    const withHead = layoutEdge(BENT, ARROW, OPEN)
    expect(withHead.segments.length / 2 - twice / 2).toBe(24)
    const heavy = layoutEdge(BENT, ARROW, { ...OPEN, byHand: 1 })
    expect(heavy.segments.length / 2 - twice / 4).toBe(12)
    const [light, once] = [strokesOf(withHead.segments), strokesOf(heavy.segments)]
    expect(once).toHaveLength(3)
    expect([once[1], once[2]]).toEqual([light[2], light[4]])
  })

  it('stands at both ends of a line with two arrows, each end by its own strokes', () => {
    const drawn = layoutEdge(BENT, { ...ARROW, arrowStart: 'arrow' }, OPEN)
    expect(drawn.heads.map((head) => head.byHand)).toEqual([true, true])
    const strokes = strokesOf(drawn.segments)
    expect(strokes).toHaveLength(10)
    const fromStart = (at: Vec3): number => Math.hypot(at.x, at.z)
    expect(strokes.slice(2, 6).every((stroke) => fromStart(stroke[0]) < 1)).toBe(true)
    expect(strokes.slice(6).every((stroke) => fromTip(stroke[0]) < 1)).toBe(true)
    // The same head again, and another for another connector.
    expect(layoutEdge(BENT, { ...ARROW, arrowStart: 'arrow' }, OPEN).segments).toEqual(drawn.segments)
    const other = layoutEdge(routeAlong([...BENT.samples], 'e-other'), { ...ARROW, arrowStart: 'arrow' }, OPEN)
    expect(strokesOf(other.segments).slice(2)).not.toEqual(strokes.slice(2))
  })

  it.each<[string, EdgeGeometryStyle, LayoutOptions, RoutedEdge]>([
    ['a dashed line', { ...ARROW, dash: 'dashed' }, OPEN, BENT],
    ['a dotted line', { ...ARROW, dash: 'dotted' }, OPEN, BENT],
    ['a line with one end shown', ARROW, { ...OPEN, half: { shown: 'source', flat: true, spread: 0, sheet: 0 } }, BENT],
    ['a line that ends on a riser', ARROW, OPEN, RISING],
    ['a dot', { ...ARROW, arrowEnd: 'dot' }, OPEN, BENT],
    ['a bar', { ...ARROW, arrowEnd: 'bar' }, OPEN, BENT],
    ['a drawing whose heads are not by hand', ARROW, { ...OPEN, openHeads: false }, BENT],
  ])('keeps the solid head of %s, and its line as it is without open heads', (_, style, options, route) => {
    const { openHeads: _open, ...without } = options
    const drawn = layoutEdge(route, style, options)
    expect(drawn.heads.length).toBeGreaterThan(0)
    expect(drawn.heads.some((head) => head.byHand)).toBe(false)
    expect(drawn).toEqual(layoutEdge(route, style, without))
  })

  it('grows from the tip as the line of a connector that draws itself reaches it, and is not there before', () => {
    const whole = layoutEdge(BENT, ARROW, OPEN)
    const length = whole.heads[0].length
    const early = layoutEdge(BENT, ARROW, { ...OPEN, reveal: 0.5 })
    expect(early.heads).toEqual([])
    expect(strokesOf(early.segments)).toHaveLength(2)
    const nearly = layoutEdge(BENT, ARROW, { ...OPEN, reveal: 1 - length / 2 / whole.path.length })
    expect(nearly.heads[0].byHand).toBe(true)
    expect(nearly.heads[0].length).toBeCloseTo(length / 2, 6)
    const strokes = strokesOf(nearly.segments).slice(2)
    expect(strokes).toHaveLength(4)
    expect(Math.max(...strokes.flat().map(fromTip))).toBeLessThan(length / 2 + 1)
  })

  it('draws no open head for whoever names no pen: the heads of today', () => {
    const { openHeads: _open, byHand: _pen, ...bare } = OPEN
    expect(layoutEdge(BENT, ARROW, { ...BARE, openHeads: true })).toEqual(layoutEdge(BENT, ARROW, bare))
  })
})

describe('a line by hand before a head that the pen does not draw', () => {
  /** 400 along x, level: the axis of a head at its end is the line z = 0. */
  const STRAIGHT = (id: string): RoutedEdge => routeAlong([{ x: 0, y: 12, z: 0 }, { x: 400, y: 12, z: 0 }], id)
  const IDS = ['e-1', 'e-2', 'e-3', 'e-4', 'e-5', 'e-6']
  const HAND: LayoutOptions = { ...BARE, byHand: 2, openHeads: true }
  /** The points of the line alone: a head by hand adds its strokes after them. */
  const lineOf = (id: string, style: EdgeGeometryStyle): Vec3[] => layoutEdge(STRAIGHT(id), style, HAND).segments

  it.each([
    ['a dashed line with an arrowhead', { ...ARROW, dash: 'dashed' }],
    ['a dotted line with an arrowhead', { ...ARROW, dash: 'dotted' }],
    ['a dashed line that ends in a dot', { ...ARROW, dash: 'dashed', arrowEnd: 'dot' }],
    ['a thick dashed line with an arrowhead', { ...ARROW, dash: 'dashed', width: 6 }],
  ] as const)('%s meets its head on the axis of the head, and wobbles before it', (_, style) => {
    let wobbles = 0
    for (const id of IDS) {
      const drawn = layoutEdge(STRAIGHT(id), style, HAND)
      const [head] = drawn.heads
      expect(head.byHand).toBeUndefined()
      const line = drawn.segments
      expect(line[line.length - 1].z).toBe(0)
      // From the far end of the head on the line has no push at all.
      for (const at of line) if (at.x >= 400 - head.length) expect(at.z).toBe(0)
      if (line.some((at) => Math.abs(at.z) > 0.5)) wobbles++
    }
    expect(wobbles).toBe(IDS.length)
  })

  it('leaves a solid line with a head of the pen as it was: it runs to the tip, and its push is nought there alone', () => {
    for (const id of IDS) {
      const whole = freehandRun(id, STRAIGHT(id).samples, 0, 400, 1)
      expect(lineOf(id, ARROW).slice(0, 2 * (whole.length - 1)).filter((_, i) => i % 2 === 1)).toEqual(whole.slice(1))
    }
  })

  it('says how far a line lies still before each end: the reach of a solid head, nought before a head of the pen and before no head', () => {
    const path = measurePath(STRAIGHT('e-1').samples)
    const dashed: EdgeGeometryStyle = { width: 2.5, dash: 'dashed', arrowStart: 'arrow', arrowEnd: 'none' }
    const [first, last] = stillEnds(path, dashed, false)
    expect(first).toBe(layoutEdge(STRAIGHT('e-1'), dashed, BARE).heads[0].length)
    expect(first).toBeGreaterThan(10)
    expect(last).toBe(0)
    expect(stillEnds(path, { ...ARROW, arrowStart: 'arrow' }, true)).toEqual([0, 0])
    expect(stillEnds(path, { ...ARROW, arrowStart: 'arrow' }, false)).toEqual([first, first])
  })

  it('moves no point of a line of the examples but those near an end with such a head', () => {
    let lines = 0
    let still = 0
    let moved = 0
    for (const { id } of SAMPLES) {
      const doc = loadSample(id)!
      for (const route of exactRoutes(doc).values()) {
        const style = doc.edges[route.id].style
        const path = measurePath(route.samples)
        const ends = stillEnds(path, style, style.dash === 'solid')
        const before = freehandRun(route.id, route.samples, 0, path.length, 1)
        const calm = freehandRun(route.id, route.samples, 0, path.length, 1, undefined, ends)
        expect(calm).toHaveLength(before.length)
        lines++
        if (ends[0] > 0 || ends[1] > 0) still++
        const [first, last] = [route.samples[0], route.samples[route.samples.length - 1]]
        calm.forEach((at, i) => {
          if (at.x === before[i].x && at.y === before[i].y && at.z === before[i].z) return
          moved++
          // A point that moved lies, as seen from above, within the still end, the rise after it and the push of the pen of that end.
          const near = (end: Vec3, reach: number): boolean => reach > 0 && Math.hypot(at.x - end.x, at.z - end.z) <= reach + FREEHAND.runRise + FREEHAND.runAmp
          expect(near(first, ends[0]) || near(last, ends[1])).toBe(true)
        })
      }
    }
    expect(SAMPLES.length).toBeGreaterThanOrEqual(46)
    expect(lines).toBeGreaterThan(400)
    expect(still).toBeGreaterThan(20)
    expect(moved).toBeGreaterThan(still)
  })
})
