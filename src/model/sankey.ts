import { cleanText, oneLine } from './line'
import type { DiagramContent, EdgeItem, ID, NodeItem, Sankey, SankeyHand } from './types'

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
  /** The least bend of a band, each way: a smaller one is none. */
  bowLeast: 0.01,
  /** The characters of a unit. */
  unit: 12,
  /** The letters of the word of a style or of colours. */
  word: 40,
  /** The most that each column stands lower than the one before it. */
  fall: 200,
  /** How far from its laid place a bar stands by hand at the most, along the flow and across it, each way. */
  hand: 40_000,
  /** The least and the most of a bar's height by hand: the bounds of any shape's height. */
  handHeightLeast: 2,
  handHeightMost: 100_000,
} as const

/** What a new Sankey says where it is told nothing. A record always says the three, so that another usual choice changes no drawing that is there. */
export const SANKEY_USUAL = { style: 'ribbons', theme: 'drawing', fall: 70 } as const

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
export const isSankeyWord = (value: unknown): value is string => typeof value === 'string' && WORD.test(value)

/**
 * What a Sankey counts: one line that is not empty, as a file gives it back, of no more characters than a unit
 * has and without a mark that turns the line: it stands beside a number.
 */
export const isSankeyUnit = (value: unknown): value is string => isLine(value) && oneLine(value) === value && value.length <= SANKEY_LIMITS.unit

/** A column that somebody set for each of some shapes: a whole number from 0 for each, and never an empty record. */
function isColumns(value: unknown): value is Record<ID, number> {
  if (!isObject(value)) return false
  const columns = Object.values(value)
  return columns.length > 0 && columns.every((column) => Number.isInteger(column) && isWithin(column, 0, SANKEY_LIMITS.columns - 1))
}

/** The keys of a bar by hand. */
const HAND_KEYS: ReadonlySet<string> = new Set<keyof SankeyHand>(['x', 'z', 'height', 'followed'])

/** How far a bar stands by hand along the flow or across it: a number within the bound and not nought, which says nothing. */
const isHandStep = (value: unknown): value is number => value !== 0 && isWithin(value, -SANKEY_LIMITS.hand, SANKEY_LIMITS.hand)

/**
 * A bar by hand as it is kept: an object of its own keys alone that says at least one of them, each within its
 * bound. Whether its place is followed is a true or a false, and only beside a place.
 */
function isSankeyHand(value: unknown): value is SankeyHand {
  if (!isObject(value)) return false
  const keys = Object.keys(value)
  const { x, z, height, followed } = value
  return (
    keys.length > 0 &&
    keys.every((key) => HAND_KEYS.has(key)) &&
    (x === undefined || isHandStep(x)) &&
    (z === undefined || isHandStep(z)) &&
    (height === undefined || isWithin(height, SANKEY_LIMITS.handHeightLeast, SANKEY_LIMITS.handHeightMost)) &&
    (followed === undefined || (typeof followed === 'boolean' && (x !== undefined || z !== undefined)))
  )
}

/**
 * A bar by hand as it is kept, from what is said of it: its own keys in one order, no key for nought along or
 * across, and whether its place is followed only where it then says a place. Undefined where it then says
 * nothing; null where a value breaks its bound.
 */
export function sankeyHandOf({ x, z, height, followed }: { [key in keyof SankeyHand]?: unknown }): SankeyHand | null | undefined {
  const place = { ...(x !== undefined && x !== 0 && { x }), ...(z !== undefined && z !== 0 && { z }) }
  const hasPlace = Object.keys(place).length > 0
  const hand = { ...place, ...(height !== undefined && { height }), ...(hasPlace && followed !== undefined && { followed }) }
  if (Object.keys(hand).length === 0) return undefined
  return isSankeyHand(hand) ? hand : null
}

/** The bars by hand of a Sankey: one that is kept for each of some shapes, and never an empty record. */
function isHand(value: unknown): value is Record<ID, SankeyHand> {
  if (!isObject(value)) return false
  const bars = Object.values(value)
  return bars.length > 0 && bars.every(isSankeyHand)
}

