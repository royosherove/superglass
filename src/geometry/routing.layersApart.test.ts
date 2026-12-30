import { describe, expect, it } from 'vitest'
import { openLaidApart } from '../model/layersApart'
import { bakeryMovedApart, bakeryStack, joinIn } from '../model/testing/bakeryStack'
import type { ArchDocument, ID, Vec2 } from '../model/types'
import { getRoutes } from './routing'

/*
 * The connectors between layers on the page that lays the layers apart: the bakery has four shapes on each of three
 * layers, in two columns, each joined to its partner on the layer below.
 */

/** The straight pieces of a connector on the page. */
function pieces(doc: ArchDocument, id: ID): { a: Vec2; b: Vec2 }[] {
  const { points } = getRoutes(doc).get(id)!
  return points.slice(1).map((b, at) => ({ a: points[at], b }))
}

/** How far two pieces run on one line down the page. */
function together(p: { a: Vec2; b: Vec2 }, q: { a: Vec2; b: Vec2 }): number {
  if ([p.a.x - p.b.x, q.a.x - q.b.x, p.a.x - q.a.x].some((off) => Math.abs(off) > 3)) return 0
  return Math.min(Math.max(p.a.z, p.b.z), Math.max(q.a.z, q.b.z)) - Math.max(Math.min(p.a.z, p.b.z), Math.min(q.a.z, q.b.z))
}

/** The pairs of connectors that lie on one line for more than a corner. */
function onOneLine(doc: ArchDocument): string[] {
  const ids = Object.keys(doc.edges)
  return ids.flatMap((one, at) => ids.slice(at + 1).filter((other) => pieces(doc, one).some((p) => pieces(doc, other).some((q) => together(p, q) > 16))).map((other) => `${one} ${other}`))
}

/** The shapes that a connector runs under, but for its own two. */
function under(doc: ArchDocument, id: ID): ID[] {
  const { source, target } = doc.edges[id]
  const inside = ({ position: { x, z }, size }: ArchDocument['nodes'][string], a: Vec2, b: Vec2): boolean =>
    Math.max(a.x, b.x) > x - size.width / 2 && Math.min(a.x, b.x) < x + size.width / 2 && Math.max(a.z, b.z) > z - size.depth / 2 && Math.min(a.z, b.z) < z + size.depth / 2
  return Object.values(doc.nodes).filter((shape) => ![source.nodeId, target.nodeId].includes(shape.id) && pieces(doc, id).some(({ a, b }) => inside(shape, a, b))).map((shape) => shape.id)
}

describe('connectors between the layers of a page that lays them apart', () => {
  it('of one column each have a way of their own', () => {
    expect(onOneLine(openLaidApart(bakeryStack()))).toEqual([])
  })

  it('go round the shapes of a layer that lies between the two', () => {
    const doc = bakeryStack()
    joinIn(doc, 'Shop1', 'Stores3')
    joinIn(doc, 'Shop3', 'Stores1')
    const page = openLaidApart(doc)
    expect(Object.keys(page.edges).flatMap((id) => under(page, id))).toEqual([])
  })

  it('are routed in the 3D view as if the page had never been drawn', () => {
    const lines = (doc: ArchDocument) => [...getRoutes(doc).values()].map(({ points, samples, labelAt }) => ({ points, samples, labelAt }))
    // No layer has to go down, so the page has the very shapes and connectors of the file.
    const file = { ...bakeryMovedApart(), settings: { ...bakeryMovedApart().settings, layersApart: true as const } }
    const page = openLaidApart(file)
    expect(page.edges['Shop1-Kitchen1']).toBe(file.edges['Shop1-Kitchen1'])
    const never = lines(structuredClone(file))
    expect(onOneLine(page)).toEqual([])
    expect(lines(file)).toEqual(never)
  })

  it.each(['auto', 'e'] as const)('once bent beside their column leave and arrive by the side of the bend (one end: %s)', (side) => {
    const doc = bakeryStack()
    const edge = doc.edges['Shop2-Kitchen2']
    edge.source.side = side
    edge.waypointsApart = [{ end: 'source', x: 360, z: 0 }, { end: 'target', x: 360, z: 0 }]
    const page = openLaidApart(doc)
    const down = page.nodes.Kitchen2.position.z
    const corners = getRoutes(page).get(edge.id)!.points.map(({ x, z }) => [x, z])
    expect(corners[0]).toEqual([380, 0])
    expect(corners.at(-1)).toEqual([380, down])
    expect(corners.slice(1, -1).every(([x]) => x === 660)).toBe(true)
  })
})
