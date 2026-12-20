import { keepLayers } from './layerList'
import { layerHeights, storeyOf } from './layerRoom'
import type { ArchDocument, DiagramContent, EdgeItem, ID, Layer, NodeItem } from './types'

export function layerById(doc: Pick<DiagramContent, 'layers'>, id: ID): Layer | undefined {
  return doc.layers.find((l) => l.id === id)
}

/** Index in the bottom → top stack, or −1. */
export function layerIndex(doc: ArchDocument, id: ID): number {
  return doc.layers.findIndex((l) => l.id === id)
}

/**
 * How many storeys above the ground layer a layer stands, by the stack's order (below 0: under it): layers
 * that stand beside one another are on one storey (./storey). 0 for a layer that is not there. Never a height:
 * a tall shape makes the layers above it stand further apart.
 */
export function layerStorey(doc: ArchDocument, id: ID): number {
  return storeyOf(doc, id)
}

/**
 * World Y of a layer's plane. The lowest layer stands where the Spread alone puts it (the ground layer at 0),
 * and every other layer at least `settings.layerSpacing` over the one beneath: more where a tall shape beneath
 * needs the space, so the ground layer leaves 0 while a layer under it does (the one rule is ./layerRoom). A
 * layer that stands beside another has its height. 0 for a layer that is not there.
 */
export function layerElevation(doc: ArchDocument, id: ID): number {
  return layerHeights(doc, doc.settings.layerSpacing).get(id) ?? 0
}

export function isLayerVisible(doc: ArchDocument, id: ID): boolean {
  return layerById(doc, id)?.visible ?? false
}

export function isLayerLocked(doc: ArchDocument, id: ID): boolean {
  return layerById(doc, id)?.locked ?? false
}

export function nodesOnLayer(doc: ArchDocument, layerId: ID): NodeItem[] {
  return Object.values(doc.nodes).filter((n) => n.layerId === layerId)
}

/** Nodes on visible layers, in document order. */
export function visibleNodes(doc: ArchDocument): NodeItem[] {
  const visible = new Set(doc.layers.filter((l) => l.visible).map((l) => l.id))
  return Object.values(doc.nodes).filter((n) => visible.has(n.layerId))
}

/** Edges whose two end nodes both exist and sit on visible layers, in document order. */
export function visibleEdges(doc: ArchDocument): EdgeItem[] {
  const visible = new Set(doc.layers.filter((l) => l.visible).map((l) => l.id))
  return Object.values(doc.edges).filter((e) => {
    const a = doc.nodes[e.source.nodeId]
    const b = doc.nodes[e.target.nodeId]
    return !!a && !!b && visible.has(a.layerId) && visible.has(b.layerId)
  })
}

/** True when the node may be edited: neither it nor its layer is locked, and its layer is visible. */
export function isNodeEditable(doc: Pick<DiagramContent, 'layers'>, node: NodeItem): boolean {
  const layer = layerById(doc, node.layerId)
  return !!layer && layer.visible && !layer.locked && !node.locked
}

/** An edge that connects nodes on two different layers. */
export function isCrossLayerEdge(doc: ArchDocument, edge: EdgeItem): boolean {
  const a = doc.nodes[edge.source.nodeId]
  const b = doc.nodes[edge.target.nodeId]
  return !!a && !!b && a.layerId !== b.layerId
}

/** What merging layers comes to: the layer that stays and the ones that go. */
export interface LayerMerge {
  keep: ID
  gone: ID[]
}

/**
 * Plans a merge of layers, as an image editor does it: the layer that stays is `into` when it is one of them,
 * else the topmost of them (they are taken in the order of the stack, however they were named). Null with
 * fewer than two layers of this stack.
 */
export function planLayerMerge(layers: readonly Layer[], ids: readonly ID[], into?: ID): LayerMerge | null {
  const picked = layers.filter((l) => ids.includes(l.id))
  if (picked.length < 2) return null
  const keep = into !== undefined && picked.some((l) => l.id === into) ? into : picked[picked.length - 1].id
  return { keep, gone: picked.filter((l) => l.id !== keep).map((l) => l.id) }
}

/**
 * Carries a planned merge out on a diagram that may be changed in place (a draft of the store, a working copy
 * of an operation): every shape of the layers that go moves to the one that stays, where it stood; the layers
 * that go are removed; and the ground layer is the one that stays when it was one of those that went.
 * The layer that stays keeps its own name, colour, lock and visibility. One implementation, for the store and
 * for the operations.
 */
export function applyLayerMerge(diagram: { layers: Layer[]; nodes: Record<ID, NodeItem>; groundLayerId: ID }, merge: LayerMerge): void {
  const gone = new Set(merge.gone)
  for (const node of Object.values(diagram.nodes)) {
    if (gone.has(node.layerId)) node.layerId = merge.keep
  }
  keepLayers(diagram, (l) => !gone.has(l.id))
  if (gone.has(diagram.groundLayerId)) diagram.groundLayerId = merge.keep
}