/**
 * The bend of a band: how far its middle is pulled across the flow, each way from the least bend to as far as
 * the longest frame reaches. Nought, and a number nearer nought than the least bend, says nothing and is no bend.
 */
export function isBandBow(value: unknown): value is number {
  return isWithin(value, -SANKEY_LIMITS.frameMost, SANKEY_LIMITS.frameMost) && Math.abs(value) >= SANKEY_LIMITS.bowLeast
}

/** The amount of a band: a number from 0 to the bound. A number below nought is none, never its size without the sign. */
export function isAmount(value: unknown): value is number {
  return isWithin(value, 0, SANKEY_LIMITS.amount)
}

/** Whether what memory holds is the record of a Sankey, every value within its bound. */
export function isSankey(value: unknown): value is Sankey {
  if (!isObject(value) || !isLine(value.id) || !isObject(value.at)) return false
  const { at, along, across, unit, style, theme, fall, columns, hand } = value
  return (
    isWithin(at.x, -SANKEY_LIMITS.at, SANKEY_LIMITS.at) &&
    isWithin(at.z, -SANKEY_LIMITS.at, SANKEY_LIMITS.at) &&
    isWithin(along, SANKEY_LIMITS.frameLeast, SANKEY_LIMITS.frameMost) &&
    isWithin(across, SANKEY_LIMITS.frameLeast, SANKEY_LIMITS.frameMost) &&
    (unit === undefined || isSankeyUnit(unit)) &&
    (style === undefined || isSankeyWord(style)) &&
    (theme === undefined || isSankeyWord(theme)) &&
    (fall === undefined || isWithin(fall, 0, SANKEY_LIMITS.fall)) &&
    (columns === undefined || isColumns(columns)) &&
    (hand === undefined || isHand(hand))
  )
}

/** The records of a diagram that are Sankeys, each under its own id and every value within its bound, in the order made: of too many, the first. */
function recordsOf(content: Pick<Held, 'sankeys'>): Sankey[] {
  const sankeys: Sankey[] = []
  for (const [id, held] of Object.entries(content.sankeys ?? {})) {
    if (sankeys.length === SANKEY_LIMITS.sankeys) break
    if (isSankey(held) && held.id === id) sankeys.push(held)
  }
  return sankeys
}

/** One reading of a diagram: its Sankeys, and which of its connectors and shapes belong to which. */
export interface SankeysRead {
  /** The Sankeys of the diagram in the order made. */
  readonly sankeys: readonly Sankey[]
  /** The Sankey with this id, or the one that this shape is a bar of or this connector a band of. */
  sankeyOf(id: ID): Sankey | undefined
  /** The Sankey that this shape is a bar of. */
  sankeyOfBar(shape: ID): Sankey | undefined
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
  const sankeys = recordsOf(content)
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
  // The bars of every Sankey, from one walk of the shapes: asked for one Sankey after another, they are not walked again.
  let bars: Map<ID, ID[]> | undefined
  const barIdsOf = (sankey: ID): readonly ID[] => {
    if (!bars) {
      bars = new Map(sankeys.map(({ id }) => [id, []]))
      for (const id of Object.keys(nodes)) {
        const holder = ofBar.get(id)
        if (holder) bars.get(holder.id)?.push(id)
      }
    }
    return bars.get(sankey) ?? []
  }
  return {
    sankeys,
    sankeyOf: (id) => byId.get(id) ?? ofBar.get(id) ?? (Object.hasOwn(edges, id) ? ofBand.get(edges[id]) : undefined),
    sankeyOfBar: (shape) => ofBar.get(shape),
    bandsOf: (sankey) => bands.get(sankey) ?? [],
    barsOf: (sankey) => barIdsOf(sankey).flatMap((id) => (Object.hasOwn(nodes, id) ? [nodes[id]] : [])),
    isBand: (edge): edge is Band => ofBand.has(edge),
  }
}

