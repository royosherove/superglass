import { phaseForNew } from '../../commands/context'
import { joinsLook } from '../../look/joins'
import { newId } from '../../model/ids'
import { lockedBarsOf, patchedSankey, readSankeys, sankeyOf, withSankey } from '../../model/sankey'
import { barKey, sankeyMerged, withSankeyParts } from '../../model/sankeyMade'
import type { ArchDocument, ID } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { amountsOf, changes, pairOf, rawPlan } from './sankeyRaw'
import type { RawPlan, RawTable } from './sankeyRaw'

/**
 * A TYPED TABLE LAID ONTO ITS SANKEY, so that the Sankey holds the rows of the table alone: the bars that get
 * another name, then the rows as the maker of Sankeys lays rows onto one that stands (a pair that is there
 * gets the amount, a new pair a band, a new name a bar), then the unit, then what no row names is taken away.
 * A bar that stays is the shape it was: its colour, its place and its height are not touched. A row names its
 * bars by their names alone, as the person who typed it sees them, and nothing is laid where the Sankey would
 * not end as the rows of the table.
 */

/**
 * What became of a table at Apply: it was `laid`; it is the `same` as the Sankey; a bar of the Sankey is
 * `locked`; the drawing has no `room` for it; or the Sankey would hold something else than its rows (`differs`).
 */
export type RawApplied = 'laid' | 'same' | 'locked' | 'room' | 'differs'

/** The drawing with the bars of a plan under the names that were typed for them. */
function renamed(doc: ArchDocument, sankey: ID, plan: RawPlan): ArchDocument {
  if (plan.names.size === 0) return doc
  const nodes = { ...doc.nodes }
  for (const bar of readSankeys(doc).barsOf(sankey)) {
    const typed = plan.names.get(barKey(bar.label))
    if (typed !== undefined) nodes[bar.id] = { ...bar, label: typed }
  }
  return { ...doc, nodes }
}

/** The drawing with the rows of a table laid onto a Sankey; null where the maker takes none of them. A new bar and a new band come as a new shape of the drawing does: in its look, with the phase in hand. */
function withRows(doc: ArchDocument, sankey: ID, table: RawTable): ArchDocument | null {
  const layer = readSankeys(doc).barsOf(sankey)[0]?.layerId
  if (layer === undefined) return null
  const made = sankeyMerged(doc, sankey, { rows: table.rows, layer, newId, drawing: doc.settings, byName: true })
  if (!made.ok) return null
  const phase = phaseForNew()
  const inPhase = phase === undefined ? {} : { phase }
  return withSankeyParts(doc, { ...made, bars: made.bars.map((bar) => joinsLook({ ...bar, ...inPhase }, doc.settings)), bands: made.bands.map((band) => ({ ...band, ...inPhase })) })
}

/** The drawing without the columns that a person set for bars of a Sankey that went: its record says a column of its own bars alone. */
function withoutColumnsOf(doc: ArchDocument, sankey: ID, gone: ReadonlySet<ID>): ArchDocument {
  const columns = Object.entries(sankeyOf(doc, sankey)?.columns ?? {})
  const own = columns.filter(([bar]) => !gone.has(bar))
  const record = own.length < columns.length && patchedSankey(doc, sankey, { columns: Object.fromEntries(own) })
  return record ? withSankey(doc, record) : doc
}

/**
 * The drawing without what no row of a table names: every band of the Sankey between two bars that no row
 * leads between and, of several bands of one pair, all but the first; then every bar that is left without a
 * band, with every connector at it and the column that a person set for it. (The rule by which the operation
 * that replaces the rows of a Sankey takes away, which the page cannot ask.)
 */
function withoutUnnamed(doc: ArchDocument, sankey: ID, table: RawTable): ArchDocument {
  const read = readSankeys(doc)
  const bars = read.barsOf(sankey)
  const idOf = new Map(bars.map((bar) => [barKey(bar.label), bar.id]))
  const pair = (from: ID | undefined, to: ID | undefined): string => `${from} ${to}`
  const named = new Set(table.rows.map((row) => pair(idOf.get(barKey(row.from)), idOf.get(barKey(row.to)))))
  const kept = new Set<string>()
  const held = new Set<ID>()
  const goneBands = new Set<ID>()
  for (const band of read.bandsOf(sankey)) {
    const [from, to] = [band.source.nodeId, band.target.nodeId]
    if (!named.has(pair(from, to)) || kept.has(pair(from, to))) {
      goneBands.add(band.id)
      continue
    }
    kept.add(pair(from, to))
    held.add(from).add(to)
  }
  const goneBars = new Set(bars.flatMap((bar) => (held.has(bar.id) ? [] : [bar.id])))
  if (goneBands.size === 0 && goneBars.size === 0) return doc
  const nodes = Object.fromEntries(Object.entries(doc.nodes).filter(([id]) => !goneBars.has(id)))
  const edges = Object.fromEntries(Object.entries(doc.edges).filter(([id, edge]) => !goneBands.has(id) && !goneBars.has(edge.source.nodeId) && !goneBars.has(edge.target.nodeId)))
  return withoutColumnsOf({ ...doc, nodes, edges }, sankey, goneBars)
}

/** The drawing with the unit of a table as the unit of a Sankey; null where the record does not take it. */
function withUnit(doc: ArchDocument, sankey: ID, unit: string): ArchDocument | null {
  const record = patchedSankey(doc, sankey, { unit })
  return record ? withSankey(doc, record) : null
}

/** Whether a Sankey holds the rows of a table and no band more: between the bars of the two names of each row, its amount. */
function holdsRows(doc: ArchDocument, sankey: ID, table: RawTable): boolean {
  const amounts = amountsOf(table)
  const keyOf = (bar: ID): string => barKey(doc.nodes[bar].label)
  const bands = readSankeys(doc).bandsOf(sankey)
  return bands.length === amounts.size && bands.every((band) => amounts.get(pairOf(keyOf(band.source.nodeId), keyOf(band.target.nodeId))) === band.value)
}

/** The drawing as a plan leaves it, or why none of the plan is laid: a part of it finds no `room`, or the Sankey would not hold the rows of the table alone (`differs`). */
function rawLaid(doc: ArchDocument, sankey: ID, table: RawTable, plan: RawPlan): ArchDocument | 'room' | 'differs' {
  const rows = withRows(renamed(doc, sankey, plan), sankey, table)
  const counted = rows && plan.unit && table.unit !== undefined ? withUnit(rows, sankey, table.unit) : rows
  if (!counted) return 'room'
  const laid = withoutUnnamed(counted, sankey, table)
  return holdsRows(laid, sankey, table) ? laid : 'differs'
}

/**
 * Lays the table `now` onto a Sankey of the open drawing whose own table is `was`, in one step of the store:
 * one Undo takes all of it back. Nothing is laid onto a Sankey of which a bar is locked.
 * @returns what became of the table: the drawing changed only where it was laid
 */
export function applyRaw(sankey: ID, was: RawTable, now: RawTable): RawApplied {
  const plan = rawPlan(was, now)
  if (!changes(plan)) return 'same'
  const before = useDoc.getState().doc
  if (lockedBarsOf(before, sankey).length > 0) return 'locked'
  const laid = rawLaid(before, sankey, now, plan)
  if (typeof laid === 'string') return laid
  useDoc.getState().apply((draft) => void Object.assign(draft, laid), { placesOfFile: true })
  return useDoc.getState().doc === before ? 'room' : 'laid'
}
