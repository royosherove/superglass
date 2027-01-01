import { nodeBaseY } from '../model/geometry'
import { readSankeys, SANKEY_LIMITS, type Band, type SankeysRead } from '../model/sankey'
import { SANKEY_PICTURE, sankeyStyleOf } from '../model/sankeyStyle'
import type { ArchDocument, DiagramContent, EdgeEnd, EdgeItem, ID, NodeItem, Sankey, Vec2 } from '../model/types'
import { bandBetween, type BandCourse } from './sankeyBand'
import { sankeyLayout, type SankeyBarHeld, type SankeyBarPlace, type SankeyLayout } from './sankeyLayout'

/**
 * A Sankey of a diagram as it lies now: the layout (./sankeyLayout.ts) asked with what the diagram holds, and
 * what the diagram holds once that layout is written into it. Whoever draws, picks, routes or settles a Sankey
 * asks here, by the id of the Sankey, of one of its bars or of one of its bands.
 *
 * The layout is asked to pull: each bar lies where its bands run level, as far as its column lets it. A bar that
 * the record says by hand (`Sankey.hand`) stands that far from its place in the even stack of its column
 * (`evenlyAt`), which the pull does not move, and the ends of its bands with it; the other bars are pulled about
 * it: the layout answered here is the true one. The order of a column stays where its bars are laid, however far
 * the pull has laid one past the slot of another (`stackedAsRead`). A place by hand is followed as set or not at
 * all (`BY_HAND`), and a bar whose place is not followed says what keeps it from there (`NotFollowed`). A hand
 * that holds a bar asks its room (`barRoom`).
 *
 * Every entry is asked of one layout, and a drawing that is settled is read as it stands (`lessTheirEntry`): a
 * bar that is not followed keeps its place in the order of its column, however many bars of the column stand by
 * hand, so the same drawing asked again is answered the same, and a Sankey with bars by hand is laid twice at
 * the most. One column can be read in more ways than one: bars of one length whose places by hand say whole
 * slots of each other (four bars and more; a file can say them, a drag does not). So what is laid is read once
 * more as it would be written, and laid as it is read then, until it is read as it is laid (`BY_HAND.again`):
 * such a column is laid the same at every asking where that is reached within `BY_HAND.again` readings, with
 * one more layout for each time that it was read otherwise. Every column of nine bars and fewer reaches it; a
 * long column in which many bars say slots of each other may not: what was laid last stands then (every bar is
 * drawn once), and whoever settles the drawing writes into each entry whether its place was followed
 * (`SankeySettled.followed`). A Sankey whose entries say that is read as they say and never read again: it is
 * laid the same at every asking, by two layouts at the most. Every reading counts down the same looks
 * (`BY_HAND.heldToRead`): once they are used up, what is laid is not read again, and a reading during which
 * they run out is not laid: what was laid before it stands.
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
  /** A bar that is put beside another bar of its Sankey stands this far from it: the least gap of a column. */
  apart: 8,
  /** Two bars lie over each other where they share more room than this along the flow and across it: less is the rounding of a place. */
  shared: 0.01,
  /** How often the line between two places is halved to find where a band keeps its width. */
  halvings: 8,
  /** How often bars by hand give way to each other, round after round: where some still give way after that, every bar that is left does. */
  rounds: 12,
  /** How often at the most a place at which a bar may have its slot is held against another to read which bars of a Sankey stand by hand, over all its columns and every reading of it: the columns that are left after that are read all less their entry. */
  heldToRead: 400_000,
  /** How often at the most a Sankey with bars by hand is read again as it would be written, until it is read as it is laid or its looks are used up. */
  again: 6,
  /** How far a column that was written stands from an exact stack at the most: the rounding of its places and lengths to a hundredth. */
  written: 0.04,
} as const

/** What keeps a bar from a place by hand. */
export type BarStop =
  /** The band that goes forward from the bar `from` to the bar `to` keeps its room along the flow. */
  | { why: 'feeds'; from: ID; to: ID }
  /** This band of the bar would be drawn thinner than its amount. */
  | { why: 'thinner'; band: ID }
  /** The bar would lie over this other bar of its Sankey. */
  | { why: 'beside'; bar: ID }
  /** The bar would stand farther outside the frame of its Sankey than a bar goes. */
  | { why: 'far' }

/** What keeps a bar from the place that its record says: a stop, or that more bars by hand stood in each other's way than are held against each other. */
export type NotFollowed = BarStop | { why: 'many' }

/** A bar whose place the record says by hand. */
export interface BarByHand {
  /** Where the layout lays the middle of the bar, measured from the corner of the frame: a bar that is followed at its place in the even stack, any other where the pull lays it. */
  laid: Vec2
  /** Whether the bar stands as its entry says. An entry that is not followed stays in the record. */
  followed: boolean
  /** What keeps the bar from the place of its entry, where it is not followed. */
  stop?: NotFollowed
}

