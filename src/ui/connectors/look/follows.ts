import { DEFAULT_EDGE_STYLE } from '../../../model/defaults'
import { connectDefaults, looksAsMadeButSaidHeads, resolveEdgeFactory } from '../../../model/factory'
import { headFieldsSaid } from '../../../model/headsSaid'
import type { DiagramContent, EdgeItem, LinkRole } from '../../../model/types'

/**
 * How much of a connector's look still follows what it is in a run, and the look that makes all of it follow again.
 * In AI factory a new connector takes the look of its role, and takes the look of
 * another role when a later connector changes how it reads, for as long as it has exactly the look the role gave
 * it. An end that somebody chose is no part of that: it stays, and the rest goes on following. The toolbar and the
 * panel say which of these a connector is, and give the way back.
 *
 * The rule is the model's own and is asked of the model: `looksAsMadeButSaidHeads` of model/factory.ts, which
 * `relookDefaults` asks too (one rule, one function). This folder's test holds the two together (what is
 * called following here is relooked when its role changes, what is called kept is not).
 */

/** A use and a relation carry no data in Basic, so their data flow says nothing about whose look they have. */
const carriesNoData = (role: LinkRole): boolean => role === 'uses' || role === 'link'

/** How much of a connector's look follows its role: all of it, all but the one end or the two ends somebody chose, or none of it. */
export type Following = 'all' | 'butEnd' | 'butEnds' | 'none'

/**
 * How much of the connector's look follows its role in the diagram as it stands. It follows while it has the look
 * and the data flow it was given for what it is in a run (the role's dashes, width and ends over the style every
 * new connector has, and for a hand-off or a call its data flow not off); an end somebody chose is left out of
 * that and stays as chosen, also where it is the role's own.
 */
export function followingOf(content: DiagramContent, edge: EdgeItem): Following {
  if (!looksAsMadeButSaidHeads(edge, resolveEdgeFactory(content, edge).role)) return 'none'
  const chosen = headFieldsSaid(edge).length
  if (chosen === 0) return 'all'
  return chosen === 1 ? 'butEnd' : 'butEnds'
}

/** True while the whole look of the connector follows its role: no part of it is a person's. */
export function followsRole(content: DiagramContent, edge: EdgeItem): boolean {
  return followingOf(content, edge) === 'all'
}

/**
 * The look that makes a connector follow its role again: what `relookDefaults` writes for a connector whose role
 * changed. The width goes back to a new connector's first (a hand-off's look names none), then the role's look is
 * laid over the style; the colour and the strength stay. The data flow of a hand-off or a call is turned on again
 * where it was off, and is never turned off.
 */
export function lookOfRole(content: DiagramContent, edge: EdgeItem): Pick<EdgeItem, 'style' | 'flow'> {
  const role = resolveEdgeFactory(content, edge).role
  const plain: EdgeItem = { ...edge, style: { ...edge.style, width: DEFAULT_EDGE_STYLE.width } }
  const { style } = connectDefaults(content, plain)
  const flow = !carriesNoData(role) && edge.flow?.enabled === false ? { ...edge.flow, enabled: true } : edge.flow
  return flow === undefined ? { style } : { style, flow }
}
