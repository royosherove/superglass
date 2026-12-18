import { cleanText } from './line'
import type { DiagramContent, EdgeItem, ID, NodeItem, Sankey } from './types'

/**
 * The rules of a Sankey, and the only door to the Sankeys of a diagram: its bars are shapes, its bands are
 * connectors that carry an amount and name it, and one small record holds the rest (`Sankey`, ./types.ts).
 * Whoever needs them asks here; the key of the file is read nowhere else.
 */

/** The bounds of a Sankey. Of too many of a thing the first are kept: no bound refuses a drawing. */
export const SANKEY_LIMITS = {
  /** The Sankeys of one diagram. */
  sankeys: 200,
  /** The Sankeys of a whole document, the diagrams inside its shapes counted. */
  sankeysOfDocument: 2_000,
  /** The bands of one Sankey: the connectors past them are plain connectors. */
  bands: 2_000,
  /** The columns of one Sankey: a column that somebody set is a whole number below this. */
  columns: 64,
  /** The characters and the rows of a table that is read as a Sankey. */
  tableCharacters: 100_000,
  tableRows: 2_000,
  /** The most that one band carries. */
  amount: 1e15,
  /** How far from the middle of the page a corner of a frame stands at the most, each way. */
  at: 100_000,
  /** The least and the most of a frame's length along the flow and of its room across it. */
  frameLeast: 80,
  frameMost: 40_000,
  /** The characters of a unit. */
  unit: 12,
  /** The letters of the word of a style or of colours. */
  word: 40,
  /** The most that each column stands lower than the one before it. */
  fall: 200,
} as const

/** What a new Sankey says where it is told nothing. A record always says the three, so that another usual choice changes no drawing that is there. */
export const SANKEY_USUAL = { style: 'ribbons', theme: 'drawing', fall: 0 } as const

/** A connector that is a band of a Sankey. */
export type Band = EdgeItem & { value: number; sankey: ID }

/** What a bar of a Sankey takes in, what it gives out, and its amount: the larger of the two. */
export interface BarAmount {
  in: number
  out: number
  amount: number
}

/** What can be changed of a Sankey that is there. A unit of null says plain numbers again; columns of null, or none, give every bar its own column again. */
export type SankeyPatch = Partial<Pick<Sankey, 'at' | 'along' | 'across' | 'style' | 'theme' | 'fall'>> & { unit?: string | null; columns?: Record<ID, number> | null }

type Held = Partial<Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>>

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** A number from `least` to `most`. What is no number is in no range. */
const isWithin = (value: unknown, least: number, most: number): value is number => typeof value === 'number' && value >= least && value <= most

/** A text of one line as a file gives it back: not empty, nothing to clean. */
const isLine = (value: unknown): value is string => typeof value === 'string' && value !== '' && cleanText(value, 'line') === value

const WORD = new RegExp(`^[A-Za-z][A-Za-z0-9]{0,${SANKEY_LIMITS.word - 1}}$`)

/** The word of a style or of colours: a letter, then letters and digits. One that this build does not know is a word too. */
const isWord = (value: unknown): value is string => typeof value === 'string' && WORD.test(value)

/** A column that somebody set for each of some shapes: a whole number from 0 for each, and never an empty record. */
function isColumns(value: unknown): value is Record<ID, number> {
  if (!isObject(value)) return false
  const columns = Object.values(value)
  return columns.length > 0 && columns.every((column) => Number.isInteger(column) && isWithin(column, 0, SANKEY_LIMITS.columns - 1))
}

/** The amount of a band: a number from 0 to the bound. A number below nought is none, never its size without the sign. */
export function isAmount(value: unknown): value is number {
  return isWithin(value, 0, SANKEY_LIMITS.amount)
}

