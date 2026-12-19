/**
 * From rows to a Sankey: rows of from, to and amount come in, and the bars, the bands and the record of a
 * Sankey come out, for a new Sankey (`sankeyMade`) and for rows laid onto one that is there (`sankeyMerged`).
 *
 * One walk serves both: a row whose pair is there gives the pair its amount, a new pair adds a band, and a new
 * name adds a bar. A new Sankey is that walk over no bars. Nothing is ever removed.
 *
 * A row is a stranger's text. A name is cleaned and cut as a label is and is only ever a key of a `Map`; what
 * is answered of rows that are refused holds a word of this file and the number of a row, never a word of a
 * row. Rows are taken whole or not at all, and a refusal asks for no id.
 *
 * Of a bar only its place is written here: the order of a column is where its bars stand. Its size and the
 * sides of its bands are written by the step that keeps a Sankey true after every edit.
 */
import { sankeyColumns, sankeyLayout } from '../geometry/sankeyLayout'
import type { SankeyBandIn, SankeyBarIn } from '../geometry/sankeyLayout'
import { sankeyOrder } from '../geometry/sankeyOrder'
import { createEdge, createNode } from './defaults'
import type { NewNodeInput } from './defaults'
import { cleanText, cutTo, withSingleSpaces } from './line'
import { SANKEY_LIMITS, SANKEY_USUAL, createSankey, freeSankeyId, isAmount, isSankey, readSankeys, sankeysOf, withSankey } from './sankey'
import type { Band } from './sankey'
import { SANKEY_HUES, SANKEY_NEW, nextHue, sankeyStyleOf } from './sankeyStyle'
import type { RowFault, SankeyTableRow } from './sankeyTable'
import type { Color, DiagramContent, EdgeItem, ID, NodeItem, Sankey, Vec2 } from './types'
import { LIMITS } from './validate'

type Held = Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>

/** What rows are laid with, onto a new Sankey or onto one that is there. */
export interface SankeyRowsAsk {
  /** The rows of a table that was read, or the links of an operation. */
  rows: readonly SankeyTableRow[]
  /** The layer that a new bar stands on. */
  layer: ID
  /** Deals the id of each new bar (`n`) and of each new band (`e`). */
  newId: (prefix: 'n' | 'e') => ID
  /** The settings of the drawing: a new bar then has the text size of a new shape of that drawing. */
  drawing?: NewNodeInput['drawing']
  /** The rows were typed by a person who sees names alone: an end of a row is never taken for the bar with that id. */
  byName?: true
}

/** What a new Sankey is made with: the rows, the corner of its frame, and what it counts. */
export interface SankeyNewAsk extends SankeyRowsAsk {
  at: Vec2
  unit?: string
  /** Ids that the new Sankey does not get, beside those that a Sankey or a shape of the diagram bears: those of the shapes of the other diagrams of the document. */
  taken?: (id: ID) => boolean
}

/** What rows give: the record, the new bars and the new bands in the order made, and the bands that were there with their new amounts. */
export interface SankeyParts {
  sankey: Sankey
  bars: NodeItem[]
  bands: EdgeItem[]
  changed: EdgeItem[]
}

/** Why a row is no row: a name left empty, an amount that is no number, below nought or past the largest, or a row from a bar to itself. */
export type SankeyRowFault = Exclude<RowFault, 'cells'>

/**
 * The parts, or why there are none: more `rows` than a Sankey holds bands, too `few` (none), a diagram that is
 * `full` of Sankeys, a `record` whose corner or unit breaks its bound, `none` such Sankey, or a `row` that
 * fails, by its number (the first is 1).
 */
export type SankeyMadeRead = ({ ok: true } & SankeyParts) | { ok: false; why: 'rows' | 'few' | 'full' | 'record' | 'none' } | { ok: false; why: 'row'; row: number; fault: SankeyRowFault }

type Refusal = Exclude<SankeyMadeRead, { ok: true }>

/** A bar that a row names and that is not there yet. */
interface NewBar {
  name: string
}

type End = NodeItem | NewBar

const isThere = (end: End): end is NodeItem => 'id' in end

/** What flows from one bar to another, each bar by its number among `Walk.ends`: the amount that the rows leave, and the band that carries it where one is there. */
interface Pair {
  from: number
  to: number
  value: number
  band?: Band
}

/** A Sankey as rows leave it, before anything is made: its bars and its pairs in the order made, those that are there first. */
interface Walk {
  ends: End[]
  pairs: Pair[]
}

/** The bars and the bands as the layout reads them, each under its number in the order made. */
interface Lines {
  bars: SankeyBarIn[]
  bands: SankeyBandIn[]
}

/** The most Sankeys that one diagram holds. */
const { sankeys: MOST_IN_A_DIAGRAM } = SANKEY_LIMITS

/** Two names are one bar where they differ only in capitals or blanks. */
export const barKey = (name: string): string => withSingleSpaces(name).trim().toLowerCase()

/** A name as a bar wears it: cleaned and cut as a label is. */
const nameOf = (said: string): string => cutTo(cleanText(said, 'label').trim(), LIMITS.label)

