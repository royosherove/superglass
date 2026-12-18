import { nodeBaseY } from '../model/geometry'
import { readSankeys, type Band, type SankeysRead } from '../model/sankey'
import { SANKEY_PICTURE, sankeyStyleOf } from '../model/sankeyStyle'
import type { ArchDocument, DiagramContent, EdgeEnd, EdgeItem, ID, NodeItem, Sankey, Vec2 } from '../model/types'
import { sankeyLayout, type SankeyLayout } from './sankeyLayout'

/**
 * A Sankey of a diagram as it lies now: the layout (./sankeyLayout.ts) asked with what the diagram holds, and
 * what the diagram holds once that layout is written into it. Whoever draws, picks, routes or settles a Sankey
 * asks here, by the id of the Sankey, of one of its bars or of one of its bands.
 *
 * A bar that the record says by hand (`Sankey.hand`) stands that far from where the layout lays it, and the
 * ends of its bands with it: the layout answered here is the true one. The order of a column stays where its
 * bars are laid. A place by hand is followed as set or not at all (`BY_HAND`).
 *
 * Nothing is worked twice. An answer is remembered for the very tables it was asked with (the shapes, the
 * connectors and the Sankeys of a diagram), so another object that holds the same three tables is answered from
 * memory. A diagram that holds no Sankeys is answered at once: nothing of it is read. A table that is changed
 * in place is still the table that was asked with: whoever changes a diagram makes its tables anew, as the
 * store does, or says that they may have changed (`sankeysForgotten`), as the step after every edit does.
 */

/** The three tables of a diagram that say its Sankeys. */
type Tables = Partial<Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>>

/** The rules of a bar by hand. */
export const BY_HAND = {
  /**
   * A band that goes forward keeps this much room along the flow between its two bars. A place by hand that
   * leaves it less, and less than the layout laid, is not followed.
   */
  clear: 24,
} as const

/** A bar whose place the record says by hand. */
export interface BarByHand {
  /** Where the layout lays the middle of the bar, measured from the corner of the frame. */
  laid: Vec2
  /** Whether the bar stands as its entry says. An entry that is not followed stays in the record. */
  followed: boolean
}

export interface SankeyLaid {
  sankey: Sankey
  /** Its bars and its bands, in the order made. */
  bars: readonly NodeItem[]
  bands: readonly Band[]
  /** How thick each of its bars is along the flow: its style says it. */
  thickness: number
  /** Where its bars and bands lie, measured from the corner of its frame: a bar by hand where it stands, and the ends of its bands with it. */
  layout: SankeyLayout
  /** Where the middle of each column lies along the flow, by the number of the column: a column in which no bar stands has no line. */
  columnLines: ReadonlyMap<number, number>
  /** The bars whose place the record says by hand, by the ids of their shapes. */
  hand: ReadonlyMap<ID, BarByHand>
}

/**
 * How high a band hangs at a bar of a drawing: as far under the top of the bar as a bar of the usual height
 * stands over the place where its bands leave it. So on a staircase a band leaves a tall bar near its top.
 */
export function bandHeightAt(doc: ArchDocument, bar: NodeItem): number {
  return nodeBaseY(doc, bar) + bar.size.height - SANKEY_PICTURE.barHeight + SANKEY_PICTURE.bandAbove
}

/** What a bar holds once it is settled: its place, its size, no turn and no lift. On a staircase it stands on its layer and is as much higher as its column stands over the last. */
export type BarSettled = Pick<NodeItem, 'position' | 'size' | 'rotation' | 'lift'>

/** What a band holds once it is settled: it leaves east and arrives west at the middle of its slot, curved; `back` only where the layout newly took it as the return of a ring. */
export interface BandSettled extends Pick<EdgeItem, 'routing' | 'back'> {
  source: Required<Pick<EdgeEnd, 'side' | 'offset'>>
  target: Required<Pick<EdgeEnd, 'side' | 'offset'>>
}

/** A Sankey as it is settled, by the ids of its bars and bands. Every number is rounded to a hundredth. */
export interface SankeySettled {
  bars: Map<ID, BarSettled>
  bands: Map<ID, BandSettled>
  /** The Sankey has no band left: its record goes. */
  drop: boolean
}

/** What is remembered for one table of Sankeys, while it is asked with the same shapes and connectors. */
interface Remembered {
  nodes: Tables['nodes']
  edges: Tables['edges']
  read: SankeysRead
  laid: Map<ID, SankeyLaid>
}

const remembered = new WeakMap<object, Remembered>()

function memoryOf(content: Tables): Remembered | undefined {
  const { nodes, edges, sankeys } = content
  if (typeof sankeys !== 'object' || sankeys === null) return undefined
  let memory = remembered.get(sankeys)
  if (!memory || memory.nodes !== nodes || memory.edges !== edges) remembered.set(sankeys, (memory = { nodes, edges, read: readSankeys(content), laid: new Map() }))
  return memory
}

