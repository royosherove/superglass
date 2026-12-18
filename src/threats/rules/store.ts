import { sayShape } from '../../api/labelSaid'
import { groupsOf } from '../../model/group'
import type { ID } from '../../model/types'
import type { Drawing, ThreatRow } from '../check'
import { checksOf } from '../reach'
import { listed } from '../text'

/**
 * The rule of a data store that is reached from outside its boundary: a flow joins the store to a shape that
 * stands outside the innermost trust boundary the store stands in, whichever way the flow points. One flow
 * only: a way of several flows is the reach's to say. A store has one row, which names every such shape.
 *
 * - An Asset mark in the group of the store says what it holds: the row names the mark and is worth fixing.
 *   With no mark the row is an idea.
 * - A shape that checks what arrives is not reached and reaches nothing: a flow from one is no row, and a
 *   store that checks has none.
 * - A store in no boundary has no row.
 */

/** The kinds of shape that are a data store: the one list. */
export const STORE_CONCEPTS: readonly string[] = ['threat-data-store', 'database']

/** The kind of the Asset mark: one in the group of a store says what the store holds. */
export const ASSET_MARK = 'threat-asset'

/** The most shapes, and the most marks, that one sentence names; the row keeps every flow. */
export const SHAPES_NAMED = 6

const NAME = 'Reached from outside'
const KINDS = {
  marked: { code: 'store-outside', name: NAME, level: 'warning' },
  unmarked: { code: 'store-outside-unmarked', name: NAME, level: 'hint' },
} as const satisfies Record<string, Pick<ThreatRow, 'code' | 'name' | 'level'>>

/** What one store is reached by. */
interface Reached {
  store: ID
  /** The innermost boundary the store stands in. */
  boundary: ID
  flows: ID[]
  /** The other end of each flow, each shape once, in the order of the flows. */
  from: Set<ID>
}

/** The Asset marks of each shape that has one in its group, in the order of the diagram. */
function assetsOf(content: Drawing['content']): Map<ID, ID[]> {
  const assets = new Map<ID, ID[]>()
  for (const group of groupsOf(content)) {
    const marks = group.filter((id) => content.nodes[id].concept === ASSET_MARK)
    if (marks.length > 0) for (const id of group) assets.set(id, marks)
  }
  return assets
}

export function storeRows({ diagramId, content, reading }: Drawing): ThreatRow[] {
  const name = (shape: ID): string => sayShape(content.nodes[shape])
  const checks = checksOf(content)
  // The innermost boundary of each store that is asked about; undefined for a shape that is no store, checks, or stands in no boundary.
  const innermost = new Map<ID, ID | undefined>()
  const boundaryOf = (shape: ID): ID | undefined => {
    if (!innermost.has(shape)) {
      const { concept } = content.nodes[shape]
      const store = concept !== undefined && STORE_CONCEPTS.includes(concept) && !checks.has(shape)
      innermost.set(shape, store ? reading.boundaries.around(shape).at(-1) : undefined)
    }
    return innermost.get(shape)
  }

  // In the order of the file: a row stands where the first flow of its store does.
  const reached = new Map<ID, Reached>()
  for (const flow of reading.flows) {
    const { source, target } = content.edges[flow.connector]
    for (const [store, other] of [
      [target.nodeId, source.nodeId],
      [source.nodeId, target.nodeId],
    ]) {
      const boundary = boundaryOf(store)
      // The flow crosses the boundary of the store: its other end stands outside it.
      if (boundary === undefined || checks.has(other) || !flow.crosses.some((crossing) => crossing.boundary === boundary)) continue
      const row = reached.get(store) ?? { store, boundary, flows: [], from: new Set<ID>() }
      row.flows.push(flow.connector)
      row.from.add(other)
      reached.set(store, row)
    }
  }

  const assets = assetsOf(content)
  return [...reached.values()].map(({ store, boundary, flows, from }) => {
    const marks = assets.get(store) ?? []
    const reach = `${listed([...from].map(name), SHAPES_NAMED)} ${from.size > 1 ? 'reach' : 'reaches'} it directly from outside ${name(boundary)}.`
    return {
      ...(marks.length > 0 ? KINDS.marked : KINDS.unmarked),
      sentence:
        marks.length > 0
          ? `${name(store)} holds the ${marks.length > 1 ? 'assets' : 'asset'} ${listed(marks.map(name), SHAPES_NAMED)}, and ${reach}`
          : `${name(store)} is a data store, and ${reach} No Asset mark says what it holds.`,
      diagramId,
      flows,
      boundaries: [boundary],
    }
  })
}
