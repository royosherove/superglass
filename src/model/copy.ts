import { keepExplanations } from './explanation'
import { rectCenter, snap } from './geometry'
import type { Rect2 } from './geometry'
import { groupCopies } from './group'
import { copyMarks, copyShape } from './phases'
import { placeMoved, placesMoved } from './shapeDiffers'
import type { ArchDocument, DiagramContent, DocSettings, EdgeItem, Explanation, ID, NodeItem, Vec2 } from './types'
import { WORLD } from './validate'

/**
 * How copies of shapes are laid into a diagram: the one rule of a copy. Paste, Duplicate and every other copy
 * a person makes go through it by the store's `insertFragment`, and an agent's copy by the operation
 * `copyShapes` (src/api/ops.ts).
 */

/** A self-contained set of nodes and the edges between them (clipboard / duplicate / templates). */
export interface Fragment {
  nodes: NodeItem[]
  edges: EdgeItem[]
  /** The explanations that arrive with these items (a paste), by id: kept in the step that inserts the items that show them. */
  explanations?: Record<ID, Explanation>
}

/** Where and how the copies of a fragment are laid. */
export interface CopyPlace {
  /** How far every copy is moved from the place of its original; the bend points of the connectors move along. */
  offset?: Vec2
  /** The one layer every copy stands on. Absent: each keeps its layer where the diagram has it. */
  layerId?: ID
  /** The layer of a copy whose own layer the diagram does not have. */
  fallbackLayerId: ID
  /** The phase in hand, which a copy comes in with; null: a copy keeps what its original says of phases. */
  inHand: ID | null
  /** Makes the id of a new shape ('n') or connector ('e'), and the word of a new group ('u'). */
  id: (prefix: 'n' | 'e' | 'u') => ID
}

/**
 * How far copies are moved so that the middle of `bounds`, the room their originals take together, lands on
 * `point`. Where the drawing snaps to its grid the shift is snapped, not the shapes: they stay on the grid
 * exactly as far as their originals were.
 */
export function shiftOnto(bounds: Rect2, point: Vec2, settings: Pick<DocSettings, 'snapToGrid' | 'gridSize'>): Vec2 {
  const centre = rectCenter(bounds)
  const dx = point.x - centre.x
  const dz = point.z - centre.z
  return settings.snapToGrid ? { x: snap(dx, settings.gridSize), z: snap(dz, settings.gridSize) } : { x: dx, z: dz }
}

/**
 * The storeys a stack of layers lacks for copies that keep their storeys. The anchor layer of the copies lands
 * on the layer at index `active` of a stack whose top layer is at index `top`; the copies reach from `lowest`
 * storeys under the anchor (0 or less) to `highest` above it. Each lacking storey is said by its distance from
 * the anchor, the nearest to the stack first.
 */
export function storeysLacking(active: number, top: number, lowest: number, highest: number): { above: number[]; below: number[] } {
  const above: number[] = []
  for (let offset = top - active + 1; offset <= highest; offset++) above.push(offset)
  const below: number[] = []
  for (let offset = -active - 1; offset >= lowest; offset--) below.push(offset)
  return { above, below }
}

/**
 * Lays copies of a fragment's shapes into `into`, a diagram of `doc`, in place, each under a new id, and copies
 * of its connectors between them: a connector whose two ends are not both in the fragment is left out. The
 * explanations that arrive with the fragment are kept in the same step. Copies that come together out of one
 * group are a group of their own, and no copy is in the group of its original (`groupCopies`).
 *
 * @returns the ids of the copies, in the order of the fragment
 */
export function layCopies(doc: ArchDocument, into: DiagramContent, fragment: Fragment, place: CopyPlace): { nodeIds: ID[]; edgeIds: ID[] } {
  const nodeIds: ID[] = []
  const edgeIds: ID[] = []
  // With the items that show them: an explanation that nothing shows does not outlive a step.
  if (fragment.explanations) keepExplanations(doc, Object.values(fragment.explanations))
  const map = new Map<ID, ID>()
  const copies: NodeItem[] = []
  for (const source of fragment.nodes) {
    const copy: NodeItem = JSON.parse(JSON.stringify(source))
    if (place.offset) {
      copy.position = placeMoved(copy.position, place.offset, WORLD)
      // Beside its original in every phase: the places that it says of later phases go the same distance.
      if (copy.later) copy.later = placesMoved(copy.later, place.offset, WORLD)
    }
    copyShape(doc, copy, place.inHand)
    copy.id = place.id('n')
    if (place.layerId) copy.layerId = place.layerId
    else if (!into.layers.some((l) => l.id === copy.layerId)) copy.layerId = place.fallbackLayerId
    map.set(source.id, copy.id)
    into.nodes[copy.id] = copy
    copies.push(copy)
    nodeIds.push(copy.id)
  }
  groupCopies(fragment.nodes, copies, () => place.id('u'))
  for (const source of fragment.edges) {
    const a = map.get(source.source.nodeId)
    const b = map.get(source.target.nodeId)
    if (!a || !b) continue
    const copy: EdgeItem = JSON.parse(JSON.stringify(source))
    copyMarks(doc, copy, place.inHand)
    copy.id = place.id('e')
    copy.source.nodeId = a
    copy.target.nodeId = b
    const { offset } = place
    if (copy.waypoints && offset) copy.waypoints = copy.waypoints.map((p) => ({ x: p.x + offset.x, z: p.z + offset.z }))
    into.edges[copy.id] = copy
    edgeIds.push(copy.id)
  }
  return { nodeIds, edgeIds }
}
