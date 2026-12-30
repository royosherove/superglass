import { createDocument, createEdge, createLayer, createNode } from '../defaults'
import { footprintBounds, rectsIntersect } from '../geometry'
import type { ArchDocument, ID } from '../types'

/** The layers of the bakery, the lowest first. */
export const BAKERY_LAYERS = ['Stores', 'Kitchen', 'Shop'] as const

/**
 * A true stack: three layers of four shapes each, every shape right over its partner on the layer below and
 * joined to it. The shapes are 120 deep, in two rows, and reach from -60 to 260 down the page. A shape is called
 * by its layer and its number (`Shop1`), a connector by its two shapes (`Shop1-Kitchen1`).
 */
export function bakeryStack(apart = true): ArchDocument {
  const doc = createDocument('Bakery')
  doc.layers = BAKERY_LAYERS.map((name, at) => createLayer(name, at, name))
  doc.groundLayerId = 'Stores'
  doc.nodes = {}
  BAKERY_LAYERS.forEach((layerId, at) => {
    for (let nth = 0; nth < 4; nth++) {
      const id = `${layerId}${nth + 1}`
      doc.nodes[id] = createNode({ id, layerId, kind: 'box', label: `${layerId} ${nth + 1}`, x: (nth % 2) * 300, z: nth < 2 ? 0 : 200, size: { width: 160, depth: 120 } })
      if (at > 0) joinIn(doc, id, `${BAKERY_LAYERS[at - 1]}${nth + 1}`)
    }
  })
  if (apart) doc.settings.layersApart = true
  return doc
}

/** The same shapes with the layers moved apart by hand: each where the flat view of the stack has it. */
export function bakeryMovedApart(): ArchDocument {
  const doc = bakeryStack(false)
  for (const shape of Object.values(doc.nodes)) shape.position.z += { Shop: 0, Kitchen: 440, Stores: 880 }[shape.layerId] ?? 0
  return doc
}

/** Joins two shapes of the drawing by a connector that is called by both. */
export function joinIn(doc: ArchDocument, source: ID, target: ID): void {
  const id = `${source}-${target}`
  doc.edges[id] = createEdge({ id, source, target })
}

/** The pairs of shapes on two layers that lie over one another when the drawing is seen from above. */
export function pairsOverOneAnother(doc: ArchDocument): string[] {
  const shapes = Object.values(doc.nodes)
  return shapes.flatMap((shape, at) =>
    shapes.slice(at + 1).flatMap((other) => (other.layerId !== shape.layerId && rectsIntersect(footprintBounds(shape), footprintBounds(other)) ? [`${shape.id} ${other.id}`] : [])),
  )
}