function amountFault(value: number): SankeyRowFault | undefined {
  if (isAmount(value)) return undefined
  if (typeof value !== 'number' || Number.isNaN(value)) return 'number'
  return value < 0 ? 'below' : 'large'
}

/**
 * The rows walked over the bars and the bands of a Sankey. An end of a row is the bar of this Sankey with that
 * id (not where the rows go `byName`), else a bar of this Sankey of that name (the one made first of two), else
 * a new bar: a bar of another Sankey and a shape that is no bar are never taken.
 */
function walked(nodes: Held['nodes'], bars: readonly NodeItem[], bands: readonly Band[], { rows, byName }: Pick<SankeyRowsAsk, 'rows' | 'byName'>): Walk | Refusal {
  if (rows.length === 0) return { ok: false, why: 'few' }
  if (rows.length > SANKEY_LIMITS.bands) return { ok: false, why: 'rows' }
  const ends: End[] = []
  const numbers = new Map<End, number>()
  const numberOf = (end: End): number => {
    let number = numbers.get(end)
    if (number === undefined) {
      number = ends.push(end) - 1
      numbers.set(end, number)
    }
    return number
  }
  const named = new Map<string, End>()
  const byId = new Map<ID, End>()
  for (const bar of bars) {
    numberOf(bar)
    if (!byName) byId.set(bar.id, bar)
    if (!named.has(barKey(bar.label))) named.set(barKey(bar.label), bar)
  }
  const endOf = (name: string): number => {
    let end = byId.get(name) ?? named.get(barKey(name))
    if (!end) named.set(barKey(name), (end = { name }))
    return numberOf(end)
  }

  const pairs: Pair[] = []
  const ofPair = new Map<number, Map<number, Pair>>()
  const pairOf = (from: number, to: number): Pair | undefined => ofPair.get(from)?.get(to)
  const add = (pair: Pair): void => {
    pairs.push(pair)
    // Of two bands of one pair that are there, the one made first takes the amount of a row.
    if (!pairOf(pair.from, pair.to)) ofPair.set(pair.from, (ofPair.get(pair.from) ?? new Map<number, Pair>()).set(pair.to, pair))
  }
  for (const band of bands) add({ from: numberOf(nodes[band.source.nodeId]), to: numberOf(nodes[band.target.nodeId]), value: band.value, band })

  for (const [at, row] of rows.entries()) {
    const refused = (fault: SankeyRowFault): Refusal => ({ ok: false, why: 'row', row: at + 1, fault })
    const amount = amountFault(row.value)
    if (amount) return refused(amount)
    const names = [nameOf(row.from), nameOf(row.to)]
    if (names.includes('')) return refused('name')
    const [from, to] = names.map(endOf)
    if (from === to) return refused('itself')
    const pair = pairOf(from, to)
    if (pair) pair.value = row.value
    else add({ from, to, value: row.value })
  }
  return pairs.length > SANKEY_LIMITS.bands ? { ok: false, why: 'rows' } : { ends, pairs }
}

function linesOf(walk: Walk, thickness: number): Lines {
  return {
    bars: walk.ends.map((_, at) => ({ id: String(at), thickness })),
    bands: walk.pairs.map((pair, at) => ({ id: String(at), from: String(pair.from), to: String(pair.to), amount: pair.value, ...(pair.band?.back && { back: true }) })),
  }
}

/**
 * The fills of so many new bars of a Sankey whose bars wear `worn`: each the dealer's next hue over what the
 * bars before it wear. The dealer counts all that it is shown at every call, so of the hues dealt here it is
 * shown only those that still count: once every hue has been dealt again, one of each is taken out, since one
 * bar less of every hue leaves the hue that the fewest wear where it was.
 */
function huesDealt(worn: readonly string[], count: number): Color[] {
  const dealt: Color[] = []
  const counted: Color[] = []
  while (dealt.length < count) {
    const hue = nextHue([...worn, ...counted])
    dealt.push(hue)
    counted.push(hue)
    if (SANKEY_HUES.every((one) => counted.includes(one))) for (const one of SANKEY_HUES) counted.splice(counted.indexOf(one), 1)
  }
  return dealt
}

/**
 * The parts of a walk: each new bar where the layout places it, in the hue dealt to it, and a band for each new
 * pair. The layout is asked only where a bar is new: rows between bars that stand need no place.
 */
