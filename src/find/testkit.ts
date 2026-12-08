import { createDocument, createEdge, createLayer, createNode } from '../model/defaults'
import { newSubDiagram } from '../model/diagrams'
import type { NewNodeInput } from '../model/defaults'
import type { ArchDocument, Explanation, ID } from '../model/types'
import { indexItems } from './items'
import type { DocumentIndex, Said } from './items'

/** What the tests of this folder share: a stand-in for what the window's side says, and a drawing made of a few shapes. */

/** A few everyday words, and the shapes in the order they were made: the window's side has the real ones (src/ui/find/drawingItems.ts). */
export const SAID: Said = {
  words: (concept) => ({ database: 'db sql postgres', queue: 'topic kafka', storage: 'bucket files', function: 'lambda serverless' })[concept] ?? '',
  order: (content, ids) => ids.map((id) => content.nodes[id]),
}

/** A connector of such a drawing: the shape it leads from and the one it leads to. */
type Leads = readonly [from: ID, to: ID]

/**
 * A drawing of the given shapes, on as many layers as they name ("one" where a shape names none).
 * @param connectors a connector for each pair, in the order given
 */
export function drawingOf(shapes: ReadonlyArray<Omit<NewNodeInput, 'layerId'> & { id: ID; layerId?: ID }>, connectors: readonly Leads[] = []): ArchDocument {
  const doc = createDocument('Test')
  const layers = [...new Set(shapes.map((shape) => shape.layerId ?? 'one'))]
  doc.layers = layers.map((id, at) => createLayer(`Layer ${id}`, at, id))
  doc.nodes = Object.fromEntries(shapes.map((shape) => [shape.id, createNode({ layerId: 'one', ...shape })]))
  doc.edges = Object.fromEntries(connectors.map(([source, target]) => [`${source}>${target}`, createEdge({ id: `${source}>${target}`, source, target })]))
  return doc
}

/** The index of such a drawing. */
export const indexOf = (...drawing: Parameters<typeof drawingOf>): DocumentIndex => indexItems(drawingOf(...drawing), SAID)

/** Gives a shape of such a drawing an explanation to show: a paragraph for each text given. The same drawing, so that it can be chained. */
export function explain(doc: ArchDocument, id: ID, ...paragraphs: string[]): ArchDocument {
  const explanation: Explanation = { id: `about-${id}`, blocks: paragraphs.map((text) => ({ block: 'text', runs: [{ text }] })) }
  doc.nodes[id].explainedBy = explanation.id
  doc.explanations = { ...doc.explanations, [explanation.id]: explanation }
  return doc
}

/**
 * Gives a shape of such a drawing a diagram inside, called by `name`, which holds the shapes given: ids of their
 * own. The same drawing, so that it can be chained.
 */
export function withInside(doc: ArchDocument, holder: ID, name: string, shapes: ReadonlyArray<Omit<NewNodeInput, 'layerId'> & { id: ID }>): ArchDocument {
  const inside = newSubDiagram(name, `inside-${holder}`)
  for (const shape of shapes) inside.nodes[shape.id] = createNode({ layerId: inside.groundLayerId, ...shape })
  doc.diagrams = { ...doc.diagrams, [inside.id]: inside }
  doc.nodes[holder].explodesTo = inside.id
  return doc
}
