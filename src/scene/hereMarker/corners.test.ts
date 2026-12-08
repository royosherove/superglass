import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument, Vec3 } from '../../model/types'
import { selectionWorldPoints } from '../../ui/inspector/anchor'
import { shapeCorners } from './corners'

/** A drawing with one shape: a box of 160 by 80, turned, and a flat one beside it. */
function drawing(): ArchDocument {
  const doc = createDocument('corners')
  const layerId = doc.layers[0].id
  const tall = createNode({ id: 'tall', kind: 'box', x: 120, z: -40, layerId })
  tall.size.width = 160
  tall.size.depth = 80
  tall.rotation = 30
  const flat = createNode({ id: 'flat', kind: 'box', x: -300, z: 0, layerId })
  flat.size.height = 0
  doc.nodes = { tall, flat }
  return doc
}

const sorted = (points: readonly Vec3[]): Vec3[] => [...points].sort((a, b) => a.x - b.x || a.y - b.y || a.z - b.z)

describe('the corners of a shape as it is drawn', () => {
  it('are the corners the bar over a selection measures the shape by, where the shape is not on its way', () => {
    const doc = drawing()
    for (const id of ['tall', 'flat']) expect(sorted(shapeCorners(doc, doc.nodes[id], 0))).toEqual(sorted(selectionWorldPoints(doc, [id], [], new Map())))
  })

  it('are eight for a shape with a height and four for a flat one', () => {
    const doc = drawing()
    expect(shapeCorners(doc, doc.nodes.tall, 0)).toHaveLength(8)
    expect(shapeCorners(doc, doc.nodes.flat, 0)).toHaveLength(4)
  })

  it('go up, every one, with a shape that is drawn over its place on its way to another layer', () => {
    const doc = drawing()
    const resting = shapeCorners(doc, doc.nodes.tall, 0)
    expect(shapeCorners(doc, doc.nodes.tall, 75)).toEqual(resting.map((corner) => ({ ...corner, y: corner.y + 75 })))
  })

  it('stand where the shape stands when nothing says how far it is on its way: a shape at rest', () => {
    const doc = drawing()
    expect(shapeCorners(doc, doc.nodes.tall)).toEqual(shapeCorners(doc, doc.nodes.tall, 0))
  })
})
