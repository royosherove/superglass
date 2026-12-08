import { footprintBounds, rectsIntersect } from '../../model/geometry'
import type { Rect2 } from '../../model/geometry'
import { layerElevation } from '../../model/layers'
import type { ArchDocument, ID, NodeItem } from '../../model/types'

/**
 * Keeps overlapping shapes of the same height from fighting over the same pixels.
 *
 * Two boxes that overlap on a layer have their top faces in exactly the same plane, and the renderer cannot
 * tell which is in front: the overlap flickers. Dragging one shape across another does this all the time.
 * So each shape gets a rank: one more than the highest rank among the earlier shapes it overlaps whose top
 * is level with its own. The scene raises a shape by `STACK_STEP` per rank, too little to notice, which puts
 * the later shape cleanly on top, as it would be on a whiteboard.
 */

/** Height added per rank, in world units. */
export const STACK_STEP = 1.5
/** Tops closer than this count as level. */
const LEVEL = 0.75
/** Footprints must overlap by more than this to count: shapes that merely touch do not. */
const TOUCHING = 0.05

interface Placed {
  bounds: Rect2
  rank: number
}

/** Shapes never change in place, so a footprint's bounds can be remembered per shape object. */
const boundsOf = new WeakMap<NodeItem, Rect2>()

function overlapBounds(node: NodeItem): Rect2 {
  let bounds = boundsOf.get(node)
  if (!bounds) {
    const b = footprintBounds(node)
    bounds = { minX: b.minX + TOUCHING, maxX: b.maxX - TOUCHING, minZ: b.minZ + TOUCHING, maxZ: b.maxZ - TOUCHING }
    boundsOf.set(node, bounds)
  }
  return bounds
}

/** Rank of every shape that is stacked on another (shapes missing from the map have rank 0). */
export function stackRanks(doc: ArchDocument): Map<ID, number> {
  const ranks = new Map<ID, number>()
  const byLayer = new Map<ID, NodeItem[]>()
  for (const node of Object.values(doc.nodes)) {
    // Free text has no faces to fight over.
    if (node.kind === 'text') continue
    const list = byLayer.get(node.layerId)
    if (list) list.push(node)
    else byLayer.set(node.layerId, [node])
  }
  // Shapes whose tops are level, across all layers (layers can share an elevation when the stack is collapsed).
  const levels = new Map<number, Placed[]>()
  for (const layer of doc.layers) {
    if (!layer.visible) continue
    const elevation = layerElevation(doc, layer.id)
    for (const node of byLayer.get(layer.id) ?? []) {
      const level = Math.round((elevation + node.lift + node.size.height) / LEVEL)
      const bounds = overlapBounds(node)
      let peers = levels.get(level)
      if (!peers) levels.set(level, (peers = []))
      let rank = 0
      for (const peer of peers) {
        if (peer.rank >= rank && rectsIntersect(peer.bounds, bounds)) rank = peer.rank + 1
      }
      peers.push({ bounds, rank })
      if (rank > 0) ranks.set(node.id, rank)
    }
  }
  return ranks
}

let lastDoc: ArchDocument | null = null
let lastRanks = new Map<ID, number>()

/** How many levels a shape is stacked above the shapes it overlaps (0 for most). Worked out once per document. */
export function stackRank(doc: ArchDocument, id: ID): number {
  if (doc !== lastDoc) {
    lastRanks = stackRanks(doc)
    lastDoc = doc
  }
  return lastRanks.get(id) ?? 0
}
