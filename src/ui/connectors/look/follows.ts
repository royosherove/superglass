import { DEFAULT_EDGE_STYLE } from '../../../model/defaults'
import { connectDefaults, looksAsMade, resolveEdgeFactory } from '../../../model/factory'
import type { DiagramContent, EdgeItem, LinkRole } from '../../../model/types'

/**
 * Whether a connector's look still follows what it is in a run, and the look that makes it follow again.
 * In AI factory a new connector takes the look of its role, and takes the look of
 * another role when a later connector changes how it reads, for as long as it has exactly the look the role gave
 * it. The toolbar and the panel say which of the two a connector is, and give the way back.
 *
 * The rule is the model's own and is asked of the model: `looksAsMade` of model/factory.ts, which `relookDefaults`
 * asks too (one rule, one function). This folder's test holds the two together (what is
 * called following here is relooked when its role changes, what is called kept is not).
 */

/** A use and a relation carry no data in Basic, so their data flow says nothing about whose look they have. */
const carriesNoData = (role: LinkRole): boolean => role === 'uses' || role === 'link'

/**
 * True while the connector follows its role: it has the look and the data flow it was given for what it is in a
 * run, in the diagram as it stands (the role's dashes, width and ends over the style every new connector has, and
 * for a hand-off or a call its data flow not off).
 */
export function followsRole(content: DiagramContent, edge: EdgeItem): boolean {
  return looksAsMade(edge, resolveEdgeFactory(content, edge).role)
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
