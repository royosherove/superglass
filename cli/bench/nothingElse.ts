import type { ArchDocument, ID } from '../../src/model/types'

/**
 * "Nothing else changed": every shape, connector, layer and scenario that an ask does not name as its own is
 * after the turn as it was in the copy. The bench reads the document; the agent is never asked to check.
 */

const SORTS = ['shapes', 'connectors', 'layers', 'scenarios'] as const
type Sort = (typeof SORTS)[number]

/** The things of the main diagram that are an ask's own, by id: they may be new, changed or gone. */
export type Own = Partial<Record<Sort, readonly ID[]>>

type Things = Record<Sort, Map<string, string>>

/** Every thing of a document as it is written, by sort and id. A thing of a diagram inside a shape is named with that diagram, so it is never an ask's own. */
function thingsOf(doc: ArchDocument): Things {
  const written = (items: Iterable<{ id: ID }>, inside = ''): Array<[string, string]> => [...items].map((item) => [inside + item.id, JSON.stringify(item)])
  const inner = Object.entries(doc.diagrams ?? {})
  return {
    shapes: new Map([...written(Object.values(doc.nodes)), ...inner.flatMap(([id, diagram]) => written(Object.values(diagram.nodes), `${id}/`))]),
    connectors: new Map([...written(Object.values(doc.edges)), ...inner.flatMap(([id, diagram]) => written(Object.values(diagram.edges), `${id}/`))]),
    layers: new Map([...written(doc.layers), ...inner.flatMap(([id, diagram]) => written(diagram.layers, `${id}/`))]),
    scenarios: new Map(written(doc.factory?.scenarios ?? [])),
  }
}

/** What a turn added to the main diagram: an ask that names nothing of its own owns that, and nothing that was there. */
export function added(before: ArchDocument, after: ArchDocument): Own {
  const was = thingsOf(before)
  const is = thingsOf(after)
  return Object.fromEntries(SORTS.map((sort) => [sort, [...is[sort].keys()].filter((id) => !was[sort].has(id))]))
}

/** How many things that are not the ask's own differ from the copy: changed, gone or new. */
export function othersChanged(before: ArchDocument, after: ArchDocument, own: Own): number {
  const was = thingsOf(before)
  const is = thingsOf(after)
  let count = 0
  for (const sort of SORTS) {
    const mine = new Set(own[sort] ?? [])
    for (const id of new Set([...was[sort].keys(), ...is[sort].keys()])) {
      if (!mine.has(id) && was[sort].get(id) !== is[sort].get(id)) count += 1
    }
  }
  return count
}
