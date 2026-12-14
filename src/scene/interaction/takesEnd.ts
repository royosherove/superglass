import type { ArchDocument, ID, NodeItem } from '../../model/types'
import { zonesRound } from '../handles/underPointer'
import { nodeReacts } from './reach'

/**
 * Who takes the end of a connector whose other end is on the shape `otherId`. A connector pulled out of a
 * connection dot and the handle on the end of a connector both ask here.
 *
 * A shape or a zone that reacts takes it. The zones that the shape at the other end stands in do not: seen from
 * inside a zone its ground, its frame and its title are empty space, where a pull opens the list of shapes and
 * the chosen shape lands in the zone. The shape at the other end is let through: it hides what is behind it, and
 * the landing says what a drop on it does.
 */
export function takesEndFrom(doc: ArchDocument, otherId: ID): (node: NodeItem) => boolean {
  const other: NodeItem | undefined = doc.nodes[otherId]
  const round = other ? zonesRound(doc, other) : []
  return (node) => nodeReacts(doc, node) && !round.includes(node)
}
