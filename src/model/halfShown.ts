import type { ArchDocument, EdgeItem, ID, Layer } from './types'

/**
 * The connectors of which only one end is seen: a shape on a layer that is shown, joined to a shape on a layer
 * that is not. The stage draws such a connector from the shape that is seen and lets it go out in the air, so
 * that a person knows the shape is joined to something that is not shown.
 *
 * This is the one place that says "one end shown". Nothing is stored: it is asked of the document as it stands.
 */

/** Which of a connector's two ends. */
export type EdgeEnd = 'source' | 'target'

export interface HalfShownEdge {
  edge: EdgeItem
  /** The end whose shape stands on a shown layer. */
  shown: EdgeEnd
  /** The layer of the shape at the other end: the one that is not shown. */
  awayLayerId: ID
}

/** A layer is shown when its eye is open, unless a caller knows more (a way of looking that takes layers away). */
function eyeOpen(layer: Layer): boolean {
  return layer.visible
}

/**
 * The connectors whose two shapes exist and of which exactly one stands on a shown layer, in the document's
 * order. A connector with both ends shown is whole and one with neither is not there: neither is listed.
 */
export function halfShownEdges(doc: ArchDocument, isShown: (layer: Layer) => boolean = eyeOpen): HalfShownEdge[] {
  const shown = new Set(doc.layers.filter(isShown).map((layer) => layer.id))
  const half: HalfShownEdge[] = []
  for (const edge of Object.values(doc.edges)) {
    const source = doc.nodes[edge.source.nodeId]
    const target = doc.nodes[edge.target.nodeId]
    if (!source || !target) continue
    const sourceShown = shown.has(source.layerId)
    if (sourceShown === shown.has(target.layerId)) continue
    half.push(sourceShown ? { edge, shown: 'source', awayLayerId: target.layerId } : { edge, shown: 'target', awayLayerId: source.layerId })
  }
  return half
}
