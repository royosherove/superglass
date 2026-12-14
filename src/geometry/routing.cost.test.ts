import { describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { getRoutes } from './routing'

/** How often the router read where a shape's room begins: one reading for every look at a room. */
const looked = vi.hoisted(() => ({ rooms: 0 }))

vi.mock('../model/geometry', async (importOriginal) => {
  const real = await importOriginal<typeof import('../model/geometry')>()
  const footprintBounds: typeof real.footprintBounds = (...node) => {
    const room = real.footprintBounds(...node)
    return {
      ...room,
      get minX() {
        looked.rooms++
        return room.minX
      },
    }
  }
  return { ...real, footprintBounds }
})

/** `count` shapes with no name in rows of twenty, each joined to the next by a connector that keeps to right angles. */
function grid(count: number): ArchDocument {
  const doc = createDocument('grid')
  const layerId = doc.layers[0].id
  for (let i = 0; i < count; i++) doc.nodes[`g${i}`] = createNode({ id: `g${i}`, layerId, x: (i % 20) * 260, z: Math.floor(i / 20) * 200, label: '' })
  for (let i = 0; i + 1 < count; i++) doc.edges[`c${i}`] = createEdge({ id: `c${i}`, source: `g${i}`, target: `g${i + 1}` })
  return doc
}

/** The rooms looked at while every connector of a grid of that many shapes is routed. */
function roomsLookedAt(shapes: number): number {
  const doc = grid(shapes)
  looked.rooms = 0
  expect(getRoutes(doc).size).toBe(shapes - 1)
  return looked.rooms
}

describe('the cost of routing the connectors of a layer of many shapes', () => {
  // Held: how the work grows with the layer, counted in looks at a shape's room, so no clock is read.
  it('ten times the shapes of a layer cost under 25 times the looks at a room', () => {
    const [ofMany, ofFew] = [1000, 100].map(roomsLookedAt)
    expect(ofMany / ofFew, `${ofMany} looks at a room against ${ofFew}`).toBeLessThan(25)
  })
})
