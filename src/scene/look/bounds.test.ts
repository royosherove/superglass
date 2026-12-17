import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../../model/defaults'
import { contentBounds } from '../../model/geometry'
import type { ArchDocument } from '../../model/types'

/**
 * A halo is no part of what a view is fitted to. Fit and the frame of a picture go by the bounds of the drawing
 * (`contentBounds`: src/scene/stage/bounds.ts, src/export/capture.ts), never by the objects of the scene, so a
 * band that reaches out from a shape widens neither.
 */

function drawing(glow?: number): ArchDocument {
  const doc = createDocument('Bounds')
  const layerId = doc.layers[0].id
  const style = glow === undefined ? {} : { glow }
  doc.nodes.a = createNode({ id: 'a', kind: 'box', layerId, x: 0, z: 0, style })
  doc.nodes.b = createNode({ id: 'b', kind: 'cylinder', layerId, x: 600, z: 200, style })
  doc.edges.ab = createEdge({ id: 'ab', source: 'a', target: 'b', style })
  return doc
}

describe('the bounds that Fit and the frame of a picture go by', () => {
  it('are those of the same drawing without a glow', () => {
    const without = contentBounds(drawing())
    expect(without.max.x - without.min.x).toBeGreaterThan(600)
    expect(contentBounds(drawing(1))).toEqual(without)
  })
})