function partsOf(sankey: Sankey, walk: Walk, lines: Lines, ask: SankeyRowsAsk): SankeyParts {
  let places: Vec2[] | undefined
  const placeOf = (at: number): Vec2 => {
    if (!places) {
      places = []
      for (const [bar, place] of sankeyLayout({ ...lines, along: sankey.along, across: sankey.across }).bars) places[Number(bar)] = place
    }
    return places[at]
  }
  const there = walk.ends.filter(isThere)
  const fills = huesDealt(
    there.map((bar) => bar.style.fill),
    walk.ends.length - there.length,
  )
  const bars: NodeItem[] = []
  const ids = walk.ends.map((end, at) => {
    if (isThere(end)) return end.id
    const bar = createNode({ id: ask.newId('n'), kind: 'box', layerId: ask.layer, label: end.name, x: sankey.at.x + placeOf(at).x, z: sankey.at.z + placeOf(at).z, style: { fill: fills[bars.length] }, drawing: ask.drawing })
    bars.push(bar)
    return bar.id
  })
  const bands: EdgeItem[] = []
  const changed: EdgeItem[] = []
  for (const pair of walk.pairs) {
    if (!pair.band) bands.push({ ...createEdge({ id: ask.newId('e'), source: ids[pair.from], target: ids[pair.to] }), value: pair.value, sankey: sankey.id })
    else if (pair.band.value !== pair.value) changed.push({ ...pair.band, value: pair.value })
  }
  return { sankey, bars, bands, changed }
}

/** The room of a new frame for so many columns, or for so many bars of the fullest column. */
const roomFor = (room: { each: number; least: number; most: number }, count: number): number => Math.min(room.most, Math.max(room.least, room.each * count))

/**
 * A new Sankey from rows: a bar for each name, in the order in which the rows name them, and a band for each
 * pair. Its id is the first of sk1, sk2 … that the diagram holds nothing under, its frame has the room of its
 * columns and of its fullest column, its look is the usual one, and its bars stand in an order with few
 * crossings, searched once. The diagram is not changed: `withSankeyParts` lays
 * the parts.
 */
export function sankeyMade(content: Held, ask: SankeyNewAsk): SankeyMadeRead {
  if (sankeysOf(content).length >= MOST_IN_A_DIAGRAM) return { ok: false, why: 'full' }
  const walk = walked(content.nodes, [], [], ask)
  if ('ok' in walk) return walk
  const style = SANKEY_USUAL.style
  const lines = linesOf(walk, sankeyStyleOf(style).barThickness)
  const { column, back } = sankeyColumns(lines.bars, lines.bands)
  const stacks = Array.from({ length: Math.max(...column.values()) + 1 }, (): string[] => [])
  column.forEach((at, bar) => stacks[at].push(bar))
  const along = roomFor(SANKEY_NEW.along, stacks.length)
  const across = roomFor(SANKEY_NEW.across, Math.max(...stacks.map((stack) => stack.length)))
  const said = { at: ask.at, along, across, style, ...(ask.unit !== undefined && { unit: ask.unit }) }
  if (!isSankey({ ...said, id: 'sk1' })) return { ok: false, why: 'record' }
  // The diagram is not full, every value is within its bound and the id is free: nothing else makes no record.
  const sankey = createSankey(content, { ...said, id: freeSankeyId(content, (id) => Object.hasOwn(content.nodes ?? {}, id) || ask.taken?.(id) === true) })
  if (!sankey) return { ok: false, why: 'record' }
  const order = sankeyOrder(
    stacks,
    lines.bands.map((band) => ({ from: band.from, to: band.to, value: band.amount, ...(back.has(band.id) && { back: true as const }) })),
  )
  for (const stack of order) {
    stack.forEach((bar, place) => {
      lines.bars[Number(bar)].stands = place
    })
  }
  return { ok: true, ...partsOf(sankey, walk, lines, ask) }
}

/**
 * Rows laid onto a Sankey of the diagram, named by its id, by one of its bars or by one of its bands: a pair
 * that is there gets the amount, a new pair adds a band, and a new name adds a bar, which stands after the
 * bars of its column. The frame, the record and the order of the bars that stand are as they were.
 */
export function sankeyMerged(content: Held, id: ID, ask: SankeyRowsAsk): SankeyMadeRead {
  const read = readSankeys(content)
  const sankey = read.sankeyOf(id)
  if (!sankey) return { ok: false, why: 'none' }
  const walk = walked(content.nodes, read.barsOf(sankey.id), read.bandsOf(sankey.id), ask)
  if ('ok' in walk) return walk
  const lines = linesOf(walk, sankeyStyleOf(sankey.style).barThickness)
  const columns = sankey.columns ?? {}
  walk.ends.forEach((end, at) => {
    if (!isThere(end)) return
    lines.bars[at].stands = end.position.z
    if (Object.hasOwn(columns, end.id)) lines.bars[at].column = columns[end.id]
  })
  return { ok: true, ...partsOf(sankey, walk, lines, ask) }
}

const byId = <Item extends { id: ID }>(items: readonly Item[]): Record<ID, Item> => Object.fromEntries(items.map((item) => [item.id, item]))

/** The diagram with the parts laid: the bars after its shapes, the bands after its connectors, each changed band in its place, and the record. A diagram of its own: the one handed in is not changed. */
export function withSankeyParts<T extends Held>(content: T, parts: SankeyParts): T {
  const nodes = { ...content.nodes, ...byId(parts.bars) }
  const edges = { ...content.edges, ...byId(parts.changed), ...byId(parts.bands) }
  return withSankey({ ...content, nodes, edges }, parts.sankey)
}
