import { liveDiagrams } from '../../model/insideEnds'
import type { ArchDocument } from '../../model/types'

/** What the tests of the design document share: which ids a drawing holds, and whether one is written in a text. */

/** Every id a drawing holds: of shapes with their concepts, connectors, layers and diagrams, of scenarios with their steps and what-ifs, of explanations and decisions. */
export function idsOf(doc: ArchDocument): string[] {
  const ids = new Set<string>([doc.id])
  for (const { id, content } of liveDiagrams(doc)) {
    if (id !== null) ids.add(id)
    for (const node of Object.values(content.nodes)) {
      ids.add(node.id)
      if (node.concept) ids.add(node.concept)
    }
    for (const edge of Object.values(content.edges)) ids.add(edge.id)
  }
  for (const layer of [doc.layers, ...Object.values(doc.diagrams ?? {}).map((diagram) => diagram.layers)].flat()) ids.add(layer.id)
  for (const scenario of doc.factory?.scenarios ?? []) {
    ids.add(scenario.id)
    for (const step of scenario.steps) ids.add(step.id)
    for (const whatIf of scenario.whatIfs ?? []) ids.add(whatIf.id)
  }
  for (const id of Object.keys(doc.explanations ?? {})) ids.add(id)
  for (const record of doc.decisions?.records ?? []) ids.add(record.id)
  return [...ids]
}

/** True where an id stands in a text as a word of its own: "agent" inside "agents" is a word of the language. */
export const idWritten = (text: string, id: string): boolean => new RegExp(`(^|[^A-Za-z0-9_-])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^A-Za-z0-9_-])`).test(text)
