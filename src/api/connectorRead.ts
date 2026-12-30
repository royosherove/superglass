import { askedCall, behindAskedCallSays, idSaid, MAKES_A_HAND_OFF } from '../factory/advice/askedCall'
import type { FactoryGraph } from '../factory/engine'
import { KIND_IN_A_SENTENCE } from '../factory/build'
import { meaningOf } from '../model/lineMeaning'
import type { ArchDocument, DiagramContent, EdgeItem, ID } from '../model/types'
import { MOST_IDS_SHOWN, MOST_SHOWN, showSome } from './fields'
import { sayShape } from './labelSaid'
import type { OpResult } from './ops'

/**
 * What the answer of an operation says of a connector that it drew from an agent to a person or a channel, where
 * the app reads that connector as a call: what it is in a run, why, and the field that makes it a hand-off. It
 * is said of the drawing as the batch leaves it: a later operation of the batch may draw the way on from the
 * person, and the connector is then a hand-off of which nothing is said. A batch that leaves many such connectors
 * says it whole of the first few and in one short sentence of each later one.
 */

/** A connector that an operation made or changed, noted for the end of its batch. */
export interface ConnectorNoted {
  /** The place of the operation in its batch. */
  index: number
  content: DiagramContent
  edge: EdgeItem
  /** The operation's sentence where it said one, else how its sentence begins. */
  head: string
  /** True where the operation made the connector and said "flow": true, the usual flow. */
  usualFlow?: boolean
}

/** What a connector is read as by, but for the rest of the drawing: an operation that changes none of it made the connector nothing new. */
export function readBy(edge: EdgeItem): string {
  return JSON.stringify([edge.source.nodeId, edge.target.nodeId, edge.factory?.role, edge.flow?.enabled !== false, meaningOf(edge)])
}

/** The sentence about a connector that stores no role and is a call from an agent to a person or a channel; null for any other. */
export function readAsSays(content: DiagramContent, edge: EdgeItem): string | null {
  if (!askedCall(content, edge)) return null
  const asker = sayShape(content.nodes[edge.source.nodeId])
  const { call, flow } = KIND_IN_A_SENTENCE
  return `In a run it is ${call.one}, not ${flow.one}: ${asker} is worked by an agent and ${sayShape(content.nodes[edge.target.nodeId])} hands work on to no other shape, so the work stays at ${asker}; ${MAKES_A_HAND_OFF} makes it ${flow.one} instead.`
}

/**
 * The sentence about one more such connector of a batch that said the whole sentence of as many as a message
 * names one by one: that it is a call too, the connector on whose answer the reason and the field stand, and how
 * many such connectors the batch left. It names no shape.
 */
function alsoSays(edge: EdgeItem, first: EdgeItem, count: number): string {
  const { call, flow } = KIND_IN_A_SENTENCE
  return `Connector ${idSaid(edge.id)} is ${call.one} in a run too, not ${flow.one}, for the reason said of ${idSaid(first.id)}: one of ${count} such connectors in this batch.`
}

/** The diagrams of a document as a batch leaves it: a connector that was noted is asked of only where it still stands in one of them. */
const standing = (doc: ArchDocument): ReadonlySet<DiagramContent> => new Set<DiagramContent>([doc, ...Object.values(doc.diagrams ?? {})])

/**
 * One line for the connectors of a batch that were sent with the usual flow where the usual flow is none, with
 * what to send for one; null where there is no such connector. It is said of the drawing as the batch leaves it.
 */
export function usualFlowIsNoneSays(doc: ArchDocument, noted: readonly ConnectorNoted[]): string | null {
  const stand = standing(doc)
  const without = noted.filter(({ content, edge, usualFlow }) => usualFlow && stand.has(content) && content.edges[edge.id] === edge && edge.flow?.enabled === false)
  if (without.length === 0) return null
  return `"flow": true is the usual flow, and the usual flow of a use and of a relation is none: ${showSome(without, ({ edge }) => idSaid(edge.id), MOST_IDS_SHOWN)}. For packets there in Basic: updateConnector with "flow": { "enabled": true }.`
}

/**
 * Adds what a connector is read as to the answers of a batch that is done: once for each connector that still
 * stands where it was noted and is read so, on the answer of the last operation that noted it. In the order of
 * those answers the first few say the sentence whole (`MOST_SHOWN`), and each later one says the short one,
 * after the operation's own sentence where it said one.
 */
export function sayAsRead(doc: ArchDocument, results: OpResult[], noted: readonly ConnectorNoted[]): void {
  const stand = standing(doc)
  const last = new Map<EdgeItem, ConnectorNoted>()
  for (const one of noted) {
    // A connector that two operations noted is counted where the later one answers.
    last.delete(one.edge)
    last.set(one.edge, one)
  }
  const such: ConnectorNoted[] = []
  for (const one of last.values()) {
    const { index, content, edge, head } = one
    if (!stand.has(content) || content.edges[edge.id] !== edge) continue
    // What it is read as is asked once: by the whole sentence of the first few, and alone of each later one.
    const whole = such.length < MOST_SHOWN ? readAsSays(content, edge) : null
    if (whole === null && (such.length < MOST_SHOWN || !askedCall(content, edge))) continue
    such.push(one)
    if (whole !== null) results[index] = { ...results[index], say: `${results[index].say ?? head} ${whole}` }
  }
  for (const { index, edge } of such.slice(MOST_SHOWN)) {
    results[index] = { ...results[index], say: [results[index].say, alsoSays(edge, such[0].edge, such.length)].filter(Boolean).join(' ') }
  }
}

/**
 * The line for an agent about a step of a story that cannot happen because the work stayed behind such a
 * connector (askedCall.ts), with the two shapes named as an answer names them; '' for every other step.
 */
export function behindSays(doc: ArchDocument, graph: FactoryGraph, scenario: ID, step: ID | undefined): string {
  return (step === undefined ? null : behindAskedCallSays(doc, graph, scenario, step, (shape) => sayShape({ id: shape.nodeId, label: shape.label }))) ?? ''
}
