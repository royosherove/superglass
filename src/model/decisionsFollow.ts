import { decisionTable, isShape, nameIn } from './decisions'
import type { Decision, DecisionAbout } from './decisions'
import { liveDiagrams } from './insideEnds'
import type { ArchDocument, DiagramContent, ID } from './types'

/**
 * What a decision's entries follow, from one state of a document to the next. Pure; called by the store at
 * every edit, and by a batch of operations (`applyOps`): around an operation that takes shapes into another
 * diagram, and at the batch's end.
 *
 * THE NAME: an entry keeps the name its item has, while the item lives, so that when the item is deleted the
 * record still says what it was about.
 *
 * INTO A DIAGRAM INSIDE AND OUT: an entry whose item stood in its diagram before and does not now, while
 * exactly ONE diagram holds an item of that id now where it held none before, is about the item there. So a
 * wrap, which keeps ids, needs no word of a decision in its own file.
 *
 * UNDER A NEW ID: an unwrap or a "Move into" whose diagram of arrival holds an item of that id already gives
 * the item another, and no reader can tell afterwards which item an entry meant: the move says it itself
 * (`followNewIds`, one call in each).
 *
 * Nothing else changes: an item that is gone stays named (`aboutReader` says "gone"), and comes back live with
 * the Undo that brings it back.
 */

type Content = Pick<DiagramContent, 'nodes' | 'edges'>

/** An entry in the order a file holds it; the main diagram is said by no "diagram". */
const placed = (item: { node: ID } | { edge: ID }, diagram: ID | null, name: string): DecisionAbout => (diagram === null ? { ...item, name } : { ...item, diagram, name })

/**
 * In place, as the moves write: an entry about an item of the diagram `from` that went to the diagram `to`
 * under ANOTHER id (`under`: the id each went under) is about the item of that id there.
 */
export function followNewIds(doc: ArchDocument, from: ID | null, to: ID | null, under: { shapes: ReadonlyMap<ID, ID>; edges: ReadonlyMap<ID, ID> }): void {
  const moved = (entry: DecisionAbout): DecisionAbout => {
    if ((entry.diagram ?? null) !== from) return entry
    const id = isShape(entry) ? under.shapes.get(entry.node) : under.edges.get(entry.edge)
    if (id === undefined || id === (isShape(entry) ? entry.node : entry.edge)) return entry
    return placed(isShape(entry) ? { node: id } : { edge: id }, to, entry.name)
  }
  for (const record of decisionTable(doc)?.records ?? []) {
    if (record.about.some((entry) => moved(entry) !== entry)) record.about = record.about.map(moved)
  }
}

const byId = (doc: ArchDocument): Map<ID | null, Content> => new Map(liveDiagrams(doc).map(({ id, content }) => [id, content]))

/** The same document where nothing changed, so that no edit grows an undo step by it. */
export function followDecisions(before: ArchDocument, after: ArchDocument): ArchDocument {
  const table = decisionTable(after)
  if (before === after || !table || table.records.length === 0) return after
  const now = byId(after)
  let then: Map<ID | null, Content> | undefined
  const has = (content: Content | undefined, entry: DecisionAbout): boolean => nameIn(content, entry) !== undefined

  /** The one diagram the item went to, or undefined: where it stands now and did not stand before. */
  const wentTo = (entry: DecisionAbout): ID | null | undefined => {
    then ??= byId(before)
    if (!has(then.get(entry.diagram ?? null), entry)) return undefined
    const arrived = [...now].filter(([id, content]) => has(content, entry) && !has(then?.get(id), entry)).map(([id]) => id)
    return arrived.length === 1 ? arrived[0] : undefined
  }

  const followed = (entry: DecisionAbout): DecisionAbout => {
    let diagram = entry.diagram ?? null
    let name = nameIn(now.get(diagram), entry)
    if (name === undefined) {
      const to = wentTo(entry)
      if (to === undefined) return entry
      diagram = to
      name = nameIn(now.get(to), entry) ?? entry.name
    }
    if (name === entry.name && diagram === (entry.diagram ?? null)) return entry
    return placed(isShape(entry) ? { node: entry.node } : { edge: entry.edge }, diagram, name)
  }

  let changed = false
  const records = table.records.map((record): Decision => {
    const about = record.about.map(followed)
    if (about.every((entry, i) => entry === record.about[i])) return record
    changed = true
    return { ...record, about }
  })
  if (!changed) return after
  return { ...after, decisions: { ...table, records } }
}
