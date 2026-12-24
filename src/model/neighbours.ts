import { trailOf } from './diagrams'
import { resolveEdgeFactory } from './factory'
import { ownEntry } from './ownEntry'
import type { ArchDocument, DiagramContent, EdgeFactory, EdgeItem, ID, NodeItem } from './types'

/**
 * What a shape is joined to: the ONE reading of "what comes in here, and where does this go"
 * for one shape, for a small map of what else is connected to it. Pure: a diagram in, a list
 * out; whether a neighbour is shown on the stage is the window's to say.
 */

/** A connector at a shape, seen from that shape. */
export interface Joined {
  connector: EdgeItem
  /** The end of the connector that is AT the shape: `'target'` where the connector ends here, `'source'` where it starts here. */
  end: 'source' | 'target'
  /** The shape at the connector's far end. */
  other: NodeItem
}

/** A connector at a shape with what it is in a run. */
export interface Neighbour extends Joined {
  /** What the connector is in a run, as `resolveEdgeFactory` reads it: its role, the outcome it waits for, what it carries. */
  says: Pick<EdgeFactory, 'role' | 'on' | 'carries'>
}

const FAR_END = { source: 'target', target: 'source' } as const

/** A shape of a diagram by its id. An id may be any word: the diagram's own entries alone are asked. */
export const shapeIn = (nodes: Readonly<Record<ID, NodeItem>>, id: ID): NodeItem | undefined => ownEntry(nodes, id)

/** A connector of a drawing by its id, asked as a shape is (`shapeIn`): an id may be any word, so the drawing's own entries alone are asked. */
export const connectorIn = (edges: Readonly<Record<ID, EdgeItem>>, id: ID): EdgeItem | undefined => ownEntry(edges, id)

/** A connector of a drawing with the two shapes it joins. */
export interface Joins {
  edge: EdgeItem
  /** The shape it leaves: its source, whatever heads a person drew. */
  from: NodeItem
  /** The shape it arrives at: its target. */
  to: NodeItem
}

/** The connector `id` of a drawing with its two shapes; undefined where the drawing has no such connector, or where a shape at one of its ends is gone. */
export function joinedBy(doc: Pick<ArchDocument, 'edges' | 'nodes'>, id: ID): Joins | undefined {
  const edge = connectorIn(doc.edges, id)
  const from = edge && shapeIn(doc.nodes, edge.source.nodeId)
  const to = edge && shapeIn(doc.nodes, edge.target.nodeId)
  return edge && from && to ? { edge, from, to } : undefined
}

/**
 * A connector as it is joined to a shape at `end`; undefined where that end is at another shape, where the
 * connector leads from the shape to itself, and where the shape at its far end is gone.
 */
function joinedAt(content: Pick<DiagramContent, 'nodes'>, connector: EdgeItem, end: Joined['end'], shape: ID): Joined | undefined {
  const far = connector[FAR_END[end]].nodeId
  if (connector[end].nodeId !== shape || far === shape) return undefined
  const other = shapeIn(content.nodes, far)
  return other && { connector, end, other }
}

/**
 * Every connector of a diagram that joins a shape to ANOTHER shape, each once, in the order the document keeps
 * them. Left out: a connector that leads from the shape to itself, and one whose other shape is gone.
 */
export function neighboursOf(content: DiagramContent, nodeId: ID): Neighbour[] {
  const out: Neighbour[] = []
  for (const connector of Object.values(content.edges)) {
    const joined = joinedAt(content, connector, 'target', nodeId) ?? joinedAt(content, connector, 'source', nodeId)
    if (joined) out.push({ ...joined, says: resolveEdgeFactory(content, connector) })
  }
  return out
}

/** The connectors that join a shape and one neighbour of it, whichever way each leads, in the order the document keeps them. */
export const connectorsBetween = (content: DiagramContent, shape: ID, neighbour: ID): ID[] =>
  neighboursOf(content, shape)
    .filter(({ other }) => other.id === neighbour)
    .map(({ connector }) => connector.id)

/**
 * The shape of the open diagram that the app sends work to where a connector's end at the doorway says no
 * shape that is there; null where it chooses none. The window's to say: the stage draws it at the rim.
 */
type ChosenInside = (connector: EdgeItem, end: Joined['end']) => ID | null

const NONE_CHOSEN: ChosenInside = () => null

/**
 * While a diagram inside a shape is open: the connectors of the diagram ABOVE that go in at this shape or come
 * out of it, each with its end at the doorway (the shape a person came through; `'target'`: it goes in here)
 * and the shape outside, in the order the document keeps them. A connector says so by naming the shape at its
 * end at the doorway (`EdgeEnd.inside`); one that names none leads to the shape `chosen` answers for that end.
 * Empty at the root, and for a shape the doorway does not lead to.
 */
export function fromOutside(doc: ArchDocument, nodeId: ID, chosen: ChosenInside = NONE_CHOSEN): Joined[] {
  const trail = trailOf(doc)
  const above = trail[trail.length - 1]
  if (!above) return []
  const out: Joined[] = []
  for (const connector of Object.values(above.edges)) {
    for (const end of ['target', 'source'] as const) {
      const leadsHere = connector[end].inside === nodeId || chosen(connector, end) === nodeId
      const joined = leadsHere ? joinedAt(above, connector, end, above.viaNodeId) : undefined
      if (joined) out.push(joined)
    }
  }
  return out
}
