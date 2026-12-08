import { footprintBounds, pointInFootprint } from './geometry'
import { neighboursOf } from './neighbours'
import type { DiagramContent, NodeItem } from './types'

/**
 * Whether a shape has an item already, close to it: the ONE
 * rule of what "close" is, for the offers beside a new shape and for the menu that says why a row is greyed
 * (./goesWith.ts). Pure: a diagram in, the shape that counts and how it counts out.
 */

/**
 * How far apart two shapes of one layer may stand, footprint to footprint in plan, and still be beside each
 * other: the widest air the app's own makers leave beside a shape.
 */
export const CLOSE = 120

/** The shape that counts as the item, and how: joined by a connector, a zone the shape stands in, or beside it and not connected. */
export interface Has {
  shape: NodeItem
  by: 'joined' | 'zone' | 'near'
}

/** The air between two footprints in plan: 0 where they touch or lie on one another. */
function airBetween(a: NodeItem, b: NodeItem): number {
  const [one, other] = [footprintBounds(a), footprintBounds(b)]
  const dx = Math.max(0, one.minX - other.maxX, other.minX - one.maxX)
  const dz = Math.max(0, one.minZ - other.maxZ, other.minZ - one.maxZ)
  return Math.hypot(dx, dz)
}

/**
 * The first shape that counts as the item for `node`, by the strongest tie: one JOINED to it by a connector,
 * whichever way and on whichever layer (in the examples what an agent calls is nearly always on another layer);
 * else a zone of its layer that holds its centre; else a shape that is no zone and stands NEAR on its own layer
 * (`CLOSE`). Another layer never counts as near: in 3D it is far away, and a drawing keeps the models of every
 * agent on the layer under them. Null where the shape has none.
 * @param counts whether a shape is the item that is asked about
 */
export function hasAlready(content: DiagramContent, node: NodeItem, counts: (other: NodeItem) => boolean): Has | null {
  const joined = neighboursOf(content, node.id).find((neighbour) => counts(neighbour.other))
  if (joined) return { shape: joined.other, by: 'joined' }
  const beside = Object.values(content.nodes).filter((other) => other.id !== node.id && other.layerId === node.layerId && counts(other))
  const zone = beside.find((other) => other.kind === 'zone' && pointInFootprint(other, node.position))
  if (zone) return { shape: zone, by: 'zone' }
  const near = beside.find((other) => other.kind !== 'zone' && airBetween(node, other) <= CLOSE)
  return near ? { shape: near, by: 'near' } : null
}
