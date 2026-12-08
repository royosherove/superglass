import type { FactoryGraph, Station } from '../engine'
import { formatCount, formatMoney, formatShare, formatSpan, outcomeWords } from '../words'
import { outcomeTone } from '../../model/factory'
import type { Tone } from '../../model/factory'
import type { FactoryRun, ID, Seconds, StationId, StationTotals } from '../../model/types'

/**
 * The rows of the table "Shapes", the product's one table of shapes (docs/design/ai-factory-spec.md, 10.4): one
 * for every shape that takes part in the run, sorted by a column, the shapes inside a shape under it. While two
 * runs are compared a row carries the other run's numbers too, for the line "was" under it. Pure: no React, no
 * store. Every number is the run's own (`StationTotals`, as it is); every time and sum is said by
 * src/factory/words.
 */

/** The columns that can be sorted by, in the table's order. `ended` sorts by the share of visits that ended badly. */
export type ShapeColumn = 'name' | 'arrived' | 'finished' | 'longestLine' | 'longestWait' | 'waited' | 'waitedClosed' | 'busy' | 'cost' | 'caught' | 'ended'

export interface ShapeColumnInfo {
  id: ShapeColumn
  /** The column's name at its head. */
  label: string
  /** What the column holds, for its tooltip. */
  about: string
  /** The column in words, after "sorted by": "Waited in all". */
  sorted: string
  number: boolean
}

/** The eleven columns of 10.4, in their order. */
export const SHAPE_COLUMNS: readonly ShapeColumnInfo[] = [
  { id: 'name', label: 'Shape', about: 'The shape, by name', sorted: 'name', number: false },
  { id: 'arrived', label: 'Arrived', about: 'How much work came to the shape', sorted: 'Arrived', number: true },
  { id: 'finished', label: 'Finished', about: 'How many visits ended there', sorted: 'Finished', number: true },
  { id: 'longestLine', label: 'Line', about: 'The longest line: the most that waited there at one time', sorted: 'Line, the longest', number: true },
  { id: 'longestWait', label: 'Longest wait', about: 'The longest one piece of work waited there', sorted: 'Longest wait', number: true },
  { id: 'waited', label: 'Waited', about: 'Waited in all: all the waiting there, added up', sorted: 'Waited in all', number: true },
  {
    id: 'waitedClosed',
    label: 'of it closed',
    about: 'The part of the waiting that fell outside the hours of the shape, or of whoever serves it',
    sorted: 'Waited while closed',
    number: true,
  },
  { id: 'busy', label: 'Busy', about: 'The share of its places in use while it was open', sorted: 'Busy', number: true },
  { id: 'cost', label: 'Cost', about: 'What the work there cost', sorted: 'Cost', number: true },
  { id: 'caught', label: 'Caught', about: 'Flawed work that was caught there', sorted: 'Caught', number: true },
  { id: 'ended', label: 'Ended', about: 'How visits ended there; sorts by the share that ended badly', sorted: 'Ended badly', number: false },
]

/** The column the table is sorted by when nothing else is asked for, or something this build does not know. */
export const FIRST_COLUMN: ShapeColumn = 'waited'

/** The column a remembered or asked-for name stands for: "Waited" for one this build does not know. */
export function knownColumn(sortBy: string): ShapeColumn {
  return SHAPE_COLUMNS.some((column) => column.id === sortBy) ? (sortBy as ShapeColumn) : FIRST_COLUMN
}

/**
 * How the table is sorted, in words, for its header: "sorted by Waited in all". The largest first is what a
 * column starts with and goes unsaid; the other way round is said. Names start at A.
 */
export function sortedWords(sortBy: string, descending: boolean): string {
  const by = knownColumn(sortBy)
  const column = SHAPE_COLUMNS.find((one) => one.id === by)
  const words = `sorted by ${column?.sorted ?? by}`
  if (by === 'name') return descending ? `${words}, Z to A` : words
  return descending ? words : `${words}, the least first`
}

/** One way visits ended at a shape. */
export interface Ending {
  outcome: string
  /** As it is said: "needs changes". */
  name: string
  count: number
  /** Its share of the visits that ended there, 0 to 1. */
  share: number
  tone: Tone
}

/** The columns that hold a number, each as the table writes it. */
export type ShapeCells = Record<Exclude<ShapeColumn, 'name' | 'ended'>, string>

/** What the run a row is compared with came to at the same shape: the line "was" under the row. */
export interface ShapeWas {
  /** The other run's numbers, in the same columns. */
  cells: ShapeCells
  /** Its own split of outcomes. */
  ended: Ending[]
  endedSay: string
}

