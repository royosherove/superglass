import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { group } from '../model/group'
import type { ArchDocument, ID, NodeItem } from '../model/types'
import { INCIDENT, STRIDE_MARK } from './stride'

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

/** A shape of a kind with its words, which a row says after the making. */
export function laid(d: Made, id: ID, layer: ID, concept: string | undefined, label: string): NodeItem {
  const shape = d.doc.nodes[d.shape(id, layer, 0, 0)]
  shape.concept = concept
  shape.label = label
  return shape
}

/** A small lending library: a desk and a shelf in the hall, a catalogue in the back room. */
export function library(): Made {
  const d = made(['hall', 'back'])
  d.shape('desk', 'hall', 0, 0)
  d.shape('shelf', 'hall', 300, 0)
  d.shape('catalogue', 'back', 0, 0)
  return d
}

/** The library with four STRIDE marks: one at the desk, one with an Incident in its group, one in no group and one whose label names no kind. */
export function markedLibrary(): Made {
  const d = library()
  laid(d, 'm1', 'hall', STRIDE_MARK, 'S T')
  laid(d, 'loss', 'back', INCIDENT, 'Cards copied')
  laid(d, 'm2', 'back', STRIDE_MARK, 'Spoofing')
  laid(d, 'm3', 'hall', STRIDE_MARK, 'D')
  laid(d, 'm4', 'hall', STRIDE_MARK, 'SE')
  group(d.doc, ['desk', 'm1'], 'g')
  group(d.doc, ['loss', 'm2'], 'h')
  group(d.doc, ['shelf', 'm4'], 'k')
  return d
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

/** The drawing given with one shape alone on a new layer that holds no trust boundary, laid at the place given among the layers from the lowest up, shown or hidden. */
export function withStrayLayer(doc: ArchDocument, place: number, hidden = false): ArchDocument {
  const spare = { ...createLayer('Spare', place, 'spare'), visible: !hidden }
  const shape = createNode({ id: 'spare shape', layerId: spare.id, x: 90000, z: 90000, label: 'spare shape' })
  return { ...doc, layers: doc.layers.toSpliced(place, 0, spare), nodes: { ...doc.nodes, [shape.id]: shape } }
}

/** Every place of such a layer in a drawing on three layers, shown and hidden. */
export const STRAYS_OF_THREE = [0, 1, 2, 3].flatMap((place) => [false, true].map((hidden) => ({ place, hidden })))

/** Two levels of trust under a layer of notes: a trust boundary and one shape in it on each of the two lower layers with a flow down, and on the upper layer a note alone, with a flow from it straight to the lowest layer. */
export function notesOverLevels(): Made {
  const d = made(['data', 'cloud', 'notes'])
  d.zone('vault', 'data', [0, 0, 1000, 1000])
  d.shape('store', 'data', 0, 0)
  d.zone('site', 'cloud', [4000, 0, 1000, 1000])
  d.shape('api', 'cloud', 4000, 0)
  d.shape('note', 'notes', 8000, 0)
  d.flow('api', 'store')
  d.flow('note', 'store')
  return d
}
