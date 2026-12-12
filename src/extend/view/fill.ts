import { measure } from '../../factory/engine'
import type { FactoryGraph, RunReader, Station } from '../../factory/engine'
import { formatCount, formatMeasure, formatShare, formatSpan, formatTokens } from '../../factory/words'
import { PLAY_KEY } from '../../factory/words/playKey'
import { conceptById } from '../../model/defaults'
import { flattenToRoot } from '../../model/diagrams'
import type { ArchDocument, FactoryRun, MeasureId, Scenario, Seconds, StationId, StationTotals } from '../../model/types'
import { shapeRows, sortedWords } from '../../factory/simulate/shapeRows'
import type { ShapeRow } from '../../factory/simulate/shapeRows'
import type { Filled, FilledBlock, FilledColumn, FilledPlate, FilledRow, FilledTable, TableBlock, TableSort, ViewBlock, ViewContent, ViewFact, ViewPlates, ViewWhere } from './types'
import { fieldOf, PLACE, VIEW_LIMITS } from './vocabulary'
import type { FieldInfo } from './vocabulary'

/**
 * The one pure step between a view's description and what is drawn (the plan of "extend", section 3): a content
 * that passed the check and a run give plain data: the card's sentence and facts, each block's columns and rows
 * with the shape each row stands for, the plates. The host's components draw that and nothing else, and text.ts
 * says the same answer in words for the agent, so what the agent reads back is what a person sees.
 *
 * **No second way to count.** A row of shapes IS a row of Simulate's table "Shapes", the product's one table of
 * shapes (`shapeRows`): the eleven columns that table has are read from its rows as that table writes them, and
 * a table sorted by one of them is in that table's order. The six fields that are new here (`kind`, `by`, `layer`,
 * `worked`, `tokens`, `share`) are read from the same record (`StationTotals`) and said by src/factory/words.
 *
 * Numbers are the whole run's. Pure: no React, no DOM, no store; the server asks it too.
 */

export interface FillInput {
  /** The run to read: a whole record; null while there is none. */
  run: FactoryRun | null
  reader: RunReader | null
  graph: FactoryGraph
  doc: ArchDocument
  /** The scenario in hand. */
  scenario: Scenario
  /** The playhead. Nothing of the first sitting reads it: every figure is the whole run's. */
  at: Seconds
  /** The diagram on the stage as the run names it: '' the main one (the default). The plates stand on its shapes. */
  scope?: StationId
  /** How a person sorted the tables, by each block's key ("dock.0"); kept only where the column is still there. */
  sorts?: Readonly<Record<string, TableSort>>
}

/** What a field of a row comes to: a number or a text to sort and to compare by (null: none, which sorts last), and the cell as written. */
interface Cell {
  value: number | string | null
  text: string
}

const NOTHING: StationTotals = { arrived: 0, finished: 0, outcomes: {}, waited: 0, longestWait: 0, longestLine: 0, worked: 0, busy: null, cost: 0, tokens: 0, waitedClosed: 0, held: 0, caught: 0 }

/** What a run of shapes is read with: the record, its graph, the drawing with its main diagram on top. */
interface ShapeSource {
  run: FactoryRun
  graph: FactoryGraph
  root: ArchDocument
}

const roots = new WeakMap<ArchDocument, ArchDocument>()

/** The drawing with its main diagram on top, whichever diagram is open: asked once for a document. */
function rootOf(doc: ArchDocument): ArchDocument {
  let root = roots.get(doc)
  if (!root) {
    root = flattenToRoot(doc)
    roots.set(doc, root)
  }
  return root
}

/** The layer a shape is on, by name; '' for a shape the drawing no longer has. */
function layerOf(root: ArchDocument, station: Station | undefined): string {
  if (!station) return ''
  const diagram = station.diagram === null ? root : root.diagrams?.[station.diagram]
  const node = diagram?.nodes[station.nodeId]
  if (!diagram || !node) return ''
  return diagram.layers.find((layer) => layer.id === node.layerId)?.name ?? ''
}

/** What a shape is, as a person calls it: its concept's name; "Shape" for one that is no concept. */
function kindOf(station: Station | undefined): string {
  return conceptById(station?.concept)?.name ?? 'Shape'
}

