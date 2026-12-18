import { describe, expect, it } from 'vitest'
import { CABLE } from '../../geometry/bundles'
import { getRoutes } from '../../geometry/routing'
import { CABLE_STRANDS, cableDrawing } from '../../testing/cableDrawing'
import { signAt } from './signAt'

const apart = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

describe('where a sign of a connector stands', () => {
  it('a connector in no bundle wears it at the middle of its line, with bundling on and off', () => {
    const on = getRoutes(cableDrawing(true))
    for (const id of ['unlike', 'square']) expect(signAt(on.get(id)!)).toEqual(on.get(id)!.pointAt(0.5))
    const off = getRoutes(cableDrawing(false))
    expect(off.size).toBe(5)
    for (const route of off.values()) expect(signAt(route)).toEqual(route.pointAt(0.5))
  })

  it('a strand of a bundle wears it where the text of the strand stands', () => {
    const routes = getRoutes(cableDrawing(true))
    for (const id of CABLE_STRANDS) expect(signAt(routes.get(id)!)).toBe(routes.get(id)!.labelAt)
  })

  it('a strand whose text was put elsewhere wears it there', () => {
    const doc = cableDrawing(true)
    doc.edges.like1.labelAlong = 0.9
    const strand = getRoutes(doc).get('like1')!
    expect(signAt(strand)).toEqual(strand.pointAt(0.9))
  })

  it('the signs of the three strands of a bundle stand at three places, where their middles lie within the trunk', () => {
    const routes = getRoutes(cableDrawing(true))
    const strands = CABLE_STRANDS.map((id) => routes.get(id)!)
    const middles = strands.map((route) => route.pointAt(0.5))
    const signs = strands.map(signAt)
    for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) {
      expect(apart(middles[a], middles[b])).toBeLessThanOrEqual(CABLE.lane * 2 + 1)
      expect(apart(signs[a], signs[b])).toBeGreaterThan(CABLE.lane * 10)
    }
  })
})
