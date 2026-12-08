import { pointInFootprint } from '../model/geometry'
import { isNodeEditable } from '../model/layers'
import type { ArchDocument, ID, NodeItem, Vec2 } from '../model/types'
import { tidy } from './arrange'
import type { Positions } from './arrange'

/**
 * Moving shapes from the keyboard (nudge, align, distribute), with the same manners as dragging them:
 * a zone carries the shapes that sit inside it, locked shapes stay put, and a connector's hand-placed bend
 * points travel along when both of its ends move together.
 */

function footprintArea(node: NodeItem): number {
  return node.size.width * node.size.depth
}

/**
 * The shapes a zone carries when it moves: everything on its layer whose centre lies inside it and that is
 * smaller than the zone. This is the rule dragging uses (scene/interaction/zones.ts), so a zone behaves the
 * same under the pointer and under the arrow keys. The size test keeps a large backdrop from being carried
 * off by a small zone on top of it, and two overlapping zones from dragging each other round in circles.
 */
export function zoneContents(doc: ArchDocument, zone: NodeItem): NodeItem[] {
  if (zone.kind !== 'zone') return []
  const area = footprintArea(zone)
  return Object.values(doc.nodes).filter(
    (node) =>
      node.id !== zone.id &&
      node.layerId === zone.layerId &&
      footprintArea(node) < area &&
      pointInFootprint(zone, node.position),
  )
}

/**
 * Turns "these shapes go here" into the full set of moves: drops shapes that may not move, and adds the
 * contents of every zone that moves (unless a content shape has a move of its own).
 *
 * @returns how far each shape travels, by id
 */
export function planMoves(doc: ArchDocument, positions: Positions): Map<ID, Vec2> {
  const moves = new Map<ID, Vec2>()
  for (const [id, to] of Object.entries(positions)) {
    const node = doc.nodes[id]
    if (!node || !isNodeEditable(doc, node)) continue
    const delta = { x: to.x - node.position.x, z: to.z - node.position.z }
    if (delta.x !== 0 || delta.z !== 0) moves.set(id, delta)
  }
  // Zones found on the way (a zone inside a moving zone) are processed in turn, so nesting works to any depth.
  const queue = [...moves.keys()]
  for (let i = 0; i < queue.length; i++) {
    const zone = doc.nodes[queue[i]]
    const delta = moves.get(queue[i])
    if (!zone || !delta || zone.kind !== 'zone') continue
    for (const inside of zoneContents(doc, zone)) {
      if (moves.has(inside.id) || positions[inside.id] || !isNodeEditable(doc, inside)) continue
      moves.set(inside.id, delta)
      queue.push(inside.id)
    }
  }
  return moves
}

/**
 * Applies planned moves to a document draft.
 *
 * Everything it writes is written to three decimals, as a drag writes it. A move is planned as a distance, and a
 * position plus a distance is not the number that was asked for: 320 + (2.59 - 320) is 2.589999999999975. So what
 * the arrange maths decided ("2.59") is what the document gets, for the shapes that were sent somewhere and for
 * the ones a zone carries along.
 */
export function applyMoves(draft: ArchDocument, moves: ReadonlyMap<ID, Vec2>): void {
  if (moves.size === 0) return
  for (const [id, delta] of moves) {
    const node = draft.nodes[id]
    if (!node) continue
    node.position.x = tidy(node.position.x + delta.x)
    node.position.z = tidy(node.position.z + delta.z)
  }
  for (const edge of Object.values(draft.edges)) {
    if (!edge.waypoints?.length) continue
    const a = moves.get(edge.source.nodeId)
    const b = moves.get(edge.target.nodeId)
    // Bend points belong to the pair: they follow only when both ends make the same move.
    if (!a || !b || a.x !== b.x || a.z !== b.z) continue
    for (const point of edge.waypoints) {
      point.x = tidy(point.x + a.x)
      point.z = tidy(point.z + a.z)
    }
  }
}

/** The positions that result from shifting each of the given shapes by the same amount. */
export function shiftedPositions(nodes: readonly NodeItem[], delta: Vec2): Positions {
  const out: Positions = {}
  for (const node of nodes) out[node.id] = { x: node.position.x + delta.x, z: node.position.z + delta.z }
  return out
}