/** The share of a shape's visits that ended badly: what Simulate's column "Ended" sorts by. Null when none ended. */
function endedBadly(row: ShapeRow): number | null {
  if (row.ended.length === 0) return null
  return row.ended.reduce((sum, one) => (one.tone === 'bad' ? sum + one.share : sum), 0)
}

/** One field of one row of shapes. The eleven columns of Simulate's table are that table's own cells. */
function shapeCell(source: ShapeSource, row: ShapeRow, field: FieldInfo): Cell {
  const totals = Object.hasOwn(source.run.stations, row.id) ? source.run.stations[row.id] : NOTHING
  switch (field.id) {
    case 'name':
      return { value: row.name, text: row.name }
    case 'ended':
      return { value: endedBadly(row), text: row.endedSay }
    case 'arrived':
    case 'finished':
    case 'longestLine':
    case 'longestWait':
    case 'waited':
    case 'waitedClosed':
    case 'cost':
    case 'caught':
      return { value: row[field.id], text: row.cells[field.id] }
    case 'busy':
      return { value: row.busy, text: row.cells.busy }
    case 'kind': {
      const kind = kindOf(source.graph.stations.get(row.id))
      return { value: kind, text: kind }
    }
    case 'by': {
      const by = source.graph.stations.get(row.id)?.by ?? ''
      return { value: by, text: by === '' ? '–' : by }
    }
    case 'layer': {
      const layer = layerOf(source.root, source.graph.stations.get(row.id))
      return { value: layer, text: layer === '' ? '–' : layer }
    }
    case 'worked':
      return { value: totals.worked, text: formatSpan(totals.worked) }
    case 'tokens':
      return { value: totals.tokens, text: formatTokens(totals.tokens) }
    case 'share': {
      const all = source.run.totals.cost
      const share = all > 0 ? row.cost / all : null
      return { value: share, text: share === null ? '–' : formatShare(share) }
    }
    default:
      return { value: null, text: '–' }
  }
}

/**
 * How a field sorts when the description says "most" or nothing: the largest first, and a text from A. A column
 * of Simulate's table starts as it starts there: the name at A, every other the largest first ("Ended": the
 * share that ended badly). "least" is the other way round.
 */
function startsDescending(field: FieldInfo, order: 'most' | 'least' | undefined): boolean {
  const largestFirst = field.column !== undefined ? field.column !== 'name' : field.number
  return largestFirst ? order !== 'least' : order === 'least'
}

function byName(a: ShapeRow, b: ShapeRow): number {
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
}

/**
 * Every shape that takes part, sorted by a field. By a column of Simulate's table the rows are that table's, in
 * its order (`shapeRows`). By a field that is new here they are the same rows, sorted the same way: the shapes
 * inside a shape follow it and are sorted among themselves, none last, equal ones by name.
 */
function sortedShapes(source: ShapeSource, field: FieldInfo, descending: boolean): ShapeRow[] {
  if (field.column !== undefined) return shapeRows(source.run, source.graph, field.column, descending)
  const rows = shapeRows(source.run, source.graph, 'name', false)
  const values = new Map<StationId, number | string | null>()
  for (const row of rows) values.set(row.id, shapeCell(source, row, field).value)
  const compare = (a: ShapeRow, b: ShapeRow): number => {
    const x = values.get(a.id) ?? null
    const y = values.get(b.id) ?? null
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
    let order = 0
    if (typeof x === 'number' && typeof y === 'number') order = descending ? y - x : x - y
    else order = (descending ? -1 : 1) * String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' })
    return order || byName(a, b)
  }
  const inside = new Map<StationId | null, ShapeRow[]>()
  for (const row of rows) {
    const list = inside.get(row.under)
    if (list) list.push(row)
    else inside.set(row.under, [row])
  }
  const out: ShapeRow[] = []
  const list = (under: StationId | null, depth: number): void => {
    if (depth > 16) return
    for (const row of [...(inside.get(under) ?? [])].sort(compare)) {
      out.push(row)
      list(row.id, depth + 1)
    }
  }
  list(null, 0)
  return out
}

