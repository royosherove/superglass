import { createDocument, createLayer, createNode } from '../../../model/defaults'
import type { ArchDocument, ID } from '../../../model/types'
import { wire } from '../../../model/testing/drawing'

/**
 * The drawing the tests of travelling share: on "The line", New ticket, Coding agent, Pull request and CI
 * pipeline, each joined to the next, and a sticky note; on "People" (the layer `people`), Reviewer. The note
 * and Reviewer are joined to nothing: a test that goes to one names it.
 */
export function theLine(): ArchDocument {
  const doc = createDocument()
  doc.layers[0].name = 'The line'
  doc.layers.push(createLayer('People', 1, 'people'))
  const add = (id: ID, label: string, layerId: ID, x: number, kind: 'box' | 'note' = 'box') => (doc.nodes[id] = createNode({ id, layerId, kind, label, x, z: 0 }))
  add('ticket', 'New ticket', doc.layers[0].id, 0)
  add('agent', 'Coding agent', doc.layers[0].id, 200)
  add('pr', 'Pull request', doc.layers[0].id, 400)
  add('ci', 'CI pipeline', doc.layers[0].id, 600)
  add('memo', 'Ask legal first', doc.layers[0].id, 800, 'note')
  add('reviewer', 'Reviewer', 'people', 400)
  for (const edge of [wire('start', 'ticket', 'agent'), wire('ship', 'agent', 'pr'), wire('check', 'pr', 'ci')]) doc.edges[edge.id] = edge
  return doc
}