/** The Sankeys of a diagram in the order made (`readSankeys`). */
export function sankeysOf(content: Held): readonly Sankey[] {
  return recordsOf(content)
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

/** The bars of a Sankey of a diagram that are locked. A Sankey that has one takes no table: not a pasted one, not a typed one, not the links that an agent sends. */
export function lockedBarsOf(content: Held, sankey: ID): readonly NodeItem[] {
  return barsOf(content, sankey).filter((bar) => bar.locked)
}

/** Whether a connector of a diagram is a band of one of its Sankeys. */
export function isBand(content: Held, edge: EdgeItem): edge is Band {
  return readSankeys(content).isBand(edge)
}

/** The bars by hand of a record, each as it is kept (`sankeyHandOf`): undefined where none is left, null where one breaks a bound. */
function handsFormed(said: unknown): Record<ID, SankeyHand> | null | undefined {
  if (said === undefined) return undefined
  if (!isObject(said)) return null
  const hands: Array<[ID, SankeyHand]> = []
  for (const [bar, entry] of Object.entries(said)) {
    const hand = isObject(entry) ? sankeyHandOf(entry) : null
    if (hand === null) return null
    if (hand) hands.push([bar, hand])
  }
  return hands.length > 0 ? Object.fromEntries(hands) : undefined
}

/** The record with its keys in one order, no key for what it leaves out, no columns where none is set and no bar by hand where none stands so; null where a value breaks its bound. */
function formed(said: Sankey): Sankey | null {
  const { unit, style, theme, fall } = said
  const columns = isObject(said.columns) && Object.keys(said.columns).length === 0 ? undefined : said.columns
  const hand = handsFormed(said.hand)
  if (hand === null) return null
  const sankey: Sankey = { id: said.id, at: said.at, along: said.along, across: said.across }
  if (unit !== undefined) sankey.unit = unit
  if (style !== undefined) sankey.style = style
  if (theme !== undefined) sankey.theme = theme
  if (fall !== undefined) sankey.fall = fall
  if (columns !== undefined) sankey.columns = columns
  if (hand !== undefined) sankey.hand = hand
  return isSankey(sankey) ? { ...sankey, at: { x: sankey.at.x, z: sankey.at.z } } : null
}

/** The id for a new Sankey of a diagram: the first of sk1, sk2 and so on under which the diagram holds no Sankey and that is not `taken`, as an id that a shape bears is. */
export function freeSankeyId(content: Held, taken: (id: ID) => boolean = () => false): ID {
  for (let number = 1; ; number++) {
    const id = `sk${number}`
    if (!Object.hasOwn(content.sankeys ?? {}, id) && !taken(id)) return id
  }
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

/** A connector that is no band: without the Sankey that it named, the mark that it goes back and its bend. Its amount stays, read by nothing. */
export function asPlainConnector(edge: EdgeItem): EdgeItem {
  const { sankey: _sankey, back: _back, bow: _bow, ...plain } = edge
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

/** The Sankeys of a diagram to lay over another diagram: the key is there also where it has none, so that it takes the other's away. */
export function sankeysCarried(content: Pick<DiagramContent, 'sankeys'>): Pick<DiagramContent, 'sankeys'> {
  return { sankeys: content.sankeys }
}

/** Lays these records in a diagram in place of its own, in place: where there are none, the key goes too. */
export function laySankeys(content: Pick<DiagramContent, 'sankeys'>, sankeys: DiagramContent['sankeys']): void {
  if (sankeys) content.sankeys = sankeys
  else delete content.sankeys
}

/** How many records of Sankeys a diagram holds, as its file counts them: no connector is walked. */
export function sankeysHeld(content: Pick<DiagramContent, 'sankeys'>): number {
  return Object.keys(content.sankeys ?? {}).length
}

/** Where a Sankey stands and how much room it has: its corner, its length along the flow and its room across it. */
export type SankeyFrame = Pick<Sankey, 'at' | 'along' | 'across'>

const within = (value: number, least: number, most: number): number => Math.min(most, Math.max(least, Math.round(value * 100) / 100))

/** The frame that is the box round these shapes, held to the bounds of a frame; round no shape, the least frame at the middle of the page. */
function frameAround(shapes: Iterable<NodeItem>): SankeyFrame {
  let [west, north, east, south] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { position, size } of shapes) {
    west = Math.min(west, position.x - size.width / 2)
    east = Math.max(east, position.x + size.width / 2)
    north = Math.min(north, position.z - size.depth / 2)
    south = Math.max(south, position.z + size.depth / 2)
  }
  if (west > east) [west, north, east, south] = [0, 0, 0, 0]
  const { at, frameLeast, frameMost } = SANKEY_LIMITS
  return { at: { x: within(west, -at, at), z: within(north, -at, at) }, along: within(east - west, frameLeast, frameMost), across: within(south - north, frameLeast, frameMost) }
}

const NO_SHAPES: ReadonlyMap<ID, NodeItem> = new Map()

/**
 * The shapes that the connectors naming a Sankey join, by their ids: its bars are among them, and a Sankey that
 * has none has no band. The connectors are walked once, at the first question.
 */
export function shapesNamed(content: Held): (sankey: ID) => ReadonlyMap<ID, NodeItem> {
  let joined: Map<ID, Map<ID, NodeItem>> | undefined
  const walked = (): Map<ID, Map<ID, NodeItem>> => {
    const found = new Map<ID, Map<ID, NodeItem>>()
    const nodes = content.nodes ?? {}
    for (const edge of Object.values(content.edges ?? {})) {
      if (!isObject(edge) || typeof edge.sankey !== 'string') continue
      let shapes = found.get(edge.sankey)
      if (!shapes) found.set(edge.sankey, (shapes = new Map()))
      for (const end of [edge.source?.nodeId, edge.target?.nodeId]) if (Object.hasOwn(nodes, end)) shapes.set(end, nodes[end])
    }
    return found
  }
  return (sankey) => (joined ??= walked()).get(sankey) ?? NO_SHAPES
}

/**
 * The frame of a Sankey that says none of its own: the box round the shapes that the connectors naming it join
 * (`joined`, for whoever asked `shapesNamed` already).
 */
export function framesNamed(content: Held, joined = shapesNamed(content)): (sankey: ID) => SankeyFrame {
  return (sankey) => frameAround(joined(sankey).values())
}

/**
 * For each bar of a Sankey the number of its ring: two bars have one number where each reaches the other along
 * the bands. One pass over the bands, however long a chain of them is.
 */
function ringsOf(bands: readonly Band[]): Map<ID, number> {
  const next = new Map<ID, ID[]>()
  const reached = (bar: ID): ID[] => {
    let bars = next.get(bar)
    if (!bars) next.set(bar, (bars = []))
    return bars
  }
  for (const { source, target } of bands) {
    reached(source.nodeId).push(target.nodeId)
    reached(target.nodeId)
  }
  const met = new Map<ID, number>()
  const least = new Map<ID, number>()
  const ring = new Map<ID, number>()
  const open: ID[] = []
  const meet = (bar: ID): [bar: ID, tried: number] => {
    met.set(bar, met.size)
    least.set(bar, met.size - 1)
    open.push(bar)
    return [bar, 0]
  }
  for (const start of next.keys()) {
    if (met.has(start)) continue
    const walk = [meet(start)]
    while (walk.length > 0) {
      const at = walk[walk.length - 1]
      const [bar] = at
      const to = reached(bar)[at[1]++]
      if (to !== undefined) {
        if (!met.has(to)) walk.push(meet(to))
        else if (!ring.has(to)) least.set(bar, Math.min(least.get(bar)!, met.get(to)!))
        continue
      }
      walk.pop()
      if (least.get(bar) === met.get(bar)) {
        let member: ID
        do ring.set((member = open.pop()!), met.get(bar)!)
        while (member !== bar)
      }
      const under = walk[walk.length - 1]
      if (under) least.set(under[0], Math.min(least.get(under[0])!, least.get(bar)!))
    }
  }
  return ring
}

/** One thing that `sankeysMadeTrue` put right, by the ids of what it touched: the words for a person are the reader's. */
export type SankeyRepair =
  /** A connector that named a Sankey and did not join two different shapes of the diagram: a plain connector. */
  | { repair: 'no two shapes'; connector: ID }
  /** A connector that named a Sankey and said no amount: a band of amount 0. */
  | { repair: 'no amount'; connector: ID }
  /** A Sankey that connectors named and no record said: its record, made anew round its bars with the usual choices. */
  | { repair: 'made anew'; sankey: ID }
  /** Connectors that named a Sankey for whose record there is no room: plain connectors. */
  | { repair: 'no Sankey'; connectors: number }
  /** Connectors of a Sankey at a bar of a Sankey made before it: plain connectors. */
  | { repair: 'bar of another'; sankey: ID; connectors: number }
  /** Connectors of a Sankey past the bands that one Sankey keeps: plain connectors. */
  | { repair: 'too many bands'; sankey: ID; connectors: number }
  /** Columns that a Sankey said for shapes that are no bars of it: left out. */
  | { repair: 'no bar'; sankey: ID; columns: number }
  /** Places by hand that a Sankey said for shapes that are no bars of it: left out. */
  | { repair: 'no bar by hand'; sankey: ID; entries: number }
  /** A band that said it goes back and closes no ring: it says so no more. */
  | { repair: 'no ring'; connector: ID }
  /** A Sankey without a band: removed. */
  | { repair: 'no band'; sankey: ID }

/** A diagram's connectors and Sankeys as the rules leave them, and what was put right on the way. */
export interface SankeysMadeTrue {
  /** The very table where no connector changed. */
  edges: Record<ID, EdgeItem>
  /** No key where no Sankey is left. */
  sankeys?: Record<ID, Sankey>
  repairs: SankeyRepair[]
}

/** Of what a Sankey says by the ids of shapes, the entries of its bars (none: no record) and how many it leaves out. */
function ofBarsAlone<T>(said: Record<ID, T> | undefined, bars: ReadonlySet<ID>): { own?: Record<ID, T>; left: number } {
  const entries = Object.entries(said ?? {})
  const own = entries.filter(([shape]) => bars.has(shape))
  return { ...(own.length > 0 && { own: Object.fromEntries(own) }), left: entries.length - own.length }
}

/**
 * The connectors and the Sankeys of a diagram held to the rules, for a diagram that comes from a file: every
 * connector that names a Sankey is a band of it or a plain connector, every Sankey that is named has a record
 * while the diagram and the document (`room`: how many more it keeps) have room for one, and every record has a
 * band, columns and places by hand for its own bars alone and a band that goes back only where it closes a ring. `readSankeys`
 * stays the one judge of what a band is: this makes the diagram say what it answers. What stands in the place
 * of a record and is none is left out; the diagram is not changed, and a second pass finds nothing to put right.
 */
export function sankeysMadeTrue(content: Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>, room: number): SankeysMadeTrue {
  const repairs: SankeyRepair[] = []
  const turned = new Map<ID, EdgeItem>()
  const records = new Map(recordsOf(content).map((sankey) => [sankey.id, sankey]))
  // Every connector that names a Sankey, with the amount that a band cannot be without.
  const naming: ID[] = []
  const named = new Set<ID>()
  for (const id of Object.keys(content.edges)) {
    const edge = content.edges[id]
    if (typeof edge.sankey !== 'string') continue
    const [from, to] = [edge.source.nodeId, edge.target.nodeId]
    if (from === to || !Object.hasOwn(content.nodes, from) || !Object.hasOwn(content.nodes, to)) {
      turned.set(id, asPlainConnector(edge))
      repairs.push({ repair: 'no two shapes', connector: id })
      continue
    }
    if (!isAmount(edge.value)) {
      turned.set(id, { ...edge, value: 0 })
      repairs.push({ repair: 'no amount', connector: id })
    }
    naming.push(id)
    named.add(edge.sankey)
  }
  const edgeNow = (id: ID): EdgeItem => turned.get(id) ?? content.edges[id]
  const said = (): Record<ID, EdgeItem> => (turned.size === 0 ? content.edges : Object.fromEntries(Object.keys(content.edges).map((id) => [id, edgeNow(id)])))
  // No band and no record: what was turned above is all there is to put right.
  if (naming.length === 0 && records.size === 0) return { edges: said(), repairs }
  // A Sankey that is named and has no record is made anew, while there is room for one more.
  const frameOf = framesNamed({ nodes: content.nodes, edges: said() })
  for (const id of named) {
    if (records.has(id) || records.size >= SANKEY_LIMITS.sankeys || room <= 0) continue
    const anew = formed({ id, ...frameOf(id), ...SANKEY_USUAL })
    if (!anew) continue
    records.set(id, anew)
    repairs.push({ repair: 'made anew', sankey: id })
    room--
  }
  // What the one judge takes for a band is a band; every other connector that names a Sankey is a plain one.
  const read = readSankeys({ nodes: content.nodes, edges: said(), sankeys: Object.fromEntries(records) })
  const order = new Map(read.sankeys.map((sankey, index) => [sankey.id, index]))
  const lost = { 'no Sankey': 0, 'bar of another': new Map<ID, number>(), 'too many bands': new Map<ID, number>() }
  for (const id of naming) {
    const edge = edgeNow(id)
    if (read.isBand(edge)) continue
    turned.set(id, asPlainConnector(edge))
    const mine = order.get(edge.sankey!)
    if (mine === undefined) {
      lost['no Sankey']++
      continue
    }
    const before = [edge.source.nodeId, edge.target.nodeId].some((bar) => {
      const holder = read.sankeyOfBar(bar)
      return holder !== undefined && order.get(holder.id)! < mine
    })
    const why = lost[before ? 'bar of another' : 'too many bands']
    why.set(edge.sankey!, (why.get(edge.sankey!) ?? 0) + 1)
  }
  if (lost['no Sankey'] > 0) repairs.push({ repair: 'no Sankey', connectors: lost['no Sankey'] })
  for (const repair of ['bar of another', 'too many bands'] as const) for (const [sankey, connectors] of lost[repair]) repairs.push({ repair, sankey, connectors })
  for (const sankey of read.sankeys) {
    const bands = read.bandsOf(sankey.id)
    if (bands.length === 0) {
      records.delete(sankey.id)
      repairs.push({ repair: 'no band', sankey: sankey.id })
      continue
    }
    const bars = new Set(bands.flatMap((band) => [band.source.nodeId, band.target.nodeId]))
    const columns = ofBarsAlone(sankey.columns, bars)
    const hand = ofBarsAlone(sankey.hand, bars)
    if (columns.left > 0 || hand.left > 0) {
      const { columns: _columns, hand: _hand, ...rest } = sankey
      records.set(sankey.id, { ...rest, ...(columns.own && { columns: columns.own }), ...(hand.own && { hand: hand.own }) })
      if (columns.left > 0) repairs.push({ repair: 'no bar', sankey: sankey.id, columns: columns.left })
      if (hand.left > 0) repairs.push({ repair: 'no bar by hand', sankey: sankey.id, entries: hand.left })
    }
    if (!bands.some((band) => band.back)) continue
    const rings = ringsOf(bands)
    for (const band of bands) {
      if (!band.back || rings.get(band.source.nodeId) === rings.get(band.target.nodeId)) continue
      const { back: _back, ...forward } = band
      turned.set(band.id, forward)
      repairs.push({ repair: 'no ring', connector: band.id })
    }
  }
  return { edges: said(), ...(records.size > 0 ? { sankeys: Object.fromEntries(records) } : {}), repairs }
}

/**
 * What each bar of a Sankey takes in and gives out, by the id of its shape, in the order of the bars. A band
 * that goes back counts as every band does: out of the bar it leaves and into the bar it reaches. Whoever has a
 * reading of the diagram hands it in.
 */
export function barAmounts(content: Held, sankey: ID, read: SankeysRead = readSankeys(content)): Map<ID, BarAmount> {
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

/** Whether a unit is one sign of money, which stands before its number. */
export const isMoneySign = (unit: string): boolean => MONEY_SIGN.test(unit)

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
  return isMoneySign(unit) ? `${unit}${said}` : `${said} ${unit}`
}