/** How a table is sorted, in words, as Simulate's header says it: "sorted by Cost", "sorted by Kind, Z to A". */
function sortedSay(field: FieldInfo, descending: boolean): string {
  if (field.column !== undefined) return sortedWords(field.column, descending)
  const words = `sorted by ${field.label}`
  if (!field.number) return descending ? `${words}, Z to A` : words
  return descending ? words : `${words}, the least first`
}

function keeps(cell: Cell, where: ViewWhere): boolean {
  if (where.is === 'is') {
    if (typeof where.value === 'number') return cell.value === where.value
    const wanted = where.value.trim().toLowerCase()
    return cell.text.trim().toLowerCase() === wanted || (typeof cell.value === 'string' && cell.value.trim().toLowerCase() === wanted)
  }
  if (typeof cell.value !== 'number' || typeof where.value !== 'number') return false
  return where.is === 'over' ? cell.value > where.value : cell.value < where.value
}

/** The rows of a table of shapes that pass its `where`, in its order. */
function shapesOf(source: ShapeSource, block: Pick<TableBlock, 'where'>, field: FieldInfo, descending: boolean): ShapeRow[] {
  const rows = sortedShapes(source, field, descending)
  const where = block.where
  const by = where ? fieldOf('shapes', where.field) : undefined
  if (!where || !by) return rows
  return rows.filter((row) => keeps(shapeCell(source, row, by), where))
}

/** The field a table is sorted by as it is described: its `sort`, else its first column. */
function describedSort(block: TableBlock): FieldInfo | undefined {
  return fieldOf(block.of, block.sort ?? block.columns[0])
}

/**
 * The rows of a table of shapes that a person can reach: those that pass its `where`, as far as its `top`, both
 * read in the description's own order. `{count}` counts them and `{top.<field>}` reads the first of them; sorted
 * by another column they are the same rows in another order, never others.
 */
function reachable(source: ShapeSource, block: TableBlock): ShapeRow[] {
  const field = describedSort(block)
  if (!field) return []
  const rows = shapesOf(source, block, field, startsDescending(field, block.order))
  return block.top === undefined ? rows : rows.slice(0, block.top)
}

/**
 * The rows as the table lists them: of the rows that passed `where`, in the table's order, those a person can
 * reach, as many as a table draws at the most. Each is under the nearest row above it that is still there (a row
 * whose outer shape did not pass `where` is listed with the main diagram), with how many rows it holds.
 */
function listed(source: ShapeSource, passed: readonly ShapeRow[], reach: ReadonlySet<StationId>, columns: readonly FieldInfo[]): FilledRow[] {
  const cut = passed.filter((row) => reach.has(row.id)).slice(0, VIEW_LIMITS.rows)
  const there = new Set(cut.map((row) => row.id))
  const above = new Map<StationId, StationId | null>()
  for (const row of passed) above.set(row.id, row.under)
  const out: FilledRow[] = []
  const place = new Map<string, FilledRow>()
  for (const row of cut) {
    let under = row.under
    for (let depth = 0; under !== null && !there.has(under) && depth < 16; depth++) under = above.get(under) ?? null
    const parent = under === null ? undefined : place.get(under)
    const filled: FilledRow = {
      id: row.id,
      station: row.id,
      node: row.nodeId,
      depth: parent ? parent.depth + 1 : 0,
      under: parent ? parent.id : null,
      holds: 0,
      cells: columns.map((column) => shapeCell(source, row, column).text),
    }
    if (row.inside !== undefined) filled.inside = row.inside
    place.set(filled.id, filled)
    out.push(filled)
    for (let at = parent, depth = 0; at && depth < 16; depth++) {
      at.holds++
      at = at.under === null ? undefined : place.get(at.under)
    }
  }
  return out
}

