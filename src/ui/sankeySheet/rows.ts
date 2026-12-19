import { sankeyLaid } from '../../geometry/sankeyLaid'
import { readSankeys } from '../../model/sankey'
import type { Band, SankeysRead } from '../../model/sankey'
import type { DiagramContent, ID, Sankey } from '../../model/types'

/**
 * THE ROWS OF THE SHEET OF AMOUNTS, worked out from the drawing and from what the options are about: one bar of a
 * Sankey, or one band, or the whole Sankey that the bar or the band is of. Pure: no window, no store. A row is a
 * band BY ITS ID, never by a name (two bars may wear one name). The sums are not here: the sheet says them in
 * the sentences of the status line, which works them out itself.
 */

/** The three tables of a diagram that say its Sankeys. */
export type Tables = Partial<Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>>

/** What a sheet is about: one shape that is a bar, or one connector that is a band. */
export interface SheetSubject {
  of: 'bar' | 'band'
  id: ID
}

/** How far a sheet reaches: the one bar or band that it is about, or the whole Sankey that this one is of. */
export type Reach = 'one' | 'whole'

/** What of a sheet is shown: its reach, and the letters that a bar is looked for by. */
export interface SheetShown {
  reach?: Reach
  find?: string
}

/** The bands that reach a bar, or those that leave it. */
export type Side = 'in' | 'out'

/** A heading over the bands of one side of a bar. */
interface HeadLine {
  kind: 'head'
  key: string
  side: Side
}

/** The head of a group of the whole Sankey: a bar over the bands that leave it. */
interface BarLine {
  kind: 'bar'
  key: string
  bar: ID
  name: string
  /** All that its bands carry away, those that are not shown too. */
  sendsOn: number
}

/** A band and its amount. */
export interface BandLine {
  kind: 'band'
  key: string
  band: ID
  /** The names of the bars that the row is called by: the bar at the other end, or the bar that the band leaves and the bar that it reaches. */
  names: readonly string[]
  /** The band goes back against the flow. */
  back: boolean
  value: number
  /** What the share of the band is a share of: all that its bar takes in on this side, or sends on. */
  whole: number
}

export type SheetLine = HeadLine | BarLine | BandLine

export interface Sheet {
  /** The Sankey that the sheet is of. */
  sankey: ID
  /** The unit of the Sankey, where it has one. */
  unit: string | undefined
  /** From top to bottom. */
  lines: readonly SheetLine[]
  /** How many bands the lines show, and how many they show where no bar is looked for. */
  bands: number
  of: number
  /** A bar can be looked for: the sheet has enough rows. */
  finds: boolean
  /** The bars whose sums are said under the lines, a sentence for each list: the bar, the two bars of the band, or all the bars of the Sankey together. */
  sums: readonly (readonly ID[])[]
}

/** The lines of a sheet with what is counted of them. */
type Said = Pick<Sheet, 'lines' | 'of' | 'sums'>

/** Whether a bar of this name is looked for. */
type Found = (name: string) => boolean

/** The fewest rows of a sheet in which a bar can be looked for. */
const FIND_FROM = 13

/** The Sankey that a subject is of: the shape is a bar of it, or the connector a band of it. */
function sankeyAbout(tables: Tables, read: SankeysRead, { of, id }: SheetSubject): Sankey | undefined {
  if (of === 'bar') return read.sankeyOfBar(id)
  const edge = Object.hasOwn(tables.edges ?? {}, id) ? tables.edges?.[id] : undefined
  return edge && read.isBand(edge) ? read.sankeyOf(id) : undefined
}

/** Whether a sheet of amounts can be drawn of this subject. */
export function hasSheet(tables: Tables, subject: SheetSubject): boolean {
  return sankeyAbout(tables, readSankeys(tables), subject) !== undefined
}

/** Whether these shapes have one sheet of amounts: each is a bar of the same Sankey. */
export function barsHaveSheet(tables: Tables, ids: readonly ID[]): boolean {
  const read = readSankeys(tables)
  const sankey = read.sankeyOfBar(ids[0])
  return sankey !== undefined && ids.every((id) => read.sankeyOfBar(id) === sankey)
}

const labelOf = (tables: Tables, bar: ID): string => tables.nodes?.[bar]?.label ?? ''

const row = (band: Band, names: readonly string[], whole: number): BandLine => ({ kind: 'band', key: band.id, band: band.id, names, back: band.back === true, value: band.value, whole })

/** What these bands carry together. */
function carried(bands: readonly Band[]): number {
  let all = 0
  for (const band of bands) all += band.value
  return all
}