/** Whether what memory holds is the record of a Sankey, every value within its bound. */
export function isSankey(value: unknown): value is Sankey {
  if (!isObject(value) || !isLine(value.id) || !isObject(value.at)) return false
  const { at, along, across, unit, style, theme, fall, columns } = value
  return (
    isWithin(at.x, -SANKEY_LIMITS.at, SANKEY_LIMITS.at) &&
    isWithin(at.z, -SANKEY_LIMITS.at, SANKEY_LIMITS.at) &&
    isWithin(along, SANKEY_LIMITS.frameLeast, SANKEY_LIMITS.frameMost) &&
    isWithin(across, SANKEY_LIMITS.frameLeast, SANKEY_LIMITS.frameMost) &&
    (unit === undefined || (isLine(unit) && unit.length <= SANKEY_LIMITS.unit)) &&
    (style === undefined || isWord(style)) &&
    (theme === undefined || isWord(theme)) &&
    (fall === undefined || isWithin(fall, 0, SANKEY_LIMITS.fall)) &&
    (columns === undefined || isColumns(columns))
  )
}

/** One reading of a diagram: its Sankeys, and which of its connectors and shapes belong to which. */
export interface SankeysRead {
  /** The Sankeys of the diagram in the order made. */
  readonly sankeys: readonly Sankey[]
  /** The Sankey with this id, or the one that this shape is a bar of or this connector a band of. */
  sankeyOf(id: ID): Sankey | undefined
  /** The bands of a Sankey in the order made. */
  bandsOf(sankey: ID): readonly Band[]
  /** The bars of a Sankey, the shapes at the ends of its bands, in the order made. */
  barsOf(sankey: ID): readonly NodeItem[]
  /** Whether this connector of the diagram is a band. */
  isBand(edge: EdgeItem): edge is Band
}

/**
 * Reads the Sankeys of a diagram in one walk. Whoever has several questions takes one reading and asks it.
 *
 * A Sankey is a record of the diagram under its own id, every value within its bound; of too many, the first.
 * A connector is a band where it says an amount and a Sankey of the diagram and joins two different shapes of
 * the diagram. A shape is a bar of one Sankey at the most: at a bar of a Sankey made earlier, a connector that
 * names a later one is a plain connector. Of too many bands of one Sankey the first are bands. Nothing here
 * throws on what memory holds in the place of a record, a shape or a connector.
 */
export function readSankeys(content: Held): SankeysRead {
  const sankeys: Sankey[] = []
  for (const [id, held] of Object.entries(content.sankeys ?? {})) {
    if (sankeys.length === SANKEY_LIMITS.sankeys) break
    if (isSankey(held) && held.id === id) sankeys.push(held)
  }
  const byId = new Map(sankeys.map((sankey) => [sankey.id, sankey]))
  const nodes = content.nodes ?? {}
  const bands = new Map<ID, Band[]>(sankeys.map((sankey) => [sankey.id, []]))
  // Every connector that says it is a band, by the Sankey it names, in the order made.
  if (sankeys.length > 0) {
    for (const edge of Object.values(content.edges ?? {})) {
      if (!isObject(edge) || typeof edge.sankey !== 'string' || !isAmount(edge.value)) continue
      const [from, to] = [edge.source?.nodeId, edge.target?.nodeId]
      if (from !== to && Object.hasOwn(nodes, from) && Object.hasOwn(nodes, to)) bands.get(edge.sankey)?.push(edge as Band)
    }
  }
  // The Sankey made first takes its bars first.
  const ofBar = new Map<ID, Sankey>()
  const ofBand = new Map<EdgeItem, Sankey>()
  for (const sankey of sankeys) {
    const mine: Band[] = []
    for (const band of bands.get(sankey.id) ?? []) {
      if (mine.length === SANKEY_LIMITS.bands) break
      const bars = [band.source.nodeId, band.target.nodeId]
      if (bars.some((bar) => (ofBar.get(bar) ?? sankey) !== sankey)) continue
      for (const bar of bars) ofBar.set(bar, sankey)
      ofBand.set(band, sankey)
      mine.push(band)
    }
    bands.set(sankey.id, mine)
  }
  const edges = content.edges ?? {}
  return {
    sankeys,
    sankeyOf: (id) => byId.get(id) ?? ofBar.get(id) ?? (Object.hasOwn(edges, id) ? ofBand.get(edges[id]) : undefined),
    bandsOf: (sankey) => bands.get(sankey) ?? [],
    barsOf: (sankey) => Object.entries(nodes).flatMap(([id, node]) => (ofBar.get(id)?.id === sankey ? [node] : [])),
    isBand: (edge): edge is Band => ofBand.has(edge),
  }
}

