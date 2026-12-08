import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'

/** A drawing of image shapes, 120 by 80, one for each address, on its first layer: "picture-1", "picture-2" … */
export function drawingWith(...addresses: string[]): ArchDocument {
  const doc = createDocument('Pictures')
  addresses.forEach((imageSrc, at) => {
    const shape = createNode({ id: `picture-${at + 1}`, layerId: doc.layers[0].id, kind: 'image', label: 'Logo', imageSrc, x: at * 200, z: 0, size: { width: 120, depth: 80, height: 4 } })
    doc.nodes[shape.id] = shape
  })
  return doc
}
