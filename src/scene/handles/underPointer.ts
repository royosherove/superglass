import { zoneOfNode } from '../../model/factory'
import type { DiagramContent, NodeItem } from '../../model/types'

/**
 * What is under the pointer where shapes and zones lie over each other: one rule for a connector that is drawn,
 * for an end that is carried and for the Connect tool. A zone is a see-through backdrop, so a shape that is no
 * zone comes before any zone, and of zones that lie in each other the innermost comes first.
 */

type Among = (node: NodeItem) => boolean

const SHAPES: Among = (node) => node.kind !== 'zone'
const ZONES: Among = (node) => node.kind === 'zone'
const NONE: Among = () => false

/**
 * A shape that is no zone before a zone: `find` is asked among the shapes first and, only where it finds none,
 * among the zones. `inFront` lets through those of an earlier turn: taken or not, they still hide a zone.
 */
export function shapeBeforeZone<T>(find: (among: Among, inFront: Among) => T | null): T | null {
  return find(SHAPES, NONE) ?? find(ZONES, SHAPES)
}

/** The zones a shape stands in, innermost first: its zone, the zone that one stands in, and so on (`zoneOfNode`). */
export function zonesRound(content: DiagramContent, node: NodeItem): NodeItem[] {
  const round: NodeItem[] = []
  for (let zone = zoneOfNode(content, node); zone; zone = zoneOfNode(content, zone)) round.push(zone)
  return round
}

/**
 * Of two zones under the pointer that lie in each other: true where `zone` stands in `other`, false where `other`
 * stands in it. Null where neither stands in the other, and for any shape that is no zone.
 */
export function innerOfZones(content: DiagramContent, zone: NodeItem, other: NodeItem): boolean | null {
  if (!ZONES(zone) || !ZONES(other)) return null
  if (zonesRound(content, zone).includes(other)) return true
  if (zonesRound(content, other).includes(zone)) return false
  return null
}