function tableOf(source: ShapeSource | null, block: TableBlock, key: string, sorts: FillInput['sorts']): FilledTable {
  const fields = block.columns.map((id) => fieldOf(block.of, id)).filter((field): field is FieldInfo => field !== undefined)
  const columns: FilledColumn[] = fields.map((field) => ({ field: field.id, label: field.label, about: field.about, number: field.number, descendingFirst: startsDescending(field, undefined) }))
  // What a person chose is kept only where the column is still there; else the description's own order.
  const chosen = sorts && Object.hasOwn(sorts, key) ? sorts[key] : undefined
  const chosenField = chosen && block.columns.includes(chosen.by) ? fieldOf(block.of, chosen.by) : undefined
  const field = chosenField ?? describedSort(block) ?? fields[0]
  const descending = chosenField && chosen ? chosen.descending : startsDescending(field, block.order)
  const sort: TableSort = { by: field.id, descending }
  const table: FilledTable = { block: 'table', key, title: block.title ?? null, of: block.of, columns, rows: [], sort, count: 0, sorted: sortedSay(field, descending) }
  if (source === null || block.of !== 'shapes') return table
  // A click on a column's head orders the rows a person can reach: it never brings in a row the description left out.
  const reach = reachable(source, block)
  // What a person can reach is what is counted; only a table with no `top` counts past the rows it draws at the most.
  table.count = reach.length
  table.rows = listed(source, shapesOf(source, block, field, descending), new Set(reach.map((row) => row.id)), fields)
  return table
}

/** What the places of a sentence read from. */
interface Places {
  run: FactoryRun | null
  scenario: string
  /** The rows of the view's first table. */
  count: number | null
  /** The first row of the plates' rule, else of the first table: each field as written. */
  top: ((field: string) => string) | null
  /** Inside a line: the row it is said of. */
  row?: (field: string) => string | null
}

/** A measure of the whole run as `MEASURES` says it; a dash where the run has none ("cost for each one done" with nothing done). */
function sayMeasure(run: FactoryRun | null, id: MeasureId): string {
  if (run === null) return '–'
  const value = measure(run, id)
  return value === null ? '–' : formatMeasure(id, value)
}

/** A sentence with its places filled in. Nothing is worked out: a place is looked up and written, and what is no place stays as it was written. */
function sayWith(sentence: string, places: Places): string {
  return sentence.replace(PLACE, (whole, inner: string) => {
    const place = inner.trim()
    if (place === 'scenario') return places.scenario
    if (place === 'count') return places.count === null ? '–' : formatCount(places.count)
    if (place.startsWith('measure.')) return sayMeasure(places.run, place.slice(8) as MeasureId)
    if (place.startsWith('top.')) return places.top ? places.top(place.slice(4)) : '–'
    return places.row?.(place) ?? whole
  })
}

function factsWith(facts: readonly ViewFact[], places: Places): ViewFact[] {
  return facts.map((fact) => ({ name: fact.name, value: sayWith(fact.value, places) }))
}

function isTable(block: ViewBlock): block is TableBlock {
  return block.block === 'table'
}

/** The view's first table: the dock's first, else the side tab's. */
function firstTable(content: ViewContent): TableBlock | undefined {
  return content.dock?.blocks.find(isTable) ?? content.panel?.blocks.find(isTable)
}

/**
 * The shapes of the plates' rule, the first first: every shape that takes part and has the rule's number, flat.
 * The largest first, a shape that came to nothing is left out: it is not among "the dearest". Equal ones by name.
 */
function ranked(source: ShapeSource, rows: readonly ShapeRow[], by: FieldInfo, descending: boolean): ShapeRow[] {
  const values = new Map<StationId, number>()
  for (const row of rows) {
    const value = shapeCell(source, row, by).value
    if (typeof value === 'number' && !(descending && value === 0)) values.set(row.id, value)
  }
  return rows
    .filter((row) => values.has(row.id))
    .sort((a, b) => {
      const x = values.get(a.id) ?? 0
      const y = values.get(b.id) ?? 0
      return (descending ? y - x : x - y) || byName(a, b)
    })
}

/**
 * The shape of the diagram on the stage that a shape of the run is drawn on there: itself, or the shape it is
 * inside, however deep. Undefined when nothing of that diagram leads to it. The walk is the one Simulate's and
 * Bottleneck's plates take (`standsOn` of src/ui/factory/simulate/model/plates.ts and of bottleneck/stageNotes.ts),
 * which a pure file may not import.
 */
function standsOn(graph: FactoryGraph, id: StationId, scope: StationId): Station | undefined {
  let station = graph.stations.get(id)
  for (let depth = 0; station && depth < 16; depth++) {
    if ((station.parent ?? '') === scope) return station
    station = station.parent === null ? undefined : graph.stations.get(station.parent)
  }
  return undefined
}

/**
 * The plates of a rule: the first few of its shapes, each on the shape of the diagram on the stage that holds
 * it. One plate a shape of the stage: of the shapes inside one, the first of the rule speaks, and is named.
 */
