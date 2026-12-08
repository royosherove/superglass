import { layerById } from '../../model/layers'
import type { ArchDocument, EdgeItem, ID } from '../../model/types'
import { useLayerInert, useLayerOutOfFocus } from '../../store/selectors'
import { presenceOpacity } from '../layerDive'

/**
 * How the layer rules apply to a connector, which has no layer of its own: it belongs to the layers of its
 * two ends.
 *
 * Hidden and locked layers (the document's own rules) mirror the interaction module: a connector is drawn
 * whole only when both its layers are shown (with exactly one shown `EdgesView` draws it half-shown and hands
 * that end's layer as both its layers here), and stays reachable while at least one of them is not locked, so a
 * riser from the layer being worked on can still be picked when its other end is locked away.
 *
 * Focus, the dive and the reveal (docs/ARCHITECTURE.md §4.2, §4.9) go the other way: a connector takes the
 * WEAKER of its two ends. It is dimmed when either layer is out of focus, as faint as the fainter of the two
 * while the camera dives through them, not there at all while either is waiting to be revealed (a riser down
 * into a layer that has not appeared yet would give it away), and deaf to the pointer when either is inert.
 * What looks faint cannot be picked.
 */

/** The layers of a connector's two ends. */
export interface EdgeLayers {
  source: ID
  target: ID
}

/** The layers a connector runs between, or null when one of its shapes is gone. */
export function edgeLayers(doc: ArchDocument, edge: EdgeItem): EdgeLayers | null {
  const a = doc.nodes[edge.source.nodeId]
  const b = doc.nodes[edge.target.nodeId]
  return a && b ? { source: a.layerId, target: b.layerId } : null
}

/** True when the document lets the connector be pointed at: both its layers shown, and not both of them locked. */
export function edgeReachable(doc: ArchDocument, edge: EdgeItem): boolean {
  const layers = edgeLayers(doc, edge)
  if (!layers) return false
  const source = layerById(doc, layers.source)
  const target = layerById(doc, layers.target)
  if (!source?.visible || !target?.visible) return false
  return !source.locked || !target.locked
}

/** True when either end of the connector is on a layer that is out of focus: it is drawn dimmed. */
export function useEdgeOutOfFocus(layers: EdgeLayers): boolean {
  const source = useLayerOutOfFocus(layers.source)
  const target = useLayerOutOfFocus(layers.target)
  return source || target
}

/** True when either end of the connector is on a layer that ignores the pointer (out of focus, or a ghost). */
export function useEdgeInert(layers: EdgeLayers): boolean {
  const source = useLayerInert(layers.source)
  const target = useLayerInert(layers.target)
  return source || target
}

/**
 * How much of a connector the dive and the reveal leave: 1 (solid) down to the opacity of a ghost, and 0
 * when it is not to be drawn. It is that of the fainter of its two layers, so a connector between a ghost
 * layer and a solid one is a ghost, and one that reaches a layer not yet revealed is not there.
 * Read it every frame.
 */
export function edgePresence(layers: EdgeLayers): number {
  return Math.min(presenceOpacity(layers.source), presenceOpacity(layers.target))
}