export interface SankeyLaid {
  sankey: Sankey
  /** Its bars and its bands, in the order made. */
  bars: readonly NodeItem[]
  bands: readonly Band[]
  /** How thick each of its bars is along the flow: its style says it. */
  thickness: number
  /** The course of each of its bands: its style says it. */
  course: BandCourse
  /** Where its bars and bands lie, measured from the corner of its frame: a bar by hand where it stands, and the ends of its bands with it. */
  layout: SankeyLayout
  /** Where the middle of each column lies along the flow, by the number of the column: a column in which no bar stands has no line. */
  columnLines: ReadonlyMap<number, number>
  /** The bars whose place the record says by hand, by the ids of their shapes. */
  hand: ReadonlyMap<ID, BarByHand>
  /** Whether the laying ended read as laid: written as it lies here, the Sankey is read as it is laid, so the next asking lays it the same. Not where its readings or its looks were used up first, and not where an entry says whether its place is followed (nothing is read again there); always where no bar says a place by hand. */
  readsAsLaid: boolean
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
  /** Whether the place of each entry by hand is followed, for the record to say: only where the laying did not end read as laid (`SankeyLaid.readsAsLaid`). */
  followed?: ReadonlyMap<ID, boolean>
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

/** What the record says by hand of where the bars of a Sankey stand. */
interface SaidByHand {
  /** How far each bar stands from its laid place, for the bars of which the record says so. */
  places: Map<ID, Vec2>
  /** Whether that place is followed, for the bars of which the record says that too. */
  marks: Map<ID, boolean>
}

function placesByHand(sankey: Sankey, bars: readonly NodeItem[]): SaidByHand {
  const places = new Map<ID, Vec2>()
  const marks = new Map<ID, boolean>()
  const said = sankey.hand
  if (!said) return { places, marks }
  for (const bar of bars) {
    if (!Object.hasOwn(said, bar.id)) continue
    const { x = 0, z = 0, followed } = said[bar.id]
    if (x === 0 && z === 0) continue
    places.set(bar.id, { x, z })
    if (typeof followed === 'boolean') marks.set(bar.id, followed)
  }
  return { places, marks }
}

/** Where the even stack of its column lays the middle of a bar across the flow, measured from the corner of the frame: the pull does not move that place, and a place by hand is measured from it. */
export const evenlyAt = (layout: SankeyLayout, bar: ID): number => layout.evenly?.get(bar) ?? layout.bars.get(bar)!.z

/** How far outside the frame of its Sankey the middle of a bar stands by hand at the most: as far as the longer side of the frame. */
const farthestOf = ({ along, across }: Pick<Sankey, 'along' | 'across'>): number => Math.max(along, across)

/** How far outside the frame of a Sankey a place lies that is measured from its corner: nought inside it. */
const outside = ({ along, across }: Pick<Sankey, 'along' | 'across'>, { x, z }: Vec2): number => Math.max(0, -x, x - along, -z, z - across)

/** A bar as it lies, seen from above: its middle, and half of what it takes along the flow and across it. */
interface Lies {
  id: ID
  x: number
  z: number
  halfAlong: number
  halfAcross: number
}

const liesAs = (id: ID, place: SankeyBarPlace, thickness: number, by?: Vec2): Lies => ({ id, x: place.x + (by?.x ?? 0), z: place.z + (by?.z ?? 0), halfAlong: thickness / 2, halfAcross: place.length / 2 })

/** Whether two bars share more room than `less`, along the flow and across it. */
const liesOver = (one: Lies, other: Lies, less: number): boolean =>
  Math.abs(one.x - other.x) < one.halfAlong + other.halfAlong - less && Math.abs(one.z - other.z) < one.halfAcross + other.halfAcross - less

/**
 * The bars by hand that lie over another bar of the layout as they stand, each with the bar that it lies over.
 * Of two bars by hand the later in the order made gives way, and a bar that gives way no longer counts where
 * it stood by hand. Two bars that the layout itself lays over each other, in a column too full for its bars,
 * are not held against each other. The bars are sorted once, by the stretch along the flow in which their
 * middles lie, by their size (`sizeOf`) and across the flow within it: a bar is held against the bars of its own
 * stretch and of the two beside it whose middles lie within reach of it across the flow, and the reach is that
 * of the bars of one size, so one long bar does not make a bar look at every short one.
 */
function barsOver(layout: SankeyLayout, followed: ReadonlyMap<ID, Vec2>, thickness: number): Map<ID, ID> {
  const over = new Map<ID, ID>()
  const stretch = Math.max(thickness, 1)
  const stretchOf = (lies: Lies): number => Math.floor(lies.x / stretch)
  /** The size of a bar: bars of one size are as long as each other to the double. */
  const sizeOf = (lies: Lies): number => Math.ceil(Math.log2(Math.max(lies.halfAcross, 1)))
  const lying = new Map<ID, Lies>()
  /** The bars of each stretch by their size, in their order across the flow, with the longest half of one of them. */
  const inStretch = new Map<number, Map<number, { bars: Lies[]; longest: number }>>()
  for (const [id, place] of layout.bars) {
    const lies = liesAs(id, place, thickness, followed.get(id))
    lying.set(id, lies)
    const at = stretchOf(lies)
    let sizes = inStretch.get(at)
    if (!sizes) inStretch.set(at, (sizes = new Map()))
    const there = sizes.get(sizeOf(lies))
    if (!there) sizes.set(sizeOf(lies), { bars: [lies], longest: lies.halfAcross })
    else {
      there.bars.push(lies)
      there.longest = Math.max(there.longest, lies.halfAcross)
    }
  }
  for (const sizes of inStretch.values()) for (const { bars } of sizes.values()) bars.sort((one, other) => one.z - other.z)
  const laid = (id: ID): Lies => liesAs(id, layout.bars.get(id)!, thickness)
  const made = new Map<ID, number>()
  for (const bar of followed.keys()) made.set(bar, made.size)
  for (const [bar, nth] of made) {
    const own = lying.get(bar)!
    const gives = (other: Lies): boolean =>
      other.id !== bar && !over.has(other.id) && !((made.get(other.id) ?? -1) > nth) && liesOver(own, other, BY_HAND.shared) && !liesOver(laid(bar), laid(other.id), BY_HAND.shared)
    const at = stretchOf(own)
    search: for (const near of [at - 1, at, at + 1]) {
      for (const there of inStretch.get(near)?.values() ?? []) {
        const reach = own.halfAcross + there.longest
        // The first bar of that size whose middle lies within reach across the flow, found by halving.
        let from = 0
        let to = there.bars.length
        while (from < to) {
          const half = (from + to) >> 1
          if (there.bars[half].z < own.z - reach) from = half + 1
          else to = half
        }
        for (let next = from; next < there.bars.length && there.bars[next].z <= own.z + reach; next++) {
          if (!gives(there.bars[next])) continue
          over.set(bar, there.bars[next].id)
          break search
        }
      }
    }
  }
  return over
}

/**
 * The places by hand that are followed, and into `stops` what keeps each other bar from its place.
 *
 * - A bar whose middle would stand farther outside the frame than a bar goes (`farthestOf`), and farther than
 *   the layout lays it, is not followed.
 * - Where the two bars of a band that goes forward would stand nearer along the flow than a band keeps clear
 *   (`BY_HAND.clear`), and nearer than they are laid, the place of each of the two that was put toward the
 *   other is not followed.
 * - A bar that would lie over another bar of its Sankey is not followed (`barsOver`).
 *
 * The other bands of a bar that lost its place are then asked again, and the bars are held against each other
 * once more, so that what is left holds for every band and every bar. Each band is asked once and once more
 * for each of its bars that lost its place. Bars give way to each other for `BY_HAND.rounds` rounds at the most:
 * where some still give way when they are held against each other once more, every bar that is left gives way
 * with them (`many`).
 */
function followedOf(layout: SankeyLayout, bands: readonly Band[], said: ReadonlyMap<ID, Vec2>, sankey: Sankey, thickness: number, stops: Map<ID, NotFollowed>): Map<ID, Vec2> {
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
  const lose = (bar: ID, stop: NotFollowed): void => {
    if (!followed.delete(bar)) return
    stops.set(bar, stop)
    for (const band of bandsAt.get(bar) ?? []) ask.push(band)
  }
  const farthest = farthestOf(sankey)
  for (const [bar, by] of said) {
    const laid = layout.bars.get(bar)!
    if (outside(sankey, { x: laid.x + by.x, z: laid.z + by.z }) > Math.max(farthest, outside(sankey, laid)) + BY_HAND.shared) lose(bar, { why: 'far' })
  }
  let at = 0
  for (let round = 0; ; round++) {
    for (; at < ask.length; at++) {
      const place = layout.bands.get(ask[at].id)
      if (!place || place.back) continue
      const [from, to] = endsOf(ask[at])
      const toward = [along(from), -along(to)]
      if (toward[0] + toward[1] <= 0 || place.to.x - place.from.x - toward[0] - toward[1] >= BY_HAND.clear) continue
      for (const bar of [from, to].filter((_, end) => toward[end] > 0)) lose(bar, { why: 'feeds', from, to })
    }
    const over = followed.size > 0 ? barsOver(layout, followed, thickness) : undefined
    if (!over || over.size === 0) return followed
    for (const [bar, under] of over) lose(bar, { why: 'beside', bar: under })
    if (round < BY_HAND.rounds) continue
    for (const bar of [...followed.keys()]) lose(bar, { why: 'many' })
    return followed
  }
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

/** Where the settle step writes the middle of a bar that the layout lays at `place`, and that stands `by` away from there by hand. */
const writtenAt = (sankey: Sankey, place: Vec2, by?: Vec2): Vec2 => inDrawing(sankey, by ? { x: place.x + by.x, z: place.z + by.z } : place)

/** How long the settle step writes a bar that the layout lays at `place`. */
const writtenLong = (place: SankeyBarPlace): number => hundredth(place.length)

/** What the reading of a drawing asks of a bar: where it stands and how long it is. */
type BarStanding = Pick<NodeItem, 'id' | 'position' | 'size'>

/** The bars as the settle step writes them once they are laid so and these stand by hand. */
function asWritten(sankey: Sankey, bars: readonly BarStanding[], laid: SankeyLayout, followed: ReadonlyMap<ID, Vec2>): BarStanding[] {
  return bars.map(({ id, size }) => {
    const place = laid.bars.get(id)!
    return { id, position: writtenAt(sankey, place, followed.get(id)), size: { ...size, depth: writtenLong(place) } }
  })
}

/** Whether bars that are read so stand in the slots of this layout, to the rounding of written places: laid again, they are laid the same. */
function readAsLaid(sankey: Sankey, bars: readonly BarStanding[], less: ReadonlyMap<ID, Vec2>, laid: SankeyLayout): boolean {
  return bars.every(({ id, position }) => Math.abs(position.z - (less.get(id)?.z ?? 0) - sankey.at.z - laid.bars.get(id)!.z) <= BY_HAND.written)
}

/**
 * Whether the bars of one column stand as the layout stacks a column (./sankeyLayout.ts), once each bar is read
 * `by(bar)` back: one after the other across the flow with one same gap, the whole stack in the middle of the
 * frame. Each bar is as long as it was written, so a column that was settled before its amounts changed still
 * stands so. To the rounding of written places (`BY_HAND.written`).
 */
function standsStacked({ at, across }: Sankey, bars: readonly BarStanding[], by: (bar: ID) => Vec2 | undefined): boolean {
  const lie = bars.map(({ id, position, size }) => ({ from: position.z - (by(id)?.z ?? 0) - size.depth / 2, to: position.z - (by(id)?.z ?? 0) + size.depth / 2 })).sort((one, other) => one.from + one.to - other.from - other.to)
  const near = (one: number, other: number): boolean => Math.abs(one - other) <= BY_HAND.written
  if (!near(lie[0].from + lie[lie.length - 1].to, 2 * at.z + across)) return false
  const gap = lie.length > 1 ? lie[1].from - lie[0].to : 0
  return gap >= -BY_HAND.written && lie.every(({ from }, nth) => nth === 0 || near(from - lie[nth - 1].to, gap))
}

/** The even stack of one column: where it begins across the flow, measured from the corner of the frame, and the gap between two of its bars. */
interface ColumnStack {
  /** Its bars from the top. */
  bars: ID[]
  head: number
  gap: number
}

/** The even stacks in which a layout lays the bars of a Sankey, by the numbers of their columns. */
export function stacksOf({ bars: inSankey, layout }: { bars: readonly Pick<NodeItem, 'id'>[]; layout: SankeyLayout }): ReadonlyMap<number, ColumnStack> {
  const stacks = new Map<number, ColumnStack>()
  for (const { id } of inSankey) {
    const { column } = layout.bars.get(id)!
    const stack = stacks.get(column)
    if (stack) stack.bars.push(id)
    else stacks.set(column, { bars: [id], head: 0, gap: 0 })
  }
  for (const stack of stacks.values()) {
    const bars = stack.bars.sort((one, other) => evenlyAt(layout, one) - evenlyAt(layout, other))
    const [first, last] = [bars[0], bars[bars.length - 1]]
    stack.head = evenlyAt(layout, first) - layout.bars.get(first)!.length / 2
    const whole = evenlyAt(layout, last) + layout.bars.get(last)!.length / 2 - stack.head
    stack.gap = bars.length > 1 ? (whole - bars.reduce((sum, bar) => sum + layout.bars.get(bar)!.length, 0)) / (bars.length - 1) : 0
  }
  return stacks
}

/** How far a slot of a column of so many bars lies from where the sum of their written lengths has it, at the most: each was written to a hundredth, so to a quarter of that for each bar. */
const roundedIn = (count: number): number => BY_HAND.written + 0.0025 * count

/** A bar of a written column as the order of the column is read: its middle and its length across the flow, and whether that middle is the one of its slot. */
interface BarRead {
  id: ID
  middle: number
  length: number
  onSlot: boolean
}

/**
 * THE ORDER IN WHICH A COLUMN WAS WRITTEN. A bar by hand that is read less its entry is read on its slot of the
 * even stack (`onSlot`), and every other bar where the pull has laid it, which may be past that slot: the two are
 * no places of one kind, and are not held against each other. The other bars keep the order in which they stand,
 * and the column is stacked from its top (`head`): a bar that is read on its slot comes where the stack has
 * come as near to that slot as it does. Answers the bars from the top, each with the middle of its place in the stack.
 */
function stackedAsRead<Bar extends BarRead>(bars: readonly Bar[], head: number, gap: number): { bar: Bar; slot: number }[] {
  const others = bars.filter(({ onSlot }) => !onSlot).sort((one, other) => one.middle - other.middle)
  const held = bars.filter(({ onSlot }) => onSlot).sort((one, other) => one.middle - one.length / 2 - (other.middle - other.length / 2))
  const stacked: { bar: Bar; slot: number }[] = []
  let [top, other, own] = [head, 0, 0]
  while (stacked.length < bars.length) {
    const comes = own < held.length && (other === others.length || held[own].middle - held[own].length / 2 <= top + (others[other].length + gap) / 2)
    const bar = comes ? held[own++] : others[other++]
    stacked.push({ bar, slot: top + bar.length / 2 })
    top += bar.length + gap
  }
  return stacked
}

/** A place across the flow at which a bar of a column may have its slot of the stack. */
interface SlotRead {
  /** The bar, by its number in its column. */
  bar: number
  from: number
  to: number
}

/**
 * THE OPEN BARS OF A WRITTEN COLUMN THAT STAND ON THEIR SLOTS. A column that was settled is a stack of slots
 * with the gap of the layout: a bar has its slot where it stands or, where it is followed, where it stands
 * less its entry; no slot sticks out of the stack, and two slots lie the gap apart or leave room for another
 * slot between them. Each rule is of one bar or of two, so the column is read without trying its ways one
 * after the other:
 *
 * - A slot that is taken rules out every place that it crowds, and a bar that is left with one place takes it.
 * - A bar that is still free is read less its entry, the last made first. Where that runs through without a
 *   clash it is kept: the bars that it left free can still be read if the column can be read at all. Where
 *   it ends in a clash, the bar is read where it stands, and so is every bar whose place led to a clash with
 *   a slot that was taken before.
 *
 * The stack lies about the middle of the frame: it begins where a slot begins and ends where a slot ends, as
 * far across the middle. Undefined where the column is no such stack, or once the looks that are `left` for
 * the Sankey are used up.
 * A place is held against the places of each size (bars of one size are as long as each other to the double)
 * that lie within reach of it, found by halving.
 */
function onTheirSlots(sankey: Sankey, bars: readonly BarStanding[], open: ReadonlySet<ID>, less: ReadonlyMap<ID, Vec2>, gap: number, looks: { left: number }): Set<ID> | undefined {
  const NONE = -1
  const places: SlotRead[] = []
  /** The first place of each bar. An open bar has two: where it stands, then where it stands less its entry. */
  const firstOf: number[] = []
  let lengths = 0
  let shortest = Infinity
  bars.forEach(({ id, position, size }, bar) => {
    const by = less.get(id)?.z ?? 0
    const [from, to] = [position.z - size.depth / 2, position.z + size.depth / 2]
    firstOf.push(places.length)
    lengths += size.depth
    shortest = Math.min(shortest, size.depth)
    if (open.has(id)) places.push({ bar, from, to })
    places.push({ bar, from: from - by, to: to - by })
  })
  const otherOf = (place: number): number => {
    const { bar } = places[place]
    if ((firstOf[bar + 1] ?? places.length) - firstOf[bar] < 2) return NONE
    return place === firstOf[bar] ? place + 1 : firstOf[bar]
  }

  const middle = sankey.at.z + sankey.across / 2
  /** Where the stack begins by the sum of the lengths. */
  const begins = middle - (lengths + gap * (bars.length - 1)) / 2
  const rounded = roundedIn(bars.length)
  // The stack begins where a slot begins and ends as far across the middle of the frame, where a slot ends: of such places the nearest to the sum.
  const ends = places.flatMap(({ to }) => (Math.abs(to - (2 * middle - begins)) <= rounded ? [to] : [])).sort((one, other) => one - other)
  let head: number | undefined
  for (const { from } of places) {
    if (Math.abs(from - begins) > rounded || (head !== undefined && Math.abs(from - begins) >= Math.abs(head - begins))) continue
    let first = 0
    let last = ends.length
    while (first < last) {
      const half = (first + last) >> 1
      if (ends[half] < 2 * middle - from - BY_HAND.written) first = half + 1
      else last = half
    }
    if (first < ends.length && ends[first] <= 2 * middle - from + BY_HAND.written) head = from
  }
  if (head === undefined) return undefined
  const [least, most] = [head - 2 * BY_HAND.written, 2 * middle - head + 2 * BY_HAND.written]
  const sticksOut = ({ from, to }: SlotRead): boolean => from < least || to > most
  /** Two slots that lie the gap apart do so to half the rounding of written places: a column of such slots stands stacked (`standsStacked`). */
  const exact = BY_HAND.written / 2
  /** Two slots leave room for another between them where one begins this long after the other ends. */
  const room = 2 * gap + shortest - exact
  /** Whether a slot that begins so long after another ends crowds it: nearer than the gap, or farther with no room for a slot between. */
  const crowds = (apart: number): boolean => apart < gap - exact || (apart > gap + exact && apart < room)

  const sizeOf = ({ from, to }: SlotRead): number => Math.ceil(Math.log2(Math.max(to - from, 1)))
  const bySize = new Map<number, { sorted: number[]; longest: number }>()
  places.forEach((place, at) => {
    const size = bySize.get(sizeOf(place))
    if (!size) bySize.set(sizeOf(place), { sorted: [at], longest: place.to - place.from })
    else {
      size.sorted.push(at)
      size.longest = Math.max(size.longest, place.to - place.from)
    }
  })
  for (const { sorted } of bySize.values()) sorted.sort((one, other) => places[one].from - places[other].from)

  /** The place that each bar has taken, the bars in the order in which they took one, and where each stands in that order. */
  const taken = new Int32Array(bars.length).fill(NONE)
  const order: number[] = []
  const nthOf = new Int32Array(bars.length)
  /** The place that led to each place that followed from another. */
  const ledBy = new Int32Array(places.length)

  /**
   * Takes a place and every place that follows from it. True where that ran through. Else nothing is taken,
   * and the places are answered that can never be taken: the first one, and where the clash is with a slot
   * that was taken before, every place that led to it. Undefined once the looks are used up.
   */
  const take = (first: number): true | number[] | undefined => {
    const before = order.length
    const queue = [first]
    const queued = new Set(queue)
    for (let next = 0; next < queue.length; next++) {
      const at = queue[next]
      const place = places[at]
      if (taken[place.bar] === at) continue
      /** The clash: where the bar whose slot stands against the place stands in the order, and before every bar for a place that sticks out. */
      let clash = taken[place.bar] !== NONE ? nthOf[place.bar] : sticksOut(place) ? NONE : undefined
      if (clash === undefined) {
        taken[place.bar] = at
        nthOf[place.bar] = order.length
        order.push(place.bar)
        search: for (const { sorted, longest } of bySize.values()) {
          let from = 0
          let to = sorted.length
          while (from < to) {
            const half = (from + to) >> 1
            if (places[sorted[half]].from <= place.from - room - longest) from = half + 1
            else to = half
          }
          for (let nth = from; nth < sorted.length && places[sorted[nth]].from < place.to + room; nth++) {
            const other = places[sorted[nth]]
            looks.left--
            if (other.bar === place.bar || !crowds(Math.max(other.from - place.to, place.from - other.to))) continue
            if (taken[other.bar] === sorted[nth]) clash = nthOf[other.bar]
            else if (taken[other.bar] !== NONE) continue
            else if (otherOf(sorted[nth]) === NONE) clash = NONE
            else if (!queued.has(otherOf(sorted[nth]))) {
              queued.add(otherOf(sorted[nth]))
              ledBy[otherOf(sorted[nth])] = at
              queue.push(otherOf(sorted[nth]))
            }
            if (clash !== undefined) break search
          }
        }
      }
      if (clash === undefined && looks.left > 0) continue
      for (const bar of order.splice(before)) taken[bar] = NONE
      if (clash === undefined) return undefined
      const never = [first]
      if (clash < before) for (let led = at; led !== first; led = ledBy[led]) never.push(led)
      return never
    }
    return true
  }
  /** Whether the column can still be read once each bar of a place that can never be taken has its other place. */
  const read = (never: true | number[] | undefined): boolean => never === true || (never !== undefined && never.every((place) => otherOf(place) !== NONE && take(otherOf(place)) === true))

  for (let bar = 0; bar < bars.length; bar++) if (!open.has(bars[bar].id) && !read(take(firstOf[bar]))) return undefined
  for (let bar = bars.length - 1; bar >= 0; bar--) if (taken[bar] === NONE && !read(take(firstOf[bar] + 1))) return undefined
  return new Set(bars.flatMap(({ id }, bar) => (open.has(id) && taken[bar] === firstOf[bar] ? [id] : [])))
}

/**
 * THE OPEN BARS OF A COLUMN THAT DOES NOT STAND STACKED, AS A PULLED COLUMN DOES NOT, THAT STAND WHERE THEY ARE
 * LAID. A bar that stands by its entry stands that far from its slot of the even stack, which the pull leaves
 * free: read less its entry it is on that slot, the bars of the column taken in the order in which they are
 * read and as long as they were written. An open bar that is not, is read where it stands: first every one whose
 * place less its entry lies outside the stack, then, one after the other, the one without which the fewest are
 * left off their slots, since each changes the order in which the others are read. Each reading of the column
 * counts down the looks that are `left` for the Sankey: once they are used up, every bar that is off its slot
 * then is read where it stands.
 */
function offTheirSlots(sankey: Sankey, bars: readonly BarStanding[], open: ReadonlySet<ID>, less: ReadonlyMap<ID, Vec2>, gap: number, looks: { left: number }): Set<ID> {
  const rounded = roundedIn(bars.length)
  const stood = bars.map(({ id, position, size }) => ({ id, stands: position.z, lessEntry: position.z - (less.get(id)?.z ?? 0), depth: size.depth }))
  const whole = stood.reduce((sum, { depth }) => sum + depth, gap * (stood.length - 1))
  const head = sankey.at.z + (sankey.across - whole) / 2
  const off = new Set<ID>()
  /** The open bars that are off their slots where these bars are read where they stand and every other one less its entry. */
  const offWith = (standing: ReadonlySet<ID>, one?: ID): ID[] => {
    looks.left -= stood.length
    const read = stood.map(({ id, stands, lessEntry, depth }) => {
      const onSlot = less.has(id) && !standing.has(id) && id !== one
      return { id, middle: onSlot ? lessEntry : stands, length: depth, onSlot }
    })
    return stackedAsRead(read, head, gap).flatMap(({ bar, slot }) => (open.has(bar.id) && bar.onSlot && Math.abs(bar.middle - slot) > rounded ? [bar.id] : []))
  }
  for (const { id, lessEntry, depth } of stood) if (open.has(id) && (lessEntry - depth / 2 < head - rounded || lessEntry + depth / 2 > head + whole + rounded)) off.add(id)
  for (let missed = offWith(off); missed.length > 0; ) {
    let fewest: { bar: ID; left: ID[] } | undefined
    for (const bar of missed) {
      if (looks.left <= 0) break
      const left = offWith(off, bar)
      if (!fewest || left.length < fewest.left.length) fewest = { bar, left }
    }
    if (!fewest || looks.left <= 0) {
      for (const bar of missed) off.add(bar)
      break
    }
    off.add(fewest.bar)
    missed = fewest.left
  }
  return off
}

/**
 * THE BARS BY HAND THAT ARE READ LESS THEIR ENTRY. The order of a column is read from where its bars stand, and
 * a bar that stands by hand is read where it would stand without its entry. An entry may say whether it is
 * followed (`marks`; the step that settles a drawing writes it, `SankeySettled.followed`): that bar is read as
 * its entry says, less its entry where it says yes and where it stands where it says no, and is never open. Of
 * every other entry the drawing says it:
 *
 * - A bar whose entry says a step along the flow and that stands on the line of its column all the same stands
 *   as it is laid: it is read where it stands.
 * - A bar whose entry says no step along the flow stands on that line either way (`open`). Each open bar of a
 *   column that stands stacked (`standsStacked`) is read on the slot that the other bars of the column leave
 *   it (`onTheirSlots`): where it stands, or less its entry. An open bar of any other column is read less its
 *   entry where it then stands on its slot of the even stack, and else where it stands (`offTheirSlots`).
 *
 * So a drawing that is settled is read as it stands, however many bars of a column are open: a bar that is not
 * followed is read at the place in the order of its column at which it was laid, and the same drawing asked
 * again is laid the same. In the column of bars of one length that the head of this file names, an open bar
 * whose place less its entry is the slot of another open bar can be read on either: whoever lays the Sankey
 * reads what it would write once more (`laidOut`), as often as the head of this file says.
 * `first` is a layout of the Sankey in any order: the line of a column and the gap of
 * its stack are the same in every order. `looks` are the looks that are left for the Sankey (`BY_HAND.heldToRead`).
 */
function lessTheirEntry(sankey: Sankey, bars: readonly BarStanding[], { places: said, marks }: SaidByHand, first: SankeyLayout, stacks: ReadonlyMap<number, ColumnStack>, looks: { left: number }): ReadonlyMap<ID, Vec2> {
  const less = new Map(said)
  for (const [bar, followed] of marks) if (!followed) less.delete(bar)
  const columns = new Map<number, { bars: BarStanding[]; open: Set<ID> }>()
  for (const bar of bars) {
    const { id } = bar
    const place = first.bars.get(id)!
    let column = columns.get(place.column)
    if (!column) columns.set(place.column, (column = { bars: [], open: new Set() }))
    column.bars.push(bar)
    const by = said.get(bar.id)
    if (!by || (marks.size > 0 && marks.has(bar.id))) continue
    const line = writtenAt(sankey, place).x
    if (writtenAt(sankey, place, by).x === line) column.open.add(bar.id)
    else if (bar.position.x === line) less.delete(bar.id)
  }
  for (const [nth, { bars: inColumn, open }] of columns) {
    if (open.size === 0) continue
    const { gap } = stacks.get(nth)!
    const whereItStands = onTheirSlots(sankey, inColumn, open, less, gap, looks)
    if (whereItStands && standsStacked(sankey, inColumn, (bar) => (whereItStands.has(bar) ? undefined : less.get(bar)))) for (const bar of whereItStands) less.delete(bar)
    else if (looks.left > 0) for (const bar of offTheirSlots(sankey, inColumn, open, less, gap, looks)) less.delete(bar)
  }
  return less
}

/**
 * The bars of each column of a Sankey from the top, in the order in which they are read: the bars of `less` on their
 * slots, every other bar where it stands, each as long as it was written (`stackedAsRead`). A column in which a bar
 * of `less` finds no slot so was not written as it stands, as one whose bars a batch put a step on: its bars are
 * then held against each other as they are read.
 */
function columnsRead(sankey: Sankey, bars: readonly BarStanding[], less: ReadonlyMap<ID, Vec2>, stacks: ReadonlyMap<number, ColumnStack>): ID[][] {
  const read = new Map(bars.map(({ id, position, size }): [ID, BarRead] => [id, { id, middle: position.z - sankey.at.z - (less.get(id)?.z ?? 0), length: size.depth, onSlot: less.has(id) }]))
  return [...stacks.values()].map(({ bars: inColumn, gap }) => {
    const column = inColumn.map((id) => read.get(id)!)
    const head = (sankey.across - column.reduce((sum, { length }) => sum + length, gap * (column.length - 1))) / 2
    const stacked = stackedAsRead(column, head, gap)
    const isWritten = stacked.every(({ bar, slot }) => !bar.onSlot || Math.abs(bar.middle - slot) <= roundedIn(column.length))
    return (isWritten ? stacked.map(({ bar }) => bar) : column.sort((one, other) => one.middle - other.middle)).map(({ id }) => id)
  })
}

/**
 * The places by hand that are followed, for the layout: with a bar that stands aside of its column whether the bar
 * next above it and the one next below are drawn on their sides of its middle now, so that the pull leaves them
 * there and no bar goes past one that a hand put aside. `layout` has the bars in the order of their columns.
 */
function heldWithSides(sankey: Sankey, bars: readonly BarStanding[], layout: SankeyLayout, followed: ReadonlyMap<ID, Vec2>, thickness: number): ReadonlyMap<ID, SankeyBarHeld> {
  const held = new Map<ID, SankeyBarHeld>(followed)
  if (![...followed.values()].some(({ x }) => Math.abs(x) >= thickness)) return held
  const drawn = new Map(bars.map(({ id, position }) => [id, position.z - sankey.at.z]))
  for (const { bars: inColumn } of stacksOf({ bars, layout }).values()) {
    inColumn.forEach((bar, nth) => {
      const by = followed.get(bar)
      if (!by || Math.abs(by.x) < thickness) return
      const middle = evenlyAt(layout, bar) + by.z
      const [above, below] = [drawn.get(inColumn[nth - 1]), drawn.get(inColumn[nth + 1])]
      held.set(bar, { ...by, above: above !== undefined && above <= middle + BY_HAND.written, below: below !== undefined && below >= middle - BY_HAND.written })
    })
  }
  return held
}

/** A Sankey as its bars were laid in one order. */
interface LaidInOrder {
  laid: SankeyLayout
  followed: ReadonlyMap<ID, Vec2>
  stops: Map<ID, NotFollowed>
  /** The places that are followed as the layout was told them. */
  held: ReadonlyMap<ID, SankeyBarHeld>
}

function laidOut(read: SankeysRead, sankey: Sankey): SankeyLaid {
  const bars = read.barsOf(sankey.id)
  const bands = read.bandsOf(sankey.id)
  const { barThickness: thickness, course } = sankeyStyleOf(sankey.style)
  const columns = new Map(Object.entries(sankey.columns ?? {}))
  const byHand = placesByHand(sankey, bars)
  const { places: said, marks } = byHand
  /**
   * The layout of the bars in this order, pulled. Which places by hand are followed is asked of the even stack,
   * as ever (`followedOf`): a bar whose place is followed is held that far from its slot, and the others are
   * pulled about it; one whose place is not followed is pulled with them. With `drawn`, the bars as they are drawn,
   * those beside a bar that stands aside stay on their sides of it (`heldWithSides`).
   */
  const lay = (standsAt: (bar: NodeItem) => number, drawn?: readonly BarStanding[]): LaidInOrder => {
    const stops = new Map<ID, NotFollowed>()
    let followed: ReadonlyMap<ID, Vec2> = said
    let held: ReadonlyMap<ID, SankeyBarHeld> = said
    const heldOn = (evenly: SankeyLayout): typeof held => {
      followed = followedOf(evenly, bands, said, sankey, thickness, stops)
      return (held = drawn ? heldWithSides(sankey, drawn, evenly, followed, thickness) : followed)
    }
    const laid = sankeyLayout({
      bars: bars.map((bar) => ({ id: bar.id, thickness, stands: standsAt(bar), column: columns.get(bar.id) })),
      bands: bands.map((band) => ({ id: band.id, from: band.source.nodeId, to: band.target.nodeId, amount: band.value, back: band.back })),
      along: sankey.along,
      across: sankey.across,
      pulled: true,
      ...(said.size > 0 && { held: heldOn }),
    })
    return { laid, followed, stops, held }
  }
  // A Sankey whose entries say whether their places are followed is laid once as it is read: the sides at which its bars are drawn are not asked.
  const sidesAsked = marks.size === 0
  const first = lay((bar) => bar.position.z - (said.get(bar.id)?.z ?? 0), sidesAsked ? bars : undefined)
  const columnLines = new Map<number, number>()
  for (const place of first.laid.bars.values()) columnLines.set(place.column, place.x)
  if (said.size === 0) return { sankey, bars, bands, thickness, course, layout: first.laid, columnLines, hand: NO_BAR_BY_HAND, readsAsLaid: true }
  // The columns, the gaps and the lengths of the bars are the same in every order.
  const stacks = stacksOf({ bars, layout: first.laid })
  const looks = { left: BY_HAND.heldToRead }
  /** Whether these bars are drawn on the sides of each bar that stands aside on which `lies` kept them. */
  const onTheSidesOf = (lies: LaidInOrder, standing: readonly BarStanding[]): boolean => {
    if (!sidesAsked) return true
    const held = heldWithSides(sankey, standing, lies.laid, lies.followed, thickness)
    return [...lies.held].every(([bar, { above, below }]) => held.get(bar)!.above === above && held.get(bar)!.below === below)
  }
  /** The layout of the bars as these are read, `lies` itself where that is the order in which it lies and the sides that it kept. */
  const laidAsRead = (standing: readonly BarStanding[], less: ReadonlyMap<ID, Vec2>, lies: LaidInOrder): LaidInOrder => {
    const order = columnsRead(sankey, standing, less, stacks)
    if (order.every((column) => column.every((bar, nth) => nth === 0 || evenlyAt(lies.laid, column[nth - 1]) < evenlyAt(lies.laid, bar))) && onTheSidesOf(lies, standing)) return lies
    const nthOf = new Map(order.flatMap((column) => column.map((bar, nth): [ID, number] => [bar, nth])))
    return lay(({ id }) => nthOf.get(id)!, sidesAsked ? standing : undefined)
  }
  // Every entry is asked of this one layout, and a bar that is not followed keeps its place in it.
  const less = lessTheirEntry(sankey, bars, byHand, first.laid, stacks, looks)
  let lies = laidAsRead(bars, less, first)
  let readsAsLaid = false
  /** Whether every bar stands at the very place and with the very length of these bars, which are in the same order: one walk that ends at the first bar that stands otherwise. */
  const standAs = (written: readonly BarStanding[]): boolean => bars.every(({ position, size }, at) => position.x === written[at].position.x && position.z === written[at].position.z && size.depth === written[at].size.depth)
  // What is laid is read again as it would be written, and laid as it is read then, until it is read as it is laid (the next asking then reads it so) or the readings are used up. A reading during which the looks run out is not laid.
  // Bars that stand as they would be written were read so already: that first reading is the reading again, and no look is spent on a second one.
  // Where an entry says whether its place is followed, the bars are laid as they were read and nothing is read again.
  for (let again = 0; marks.size === 0 && again < BY_HAND.again && looks.left > 0; again++) {
    const written = asWritten(sankey, bars, lies.laid, lies.followed)
    const read = again === 0 && standAs(written) ? less : lessTheirEntry(sankey, written, byHand, lies.laid, stacks, looks)
    if (looks.left <= 0) break
    readsAsLaid = readAsLaid(sankey, written, read, lies.laid) && onTheSidesOf(lies, written)
    if (readsAsLaid) break
    lies = laidAsRead(written, read, lies)
  }
  // Its entries then say what was followed, and it is laid by them from the next asking on.
  if (sidesAsked && !readsAsLaid && [...lies.held.values()].some(({ above, below }) => above || below)) {
    const { laid: inOrder } = lies
    lies = lay(({ id }) => evenlyAt(inOrder, id))
  }
  const { laid, followed, stops } = lies
  const hand = new Map<ID, BarByHand>()
  for (const bar of said.keys()) {
    const { x, z } = laid.bars.get(bar)!
    const stop = followed.has(bar) ? undefined : stops.get(bar)
    hand.set(bar, { laid: { x, z }, followed: followed.has(bar), ...(stop && { stop }) })
  }
  return { sankey, bars, bands, thickness, course, layout: followed.size > 0 ? withPlacesByHand(laid, bands, followed) : laid, columnLines, hand, readsAsLaid }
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

/**
 * Says how one Sankey of a diagram lies, for whoever asks with these very tables: `laid` answers for it
 * without a layout, until the tables are asked with other shapes or connectors or are forgotten
 * (`sankeysForgotten`). For the one step that knows it: while a hand holds bars where they cannot stay, their
 * Sankey lies as it lay when the hand took hold (./sankeySettle.ts).
 */
export function sankeyLaidAs(content: Tables, laid: SankeyLaid): void {
  memoryOf(content)?.laid.set(laid.sankey.id, laid)
}

/**
 * A Sankey while a hand holds some of its bars where they can stay: `now`, the laying of the drawing under the
 * hand, with every bar out of hand where it lay at the start of the gesture (`start`) and its bands ending
 * there. The bars out of hand are written once, at release: until then they stand where they stood, and how the
 * pull lays them about the bars in hand shows when the hand lets go. `now` itself where the even stack of a
 * column is another than at the start: the hand changed its order, and the bars change places under it.
 * `start` and `now` hold the same bars and bands.
 */
export function laidUnderHand(start: SankeyLaid, now: SankeyLaid, inHand: ReadonlySet<ID>): SankeyLaid {
  if (now.bars.some(({ id }) => evenlyAt(now.layout, id) !== evenlyAt(start.layout, id))) return now
  const bars = new Map(now.layout.bars)
  for (const [bar, place] of start.layout.bars) if (!inHand.has(bar)) bars.set(bar, place)
  const bands = new Map(now.layout.bands)
  for (const { id, source, target } of now.bands) {
    const [lies, lay] = [bands.get(id), start.layout.bands.get(id)]
    if (lies && lay) bands.set(id, { ...lies, from: inHand.has(source.nodeId) ? lies.from : lay.from, to: inHand.has(target.nodeId) ? lies.to : lay.to })
  }
  return { ...now, layout: { ...now.layout, bars, bands } }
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

/** A place to a hundredth. */
const toHundredth = ({ x, z }: Vec2): Vec2 => ({ x: hundredth(x), z: hundredth(z) })

/** A place that is measured from the corner of the frame of a Sankey, as the drawing says it. */
const inDrawing = (sankey: Sankey, place: Vec2): Vec2 => toHundredth({ x: sankey.at.x + place.x, z: sankey.at.z + place.z })

/** The room of one bar of a Sankey under a hand. Its places are middles of the bar as the drawing says them. */
export interface BarRoom {
  /** Where the even stack of its column lays the bar: a place by hand is measured from there. */
  laid: Vec2
  /**
   * The place nearest to `wanted` at which the bar may stand, and what keeps it from `wanted` where it may not
   * stand there: then a place to a hundredth, as the drawing holds one. `from` is a place at which it may stand: the one at which it stands now. With `inColumn` the
   * bar keeps to where it is asked along the flow: beside another bar it stands straight across the flow from
   * where it is asked, or stays.
   */
  at: (wanted: Vec2, from: Vec2, inColumn?: boolean) => { place: Vec2; stop?: BarStop }
}

/** A band of the bar whose room is asked: its width, where it hangs on the bar, measured from the middle of the bar, and its other end. */
interface BandOfBar {
  id: ID
  width: number
  leaves: boolean
  hangs: Vec2
  other: Vec2
}

const within = (value: number, least: number, most: number): number => Math.max(least, Math.min(most, value))

/** A bound to a hundredth, toward the room that it bounds: a place that is rounded there is still in the room. */
const boundFrom = (least: number): number => Math.ceil(least * 100) / 100
const boundTo = (most: number): number => Math.floor(most * 100) / 100

/**
 * THE ROOM OF A BAR UNDER A HAND: where one bar of a Sankey may stand by hand while every other bar stands
 * where it stands in `laid`, by the rules by which a place by hand is followed (`followedOf`) and one more.
 *
 * - It stays as near to its frame as a bar goes, or as near as it is laid, and within what the record holds of
 *   a place by hand.
 * - It keeps clear of a bar that it feeds and of one that feeds it.
 * - It lies over no other bar, but for one that the layout itself lays over it: a place over one is the nearest
 *   free place beside that bar (`BY_HAND.apart` away), or the place at which it stands where that is nearer.
 * - None of its bands is drawn thinner than its amount that was not drawn so in `laid`: the bar goes toward
 *   the place as far as each keeps its width, found by halving the line from where it stands.
 *
 * The last rule that held the bar is the one said. Undefined where `bar` is no bar of the Sankey. Asked once
 * for a gesture; each place then costs one look at every other bar and one line for each band of the bar.
 */
export function barRoom(laid: SankeyLaid, bar: ID): BarRoom | undefined {
  const { sankey, layout, hand, thickness, course } = laid
  const own = layout.bars.get(bar)
  if (!own) return undefined
  /** Where the Sankey lays the bar now, and where a place by hand of it is measured from: its place in the even stack. */
  const liesAt: Vec2 = hand.get(bar)?.laid ?? own
  const laidAt: Vec2 = { x: liesAt.x, z: evenlyAt(layout, bar) }
  /** How far a bar stands by hand along the flow. */
  const alongOf = (id: ID): number => {
    const says = hand.get(id)
    return says?.followed ? layout.bars.get(id)!.x - says.laid.x : 0
  }

  const farthest = farthestOf(sankey)
  /** How far the bar goes from where it is laid toward the corner of the frame, and how far away from it, along the flow or across it. */
  const reach = (laidAt: number, side: number): [number, number] => [boundFrom(Math.max(-SANKEY_LIMITS.hand, Math.min(0, -farthest - laidAt))), boundTo(Math.min(SANKEY_LIMITS.hand, Math.max(0, side + farthest - laidAt)))]
  const [alongReach, acrossReach] = [reach(laidAt.x, sankey.along), reach(laidAt.z, sankey.across)]
  const least = { x: alongReach[0], z: acrossReach[0] }
  const most = { x: alongReach[1], z: acrossReach[1] }
  let fed: { bound: number; stop: BarStop } | undefined
  let feeds: { bound: number; stop: BarStop } | undefined
  const bands: BandOfBar[] = []
  for (const band of laid.bands) {
    const leaves = band.source.nodeId === bar
    const place = layout.bands.get(band.id)
    if (!place || leaves === (band.target.nodeId === bar)) continue
    const [end, other] = leaves ? [place.from, place.to] : [place.to, place.from]
    bands.push({ id: band.id, width: place.width, leaves, hangs: { x: end.x - own.x, z: end.z - own.z }, other })
    if (place.back) continue
    const [fromBy, toBy] = [alongOf(band.source.nodeId), alongOf(band.target.nodeId)]
    const room = Math.max(0, place.to.x - toBy - (place.from.x - fromBy) - BY_HAND.clear)
    const stop: BarStop = { why: 'feeds', from: band.source.nodeId, to: band.target.nodeId }
    const bound = leaves ? boundTo(toBy + room) : boundFrom(fromBy - room)
    if (leaves && !(feeds && feeds.bound <= bound)) feeds = { bound, stop }
    if (!leaves && !(fed && fed.bound >= bound)) fed = { bound, stop }
  }

  const laidOwn = liesAs(bar, { ...own, ...laidAt }, thickness)
  const liesOwn = liesAs(bar, { ...own, ...liesAt }, thickness)
  const others = [...layout.bars]
    .filter(([id, place]) => id !== bar && !liesOver(liesOwn, liesAs(id, { ...place, ...hand.get(id)?.laid }, thickness), BY_HAND.shared))
    .map(([id, place]) => liesAs(id, place, thickness))
  /** The bar that the bar would lie over, `by` away from where it is laid. */
  const under = (by: Vec2): Lies | undefined => {
    const lies = { ...laidOwn, x: laidOwn.x + by.x, z: laidOwn.z + by.z }
    return others.find((other) => liesOver(lies, other, 0))
  }
  const inRoom = (by: Vec2): boolean => by.x >= Math.max(least.x, fed?.bound ?? least.x) && by.x <= Math.min(most.x, feeds?.bound ?? most.x) && by.z >= least.z && by.z <= most.z
  /** The places beside another bar, each straight from `by`: the two across the flow, and the two along it unless the bar keeps to its column. */
  const beside = (by: Vec2, other: Lies, inColumn: boolean): Vec2[] => {
    const along = other.halfAlong + thickness / 2 + BY_HAND.apart
    const across = other.halfAcross + own.length / 2 + BY_HAND.apart
    const acrossFlow = [
      { x: by.x, z: other.z - across - laidAt.z },
      { x: by.x, z: other.z + across - laidAt.z },
    ]
    return (inColumn ? acrossFlow : [...acrossFlow, { x: other.x - along - laidAt.x, z: by.z }, { x: other.x + along - laidAt.x, z: by.z }]).map(toHundredth)
  }
  const thinner = (band: BandOfBar, by: Vec2): boolean => {
    const end = { x: laidAt.x + by.x + band.hangs.x, y: 0, z: laidAt.z + by.z + band.hangs.z }
    const other = { x: band.other.x, y: 0, z: band.other.z }
    return bandBetween(band.leaves ? end : other, band.leaves ? other : end, band.width, 0, course).simple
  }
  const stands = { x: own.x - laidAt.x, z: own.z - laidAt.z }
  const keepWidth = bands.filter((band) => !thinner(band, stands))

  const drawn = inDrawing(sankey, laidAt)
  return {
    laid: drawn,
    at: (wanted, from, inColumn = false) => {
      const stood = { x: from.x - drawn.x, z: from.z - drawn.z }
      let by = { x: wanted.x - drawn.x, z: wanted.z - drawn.z }
      let stop: BarStop | undefined
      const near = { x: within(by.x, least.x, most.x), z: within(by.z, least.z, most.z) }
      if (near.x !== by.x || near.z !== by.z) [by, stop] = [near, { why: 'far' }]
      if (fed && by.x < fed.bound) [by, stop] = [{ x: fed.bound, z: by.z }, fed.stop]
      if (feeds && by.x > feeds.bound) [by, stop] = [{ x: feeds.bound, z: by.z }, feeds.stop]
      const other = under(by)
      if (other) {
        const asked = by
        const apart = (one: Vec2): number => Math.hypot(one.x - asked.x, one.z - asked.z)
        const free = [...beside(by, other, inColumn), stood].filter((one) => inRoom(one) && !under(one))
        by = free.reduce((nearest, one) => (apart(one) < apart(nearest) ? one : nearest), stood)
        stop = { why: 'beside', bar: other.id }
      }
      const thin = keepWidth.filter((band) => thinner(band, by))
      if (thin.length > 0) {
        const toward = by
        const part = (share: number): Vec2 => toHundredth({ x: stood.x + (toward.x - stood.x) * share, z: stood.z + (toward.z - stood.z) * share })
        let held = 0
        let past = 1
        for (let round = 0; round < BY_HAND.halvings; round++) {
          const half = (held + past) / 2
          if (thin.some((band) => thinner(band, part(half)))) past = half
          else held = half
        }
        const kept = part(held)
        by = held > 0 && !under(kept) && !keepWidth.some((band) => thinner(band, kept)) ? kept : stood
        stop = { why: 'thinner', band: thin[0].id }
      }
      return stop ? { place: toHundredth({ x: drawn.x + by.x, z: drawn.z + by.z }), stop } : { place: wanted }
    },
  }
}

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
 *
 * Where the laying did not end read as laid, every entry that says a place says whether this laying followed
 * it (`followed`): written with the bars, the Sankey is read as it lies here at every later asking.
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
      position: inDrawing(sankey, place),
      size: { width: thickness, depth: writtenLong(place), height: hundredth(byHand.get(bar)?.height ?? SANKEY_PICTURE.barHeight + step * (last - place.column)) },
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
  const followed = laid.readsAsLaid ? undefined : new Map([...laid.hand].map(([bar, says]) => [bar, says.followed]))
  return { bars, bands, ...(followed && { followed }), drop: laid.bands.length === 0 }
}