function platesOf(source: ShapeSource, rule: ViewPlates, rankedRows: readonly ShapeRow[], names: ReadonlyMap<StationId, string>, scope: StationId, places: Places): FilledPlate[] {
  const plates: FilledPlate[] = []
  const taken = new Set<StationId>()
  for (const row of rankedRows) {
    if (plates.length >= rule.top) break
    const outer = standsOn(source.graph, row.id, scope)
    if (!outer || taken.has(outer.id)) continue
    taken.add(outer.id)
    const on = names.get(outer.id) ?? row.name
    plates.push({
      station: row.id,
      node: outer.nodeId,
      on,
      title: outer.id === row.id ? row.name : `${on}, inside: ${row.name}`,
      text: sayWith(rule.line, { ...places, row: rowPlace(source, row) }),
    })
  }
  return plates
}

/** A field of a row of shapes as written, for a place; null for a word that is no field. */
function rowPlace(source: ShapeSource, row: ShapeRow): (field: string) => string | null {
  return (id) => {
    const field = fieldOf('shapes', id)
    return field ? shapeCell(source, row, field).text : null
  }
}

/**
 * Fills a view's description for a run. Answers plain data for the card, the dock, the side tab and the plates.
 * With no run, or with a run that nothing took part in, `empty` says so in a sentence, the tables have no rows
 * and nothing throws.
 */
export function fill(content: ViewContent, input: FillInput): Filled {
  const { run, graph } = input
  const scenario = input.scenario.name
  const takesPart = [...graph.stations.values()].some((station) => station.role !== 'none')
  // A drawing in which nothing takes part has no run to wait for: that is said first, as Simulate says it.
  const empty: Filled['empty'] = !takesPart
    ? { title: 'Nothing here takes part in a run.', hint: 'Draw a shape that sends work, and one it goes to.' }
    : run === null
      ? { title: 'There is no run to read yet.', hint: `Press ${PLAY_KEY} to play the scenario in hand.` }
      : run.totals.started === 0
        ? { title: 'No work entered in this run.', hint: 'The scenario in hand sends nothing here: choose another, or give it a start.' }
        : null
  // With nothing to read the tables have no rows and the sentences a dash: what a run of no work came to is not a row of zeros for every shape.
  const source: ShapeSource | null = run !== null && empty === null ? { run, graph, root: rootOf(input.doc) } : null

  const blocksOf = (place: 'dock' | 'panel', blocks: readonly ViewBlock[], places: Places): FilledBlock[] => {
    const out: FilledBlock[] = []
    blocks.forEach((block, at) => {
      const key = `${place}.${at}`
      out.push(block.block === 'table' ? tableOf(source, block, key, input.sorts) : { block: 'facts', key, title: block.title ?? null, facts: factsWith(block.facts, places) })
    })
    return out
  }

  // The first row the sentences may name: of the plates' rule, else of the first table.
  const scope = input.scope ?? ''
  const rule = content.plates
  const by = rule ? fieldOf('shapes', rule.by) : undefined
  const everyShape = source && rule ? shapeRows(source.run, source.graph, 'name', false) : []
  const rankedRows = source && rule && by ? ranked(source, everyShape, by, rule.order !== 'least') : []
  const table = firstTable(content)
  const tableRows = source && table && table.of === 'shapes' ? reachable(source, table) : []
  const topRow = rule ? rankedRows[0] : tableRows[0]
  const places: Places = {
    run: source ? run : null,
    scenario,
    count: table ? tableRows.length : null,
    top: source && topRow ? (field) => rowPlace(source, topRow)(field) ?? '–' : null,
  }
  const names = new Map(everyShape.map((row) => [row.id, row.name]))
  const plates = source && rule ? platesOf(source, rule, rankedRows, names, scope, places) : []

  return {
    empty,
    scenario,
    card: { say: sayWith(content.card.say, places), facts: factsWith(content.card.facts, places) },
    dock: content.dock ? { title: content.dock.title ?? null, blocks: blocksOf('dock', content.dock.blocks, places) } : null,
    panel: content.panel ? { blocks: blocksOf('panel', content.panel.blocks, places) } : null,
    plates,
  }
}
