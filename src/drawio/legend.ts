import { conceptById } from '../model/defaults'
import { rowsOf } from './label'
import { DRAWIO_LIMITS, withinPlace } from './limits'
import { SIZE_OF_A_FILE } from './looks'
import type { Cell, Reading } from './read'
import type { Placed, Shape } from './shapes'
import { markIdOf } from './soft'
import { NO_STYLE } from './style'
import type { Style } from './style'
import { markOf } from './threat'

/** The shape of the pack Threat modelling that a legend table is. */
const LEGEND = 'threat-legend'

/** The sides of a chip that is made of the words of a table, at the most: those at which the library draws a mark. */
const CHIP = { width: 40, depth: 20 }

/** How far a chip and a text of such a legend stand from its sides and from each other. */
const GAP = 4

/** The style of a chip and of a text that are made of the words of a table: no look of the file, their words in the size of a file. */
const OF_WORDS: Style = { ...NO_STYLE, outline: 'text', textSize: SIZE_OF_A_FILE }

/** A row of a legend: its id, empty where it has none, and its words. */
interface Row {
  id: string
  words: string
}

const least = (side: number): number => Math.max(DRAWIO_LIMITS.leastSide, side)

/** A shape becomes a shape of the pack, or a text where no shape is named, and is no longer counted as drawn in place of something else. */
function become(shape: Shape, id: string, { tally }: Reading): void {
  const ours = conceptById(id || undefined)
  shape.kind = ours?.kind ?? 'text'
  if (ours) shape.concept = ours.id
  if (!shape.counted) return
  tally[shape.counted]--
  delete shape.counted
}

/**
 * Which mark the ids of a legend are: the mark of the pair of colours of the legend, else that of the first mark of
 * the page that wears one of its ids. Empty where neither says, and the ids are then texts.
 */
function chipOf({ cell: { style } }: Shape, ids: readonly string[], marks: ReadonlyMap<string, string>): string {
  return markOf(style.fill, style.line) || ids.map((id) => marks.get(id) ?? '').find((mark) => mark !== '') || ''
}

/**
 * A LEGEND THAT IS DRAWN AS A SWIMLANE: its rows are stacked, each holds one cell at the most, which holds none,
 * and one row at the least holds such a cell, its id. The swimlane is the Legend, each id a chip and the words of
 * each row a text beside its chip. Any other swimlane, and one with more rows than a legend has, stays what it was.
 */
function stackedLegend(lane: Shape, under: ReadonlyMap<Cell, Shape[]>, marks: ReadonlyMap<string, string>, reading: Reading): void {
  const rows = under.get(lane.cell) ?? []
  if (rows.length > DRAWIO_LIMITS.legendRows) return
  const ids = new Map<Shape, Shape>()
  for (const row of rows) {
    const held = under.get(row.cell) ?? []
    if (row.concept || row.cell.style.outline === 'zone' || held.length > 1) return
    if (held.some((id) => id.concept || under.has(id.cell))) return
    if (held.length === 1) ids.set(row, held[0])
  }
  if (ids.size === 0) return
  const chip = chipOf(lane, [...ids.values()].map((id) => id.cell.value), marks)
  for (const row of rows) {
    become(row, '', reading)
    const id = ids.get(row)
    if (!id) continue
    become(id, chip, reading)
    // The words of the row stand in what the id leaves of it, within the world.
    const width = least(row.width - id.width)
    row.x = withinPlace(row.x + ((id.x < row.x ? 1 : -1) * (row.width - width)) / 2)
    row.width = width
  }
  become(lane, LEGEND, reading)
}

/** The rows of a legend of the words of a table, and its name: the first row, where that is one cell. A first cell is an id where words follow it and it is as short as an id. */
function rowsOfTable(table: readonly string[][]): { name: string; rows: Row[] } {
  const held = table.filter((cells) => cells.some((words) => words !== ''))
  const named = held.length > 0 && held[0].length === 1
  const rows = held.slice(named ? 1 : 0).map(([first, ...others]): Row => {
    const words = others.filter((cell) => cell !== '').join(' ')
    const isId = first !== '' && first.length <= DRAWIO_LIMITS.legendId && words !== ''
    return isId ? { id: first, words } : { id: '', words: [first, words].filter((cell) => cell !== '').join(' ') }
  })
  return { name: named ? held[0][0] : '', rows }
}