/** The Sankeys of a diagram in the order made (`readSankeys`). */
export function sankeysOf(content: Held): readonly Sankey[] {
  return readSankeys(content).sankeys
}

/** The Sankey of a diagram by its id, by the id of one of its bars or by the id of one of its bands. */
export function sankeyOf(content: Held, id: ID): Sankey | undefined {
  return readSankeys(content).sankeyOf(id)
}

/** The bands of a Sankey of a diagram in the order made. */
export function bandsOf(content: Held, sankey: ID): readonly Band[] {
  return readSankeys(content).bandsOf(sankey)
}

/** The bars of a Sankey of a diagram in the order made. */
export function barsOf(content: Held, sankey: ID): readonly NodeItem[] {
  return readSankeys(content).barsOf(sankey)
}

/** Whether a connector of a diagram is a band of one of its Sankeys. */
export function isBand(content: Held, edge: EdgeItem): edge is Band {
  return readSankeys(content).isBand(edge)
}

/** The record with its keys in one order, no key for what it leaves out and no columns where none is set; null where a value breaks its bound. */
function formed(said: Sankey): Sankey | null {
  const { unit, style, theme, fall } = said
  const columns = isObject(said.columns) && Object.keys(said.columns).length === 0 ? undefined : said.columns
  const sankey: Sankey = { id: said.id, at: said.at, along: said.along, across: said.across }
  if (unit !== undefined) sankey.unit = unit
  if (style !== undefined) sankey.style = style
  if (theme !== undefined) sankey.theme = theme
  if (fall !== undefined) sankey.fall = fall
  if (columns !== undefined) sankey.columns = columns
  return isSankey(sankey) ? { ...sankey, at: { x: sankey.at.x, z: sankey.at.z } } : null
}

/**
 * A new Sankey for a diagram: null where a value breaks its bound, where the diagram holds something under its
 * id and where the diagram is full. It always says its style, its colours and how far its columns step down:
 * the usual ones where it is told none (`SANKEY_USUAL`). The diagram is not changed: `withSankey` lays it.
 */
export function createSankey(content: Held, sankey: Sankey): Sankey | null {
  if (Object.hasOwn(content.sankeys ?? {}, sankey.id) || sankeysOf(content).length >= SANKEY_LIMITS.sankeys) return null
  return formed({ ...sankey, style: sankey.style ?? SANKEY_USUAL.style, theme: sankey.theme ?? SANKEY_USUAL.theme, fall: sankey.fall ?? SANKEY_USUAL.fall })
}

const sameColumns = (one: Record<ID, number> = {}, other: Record<ID, number> = {}): boolean => {
  const shapes = Object.keys(one)
  return shapes.length === Object.keys(other).length && shapes.every((shape) => Object.hasOwn(other, shape) && one[shape] === other[shape])
}

/**
 * A Sankey of the diagram as a patch leaves it: null where the diagram has no such Sankey and where the patched
 * record breaks a bound, so that a patch is taken whole or not at all; the record itself where the patch
 * changes nothing.
 */
export function patchedSankey(content: Held, id: ID, patch: SankeyPatch): Sankey | null {
  const was = sankeysOf(content).find((sankey) => sankey.id === id)
  if (!was) return null
  const unit = patch.unit === undefined ? was.unit : (patch.unit ?? undefined)
  const columns = patch.columns === undefined ? was.columns : (patch.columns ?? undefined)
  const next = formed({ ...was, at: patch.at ?? was.at, along: patch.along ?? was.along, across: patch.across ?? was.across, style: patch.style ?? was.style, theme: patch.theme ?? was.theme, fall: patch.fall ?? was.fall, unit, columns })
  if (!next) return null
  const same = next.at.x === was.at.x && next.at.z === was.at.z && next.along === was.along && next.across === was.across && next.unit === was.unit && next.style === was.style && next.theme === was.theme && next.fall === was.fall && sameColumns(next.columns, was.columns)
  return same ? was : next
}

