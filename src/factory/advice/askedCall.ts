import { showWhole } from '../../api/fields'
import { linkRoleByRule } from '../../model/factory'
import type { ArchDocument, DiagramContent, EdgeItem, ID } from '../../model/types'
import { isUsableId } from '../../model/validate'
import type { FactoryGraph, Station } from '../engine/types'
import { toldAt } from '../engine/ways'
import { startOf, stepIn } from './callAlone'
import { diagramOf, linksInto } from './read'

/**
 * A connector from a shape worked by an agent to a person or a channel that hands work on to no other shape is
 * a call while nothing is stored on it: the agent asks, and the work stays with the agent. Whoever drew it may
 * have meant the work to go on from there, so the answer of the operation that drew it says what it is, and so
 * does what an agent reads of a step of a story that waits behind it.
 */

/** The field of a connector that makes it a hand-off, as an operation writes it. */
export const MAKES_A_HAND_OFF = '"factory": { "role": "flow" }'

/** True for a connector that stores no role and is a call because an agent asks a person or a channel. */
export function askedCall(content: DiagramContent, edge: EdgeItem): boolean {
  return edge.factory?.role === undefined && linkRoleByRule(content, edge).rule === 'asked'
}

/** A connector's id where a sentence names the connector by it: bare where it is of the alphabet in which a file keeps an id, else in letters alone, in quotation marks that it cannot close. */
export function idSaid(id: ID): string {
  return isUsableId(id) ? id : showWhole(id)
}

/**
 * The line for an agent about a step that cannot happen because the told work stayed behind such a connector:
 * the step starts at a shape where the work is not, and the connector leads there from a shape where it stands.
 * It names the connector by its id with its two shapes, as `named` says a shape, and the operation that makes
 * it a hand-off. Each id is said in letters alone (`showWhole`), whatever the document holds: read as JSON, the
 * operation names the connector and its diagram to the letter. Null for every other step.
 *
 * Where the told work stands is asked only of a step that such a connector leads to: that asking tells the
 * story as far as the step, and a story of four hundred steps that cannot happen must not pay it for each.
 */
export function behindAskedCallSays(doc: ArchDocument, graph: FactoryGraph, scenario: ID, step: ID, named: (shape: Station) => string): string | null {
  const found = stepIn(doc, scenario, step)
  const start = found ? startOf(graph, found.told.steps[found.place]) : undefined
  if (!found || !start) return null
  const asked = linksInto(graph, start, 'call').filter((link) => {
    const content = diagramOf(doc, link.diagram)
    return content !== undefined && Object.hasOwn(content.edges, link.edgeId) && askedCall(content, content.edges[link.edgeId])
  })
  if (asked.length === 0) return null
  const stands = toldAt(graph, found.told, found.place)
  const behind = stands.includes(start.id) ? undefined : asked.find((link) => stands.includes(link.from))
  const asker = behind ? graph.stations.get(behind.from) : undefined
  if (!behind || !asker) return null
  const where = behind.diagram === null ? '' : `, "diagram": ${showWhole(behind.diagram)}`
  return `${idSaid(behind.edgeId)} (${named(asker)} to ${named(start)}) is a call in a run, so the work stays at ${named(asker)}: { "op": "updateConnector", "connector": ${showWhole(behind.edgeId)}${where}, ${MAKES_A_HAND_OFF} } makes it a hand-off.`
}
