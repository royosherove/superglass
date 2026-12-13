import { describe, expect, it } from 'vitest'
import { archAt, archHeights, archMiddle, archPoints, archSpan } from './homeLoopArch'
import type { ArchSpan, LoopTrip } from './homeLoopArch'
import { layoutHomeLoops, ringPoint, wayBackOutside, wayOutOutside } from './homeLoopLayout'
import type { LaidHomeLoop } from './homeLoopLayout'
import { drawingOf } from './testing/homeLoops'

const TRIPS: LoopTrip[] = ['wayOut', 'wayBack']
const STEP = Math.PI / 24

/** A loop from a box 28 high at the middle to a box 44 high at this place, on the layer above where told, with the heights of its arch. */
function pair(x: number, z: number, endAbove = false) {
  const doc = drawingOf([{ id: 'h', x: 0, z: 0, height: 28 }, { id: 'e', x, z, height: 44, ...(endAbove ? { layer: 'upper' } : {}) }], [['h', 'e']])
  const laid = layoutHomeLoops(doc).get('h>e') as LaidHomeLoop
  return { doc, laid, home: doc.nodes.h, end: doc.nodes.e, heights: archHeights(doc, laid) }
}

const at = { x: 0, y: 0, z: 0 }
const runs = { x: 0, y: 0, z: 0 }

describe('the trip of a loop that stands as its arch', () => {
  it('the arch of the way out stands over the stretch of the way out outside the two shapes, and the arch of the way back over the stretch of before', () => {
    const { laid, home, end } = pair(400, 0)
    const out = wayOutOutside(laid, home, end)
    expect(archSpan(laid, home, end, 'wayOut')).toEqual({ ...out, wayOut: true })
    expect(out?.from).toBeGreaterThanOrEqual(Math.PI)
    expect(out?.to).toBeLessThanOrEqual(2 * Math.PI)
    expect(archSpan(laid, home, end, 'wayBack')).toEqual(wayBackOutside(laid, home, end))
  })

  it('the arch of the way out stands from the top of the home to the top of the end, upright over the straight line between the two feet of the way out', () => {
    for (const [x, z, above] of [[400, 0, false], [-300, 200, false], [150, 60, false], [400, 0, true]] as const) {
      const { laid, home, end, heights } = pair(x, z, above)
      const outside = archSpan(laid, home, end, 'wayOut') as ArchSpan
      const points = archPoints(laid, home, end, heights, STEP, 'wayOut')
      const [leaves, lands] = [ringPoint(laid, outside.from), ringPoint(laid, outside.to)]
      expect(points[0]).toEqual({ x: leaves.x, y: heights.homeTop, z: leaves.z })
      expect(points.at(-1)?.x).toBeCloseTo(lands.x, 9)
      expect(points.at(-1)?.y).toBeCloseTo(heights.endTop, 9)
      expect(points.at(-1)?.z).toBeCloseTo(lands.z, 9)
      // Seen from above every point is on the line between the two feet.
      for (const point of points) expect((point.x - leaves.x) * (lands.z - leaves.z) - (point.z - leaves.z) * (lands.x - leaves.x)).toBeCloseTo(0, 6)
    }
  })

  it('the arch of the way out is as high as the arch of the way back: the same two tops and the same rise, taken the other way', () => {
    const { laid, home, end, heights } = pair(400, 0)
    const [out, back] = TRIPS.map((trip) => archSpan(laid, home, end, trip) as ArchSpan)
    for (const share of [0, 0.1, 0.25, 0.5, 0.8, 1]) {
      archAt(laid, out, heights, out.from + share * (out.to - out.from), at, runs)
      const outY = at.y
      archAt(laid, back, heights, back.from + (1 - share) * (back.to - back.from), at, runs)
      expect(outY).toBeCloseTo(at.y, 9)
    }
    expect(archMiddle(laid, home, end, heights, 'wayOut')?.y).toBeCloseTo((heights.homeTop + heights.endTop) / 2 + heights.rise, 9)
  })

  it('either arch runs up where it leaves and down where it lands', () => {
    const { laid, home, end, heights } = pair(400, 0)
    for (const trip of TRIPS) {
      const outside = archSpan(laid, home, end, trip) as ArchSpan
      archAt(laid, outside, heights, outside.from, at, runs)
      expect(runs.y).toBeGreaterThan(0)
      archAt(laid, outside, heights, outside.to, at, runs)
      expect(runs.y).toBeLessThan(0)
    }
  })

  it('an arch round a pair that stand over each other winds with either trip, and a half that never comes out from under its shapes has no arch with either', () => {
    const round = pair(0, 0, true)
    const under = pair(10, 0)
    for (const trip of TRIPS) {
      expect(archSpan(round.laid, round.home, round.end, trip)?.winds).toBe(true)
      expect(archSpan(under.laid, under.home, under.end, trip)).toBeNull()
      expect(archPoints(under.laid, under.home, under.end, under.heights, STEP, trip)).toEqual([])
    }
  })
})
