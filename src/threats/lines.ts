import { rotateLocal } from '../model/geometry'
import type { DiagramContent, ID, NodeItem, Vec2 } from '../model/types'
import { isTreeNode } from './tree'

/**
 * Which flows cross a trust boundary that is drawn as a line. A line has no inside: a flow crosses it where
 * its two ends stand on its two sides. Read on the plan, on whatever layer the line and each end stand, and
 * where the connector runs counts for nothing: the answer is the same flat and with the ends on other layers.
 */

/** The concept of the pack's trust boundary drawn as a line. */
export const BOUNDARY_LINE = 'threat-trust-line'

export function isBoundaryLine(shape: Pick<NodeItem, 'concept'>): boolean {
  return shape.concept === BOUNDARY_LINE
}

/** One side of a line or the other. Which is which is the line's own: turned by a half, the two change places. */
type Side = 1 | -1

export interface LineCrossing {
  connector: ID
  /** The side of the line on which the flow begins; it ends on the other. */
  from: Side
}

type Diagram = Pick<DiagramContent, 'nodes' | 'edges'>

/** Nearer to the line than this, a place stands on it: a turned line is worked out with rounded numbers. */
const HAIR = 1e-6

/**
 * The side of a line that a place stands on, worked out for one line once. The line is the middle of its shape
 * along the longer side (down the shape where the two are equal, as the pack draws it), turned with the shape.
 * A place stands on a side where, set square onto the line, it falls within the line's length and not on the
 * line itself; any other place, and every place where a number is missing, stands on no side.
 */
function sidesOf(line: NodeItem): (place: Vec2) => Side | undefined {
  const { width, depth } = line.size
  const along = depth >= width ? rotateLocal(line, 0, 1) : rotateLocal(line, 1, 0)
  const half = Math.max(width, depth) / 2
  const { x, z } = line.position
  return (place) => {
    const [dx, dz] = [place.x - x, place.z - z]
    if (!(Math.abs(dx * along.x + dz * along.z) <= half)) return undefined
    const across = dx * along.z - dz * along.x
    return across > HAIR ? 1 : across < -HAIR ? -1 : undefined
  }
}

/**
 * The connectors that cross one boundary line, in the order of the file: none for a shape that is no boundary
 * line. As in the reading of boundaries, an end is the centre of its shape, and a line of an attack tree is no
 * flow. One pass over the connectors, whatever else the drawing holds.
 */
export function flowsOverLine(content: Diagram, line: ID): LineCrossing[] {
  // An id may be any word: the drawing's own entries alone are asked.
  const there = (id: ID): NodeItem | undefined => (Object.hasOwn(content.nodes, id) ? content.nodes[id] : undefined)
  const boundary = there(line)
  if (!boundary || !isBoundaryLine(boundary)) return []
  const sideOf = sidesOf(boundary)
  const crossing: LineCrossing[] = []
  for (const { id, source, target } of Object.values(content.edges)) {
    const [began, ended] = [there(source.nodeId), there(target.nodeId)]
    if (!began || !ended) continue
    // The two sides first: they are two sums, and most connectors of a drawing do not cross a line.
    const from = sideOf(began.position)
    if (from === undefined || sideOf(ended.position) !== -from) continue
    if (!isTreeNode(began) && !isTreeNode(ended)) crossing.push({ connector: id, from })
  }
  return crossing
}