/**
 * A LEGEND THAT IS WRITTEN AS A TABLE IN ONE TEXT: the text is the Legend, under the name that stands over its
 * columns, and each row of the table is a chip of its id and a text of its words, made here, one under another in
 * the place of the text, within the world. A table with no row of an id and words, with more rows than a legend has, or on a page
 * with no room for its shapes stays the text that it was.
 */
function tableLegend(shape: Shape, table: readonly string[][], placed: Placed, marks: ReadonlyMap<string, string>, partOf: (part: Cell, legend: Cell) => void): void {
  const { name, rows } = rowsOfTable(table)
  const parts = rows.reduce((sum, row) => sum + (row.id ? 2 : 1), 0)
  if (!rows.some((row) => row.id) || rows.length > DRAWIO_LIMITS.legendRows || placed.shapes.length + parts > DRAWIO_LIMITS.ofEach) return
  const chip = conceptById(chipOf(shape, rows.map((row) => row.id), marks) || undefined)
  const slot = shape.depth / (rows.length + (name ? 1 : 0))
  const top = shape.z - shape.depth / 2 + (name ? slot : 0)
  const left = shape.x - shape.width / 2 + GAP
  const right = shape.x + shape.width / 2 - GAP
  const part = (words: string, sides: Pick<Shape, 'x' | 'width' | 'depth'>, z: number, what: Pick<Shape, 'kind' | 'concept'>): void => {
    const cell: Cell = { ...shape.cell, id: '', value: words, style: OF_WORDS }
    delete cell.table
    partOf(cell, shape.cell)
    const made: Shape = { cell, row: 0, ...what, ...sides, x: withinPlace(sides.x), z: withinPlace(z) }
    made.row = placed.shapes.push(made)
  }
  const chipSides = { width: least(Math.min(CHIP.width, shape.width / 4)), depth: least(Math.min(CHIP.depth, slot - GAP)) }
  rows.forEach(({ id, words }, at) => {
    const z = top + slot * (at + 0.5)
    const from = id ? left + chipSides.width + GAP : left
    const width = least(right - from)
    if (id) part(id, { ...chipSides, x: left + chipSides.width / 2 }, z, chip ? { kind: chip.kind, concept: chip.id } : { kind: 'text' })
    part(words, { x: right - width / 2, width, depth: least(slot) }, z, { kind: 'text' })
  })
  const legend = conceptById(LEGEND)
  if (!legend) return
  shape.kind = legend.kind
  shape.concept = legend.id
  shape.words = name || legend.label
}

/**
 * THE LEGEND TABLES OF A PAGE THAT IS A THREAT MODEL each become ONE Legend of the pack with a chip and a text for
 * each row, in both builds in which a file draws one: a swimlane of stacked rows that each hold an id, and a table
 * in one text. The words of such a table are those that the reader of a label laid, cut here, for a text that may
 * be a legend alone, where it says that the cells begin (`label.ts`), within its bounds; `DRAWIO_LIMITS` says how many rows a legend has. `partOf`: a chip
 * or a text that is made here lies where its legend lies. One pass over the shapes of the page.
 */
export function legendsOf(placed: Placed, reading: Reading, partOf: (part: Cell, legend: Cell) => void): void {
  const marks = new Map<string, string>()
  const under = new Map<Cell, Shape[]>()
  for (const shape of placed.shapes) {
    // A mark with no words wears no id, and a row with no id asks for none.
    const mark = shape.cell.value === '' ? '' : markIdOf(shape)
    if (mark && !marks.has(shape.cell.value)) marks.set(shape.cell.value, mark)
    const parent = shape.cell.parent ? reading.byId.get(shape.cell.parent) : undefined
    const beside = parent && under.get(parent)
    if (beside) beside.push(shape)
    else if (parent) under.set(parent, [shape])
  }
  // The shapes as they stand now: a legend of a table adds its chips and its texts after them.
  for (const shape of [...placed.shapes]) {
    if (shape.concept) continue
    const { table, style } = shape.cell
    if (style.outline === 'zone' && style.stacked) stackedLegend(shape, under, marks, reading)
    else if (table && shape.kind !== 'zone' && markIdOf(shape) === '') tableLegend(shape, rowsOf(table), placed, marks, partOf)
  }
}
