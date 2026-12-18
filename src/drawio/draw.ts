import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { DEFAULT_FACTORY_DOC } from '../model/factory'
import { group } from '../model/group'
import { markNotMeantToRun } from '../model/notMeantToRun'
import type { ArchDocument } from '../model/types'
import { cutTo } from '../model/line'
import type { Connector } from './connectors'
import { labelOf } from './label'
import { DRAWIO_LIMITS } from './limits'
import { connectorLook, connectorRoute, shapeLook } from './looks'
import { nameOf } from './shapes'
import type { Placed, Shape } from './shapes'
import { standingOf } from './turn'

/** The name of a file without its ending. */
function withoutEnding(line: string): string {
  const ending = line.lastIndexOf('.')
  return ending < 0 ? line : line.slice(0, ending)
}

/** A name that draw.io itself gives a page by its place: "Page-1". */
const NAMED_BY_ITS_PLACE = /^page-\d+$/i

/**
 * The name of the diagram of one page of a file of several: the page's own, kept as the name of a layer is; where
 * the page has none, or only the one that draw.io gave it by its place, the name of the file with the page's number.
 */
export function pageNameOf(written: string, fileName: string, number: number): string {
  const { name } = nameOf(labelOf(written, false))
  if (name !== '' && !NAMED_BY_ITS_PLACE.test(name)) return name
  const numbered = ` ${number}`
  const file = nameOf(fileName, withoutEnding).name || 'Page'
  return `${cutTo(file, DRAWIO_LIMITS.name - numbered.length).trim()}${numbered}`
}

/** A new diagram named as its file without its ending, as far as a diagram keeps a name; as any new diagram where nothing of the name is kept. */
export const namedAsFile = (fileName: string): ArchDocument => createDocument(nameOf(fileName, withoutEnding).name || undefined)

/**
 * The diagram of the layers, shapes and connectors that were made of a file: named as the file without its ending,
 * each layer under its name, hidden or locked as the file says, the first at the bottom, and every shape on the
 * layer that it lay on, turned as `turn.ts` says, a box and the marks that ride it one group. A layer with no name is named by its place, as the app names one. A shape and a connector
 * have the colours of the file where `looks.ts` keeps them, else the app's own, and the diagram is marked as a
 * picture that is not meant to run. Its ids are its own, in the order of
 * the file: no id of the file is kept.
 */
export function documentOf(fileName: string, { layers, shapes, layerOf }: Placed, connectors: readonly Connector[]): ArchDocument {
  const doc = namedAsFile(fileName)
  doc.layers = layers.map(({ name, hidden, locked }, at) => ({ ...createLayer(name || `Layer ${at + 1}`, at, `l${at + 1}`), visible: !hidden, locked }))
  doc.groundLayerId = doc.layers[0].id
  const idOf = (shape: Shape): string => `n${shape.row}`
  const groups = new Map<Shape, string[]>()
  for (const shape of shapes) {
    // A shape of the catalogue is made as the catalogue draws it, which a kind that is named would undo.
    const what = shape.concept ? { concept: shape.concept } : { kind: shape.kind }
    doc.nodes[idOf(shape)] = createNode({ id: idOf(shape), layerId: doc.layers[layerOf(shape.cell)].id, ...what, label: shape.words ?? shape.cell.value, x: shape.x, z: shape.z, ...standingOf(shape), style: shapeLook(shape) })
    if (!shape.group) continue
    const together = groups.get(shape.group)
    if (together) together.push(idOf(shape))
    else groups.set(shape.group, [idOf(shape)])
  }
  // A box and the marks that ride it are one group, under a word of the box.
  for (const [box, together] of groups) group(doc, together, `g${box.row}`)
  connectors.forEach(({ cell, source, target, label }, at) => {
    const id = `e${at + 1}`
    doc.edges[id] = createEdge({ id, source: idOf(source), target: idOf(target), label, routing: connectorRoute(cell.style), style: connectorLook(cell.style, label !== '') })
  })
  doc.factory = { scenarios: [], kinds: [], office: { ...DEFAULT_FACTORY_DOC.office }, kept: [] }
  markNotMeantToRun(doc.factory, true)
  return doc
}