export interface ShapeRow {
  id: StationId
  /** The shape's id in its own diagram. */
  nodeId: ID
  name: string
  /** How many shapes it is inside: 0 on the main diagram. */
  depth: number
  /** The row it is listed under: the shape its diagram is inside. Null for a shape of the main diagram. */
  under: StationId | null
  /** How many rows are listed under it, however deep: they are folded until the row is unfolded. */
  holds: number
  /** For a shape of the diagram inside another, its doorway (4.7): "inside Coding agent". */
  inside?: string
  /** True for the shape work stopped moving at (3.8): its row, or the row of the shape it is inside, leads the table. */
  stopped?: true
  arrived: number
  finished: number
  longestLine: number
  longestWait: Seconds
  waited: Seconds
  /** The part of `waited` that fell outside the hours of the shape, or of whoever serves it. */
  waitedClosed: Seconds
  /** Null for a shape with no limit. */
  busy: number | null
  cost: number
  /** Flawed work that was caught here. */
  caught: number
  /** How its visits ended, the most frequent first. */
  ended: Ending[]
  /** "approved 80%, needs changes 20%"; "nothing ended here" when no visit did. */
  endedSay: string
  /** Each number as the table writes it. A shape with no limit has a dash for "Busy". */
  cells: ShapeCells
  /** While two runs are compared: what the other run came to here. */
  was?: ShapeWas
}

const NOTHING: StationTotals = { arrived: 0, finished: 0, outcomes: {}, waited: 0, longestWait: 0, longestLine: 0, worked: 0, busy: null, cost: 0, tokens: 0, waitedClosed: 0, held: 0, caught: 0 }

function nameOf(station: Station | undefined): string {
  return station?.label.replace(/\s+/g, ' ').trim() || 'A shape with no name'
}

function endings(outcomes: Record<string, number>): Ending[] {
  const counted = Object.entries(outcomes ?? {}).filter(([, n]) => n > 0)
  const all = counted.reduce((sum, [, n]) => sum + n, 0)
  return counted
    .map(([outcome, n]) => ({ outcome, name: outcomeWords(outcome), count: n, share: n / all, tone: outcomeTone(outcome) }))
    .sort((a, b) => b.count - a.count)
}

function endedWords(ended: readonly Ending[]): string {
  return ended.length === 0 ? 'nothing ended here' : ended.map((one) => `${one.name} ${formatShare(one.share)}`).join(', ')
}

/**
 * A shape's numbers as the table writes them. A record from before the two newest fields comes through the
 * reader of old files with 0 for each (`readSummary`, 3.4); one that did not come that way has neither, and is
 * read the same.
 */
function cellsOf(totals: StationTotals): ShapeCells {
  return {
    arrived: formatCount(totals.arrived),
    finished: formatCount(totals.finished),
    longestLine: formatCount(totals.longestLine),
    longestWait: formatSpan(totals.longestWait),
    waited: formatSpan(totals.waited),
    waitedClosed: formatSpan(totals.waitedClosed ?? 0),
    busy: totals.busy === null || totals.busy === undefined ? '–' : formatShare(totals.busy),
    cost: formatMoney(totals.cost),
    caught: formatCount(totals.caught ?? 0),
  }
}

function rowOf(station: Station, totals: StationTotals, graph: FactoryGraph, depth: number, under: StationId | null, was: StationTotals | null): ShapeRow {
  const ended = endings(totals.outcomes)
  const row: ShapeRow = {
    id: station.id,
    nodeId: station.nodeId,
    name: nameOf(station),
    depth,
    under,
    holds: 0,
    arrived: totals.arrived,
    finished: totals.finished,
    longestLine: totals.longestLine,
    longestWait: totals.longestWait,
    waited: totals.waited,
    waitedClosed: totals.waitedClosed ?? 0,
    busy: totals.busy ?? null,
    cost: totals.cost,
    caught: totals.caught ?? 0,
    ended,
    endedSay: endedWords(ended),
    cells: cellsOf(totals),
  }
  if (station.parent !== null) row.inside = `inside ${nameOf(graph.stations.get(station.parent))}`
  if (was !== null) {
    const wasEnded = endings(was.outcomes)
    row.was = { cells: cellsOf(was), ended: wasEnded, endedSay: endedWords(wasEnded) }
  }
  return row
}

/** The share of a shape's visits that ended badly. */
function endedBadly(row: ShapeRow): number {
  return row.ended.reduce((sum, one) => (one.tone === 'bad' ? sum + one.share : sum), 0)
}

/** What a column sorts by: a number, or null for "none", which comes last whichever way the column is sorted. */
function sortValue(row: ShapeRow, by: ShapeColumn): number | null {
  if (by === 'ended') return row.ended.length === 0 ? null : endedBadly(row)
  if (by === 'name') return 0
  return row[by]
}

/** How deep diagrams are read inside each other here: the engine goes three deep. */
const DEEPEST = 16

/**
 * The row a shape's row follows: the shape its diagram is inside. Null for a shape of the main diagram. The
 * engine reads no diagram inside a shape that takes no part, so the outer shape always has a row; should a graph
 * ever say otherwise, the row follows the nearest shape further out that has one, or is listed with the main
 * diagram, rather than lost.
 */
