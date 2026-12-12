import { carriesNoData } from '../model/factory'
import { neighboursOf, type Joined, type Neighbour } from '../model/neighbours'
import type { DiagramContent, EdgeItem, ID, NodeItem } from '../model/types'

/*
 * Which connectors carry something, and which way: the one judgment for whoever shows it. Pure: a diagram in,
 * an answer out; whether a shape is on the stage is the window's to say.
 */

/** A connector carries one way, from the shape it leaves to the shape it arrives at, or both ways. */
export type FlowWay = 'one' | 'both'

/**
 * Which way one connector carries; null where it is still. Its way is its own, from its source to its target,
 * whatever heads a person drew. A use and a relation carry no data: still. A hand-off and a call carry, also
 * where the data flow is switched off. Of the heads only an arrow says a way: arrows at both ends say both
 * ways, and an arrow at the start alone speaks against the connector's own way: still.
 */
export function wayOf(connector: Pick<EdgeItem, 'style'>, says: Pick<Neighbour['says'], 'role'>): FlowWay | null {
  if (carriesNoData(says.role)) return null
  if (connector.style.arrowStart !== 'arrow') return 'one'
  return connector.style.arrowEnd === 'arrow' ? 'both' : null
}

/** A connector at a shape that carries. Its `end` says where: what ends at the shape comes in, what starts at it goes out. */
export interface Moving extends Joined {
  way: FlowWay
}

/**
 * The connectors of a shape that carry, each once, in the order the document keeps them. Left out: one that
 * is still, and one whose other shape `onStage` says is not on the stage.
 */
export function flowOf(content: DiagramContent, shape: ID, onStage: (shape: NodeItem) => boolean): Moving[] {
  const out: Moving[] = []
  for (const { connector, end, other, says } of neighboursOf(content, shape)) {
    const way = onStage(other) ? wayOf(connector, says) : null
    if (way) out.push({ connector, end, other, way })
  }
  return out
}

/** The way of several connectors together: they carry if one of them does, and both ways only if every one that carries does. */
export function wayTogether(joined: readonly Pick<Neighbour, 'connector' | 'says'>[]): FlowWay | null {
  const ways = joined.map(({ connector, says }) => wayOf(connector, says)).filter((way) => way !== null)
  if (ways.length === 0) return null
  return ways.every((way) => way === 'both') ? 'both' : 'one'
}
