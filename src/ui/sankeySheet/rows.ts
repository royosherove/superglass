import { readSankeys } from '../../model/sankey'
import type { Band, SankeysRead } from '../../model/sankey'
import type { DiagramContent, ID, Sankey } from '../../model/types'

/**
 * THE ROWS OF THE SHEET OF AMOUNTS, worked out from the drawing and from what the options are about: one bar of a
 * Sankey, or one band. Pure: no window, no store. A row is a band BY ITS ID, never by a name (two
 * bars may wear one name). The sums of a bar are not here: the sheet says them in the sentence of the status
 * line, which works them out itself.
 */

/** The three tables of a diagram that say its Sankeys. */
type Tables = Partial<Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>>

/** What a sheet is about: one shape that is a bar, or one connector that is a band. */
export interface SheetSubject {
  of: 'bar' | 'band'
  id: ID
}

/** The bands that reach a bar, or those that leave it. */
export type Side = 'in' | 'out'

/** A heading over the bands of one side of a bar. */
interface HeadLine {
  kind: 'head'
  key: string
  side: Side
}

/** A band and its amount. */
export interface BandLine {
  kind: 'band'
  key: string
  band: ID
  /** The names of the bars that the row is called by: the bar at the other end, or both bars of the band. */
  names: readonly string[]
  /** The band goes back against the flow. */
  back: boolean
  value: number
  /** What the share of the band is a share of: all that its bar takes in on this side, or sends on. */
  whole: number
}

export type SheetLine = HeadLine | BandLine

export interface Sheet {
  /** The unit of the Sankey, where it has one. */
  unit: string | undefined
  /** From top to bottom. */
  lines: readonly SheetLine[]
  /** The bars whose sums are said under the lines: the bar, or the two bars of the band. */
  sums: readonly ID[]
}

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

const labelOf = (tables: Tables, bar: ID): string => tables.nodes?.[bar]?.label ?? ''

/** The lines of a bar: what comes in and what goes out, each under its heading where there is one. */
function linesOfBar(tables: Tables, bands: readonly Band[], bar: ID): SheetLine[] {
  const lines: SheetLine[] = []
  for (const side of ['in', 'out'] as const) {
    const [here, there] = side === 'in' ? (['target', 'source'] as const) : (['source', 'target'] as const)
    const mine = bands.filter((band) => band[here].nodeId === bar)
    if (mine.length === 0) continue
    let whole = 0
    for (const band of mine) whole += band.value
    lines.push({ kind: 'head', key: side, side })
    for (const band of mine) lines.push({ kind: 'band', key: band.id, band: band.id, names: [labelOf(tables, band[there].nodeId)], back: band.back === true, value: band.value, whole })
  }
  return lines
}

/** The sheet of a band: its one row, with its share of what the bar it reaches takes in, over the sums of both its bars. */
function sheetOfBand(tables: Tables, bands: readonly Band[], id: ID): Pick<Sheet, 'lines' | 'sums'> {
  const band = bands.find((one) => one.id === id)
  if (!band) return { lines: [], sums: [] }
  const [from, to] = [band.source.nodeId, band.target.nodeId]
  let whole = 0
  for (const one of bands) if (one.target.nodeId === to) whole += one.value
  return { lines: [{ kind: 'band', key: band.id, band: band.id, names: [labelOf(tables, from), labelOf(tables, to)], back: band.back === true, value: band.value, whole }], sums: [from, to] }
}

/** The sheet of a subject; null where it has none: a plain shape, a plain connector, something that the drawing does not hold. */
export function sheetOf(tables: Tables, subject: SheetSubject): Sheet | null {
  const read = readSankeys(tables)
  const sankey = sankeyAbout(tables, read, subject)
  if (!sankey) return null
  const bands = read.bandsOf(sankey.id)
  const said = subject.of === 'band' ? sheetOfBand(tables, bands, subject.id) : { lines: linesOfBar(tables, bands, subject.id), sums: [subject.id] }
  return { unit: sankey.unit, ...said }
}

/** The most lines that the sheet mounts at once. */
export const MOUNTED_MOST = 40

/** The lines that stand above the first line in sight and are still mounted, so a small scroll shows no gap. */
const MOUNTED_ABOVE = 10

/**
 * Which lines are mounted while line `top` is the first in sight: all of a short sheet; else `MOUNTED_MOST` of
 * them, a few above the first in sight and the rest from it on. `from` is the first, `to` the one after the last.
 */
export function linesMounted(count: number, top: number): { from: number; to: number } {
  if (count <= MOUNTED_MOST) return { from: 0, to: count }
  const from = Math.max(0, Math.min(Math.floor(top) - MOUNTED_ABOVE, count - MOUNTED_MOST))
  return { from, to: from + MOUNTED_MOST }
}