const NO_BAR_BY_HAND: ReadonlyMap<ID, BarByHand> = new Map()

/** How far each bar of a Sankey stands from its laid place, as the record says it, for the bars of which it says so. */
function placesByHand(sankey: Sankey, bars: readonly NodeItem[]): Map<ID, Vec2> {
  const places = new Map<ID, Vec2>()
  const said = sankey.hand
  if (!said) return places
  for (const bar of bars) {
    if (!Object.hasOwn(said, bar.id)) continue
    const { x = 0, z = 0 } = said[bar.id]
    if (x !== 0 || z !== 0) places.set(bar.id, { x, z })
  }
  return places
}

/**
 * The places by hand that are followed. Where the two bars of a band that goes forward would stand nearer
 * along the flow than a band keeps clear (`BY_HAND.clear`), and nearer than they are laid, the place of each
 * of the two that was put toward the other is not followed; the other bands of such a bar are then asked
 * again, so that what is left holds for every band. Each band is asked once and once more for each of its bars
 * that lost its place.
 */
function followedOf(layout: SankeyLayout, bands: readonly Band[], said: ReadonlyMap<ID, Vec2>): Map<ID, Vec2> {
  const followed = new Map(said)
  const along = (bar: ID): number => followed.get(bar)?.x ?? 0
  const endsOf = (band: Band): [ID, ID] => [band.source.nodeId, band.target.nodeId]
  const bandsAt = new Map<ID, Band[]>()
  const ask: Band[] = []
  for (const band of bands) {
    const ends = endsOf(band).filter((bar) => said.has(bar))
    if (ends.length > 0) ask.push(band)
    for (const bar of ends) {
      const at = bandsAt.get(bar)
      if (at) at.push(band)
      else bandsAt.set(bar, [band])
    }
  }
  for (let at = 0; at < ask.length; at++) {
    const place = layout.bands.get(ask[at].id)
    if (!place || place.back) continue
    const [from, to] = endsOf(ask[at])
    const toward = [along(from), -along(to)]
    if (toward[0] + toward[1] <= 0 || place.to.x - place.from.x - toward[0] - toward[1] >= BY_HAND.clear) continue
    for (const bar of [from, to].filter((_, end) => toward[end] > 0)) if (followed.delete(bar)) for (const band of bandsAt.get(bar) ?? []) ask.push(band)
  }
  return followed
}

/** The layout with each bar that stands by hand where it stands, and the ends of its bands with it. */
function withPlacesByHand(layout: SankeyLayout, bands: readonly Band[], followed: ReadonlyMap<ID, Vec2>): SankeyLayout {
  const moved = (place: Vec2, bar: ID): Vec2 => {
    const by = followed.get(bar)
    return by ? { x: place.x + by.x, z: place.z + by.z } : place
  }
  const bars = new Map(layout.bars)
  for (const bar of followed.keys()) bars.set(bar, { ...bars.get(bar)!, ...moved(bars.get(bar)!, bar) })
  const places = new Map(layout.bands)
  for (const band of bands) {
    const place = places.get(band.id)
    if (place) places.set(band.id, { ...place, from: moved(place.from, band.source.nodeId), to: moved(place.to, band.target.nodeId) })
  }
  return { ...layout, bars, bands: places }
}

function laidOut(read: SankeysRead, sankey: Sankey): SankeyLaid {
  const bars = read.barsOf(sankey.id)
  const bands = read.bandsOf(sankey.id)
  const thickness = sankeyStyleOf(sankey.style).barThickness
  const columns = new Map(Object.entries(sankey.columns ?? {}))
  /** The layout of the bars as they are laid: a bar that stands by hand is asked where it would stand without it. */
  const lay = (byHand: ReadonlyMap<ID, Vec2>): SankeyLayout =>
    sankeyLayout({
      bars: bars.map((bar) => ({ id: bar.id, thickness, stands: bar.position.z - (byHand.get(bar.id)?.z ?? 0), column: columns.get(bar.id) })),
      bands: bands.map((band) => ({ id: band.id, from: band.source.nodeId, to: band.target.nodeId, amount: band.value, back: band.back })),
      along: sankey.along,
      across: sankey.across,
    })
  const said = placesByHand(sankey, bars)
  let laid = lay(said)
  // Where a bar stands along the flow depends on no order across it: what is followed of one layout is followed of the other.
  const followed = said.size > 0 ? followedOf(laid, bands, said) : said
  if (followed.size < said.size) laid = lay(followed)
  const columnLines = new Map<number, number>()
  for (const place of laid.bars.values()) columnLines.set(place.column, place.x)
  if (said.size === 0) return { sankey, bars, bands, thickness, layout: laid, columnLines, hand: NO_BAR_BY_HAND }
  const hand = new Map<ID, BarByHand>()
  for (const bar of said.keys()) {
    const { x, z } = laid.bars.get(bar)!
    hand.set(bar, { laid: { x, z }, followed: followed.has(bar) })
  }
  return { sankey, bars, bands, thickness, layout: followed.size > 0 ? withPlacesByHand(laid, bands, followed) : laid, columnLines, hand }
}

