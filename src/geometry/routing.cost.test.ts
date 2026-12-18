import { describe, expect, it, vi } from 'vitest'
import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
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

/**
 * `count` shapes with no name in rows of twenty, each joined to the next by a connector that keeps to right angles.
 * On two layers the shapes stand by turns on one and on the other, so every connector joins the two.
 */
function grid(count: number, layers: 1 | 2): ArchDocument {
  const doc = createDocument('grid')
  if (layers === 2) doc.layers.push(createLayer('Layer 2', 1, 'l2'))
  for (let i = 0; i < count; i++) {
    doc.nodes[`g${i}`] = createNode({ id: `g${i}`, layerId: doc.layers[i % layers].id, x: (i % 20) * 260, z: Math.floor(i / 20) * 200, label: '' })
  }
  for (let i = 0; i + 1 < count; i++) doc.edges[`c${i}`] = createEdge({ id: `c${i}`, source: `g${i}`, target: `g${i + 1}` })
  return doc
}

/** The rooms looked at while every connector of a grid of that many shapes, on that many layers, is routed. */
function roomsLookedAt(shapes: number, layers: 1 | 2): number {
  const doc = grid(shapes, layers)
  looked.rooms = 0
  expect(getRoutes(doc).size).toBe(shapes - 1)
  return looked.rooms
}

describe('the cost of routing the connectors of a layer of many shapes', () => {
  // Held: how the work grows with the layer, counted in looks at a shape's room, so no clock is read.
  it('ten times the shapes of a layer cost under 25 times the looks at a room', () => {
    const [ofMany, ofFew] = [1000, 100].map((shapes) => roomsLookedAt(shapes, 1))
    expect(ofMany / ofFew, `${ofMany} looks at a room against ${ofFew}`).toBeLessThan(25)
  })
})

describe('the cost of routing the connectors between two layers of many shapes', () => {
  // Held the same way: such a connector looks at the shapes of both its layers, and at those near it alone.
  it('ten times the shapes of the two layers cost under 25 times the looks at a room', () => {
    const [ofMany, ofFew] = [1000, 100].map((shapes) => roomsLookedAt(shapes, 2))
    expect(ofMany / ofFew, `${ofMany} looks at a room against ${ofFew}`).toBeLessThan(25)
  })
})