/** The sheet of a bar: what comes in and what goes out, each under its heading where a row of it shows. */
function sheetOfBar(tables: Tables, bands: readonly Band[], bar: ID, found: Found): Said {
  const lines: SheetLine[] = []
  let of = 0
  for (const side of ['in', 'out'] as const) {
    const [here, there] = side === 'in' ? (['target', 'source'] as const) : (['source', 'target'] as const)
    const mine = bands.filter((band) => band[here].nodeId === bar)
    of += mine.length
    const whole = carried(mine)
    const rows = mine.flatMap((band) => {
      const name = labelOf(tables, band[there].nodeId)
      return found(name) ? [row(band, [name], whole)] : []
    })
    if (rows.length > 0) lines.push({ kind: 'head', key: side, side }, ...rows)
  }
  return { lines, of, sums: [[bar]] }
}

/** The sheet of a band: its one row, with its share of what the bar it reaches takes in, over the sums of both its bars. */
function sheetOfBand(tables: Tables, bands: readonly Band[], id: ID): Said {
  const band = bands.find((one) => one.id === id)
  if (!band) return { lines: [], of: 0, sums: [] }
  const [from, to] = [band.source.nodeId, band.target.nodeId]
  const whole = carried(bands.filter((one) => one.target.nodeId === to))
  return { lines: [row(band, [labelOf(tables, from), labelOf(tables, to)], whole)], of: 1, sums: [[from], [to]] }
}

/**
 * The sheet of a whole Sankey: every band under the bar that it leaves, in the order of the picture. The bars
 * stand by column and then from top to bottom, the bands of a bar from top to bottom where they leave it. A
 * bar that only takes in has no group. A row shows where the bar that it leaves or the bar that it reaches is
 * looked for; a group that shows no row is left out.
 */
function sheetOfWhole(tables: Tables, sankey: ID, found: Found): Said {
  const laid = sankeyLaid(tables, sankey)
  if (!laid) return { lines: [], of: 0, sums: [] }
  const { bars, bands } = laid.layout
  const leaving = new Map<ID, Band[]>()
  for (const band of laid.bands) {
    const mine = leaving.get(band.source.nodeId)
    if (mine) mine.push(band)
    else leaving.set(band.source.nodeId, [band])
  }
  const [column, top] = [(bar: ID) => bars.get(bar)?.column ?? 0, (bar: ID) => bars.get(bar)?.z ?? 0]
  const leaves = (band: Band): number => bands.get(band.id)?.from.z ?? 0
  const lines: SheetLine[] = []
  for (const bar of [...leaving.keys()].sort((a, b) => column(a) - column(b) || top(a) - top(b))) {
    const mine = (leaving.get(bar) ?? []).sort((a, b) => leaves(a) - leaves(b))
    const [name, whole] = [labelOf(tables, bar), carried(mine)]
    const rows = mine.flatMap((band) => {
      const to = labelOf(tables, band.target.nodeId)
      return found(name) || found(to) ? [row(band, [name, to], whole)] : []
    })
    if (rows.length > 0) lines.push({ kind: 'bar', key: bar, bar, name, sendsOn: whole }, ...rows)
  }
  return { lines, of: laid.bands.length, sums: [laid.bars.map((bar) => bar.id)] }
}

/**
 * The sheet of a subject as it is shown; null where it has none: a plain shape, a plain connector, something
 * that the drawing does not hold. A bar is looked for by letters of its name, in any case, in a sheet of
 * `FIND_FROM` rows or more: a shorter sheet shows every row whatever is looked for.
 */
export function sheetOf(tables: Tables, subject: SheetSubject, { reach = 'one', find = '' }: SheetShown = {}): Sheet | null {
  const read = readSankeys(tables)
  const sankey = sankeyAbout(tables, read, subject)
  if (!sankey) return null
  const letters = find.trim().toLowerCase()
  const say = (found: Found): Said => {
    if (reach === 'whole') return sheetOfWhole(tables, sankey.id, found)
    const bands = read.bandsOf(sankey.id)
    return subject.of === 'band' ? sheetOfBand(tables, bands, subject.id) : sheetOfBar(tables, bands, subject.id, found)
  }
  let said = say(() => true)
  const finds = said.of >= FIND_FROM
  if (finds && letters !== '') said = say((name) => name.toLowerCase().includes(letters))
  return { sankey: sankey.id, unit: sankey.unit, ...said, bands: said.lines.filter((line) => line.kind === 'band').length, finds }
}
