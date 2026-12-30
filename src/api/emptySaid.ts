import { FIRST_LAYER_NAME } from '../model/defaults'
import type { PlacedNode } from '../model/diagrams'
import type { DiagramContent, ID, Layer } from '../model/types'
import { MOST_SHOWN, show, showSome, showWhole } from './fields'

/**
 * What the check says of a layer and of a diagram inside a shape that hold nothing: which of them it names, and
 * the sentence of each with the operation that cures it. Nothing is said of a layer that is hidden, nor of one
 * in a diagram where nothing is drawn yet. A shape that comes in with a later phase stands on its layer in the
 * file, so a layer that a later phase fills is none of them.
 */

/** The empty layers of one diagram: the ones that it started with and nobody made their own, and the ones that somebody named or locked. */
export interface EmptyLayers {
  unused: Layer[]
  named: Layer[]
}

/** The layers of a diagram that are shown and hold nothing while something is drawn in the diagram. */
export function emptyLayersOf({ layers, nodes }: Pick<DiagramContent, 'layers' | 'nodes'>): EmptyLayers {
  const held = new Set(Object.values(nodes).map((node) => node.layerId))
  const empty = held.size === 0 ? [] : layers.filter((layer) => layer.visible && !held.has(layer.id))
  const isUnused = (layer: Layer): boolean => layer.name === FIRST_LAYER_NAME && !layer.locked
  return { unused: empty.filter(isUnused), named: empty.filter((layer) => !isUnused(layer)) }
}

const layerNamed = (layer: Layer): string => `${show(layer.name)} (${layer.id})`

/** `"diagram": "g1", `, or nothing for the main diagram: how an operation says where it is sent. */
const sentTo = (diagram: ID | null): string => (diagram === null ? '' : `"diagram": ${showWhole(diagram)}, `)

const removal = (layer: Layer, diagram: ID | null): string => `{ "op": "removeLayer", ${sentTo(diagram)}"layer": ${showWhole(layer.id)} }`

/** An empty layer that a diagram started with. `sheets`: whether the drawing draws the sheets of its layers. */
export function unusedLayerSaid(layer: Layer, diagram: ID | null, sheets: boolean): string {
  return `Layer ${layerNamed(layer)} is empty${sheets ? ' and stands as a blank sheet in 3D' : ''}. Every diagram starts with a layer of this name. Remove it: ${removal(layer, diagram)}`
}

/** The empty layers of one diagram that somebody named, all in one sentence; the operation is of the first. */
export function namedLayersSaid(layers: readonly Layer[], diagram: ID | null, sheets: boolean): string {
  const cure = removal(layers[0], diagram)
  if (layers.length === 1) return `Layer ${layerNamed(layers[0])} has nothing on it yet${sheets ? ' and stands as a blank sheet in 3D' : ''}. Put shapes on it, or remove it: ${cure}`
  return `Layers ${showSome(layers, layerNamed)} have nothing on them yet${sheets ? ' and stand as blank sheets in 3D' : ''}. Put shapes on them, or remove them one by one: ${cure}`
}

/** A diagram inside a shape with nothing in it. `openers`: the shapes that open it, one at the least. */
export function emptyDiagramSaid(diagram: ID, openers: readonly PlacedNode[]): string {
  const [{ node, diagramId }] = openers
  const label = node.label.replace(/\s+/g, ' ').trim()
  const oneOperation = openers.length <= MOST_SHOWN && openers.every((one) => one.diagramId === diagramId)
  const takenOff = oneOperation
    ? `take it off: { "op": "linkSubDiagram", ${sentTo(diagramId)}"shapes": [${openers.map((one) => showWhole(one.node.id)).join(', ')}], "to": null }`
    : `take it off the ${openers.length} shapes that open it: linkSubDiagram with "to": null, sent for the shapes of each diagram.`
  return `The diagram inside ${label ? show(label) : node.id} (${diagram}) is empty: who opens the shape sees nothing. Draw in it with "diagram": ${showWhole(diagram)}, or ${takenOff}`
}
