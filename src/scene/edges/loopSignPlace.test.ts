import { describe, expect, it } from 'vitest'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { loopSignAt } from './loopSignPlace'

/** Where the sign of a loop stands: the point of its drawn line that is farthest from the middle of its shape. */

/** A shape 160 by 80 with its middle on (0, 0), and a loop out of its east side and back in at its north side, as the app routes it. */
function loopOnOneShape() {
  const doc = createDocument('Loop sign')
  const node = createNode({ id: 'a', layerId: doc.layers[0].id, kind: 'box', x: 0, z: 0, label: 'Tests' })
  node.size = { ...node.size, width: 160, depth: 80 }
  doc.nodes.a = node
  const loop = createEdge({ id: 'loop', source: 'a', target: 'a' })
  loop.source.side = 'e'
  loop.target.side = 'n'
  doc.edges.loop = loop
  const route = getRoutes(doc).get('loop')
  if (!route) throw new Error('the loop has no route')
  return route
}

const MIDDLE = { x: 0, z: 0 }
const away = (point: { x: number; z: number }) => Math.hypot(point.x - MIDDLE.x, point.z - MIDDLE.z)

describe('the place of a loop’s sign', () => {
  it('is the outer corner of a right-angled loop, on the line as it is drawn', () => {
    const route = loopOnOneShape()
    // The corner the loop turns at, out past the corner of its shape.
    expect(route.points[2]).toMatchObject({ x: 108, z: -68 })
    const at = loopSignAt(route.samples, MIDDLE)
    expect(at).not.toBeNull()
    expect(route.samples).toContain(at)
    // On the corner's rounding: nearer to the corner point than the rounding is wide, and no point of the line is farther out.
    expect(Math.hypot(at!.x - 108, at!.z + 68)).toBeLessThan(12)
    expect(route.samples.every((point) => away(point) <= away(at!))).toBe(true)
  })

  it('is the same point in 3D, at the height its line has there', () => {
    const raised = [
      { x: 80, y: 40, z: 0 },
      { x: 108, y: 40, z: -68 },
      { x: 0, y: 40, z: -40 },
    ]
    expect(loopSignAt(raised, MIDDLE)).toEqual({ x: 108, y: 40, z: -68 })
  })

  it('is measured from the middle of the shape, wherever the shape stands', () => {
    const line = [
      { x: 500, y: 0, z: 300 },
      { x: 560, y: 0, z: 240 },
      { x: 470, y: 0, z: 240 },
    ]
    expect(loopSignAt(line, { x: 480, z: 300 })).toEqual({ x: 560, y: 0, z: 240 })
  })

  it('a line with no point has no place', () => {
    expect(loopSignAt([], MIDDLE)).toBeNull()
  })
})
