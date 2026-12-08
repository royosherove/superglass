import { createDocument, createEdge, createNode } from '../model/defaults'
import { contentOf, subDiagramsOf, trailOf } from '../model/diagrams'
import type { ArchDocument, DiagramFrame, ID } from '../model/types'

/** For the tests of the start points and end points: two small drawings, and a diagram inside a shape opened without a store. */

/** A shape of that concept (a plain rounded box where none is given) on the drawing's ground layer. */
export function shape(doc: ArchDocument, id: ID, concept: string | null, label: string, x: number, z = 0): void {
  doc.nodes[id] = createNode({ id, ...(concept ? { concept } : { kind: 'roundedBox' as const }), label, layerId: doc.groundLayerId, x, z, theme: 'classic' })
}

/** A plain connector between two shapes. */
export function link(doc: ArchDocument, id: ID, source: ID, target: ID): void {
  doc.edges[id] = createEdge({ id, source, target })
}

/** A trigger, an agent and a step in a line of hand-offs: Schedule > Agent > Publish. */
export function line(): ArchDocument {
  const doc = createDocument('Line')
  shape(doc, 'schedule', 'schedule', 'Schedule', 0)
  shape(doc, 'agent', 'agent', 'Agent', 300)
  shape(doc, 'publish', 'step', 'Publish', 600)
  link(doc, 'e1', 'schedule', 'agent')
  link(doc, 'e2', 'agent', 'publish')
  return doc
}

/** An agent and a step with no trigger: the agent only stands in as the start. */
export function standIn(): ArchDocument {
  const doc = createDocument('First drawing')
  shape(doc, 'agent', 'agent', 'Agent', 0)
  shape(doc, 'publish', 'step', 'Publish', 300)
  link(doc, 'e1', 'agent', 'publish')
  return doc
}

/** The document with the diagram inside one of its shapes open, as the store's `enterDiagram` leaves it. */
export function entered(doc: ArchDocument, nodeId: ID): ArchDocument {
  const target = doc.nodes[nodeId].explodesTo as ID
  const frame: DiagramFrame = { ...contentOf(doc), diagramId: doc.openDiagramId ?? null, viaNodeId: nodeId }
  return { ...doc, ...contentOf(subDiagramsOf(doc)[target]), openDiagramId: target, trail: [...trailOf(doc), frame] }
}
