import { createDocument, createEdge, createNode } from '../../model/defaults'
import { createScenario } from '../../model/factory'
import type { ArchDocument, Scenario } from '../../model/types'

/** The drawing with these scenarios and no other. */
export function telling(doc: ArchDocument, scenarios: Scenario[]): ArchDocument {
  return { ...doc, factory: { kinds: [], office: { from: 9, to: 17, weekends: false }, kept: [], ...doc.factory, scenarios } }
}

/** A drawing of a source and an agent with a hand-off between them, which the app reads as a factory, with these scenarios. */
export function smallFactory(...scenarios: Scenario[]): ArchDocument {
  const doc = createDocument('A small factory')
  const layer = doc.layers[0].id
  const source = createNode({ layerId: layer, concept: 'webhook', label: 'New ticket', x: 0, z: 0 })
  const agent = createNode({ layerId: layer, concept: 'ephemeral-agent', label: 'Coding agent', x: 400, z: 0 })
  const edge = createEdge({ source: source.id, target: agent.id })
  doc.nodes = { [source.id]: source, [agent.id]: agent }
  doc.edges = { [edge.id]: edge }
  return telling(doc, scenarios)
}

/** A scenario that sends this many pieces of work at once, at the drawing's first shape. */
export const sending = (doc: ArchDocument, count: number, more: Partial<Scenario> = {}): Scenario =>
  createScenario({ starts: [{ at: { node: Object.keys(doc.nodes)[0] }, when: 0, count }], ...more })
