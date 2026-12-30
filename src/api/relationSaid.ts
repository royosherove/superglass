import { idSaid, MAKES_A_HAND_OFF } from '../factory/advice/askedCall'
import type { FactoryGraph } from '../factory/engine'
import { looksAsMade, staysOut } from '../model/factory'
import type { MeaningGained } from '../model/factory'
import { meaningOf } from '../model/lineMeaning'
import type { ArchDocument, DiagramContent, ID, NodeItem, Scenario } from '../model/types'
import { bodyParts } from '../solid/body'
import type { ConnectorNoted } from './connectorRead'
import { MOST_IDS_SHOWN, showSome, showWhole } from './fields'
import { sayShape } from './labelSaid'

/**
 * What an agent is told of relations: why a connector that it drew is dotted and has no heads, which connectors
 * carry work since a shape says what it is, and what lets work travel along a relation that a step of a story
 * names. Each says what to send next.
 */

const AS_WORK = '"factory": { "role": "work" }'

/** Words, a photo, and a region that holds shapes: a line to one points at it, and it stands for nothing that work could reach. */
const POINTED_AT: readonly NodeItem['kind'][] = ['text', 'note', 'image', 'zone']

/** What an operation sends for a shape that is to take part in a run: a concept where it has none, else a role. */
function takesPartBy(shape: NodeItem): string {
  if (shape.concept !== undefined || shape.kind === 'zone') return AS_WORK
  if (bodyParts(shape)) return 'a "concept" with "parts": "keep"'
  return shape.artSvg === undefined ? 'a "concept"' : 'a "concept" with "artSvg": "keep"'
}

/** The operation that lets a shape take part in a run, whole, so that it can be sent as it is; for a shape with no concept, also how to say what it is. `diagram`: the one it stands in, null for the main one. */
function letsTakePart(shape: NodeItem, diagram: ID | null): string {
  const way = takesPartBy(shape)
  const kept = way.includes('"parts"') ? ', "parts": "keep"' : way.includes('"artSvg"') ? ', "artSvg": "keep"' : ''
  const orSay = way === AS_WORK ? '' : ` In place of "factory", "concept": "…"${kept} also says what it is.`
  return `To let ${sayShape(shape)} take part in a run: { "op": "updateShape", "shape": ${showWhole(shape.id)}${diagram === null ? '' : `, "diagram": ${showWhole(diagram)}`}, ${AS_WORK} }.${orSay}`
}

/** True for a shape of which nobody said what it is: no concept, and no role that keeps it out of a run. */
const meansNothing = (shape: NodeItem): boolean => shape.concept === undefined && shape.factory?.role === undefined && !POINTED_AT.includes(shape.kind)

/** The ends of a connector that take no part in a run. */
const endsOut = (content: DiagramContent, { source, target }: { source: { nodeId: ID }; target: { nodeId: ID } }): NodeItem[] =>
  [...new Set([source.nodeId, target.nodeId])].flatMap((id) => content.nodes[id] ?? []).filter(staysOut)

/**
 * One line for the connectors that a batch drew and that are drawn as relations because nobody said what a shape
 * at their end is: which they are, which shape is the cause, and the two ways on. It is said of the drawing as the
 * batch leaves it. Null where there is none; a line to words, to an image, to a zone or to a shape that stays out of a run by
 * its concept or its role is not named, nor one whose look the operation said.
 */
export function relationsSay(doc: ArchDocument, noted: readonly ConnectorNoted[]): string | null {
  const stand = new Set<DiagramContent>([doc, ...Object.values(doc.diagrams ?? {})])
  const lines: ID[] = []
  const causes = new Set<NodeItem>()
  for (const { content, edge, usualFlow } of noted) {
    // `usualFlow` is said of a connector that the batch made, and of no other.
    if (usualFlow === undefined || !stand.has(content) || content.edges[edge.id] !== edge) continue
    if (edge.factory?.role !== undefined || meaningOf(edge) !== undefined || edge.dashSaid || edge.headsSaid !== undefined || !looksAsMade(edge, 'link')) continue
    const out = endsOut(content, edge)
    if (out.length === 0 || !out.every(meansNothing)) continue
    lines.push(edge.id)
    for (const shape of out) causes.add(shape)
  }
  if (lines.length === 0) return null
  const shapes = [...causes]
  const ways = [...new Set(shapes.map(takesPartBy))]
  const one = lines.length === 1
  const them = shapes.length === 1 ? 'it' : 'them'
  return (
    `${showSome(lines, idSaid, MOST_IDS_SHOWN)} ${one ? 'is a relation' : 'are relations'}, drawn dotted with no heads: ${showSome(shapes, sayShape)} ${shapes.length === 1 ? 'takes' : 'take'} no part in a run. ` +
    `If something travels there, give ${them} ${ways.join(' or ')} (updateShape). For a plain arrow that carries nothing: updateConnector with "style": { "dash": "solid", "arrowEnd": "arrow" }.`
  )
}

