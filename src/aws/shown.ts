import type { ArchDocument, ID } from '../model/types'
import { placesOf } from './binding'

/** What a tab shows, as a plain record: the diagram it has open (null: the root) and the layers it hides. */
export interface TabView {
  diagram: ID | null
  hiddenLayers: readonly ID[]
}

/**
 * WHAT A TAB SHOWS IS NOT THE RULE'S: the shown shape that wears a shape of the document. Itself where it is in
 * the open diagram on a shown layer; for a shape inside a shape that is not open, the shape of the open diagram
 * that holds it; null where that one is on a hidden layer, or where the shape is not under the open diagram.
 */
export function wornBy(doc: ArchDocument, shape: ID, view: TabView): ID | null {
  const { shapes } = placesOf(doc)
  const byId = new Map(shapes.map((placed) => [placed.node.id, placed]))
  let at = byId.get(shape)
  // Up through the shapes that hold it, as far as the open diagram: a ring of diagrams ends at the root.
  for (let steps = 0; at !== undefined && at.diagram !== view.diagram && steps < shapes.length; steps++) at = at.holder === null ? undefined : byId.get(at.holder)
  return at === undefined || at.diagram !== view.diagram || view.hiddenLayers.includes(at.node.layerId) ? null : at.node.id
}
