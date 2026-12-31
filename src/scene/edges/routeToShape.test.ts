import { describe, expect, it } from 'vitest'
import { standingOutline } from '../../geometry/outline'
import { getRoutes } from '../../geometry/routing'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { NewEdgeInput } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { routeToShapes } from './routeToShape'

/** Two shapes of a bakery and the connector between them, whose ends stand below the names of the shapes. */
function bakery(edge: Partial<NewEdgeInput> = {}): { doc: ArchDocument; route: NonNullable<ReturnType<ReturnType<typeof getRoutes>['get']>> } {
  const doc = createDocument('Bakery')
  const layerId = doc.layers[0].id
  for (const [id, label, x] of [['oven', 'Oven', 0], ['shop', 'Shop counter', 400]] as const) {
    doc.nodes[id] = createNode({ id, layerId, kind: 'person', label, x, z: 0 })
  }
  doc.edges.e = createEdge({ id: 'e', source: 'oven', target: 'shop', sourceSide: 's', targetSide: 's', routing: 'orthogonal', ...edge })
  return { doc, route: getRoutes(doc).get('e')! }
}

describe('a connector whose shape has its name elsewhere in a picture', () => {
  it('goes on to the shapes whose names stand aside, and stays as it is at the other end', () => {
    const { doc, route } = bakery()
    const { oven, shop } = doc.nodes
    const south = Math.max(...standingOutline(oven).map(({ z }) => z))
    expect(route.samples[0].z).toBeGreaterThan(south + 10)
    const one = routeToShapes(route, { source: oven })
    expect(one.samples[0].z).toBeCloseTo(south, 6)
    expect(one.samples.slice(1)).toEqual(route.samples)
    expect(one.points[0]).toEqual(one.samples[0])
    const both = routeToShapes(route, { source: oven, target: shop })
    expect(both.samples.at(-1)!.z).toBeCloseTo(south, 6)
    expect(both.length).toBeCloseTo(route.length + 2 * (route.samples[0].z - south), 4)
    expect(both.pointAt(0)).toMatchObject({ x: both.samples[0].x, z: both.samples[0].z })
    expect(both.tangentAt(1).z).toBeLessThan(-0.9)
  })

  it('leaves the route of the diagram untouched', () => {
    const { doc, route } = bakery()
    const before = JSON.stringify([route.points, route.samples, route.length])
    routeToShapes(route, { source: doc.nodes.oven, target: doc.nodes.shop })
    expect(JSON.stringify([route.points, route.samples, route.length])).toBe(before)
    expect(getRoutes(doc).get('e')).toBe(route)
  })

  it('is the very same route where no name stands aside, and where an end meets its shape on another side', () => {
    const { route } = bakery()
    expect(routeToShapes(route, {})).toBe(route)
    const level = bakery({ sourceSide: 'e', targetSide: 'w' })
    expect(routeToShapes(level.route, { source: level.doc.nodes.oven, target: level.doc.nodes.shop })).toBe(level.route)
  })
})