/** What an operation says of the connectors at shapes that take part in a run since it: which carry work now, and which keep what somebody gave them. */
export function meaningGainedSays(shapes: readonly NodeItem[], { turned, kept, ownLook }: MeaningGained): string {
  const ids = (list: readonly ID[]): string => showSome(list, idSaid, MOST_IDS_SHOWN)
  const said: string[] = []
  if (turned.length > 0) {
    const one = turned.length === 1
    const until = shapes.length === 1 ? 'the shape took' : 'the shapes took'
    said.push(`${one ? '1 connector' : `${turned.length} connectors`} at ${showSome(shapes, sayShape)} ${one ? 'carries work now; it was a relation' : 'carry work now; they were relations'} while ${until} no part in a run: ${ids(turned)}.`)
  }
  if (kept.length > 0) said.push(`${ids(kept)} ${kept.length === 1 ? 'keeps the look or the data flow it was given and stays a relation' : 'keep the look or the data flow they were given and stay relations'}: updateConnector with ${MAKES_A_HAND_OFF} makes ${kept.length === 1 ? 'it carry' : 'one carry'} work.`)
  if (ownLook.length > 0) said.push(`${ids(ownLook)} ${ownLook.length === 1 ? 'carries work too, and keeps the look it was given' : 'carry work too, and keep the look they were given'}.`)
  return said.join(' ')
}

/**
 * The line for an agent about a step of a story that goes along a relation: the operation that lets work travel
 * there. Where a shape at an end takes no part in a run it is that shape's to change, else the connector's. '' for
 * every other step.
 */
export function stepOnRelationSays(doc: ArchDocument, graph: FactoryGraph, scenario: Scenario, step: ID | undefined): string {
  const told = scenario.steps.find((one) => one.id === step)
  for (const hop of told?.hops ?? []) {
    const link = [...graph.links.values()].find((one) => one.edgeId === hop.edge && (one.diagram ?? undefined) === (hop.diagram ?? undefined))
    if (link === undefined || (link.role !== 'link' && link.role !== 'uses')) continue
    const content = link.diagram === null ? doc : doc.diagrams?.[link.diagram]
    const edge = content && Object.hasOwn(content.edges, hop.edge) ? content.edges[hop.edge] : undefined
    if (!content || !edge) continue
    const where = link.diagram === null ? '' : `, "diagram": ${showWhole(link.diagram)}`
    const out = endsOut(content, edge)
    if (out.length === 0) return `To let work travel along ${idSaid(hop.edge)}: { "op": "updateConnector", "connector": ${showWhole(hop.edge)}${where}, ${MAKES_A_HAND_OFF} }, or "call" for a question that is answered.`
    return out.map((shape) => letsTakePart(shape, link.diagram)).join(' ')
  }
  return ''
}

/** The line for an agent about a story that starts at shapes which take no part in a run: the operation that lets each. '' where there is none. */
export function startOutSays(doc: ArchDocument, scenario: Scenario): string {
  const said = new Set<string>()
  for (const { at } of scenario.starts ?? []) {
    const content = !at ? undefined : at.diagram === undefined ? doc : doc.diagrams?.[at.diagram]
    const shape = at && content && Object.hasOwn(content.nodes, at.node) ? content.nodes[at.node] : undefined
    if (at && shape && staysOut(shape)) said.add(letsTakePart(shape, at.diagram ?? null))
  }
  return [...said].join(' ')
}
