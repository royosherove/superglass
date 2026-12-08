import type { ArchDocument, ID } from '../model/types'
import { resolveFlowEvent } from '../sim/flowEvents'
import type { FlowTopology } from '../sim/topology'
import { noConnector } from './words'

/** The connector that carries a hop, or why none does. */
export type HopOn = { connector: ID; backwards: boolean } | { undrawn: string }

/**
 * WHICH CONNECTOR CARRIES A HOP, reckoned in one place: the page's own reader of a live event is asked with the
 * two ids, so a hop from an account and an event a program posts ride the same connector. `backwards`: it is
 * drawn the other way. `undrawn`: no connector joins the two, or one does that is hidden or carries no data (the
 * reader's own sentence). Of the diagram that is open: `doc` as the tab has it.
 */
export function hopOn(doc: ArchDocument, topology: FlowTopology, from: ID, target: ID): HopOn {
  const found = resolveFlowEvent(doc, topology, { from, to: target })
  if (found.ok) return found.action.kind === 'edge' ? { connector: found.action.edgeId, backwards: found.action.reverse } : { undrawn: said(doc, from, target) }
  const joined = Object.values(doc.edges).some(({ source, target: end }) => (source.nodeId === from && end.nodeId === target) || (source.nodeId === target && end.nodeId === from))
  return { undrawn: joined ? found.problem : said(doc, from, target) }
}

const said = (doc: ArchDocument, from: ID, target: ID): string => noConnector(doc.nodes[from]?.label ?? from, doc.nodes[target]?.label ?? target)