/** The diagram with this Sankey: after the Sankeys that are there, or in the place of the one of its id. A diagram of its own: the one handed in is not changed. */
export function withSankey<T extends Pick<DiagramContent, 'sankeys'>>(content: T, sankey: Sankey): T {
  return { ...content, sankeys: { ...content.sankeys, [sankey.id]: sankey } }
}

/** A connector that is no band: without the Sankey that it named and without the mark that it goes back. Its amount stays, read by nothing. */
export function asPlainConnector(edge: EdgeItem): EdgeItem {
  const { sankey: _sankey, back: _back, ...plain } = edge
  return plain
}

/**
 * The diagram without the Sankeys of these ids: their records are gone, the key with the last of them (a
 * diagram has Sankeys or no key, never an empty record), and every connector that named one of them is a plain
 * connector. The shapes stay. A diagram of its own; the very diagram where it holds none of them.
 */
export function withoutSankeys<T extends Pick<DiagramContent, 'edges' | 'sankeys'>>(content: T, ids: readonly ID[]): T {
  const gone = new Set(ids)
  const all = Object.entries(content.sankeys ?? {})
  const kept = all.filter(([id]) => !gone.has(id))
  if (kept.length === all.length) return content
  const { sankeys: _gone, ...rest } = content
  const edges = Object.fromEntries(Object.entries(content.edges).map(([id, edge]) => [id, typeof edge?.sankey === 'string' && gone.has(edge.sankey) ? asPlainConnector(edge) : edge]))
  return { ...rest, edges, ...(kept.length > 0 ? { sankeys: Object.fromEntries(kept) } : {}) } as T
}

/**
 * What each bar of a Sankey takes in and gives out, by the id of its shape, in the order of the bars. A band
 * that goes back counts as every band does: out of the bar it leaves and into the bar it reaches.
 */
export function barAmounts(content: Held, sankey: ID): Map<ID, BarAmount> {
  const read = readSankeys(content)
  const amounts = new Map<ID, BarAmount>()
  const of = (bar: ID): BarAmount => {
    let amount = amounts.get(bar)
    if (!amount) amounts.set(bar, (amount = { in: 0, out: 0, amount: 0 }))
    return amount
  }
  for (const bar of read.barsOf(sankey)) of(bar.id)
  for (const band of read.bandsOf(sankey)) {
    of(band.source.nodeId).out += band.value
    of(band.target.nodeId).in += band.value
  }
  for (const amount of amounts.values()) amount.amount = Math.max(amount.in, amount.out)
  return amounts
}

/** The letters of the large numbers, each with a tenth of its size. */
const LARGE = [
  ['k', 1e2],
  ['M', 1e5],
  ['B', 1e8],
] as const

/** From here on a number is said with a letter. */
const SAID_SHORT_FROM = 10_000

const MONEY_SIGN = /^\p{Sc}$/u

/**
 * An amount as a person reads it: up to two decimals; from 10,000 on with one decimal and a letter (12.3k,
 * 4.5M, 2.1B); a money sign before the number, any other unit after it with a space. What is no amount reads 0.
 */
export function amountSaid(amount: number, unit?: string): string {
  const plain = isAmount(amount) ? Math.round(amount * 100) / 100 : 0
  let said = String(plain)
  if (plain >= SAID_SHORT_FROM) {
    for (const [letter, tenth] of LARGE) {
      const tenths = Math.round(plain / tenth)
      said = `${tenths / 10}${letter}`
      if (tenths < 10_000) break
    }
  }
  if (unit === undefined) return said
  return MONEY_SIGN.test(unit) ? `${unit}${said}` : `${said} ${unit}`
}
