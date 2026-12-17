import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { DEFAULT_FACTORY_DOC } from '../model/factory'
import { markNotMeantToRun } from '../model/notMeantToRun'
import type { ArchDocument } from '../model/types'
import type { Connector } from './connectors'
import { nameOf } from './shapes'
import type { Placed, Shape } from './shapes'

/** The name of a file without its ending. */
function withoutEnding(line: string): string {
  const ending = line.lastIndexOf('.')
  return ending < 0 ? line : line.slice(0, ending)
}

/**
 * The diagram of the layers, shapes and connectors that were made of a file: named as the file without its ending,
 * each layer under its name, hidden or locked as the file says, the first at the bottom, and every shape on the
 * layer that it lay on. A layer with no name is named by its place, as the app names one. The colours are the
 * app's own, and the diagram is marked as a picture that is not meant to run. Its ids are its own, in the order of
 * the file: no id of the file is kept.
 */
export function documentOf(fileName: string, { layers, shapes, layerOf }: Placed, connectors: readonly Connector[]): ArchDocument {
  const doc = createDocument(nameOf(fileName, withoutEnding).name || undefined)
  doc.layers = layers.map(({ name, hidden, locked }, at) => ({ ...createLayer(name || `Layer ${at + 1}`, at, `l${at + 1}`), visible: !hidden, locked }))
  doc.groundLayerId = doc.layers[0].id
  const idOf = (shape: Shape): string => `n${shape.row}`
  for (const shape of shapes) {
    doc.nodes[idOf(shape)] = createNode({ id: idOf(shape), layerId: doc.layers[layerOf(shape.cell)].id, kind: shape.kind, label: shape.cell.value, x: shape.x, z: shape.z, size: { width: shape.width, depth: shape.depth } })
  }
  connectors.forEach(({ cell, source, target }, at) => {
    const id = `e${at + 1}`
    doc.edges[id] = createEdge({ id, source: idOf(source), target: idOf(target), label: cell.value, style: cell.style.noArrow ? { arrowEnd: 'none' } : {} })
  })
  doc.factory = { scenarios: [], kinds: [], office: { ...DEFAULT_FACTORY_DOC.office }, kept: [] }
  markNotMeantToRun(doc.factory, true)
  return doc
}
