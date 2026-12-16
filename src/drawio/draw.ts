import { createDocument, createEdge, createNode } from '../model/defaults'
import { DEFAULT_FACTORY_DOC } from '../model/factory'
import { cutTo, oneLine } from '../model/line'
import { markNotMeantToRun } from '../model/notMeantToRun'
import type { ArchDocument } from '../model/types'
import type { Connector } from './connectors'
import { labelOf } from './label'
import { DRAWIO_LIMITS } from './limits'
import type { Cell } from './read'
import type { Shape } from './shapes'

/** The name of a diagram that is made of a file: the file's name on one line, without its ending, as long as a name may be. */
function nameOf(fileName: string): string {
  const line = oneLine(fileName)
  const ending = line.lastIndexOf('.')
  return cutTo(ending < 0 ? line : line.slice(0, ending), DRAWIO_LIMITS.name).trim()
}

const label = (cell: Cell): string => labelOf(cell.value, cell.style.html)

/**
 * The diagram of the shapes and connectors that were made of a file: all on one layer, in the app's own colours,
 * marked as a picture that is not meant to run. Its ids are its own, in the order of the file: no id of the file
 * is kept.
 */
export function documentOf(fileName: string, shapes: readonly Shape[], connectors: readonly Connector[]): ArchDocument {
  const doc = createDocument(nameOf(fileName) || undefined)
  const layer = { ...doc.layers[0], id: 'l1' }
  doc.layers = [layer]
  doc.groundLayerId = layer.id
  const idOf = (shape: Shape): string => `n${shape.row}`
  for (const shape of shapes) {
    doc.nodes[idOf(shape)] = createNode({ id: idOf(shape), layerId: layer.id, kind: shape.kind, label: label(shape.cell), x: shape.x, z: shape.z, size: { width: shape.width, depth: shape.depth } })
  }
  connectors.forEach(({ cell, source, target }, at) => {
    const id = `e${at + 1}`
    doc.edges[id] = createEdge({ id, source: idOf(source), target: idOf(target), label: label(cell), style: cell.style.noArrow ? { arrowEnd: 'none' } : {} })
  })
  doc.factory = { scenarios: [], kinds: [], office: { ...DEFAULT_FACTORY_DOC.office }, kept: [] }
  markNotMeantToRun(doc.factory, true)
  return doc
}
