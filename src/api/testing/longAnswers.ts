import { createDocument, createEdge, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'

/** The longest id that a drawing file keeps. */
const LONGEST_ID = 80

/** The id of the connector at that place of `longIdConnectors`: a letter, five figures and a tail that fills it to the longest id. */
export const longId = (at: number): string => `c${String(at).padStart(5, '0')}-`.padEnd(LONGEST_ID, 'i')

/**
 * A drawing of two shapes, "Sender" and "Taker", and so many connectors between them whose ids are as long as an
 * id may be, laid by hand: an operation that answers with the id of every connector is answered at its longest
 * for so many, and a rule over connectors is the least work that an answer of that length asks.
 */
export function longIdConnectors(count: number): ArchDocument {
  const doc = createDocument('Long ids')
  const layerId = doc.layers[0].id
  doc.nodes.sender = createNode({ id: 'sender', layerId, x: 0, z: 0, label: 'Sender' })
  doc.nodes.taker = createNode({ id: 'taker', layerId, x: 0, z: 400, label: 'Taker' })
  for (let at = 0; at < count; at++) doc.edges[longId(at)] = createEdge({ id: longId(at), source: 'sender', target: 'taker' })
  return doc
}

/** So many operations that each give every connector of the drawing the same colour, and so each answer with the id of every connector. */
export const coloursOfEveryConnector = (count: number): Array<Record<string, unknown>> =>
  Array.from({ length: count }, () => ({ op: 'updateWhere', connectors: {}, set: { style: { color: 'teal' } } }))
