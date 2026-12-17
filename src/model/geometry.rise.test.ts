import { describe, expect, it } from 'vitest'
import { createDocument, createLayer, createNode } from './defaults'
import { edgeAttachY, END_RISE_BOUNDS, endAttachY, nodeBaseY, nodeTopY } from './geometry'
import type { AnchorSide, ArchDocument, NodeItem } from './types'

/** A drawing with one shape of that height, on a second layer and lifted, so that its base is not 0. */
function shapeOf(height: number): { doc: ArchDocument; node: NodeItem } {
  const doc = createDocument('Heights')
  const upper = createLayer('Upper')
  doc.layers.push(upper)
  const node = createNode({ id: 'n', layerId: upper.id, x: 0, z: 0 })
  node.size.height = height
  node.lift = 5
  doc.nodes[node.id] = node
  return { doc, node }
}

const WALLS: AnchorSide[] = ['auto', 'n', 'e', 's', 'w']

describe('the height at which an end of a connector meets its shape', () => {
  it('says its rise from over 0 up to 1', () => {
    expect(END_RISE_BOUNDS).toEqual({ least: 0, most: 1 })
  })

  it('is the share of the height of the shape over its base: 0.5 the middle, 1 the top', () => {
    const { doc, node } = shapeOf(160)
    for (const side of WALLS) {
      expect(endAttachY(doc, node, { side, rise: 0.5 }), side).toBe(nodeBaseY(doc, node) + 80)
      expect(endAttachY(doc, node, { side, rise: 1 }), side).toBe(nodeTopY(doc, node))
      expect(endAttachY(doc, node, { side, rise: 0.25 }), side).toBe(nodeBaseY(doc, node) + 40)
    }
  })

  it('is never lower than where a connector meets a shape that says no rise', () => {
    const { doc, node } = shapeOf(28)
    expect(endAttachY(doc, node, { side: 'e', rise: 0.5 })).toBe(nodeBaseY(doc, node) + 14)
    expect(endAttachY(doc, node, { side: 'e', rise: 0.25 })).toBe(edgeAttachY(doc, node))
    expect(endAttachY(doc, node, { side: 'e', rise: Number.MIN_VALUE })).toBe(edgeAttachY(doc, node))
  })

  it('is near the foot where the end says no rise, and where no end is given', () => {
    const { doc, node } = shapeOf(160)
    expect(endAttachY(doc, node, { side: 'e' })).toBe(edgeAttachY(doc, node))
    expect(endAttachY(doc, node)).toBe(edgeAttachY(doc, node))
  })

  it('is near the foot where the rise is no number over 0 up to 1', () => {
    const { doc, node } = shapeOf(160)
    for (const rise of [0, -0.5, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 'high', null]) {
      expect(endAttachY(doc, node, { side: 'e', rise: rise as number }), String(rise)).toBe(edgeAttachY(doc, node))
    }
  })

  it('reads no rise on the sides up and down', () => {
    const { doc, node } = shapeOf(160)
    for (const side of ['up', 'down'] as const) {
      expect(endAttachY(doc, node, { side, rise: 1 }), side).toBe(edgeAttachY(doc, node))
    }
  })

  it('stays at the base of a shape that has no height', () => {
    const { doc, node } = shapeOf(0)
    expect(endAttachY(doc, node, { side: 'e', rise: 1 })).toBe(nodeBaseY(doc, node))
  })
})
