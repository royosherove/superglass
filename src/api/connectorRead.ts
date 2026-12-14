import { askedCall, behindAskedCallSays, MAKES_A_HAND_OFF } from '../factory/advice/askedCall'
import type { FactoryGraph } from '../factory/engine'
import { KIND_IN_A_SENTENCE } from '../factory/build'
import type { ArchDocument, DiagramContent, EdgeItem, ID } from '../model/types'
import { sayShape } from './labelSaid'
import type { OpResult } from './ops'

/**
 * What the answer of an operation says of a connector that it drew from an agent to a person or a channel, where
 * the app reads that connector as a call: what it is in a run, why, and the field that makes it a hand-off. It
 * is said of the drawing as the batch leaves it: a later operation of the batch may draw the way on from the
 * person, and the connector is then a hand-off of which nothing is said.
 */

/** A connector that an operation made or changed, noted for the end of its batch. */
export interface ConnectorNoted {
  /** The place of the operation in its batch. */
  index: number
  content: DiagramContent
  edge: EdgeItem
  /** The operation's sentence where it said one, else how its sentence begins. */
  head: string
}

/** What a connector is read as by, but for the rest of the drawing: an operation that changes none of it made the connector nothing new. */
export function readBy(edge: EdgeItem): string {
  return JSON.stringify([edge.source.nodeId, edge.target.nodeId, edge.factory?.role, edge.flow?.enabled !== false])
}

/** The sentence about a connector that stores no role and is a call from an agent to a person or a channel; null for any other. */
export function readAsSays(content: DiagramContent, edge: EdgeItem): string | null {
  if (!askedCall(content, edge)) return null
  const asker = sayShape(content.nodes[edge.source.nodeId])
  const { call, flow } = KIND_IN_A_SENTENCE
  return `In a run it is ${call.one}, not ${flow.one}: ${asker} is worked by an agent and ${sayShape(content.nodes[edge.target.nodeId])} hands work on to no other shape, so the work stays at ${asker}; ${MAKES_A_HAND_OFF} makes it ${flow.one} instead.`
}

/**
 * Adds the sentence to the answers of a batch that is done: once for each connector that still stands where it
 * was noted and is read so, on the answer of the last operation that noted it.
 */
export function sayAsRead(doc: ArchDocument, results: OpResult[], noted: readonly ConnectorNoted[]): void {
  const stand = new Set<DiagramContent>([doc, ...Object.values(doc.diagrams ?? {})])
  const last = new Map<EdgeItem, ConnectorNoted>()
  for (const one of noted) last.set(one.edge, one)
  for (const { index, content, edge, head } of last.values()) {
    if (!stand.has(content) || content.edges[edge.id] !== edge) continue
    const said = readAsSays(content, edge)
    if (said) results[index] = { ...results[index], say: `${results[index].say ?? head} ${said}` }
  }
}

/**
 * The line for an agent about a step of a story that cannot happen because the work stayed behind such a
 * connector (askedCall.ts), with the two shapes named as an answer names them; '' for every other step.
 */
export function behindSays(doc: ArchDocument, graph: FactoryGraph, scenario: ID, step: ID | undefined): string {
  return (step === undefined ? null : behindAskedCallSays(doc, graph, scenario, step, (shape) => sayShape({ id: shape.nodeId, label: shape.label }))) ?? ''
}