/**
 * The layout of one Sankey of a diagram: its bands with their amounts, its bars in the order in which they
 * stand across the flow, each as thick as its style says, and the columns that somebody set. Undefined where
 * the diagram has no such Sankey.
 */
export function sankeyLaid(content: Tables, id: ID): SankeyLaid | undefined {
  const memory = memoryOf(content)
  const sankey = memory?.read.sankeyOf(id)
  if (!memory || !sankey) return undefined
  let laid = memory.laid.get(sankey.id)
  if (!laid) memory.laid.set(sankey.id, (laid = laidOut(memory.read, sankey)))
  return laid
}

/** Every Sankey of a diagram as it lies, in the order made. None where the diagram holds none: nothing of it is read. */
export function sankeysLaid(content: Tables): readonly SankeyLaid[] {
  const { sankeys } = memoryOf(content)?.read ?? { sankeys: [] }
  return sankeys.flatMap((sankey) => sankeyLaid(content, sankey.id) ?? [])
}

/** Whether two diagrams hold the very same shapes, connectors and Sankeys: what lies in one lies so in the other. */
export function sameSankeyTables(one: Tables, other: Tables): boolean {
  const held = ({ nodes, edges, sankeys }: Tables): readonly unknown[] => [nodes, edges, sankeys]
  const others = held(other)
  return held(one).every((table, at) => table === others[at])
}

/** Forgets what is remembered for the tables of a diagram. Whoever cannot know that they were left as they were since somebody asked with them says so, and is then answered for the tables as they are now. */
export function sankeysForgotten(content: Tables): void {
  const { sankeys } = content
  if (typeof sankeys === 'object' && sankeys !== null) remembered.delete(sankeys)
}

/** A number to a hundredth, and never the nought with a minus sign. */
export const hundredth = (value: number): number => Math.round(value * 100) / 100 + 0

/** Where along the side of a bar a slot has its middle: -1 at the north end of the side, 0 at its middle, 1 at its south end. */
function alongSide(slot: number, bar: { z: number; length: number }): number {
  return hundredth(Math.max(-1, Math.min(1, (slot - bar.z) / (bar.length / 2))))
}

/**
 * What one Sankey of a diagram holds once its layout is written into it, as plain values; nothing is written
 * here. Undefined where the diagram has no such Sankey.
 *
 * A bar stands at its place in the drawing, as thick as its style says, as long as its amount, not turned,
 * and one step higher for each column that follows its own: the step is the Sankey's `fall`, and a smaller one
 * where the whole staircase would else stand higher than a staircase may. A bar whose height the record says
 * by hand is that high.
 */
export function settledOf(content: Tables, id: ID): SankeySettled | undefined {
  const laid = sankeyLaid(content, id)
  if (!laid) return undefined
  const { sankey, thickness, layout } = laid
  let last = 0
  for (const place of layout.bars.values()) last = Math.max(last, place.column)
  const step = last > 0 ? Math.min(sankey.fall ?? 0, SANKEY_PICTURE.staircaseMost / last) : 0

  const byHand = new Map(Object.entries(sankey.hand ?? {}))
  const bars = new Map<ID, BarSettled>()
  for (const [bar, place] of layout.bars) {
    bars.set(bar, {
      position: { x: hundredth(sankey.at.x + place.x), z: hundredth(sankey.at.z + place.z) },
      size: { width: thickness, depth: hundredth(place.length), height: hundredth(byHand.get(bar)?.height ?? SANKEY_PICTURE.barHeight + step * (last - place.column)) },
      rotation: 0,
      lift: 0,
    })
  }

  const taken = new Set(layout.taken)
  const bands = new Map<ID, BandSettled>()
  for (const band of laid.bands) {
    const place = layout.bands.get(band.id)
    const from = layout.bars.get(band.source.nodeId)
    const to = layout.bars.get(band.target.nodeId)
    if (!place || !from || !to) continue
    bands.set(band.id, {
      source: { side: 'e', offset: alongSide(place.from.z, from) },
      target: { side: 'w', offset: alongSide(place.to.z, to) },
      routing: 'curved',
      ...(taken.has(band.id) && { back: true }),
    })
  }
  return { bars, bands, drop: laid.bands.length === 0 }
}
