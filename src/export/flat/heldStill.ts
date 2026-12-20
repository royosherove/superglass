import type { ArchDocument } from '../../model/types'

/**
 * A drawing with its list of shapes as the stage holds it: frozen, as the store freezes the list of every
 * drawing that it shows. The heights of the layers are reckoned once for a frozen list and anew at every
 * asking for a list that can still be written (../../model/layerRoom), and whoever lays a drawing out asks
 * them once a shape, once a bar of a Sankey and once an end of a band. A drawing whose list is frozen comes
 * back itself. Of any other the list is copied: the drawing of the caller is not written.
 */
export function shapesHeldStill(doc: ArchDocument): ArchDocument {
  return Object.isFrozen(doc.nodes) ? doc : { ...doc, nodes: Object.freeze({ ...doc.nodes }) }
}