function rowAbove(graph: FactoryGraph, station: Station): StationId | null {
  let at = station.parent
  for (let depth = 0; depth < DEEPEST && at !== null; depth++) {
    const outer = graph.stations.get(at)
    if (!outer || outer.id === station.id) return null
    if (outer.role !== 'none') return outer.id
    at = outer.parent
  }
  return null
}

/**
 * One row for every shape that takes part in the run, sorted by a column: the largest first when `descending`
 * (names: from A to Z when it is not). The shapes of the diagram inside a shape follow that shape, sorted the
 * same way among themselves; `under` and `holds` say which rows fold under which. A shape nothing came to has a
 * row of zeros; a column this build does not know sorts by "Waited". Among shapes where work waited equally
 * long the one the run names as its bottleneck leads, so that the first row by "Waited" is the shape the card's
 * "Waits most" names. `stoppedAt`: the shape work stopped moving at, when it did (3.8): the table leads with its
 * row whatever the column, under the shapes it is inside when it is inside any. `was`: what the run it is
 * compared with came to at each shape (`comparing.run?.stations ?? comparing.summary.stations`); every row then
 * has its line "was", of zeros where that run does not know the shape.
 */
export function shapeRows(
  run: FactoryRun,
  graph: FactoryGraph,
  sortBy: string,
  descending: boolean,
  stoppedAt: StationId | null = null,
  was: Readonly<Record<StationId, StationTotals>> | null = null,
): ShapeRow[] {
  const by = knownColumn(sortBy)
  const places = new Map<StationId, number>()
  const inside = new Map<StationId | null, Station[]>()
  let place = 0
  for (const station of graph.stations.values()) {
    places.set(station.id, place++)
    if (station.role === 'none') continue
    const parent = rowAbove(graph, station)
    const list = inside.get(parent)
    if (list) list.push(station)
    else inside.set(parent, [station])
  }

  const first = run.totals.bottleneck
  const compare = (a: ShapeRow, b: ShapeRow): number => {
    const names = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    let order = 0
    if (by === 'name') order = descending ? -names : names
    else {
      const x = sortValue(a, by)
      const y = sortValue(b, by)
      if (x === null || y === null) order = x === y ? 0 : x === null ? 1 : -1
      else order = descending ? y - x : x - y
      // Equal waiting: the shape the run calls its bottleneck is the one "Waits most" names.
      if (order === 0 && by === 'waited' && descending) order = Number(b.id === first) - Number(a.id === first)
    }
    return order || names || (places.get(a.id) ?? 0) - (places.get(b.id) ?? 0)
  }

  // The row work stopped at, and the rows of the shapes it is inside: each leads the rows it is listed with.
  const leads = new Set<StationId>()
  const stuck = stoppedAt === null ? undefined : graph.stations.get(stoppedAt)
  if (stuck && stuck.role !== 'none') {
    leads.add(stuck.id)
    for (let at = rowAbove(graph, stuck), depth = 0; at !== null && depth < DEEPEST; depth++) {
      leads.add(at)
      const outer = graph.stations.get(at)
      at = outer ? rowAbove(graph, outer) : null
    }
  }

  const out: ShapeRow[] = []
  /** Lists the rows under `parent`, and says how many there are, however deep. */
  const list = (parent: StationId | null, depth: number): number => {
    if (depth > DEEPEST) return 0
    const rows = (inside.get(parent) ?? [])
      .map((station) => rowOf(station, run.stations[station.id] ?? NOTHING, graph, depth, parent, was === null ? null : (was[station.id] ?? NOTHING)))
      .sort(compare)
    const lead = rows.findIndex((row) => leads.has(row.id))
    if (lead > 0) rows.unshift(...rows.splice(lead, 1))
    let listed = rows.length
    for (const row of rows) {
      if (stuck && row.id === stuck.id) row.stopped = true
      out.push(row)
      row.holds = list(row.id, depth + 1)
      listed += row.holds
    }
    return listed
  }
  list(null, 0)
  return out
}

/**
 * The rows that are on the screen: a row listed under another is there only while every row above it is
 * unfolded. `open`: the rows that are unfolded.
 */
export function unfoldedRows(rows: readonly ShapeRow[], open: ReadonlySet<StationId>): ShapeRow[] {
  const shown = new Set<StationId>()
  const out: ShapeRow[] = []
  for (const row of rows) {
    if (row.under !== null && !(shown.has(row.under) && open.has(row.under))) continue
    shown.add(row.id)
    out.push(row)
  }
  return out
}

/** The rows a row is listed under, the nearest first: what must be unfolded for it to be on the screen. */
export function rowsAbove(rows: readonly ShapeRow[], id: StationId): StationId[] {
  const under = new Map<StationId, StationId | null>()
  for (const row of rows) under.set(row.id, row.under)
  const out: StationId[] = []
  for (let at = under.get(id) ?? null, depth = 0; at !== null && depth < DEEPEST; depth++) {
    out.push(at)
    at = under.get(at) ?? null
  }
  return out
}
