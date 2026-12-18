import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import type { ArchDocument, ID } from '../model/types'

/** The concept of the pack's own trust boundary. */
export const TRUST_BOUNDARY = 'threat-trust-boundary'

/** Where a zone stands on the plan: its centre, its width and its depth. */
type Outline = readonly [x: number, z: number, width: number, depth: number]

/** A drawing that a row makes for itself, and the three things a row lays in it. Each answers the id it was given. */
export interface Made {
  doc: ArchDocument
  /** A zone: a trust boundary unless another concept is said (`null`: a plain zone). */
  zone(id: ID, layer: ID, outline: Outline, concept?: string | null): ID
  shape(id: ID, layer: ID, x: number, z: number): ID
  /** A connector from one shape to another, with the id `<from>><to>`. */
  flow(from: ID, to: ID): ID
}

/** An empty drawing whose layers are named from the lowest up; each layer's name is its id. */
export function made(layers: readonly ID[] = ['ground']): Made {
  const doc = createDocument('A drawing of a row')
  doc.layers = layers.map((name, at) => createLayer(name, at, name))
  doc.groundLayerId = layers[0]
  return {
    doc,
    zone(id, layer, [x, z, width, depth], concept = TRUST_BOUNDARY) {
      const zone = createNode({ id, kind: 'zone', layerId: layer, x, z, size: { width, depth }, label: id })
      // Said after the making: the maker of the model keeps only a concept of a pack that is there, and a row may come before its pack.
      if (concept !== null) zone.concept = concept
      doc.nodes[id] = zone
      return id
    },
    shape(id, layer, x, z) {
      doc.nodes[id] = createNode({ id, layerId: layer, x, z, label: id })
      return id
    },
    flow(from, to) {
      const id = `${from}>${to}`
      doc.edges[id] = createEdge({ id, source: from, target: to })
      return id
    },
  }
}

/** Three layers, named from the lowest up, with a trust boundary and one shape in it on each, a flow down from each to the next and one back up. */
export function storeys(): Made {
  const d = made(['data', 'services', 'outside'])
  d.zone('vault', 'data', [0, 0, 1000, 1000])
  d.shape('store', 'data', 0, 0)
  d.zone('cloud', 'services', [4000, 0, 1000, 1000])
  d.shape('api', 'services', 4000, 0)
  d.zone('street', 'outside', [8000, 0, 1000, 1000])
  d.shape('user', 'outside', 8000, 0)
  d.flow('user', 'api')
  d.flow('api', 'store')
  d.flow('api', 'user')
  return d
}
