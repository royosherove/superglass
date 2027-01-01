import { isSankey, readSankeys, sankeyHandOf, withSankey, withoutSankeys } from '../model/sankey'
import type { ArchDocument, DiagramContent, DocSettings, EdgeItem, ID, NodeItem, Sankey, SankeyHand, Vec2 } from '../model/types'
import { evenlyAt, hundredth, laidUnderHand, sameSankeyTables, sankeyLaid, sankeyLaidAs, sankeysForgotten, sankeysLaid, settledOf, stacksOf, type BandSettled, type BarSettled, type SankeyLaid } from './sankeyLaid'

/**
 * Keeps the Sankeys of a drawing true after an edit. Nobody sets the size of a bar or the slot of a band: an
 * edit changes an amount, removes a band or moves a bar, and this one step, the last of every edit, writes
 * what the layout then says (./sankeyLaid.ts) into the bars, the bands and the records.
 *
 * A bar stands by hand only where a hand put it: a drag that is held, the arrow keys and a row of its options
 * say so (`byHand`), and one function here (`leftByHand`) then works what the record says of the bar: where it
 * stands, and how tall. Every other edit that moves a
 * bar leaves the record as it is, and the bar is laid again. A bar that a hand lets go beside where its Sankey
 * would lay it is laid there: the release asks that once (`withLeftByHand`). Whether the place of an entry is followed is the
 * laying's to say: this step writes it beside the place, in the few Sankeys that are read by it (`withFollowed`).
 * While a hand holds bars where they cannot stay, their Sankey lies as it lay when the hand took hold: the
 * release puts the bars back, and until then no other bar and no band is laid elsewhere (`liesAsAtStart`).
 *
 * It costs nothing where it has nothing to do. A diagram without Sankeys is not read, and neither is one whose
 * shapes, connectors and Sankeys are the very tables that stood before the edit. Only what differs is written:
 * a drawing that is true comes back as the very object that was handed in.
 */

/** The three tables of a diagram that say its Sankeys. */
type Diagram = Pick<DiagramContent, 'nodes' | 'edges' | 'sankeys'>

const differs = (one: Vec2, other: Vec2): boolean => one.x !== other.x || one.z !== other.z

/** Whether a shape stands elsewhere than it stood, or taller or less tall: the two things that a hand sets of a bar. */
const setAnew = (stood: NodeItem, now: NodeItem): boolean => differs(stood.position, now.position) || stood.size.height !== now.size.height

function barDiffers(bar: NodeItem, { position, size, rotation, lift }: BarSettled): boolean {
  return differs(bar.position, position) || bar.size.width !== size.width || bar.size.depth !== size.depth || bar.size.height !== size.height || bar.rotation !== rotation || bar.lift !== lift
}

function bandDiffers(band: EdgeItem, { source, target, routing, back }: BandSettled): boolean {
  const endDiffers = (end: EdgeItem['source'], says: BandSettled['source']): boolean => end.side !== says.side || end.offset !== says.offset
  return endDiffers(band.source, source) || endDiffers(band.target, target) || band.routing !== routing || (back === true && band.back !== true)
}

/** The one step by which every one of these bars stands away from its place in `before`; undefined where they do not stand away by one same step, or by none. */
function oneStep(before: Diagram, bars: readonly NodeItem[]): Vec2 | undefined {
  let step: Vec2 | undefined
  for (const bar of bars) {
    const stood = Object.hasOwn(before.nodes, bar.id) ? before.nodes[bar.id] : undefined
    if (!stood) return undefined
    const moved = { x: hundredth(bar.position.x - stood.position.x), z: hundredth(bar.position.z - stood.position.z) }
    if (step && differs(step, moved)) return undefined
    step = moved
  }
  return step && (step.x !== 0 || step.z !== 0) ? step : undefined
}

/** The record with its corner one step on; undefined where the corner would stand past its bound. */
function carriedBy(sankey: Sankey, step: Vec2): Sankey | undefined {
  const record = { ...sankey, at: { x: hundredth(sankey.at.x + step.x), z: hundredth(sankey.at.z + step.z) } }
  return isSankey(record) ? record : undefined
}

/**
 * The record of a Sankey that was carried whole, with its corner where it was carried to: every one of its
 * bars stands away from its place before the edit by one same step, and the record still says the corner that
 * it said before (`recordBefore`). The step is in the corner alone: what the record says by hand stays as the
 * edit left it. Undefined in every other case, and where the corner would stand past its bound: the layout
 * then puts each bar where the record says.
 */
function carriedWhole(before: Diagram, { sankey, bars }: SankeyLaid, recordBefore: (id: ID) => Sankey | undefined): Sankey | undefined {
  const step = oneStep(before, bars)
  if (!step) return undefined
  const was = recordBefore(sankey.id)
  if (was?.id !== sankey.id || differs(was.at, sankey.at)) return undefined
  return carriedBy(sankey, step)
}

/** The diagram with the corner of every Sankey that was carried whole since `before` where it was carried to; `next` itself where none was. */
function withCarried<T extends Diagram>(before: Diagram, next: T): T {
  if (before.nodes === next.nodes) return next
  let read: ReturnType<typeof readSankeys> | undefined
  const recordBefore = (id: ID): Sankey | undefined => (read ??= readSankeys(before)).sankeyOf(id)
  let made = next
  for (const laid of sankeysLaid(next)) {
    const record = carriedWhole(before, laid, recordBefore)
    if (record) made = withSankey(made, record)
  }
  return made
}

/** How near a hand must put a bar for the layout to take it. */
export interface Reach {
  /** A bar that is put no further than this from its laid place, along the flow and across it, is laid again. */
  laid: number
  /** A bar that is put no further than this from the line of its column, past a neighbour, changes places with it. */
  lane: number
}

/** The lane of a column is this wide on each side of its line at the least. */
const LANE_LEAST = 8

/** The reach of a hand in a drawing: half the step on which a move lands (a step of the grid; one unit where nothing snaps to it), and the lane that wide at the least. */
export function reachOf({ snapToGrid, gridSize }: Pick<DocSettings, 'snapToGrid' | 'gridSize'>): Reach {
  const laid = (snapToGrid ? Math.max(1, gridSize) : 1) / 2
  return { laid, lane: Math.max(LANE_LEAST, laid) }
}

/** What is remembered of the drawing at the start of a gesture. */
interface Start {
  edges: Diagram['edges']
  /** Its table of Sankeys: known by what it is, never read. */
  table: object | undefined
  /** The same drawing with a table of Sankeys of its own. */
  own: Diagram
  /** Its Sankeys by their ids, read once where a step asks what they said (`saidAtStart`). */
  said?: ReadonlyMap<ID, Sankey>
}

const starts = new WeakMap<object, Start>()

/**
 * What is remembered of the drawing at the start of a gesture, and with it the drawing as the layout is asked at
 * every step (`own`): with a table of Sankeys of its own. The layout remembers one answer for a table of Sankeys,
 * and the drawing under the hand may still hold the very table of the start: asked with that one, each of the
 * two would make the layout forget the other.
 */
function atStart(start: Diagram): Start {
  const { nodes, edges, sankeys } = start
  let kept = starts.get(nodes)
  if (!kept || kept.edges !== edges || kept.table !== sankeys) starts.set(nodes, (kept = { edges, table: sankeys, own: { nodes, edges, sankeys: Object.assign({}, sankeys) } }))
  return kept
}

/** The Sankeys of the drawing at the start of a gesture by their ids: read once for all its steps. */
function saidAtStart(began: Start): ReadonlyMap<ID, Sankey> {
  if (began.said) return began.said
  const { sankeys } = readSankeys(began.own)
  return (began.said = new Map(sankeys.map((sankey) => [sankey.id, sankey])))
}

/** The middle of a bar where the layout lays it, as the settle step writes it into the drawing. */
function laidAt({ sankey, layout, hand }: SankeyLaid, bar: ID): Vec2 {
  const place = hand.get(bar)?.laid ?? layout.bars.get(bar)!
  return { x: hundredth(sankey.at.x + place.x), z: hundredth(sankey.at.z + place.z) }
}

/**
 * Whether a bar that is put at `z` across the flow, measured from the corner of the frame, stands past the middle of
 * a neighbour of its column as both are drawn, wherever their slots are. A neighbour that stands by hand aside of
 * the column, clear of the line of its bars, is not passed.
 */
export function pastANeighbour(laid: SankeyLaid, bar: ID, z: number): boolean {
  const { layout } = laid
  const { column } = layout.bars.get(bar)!
  const slot = evenlyAt(layout, bar)
  for (const [id, place] of layout.bars) {
    if (id === bar || place.column !== column || isAside(laid, id)) continue
    if (evenlyAt(layout, id) < slot !== place.z < z) return true
  }
  return false
}

/** Whether a bar stands by hand aside of its column, clear of the line of its bars. */
const isAside = ({ layout, hand, thickness }: SankeyLaid, bar: ID): boolean => hand.has(bar) && Math.abs(layout.bars.get(bar)!.x - hand.get(bar)!.laid.x) >= thickness

/** Where the even stack of its column has a bar that is put at `z` across the flow once it stands between the bars between which it is drawn there. */
function slotAsSeen(laid: SankeyLaid, bar: ID, z: number): number {
  const { layout, bars: inSankey } = laid
  const { bars, head, gap } = stacksOf({ bars: inSankey, layout }).get(layout.bars.get(bar)!.column)!
  const others = bars.filter((id) => id !== bar)
  const before = others.slice(0, others.findLastIndex((id) => (isAside(laid, id) ? evenlyAt(layout, id) : layout.bars.get(id)!.z) < z) + 1)
  return before.reduce((top, id) => top + layout.bars.get(id)!.length + gap, head) + layout.bars.get(bar)!.length / 2
}

/** Whether a bar that is put at `z` across the flow is seen on one side of a bar of its column in `laid` and lies on the other side of it in `now`. */
function liesAcross(laid: SankeyLaid, now: SankeyLaid, bar: ID, z: number): boolean {
  const { column } = laid.layout.bars.get(bar)!
  for (const [id, place] of laid.layout.bars) {
    if (id === bar || place.column !== column || isAside(laid, id)) continue
    if (place.z < z !== now.layout.bars.get(id)!.z < now.layout.bars.get(bar)!.z) return true
  }
  return false
}

/** The least step that a record says of a bar by hand: a hundredth, as every number of it is written. */
export const LEAST_STEP = 0.01

/** What a hand that moved bars of one Sankey leaves of it. */
interface LeftByHand {
  /** The bars that the hand set anew: moved, or made taller or less tall. */
  bars: readonly ID[]
  /** The record as the hand leaves it; null where a bar cannot be kept where it was put. */
  record: Sankey | null
  /** Whether the Sankey is carried: it lies as it lay at the start, its corner alone moved. */
  carried: boolean
  /** The bars that are laid again because the hand put them within reach of their laid place. */
  again: readonly ID[]
  /** The bars that the hand moved and that stand by hand where it put them. */
  placed: readonly ID[]
}

/** What a step has found of the bars that a hand moved, by asking their Sankey. */
interface Asked {
  /** The bars that their Sankey would lay out of reach of where the hand put them: they stand there by hand. */
  stays: ReadonlySet<ID>
  /** The bars that their Sankey may lay within reach of where the hand put them, though they stand out of reach of their laid place: they are laid again. */
  beside: ReadonlySet<ID>
  /** The bars that stand aside of their column and take the place in its order at which they are seen: their places are measured from their slots in that order. */
  asSeen?: ReadonlySet<ID>
}

/**
 * THE ONE WRITER OF A BAR BY HAND. From a Sankey as it lay at the start of a gesture (`laid`) and its bars
 * where the hand has them now (`held`), what the record says once the hand lets go. It never reads what the
 * record under the hand says: asked again at a later step of the same gesture, or with its own answer, it
 * answers the same.
 *
 * - Every bar moved by one same step: the Sankey is carried, its corner moves and no bar stands by hand.
 * - One bar alone, put in the lane of its column past the middle of a neighbour: it changes places with it.
 *   The record no longer says the bar along or across, and the layout reads the order from where it was put.
 * - A bar put within reach of its laid place is laid again: the record no longer says it along or across.
 *   So is a bar of `asked.beside`, wherever it was put. Not a bar of `asked.stays`: its Sankey would lay it out
 *   of reach of where the hand put it, so it stands there.
 * - Every other bar that moved stands where it was put: the record says how far that is from its laid place,
 *   and the least step across the flow for a bar that stays exactly on its place in the even stack.
 *
 * - A bar that the hand made taller or less tall stands that tall: the record says the height. A bar that it
 *   did not move stays along and across as the record said it; one that it moved keeps the height that was said.
 * - The entry of a bar that the hand set anew no longer says whether its place is followed: the laying of the
 *   bar where the hand has it says that anew (`withFollowed`).
 *
 * Undefined where the hand set no bar anew and where the drawing under the hand no longer holds the Sankey or
 * one of its bars. With `byHand` only those shapes count as moved by the hand: a
 * bar that stands elsewhere and is none of them is left to the layout.
 */
function leftByHand(start: Diagram, held: Diagram, laid: SankeyLaid, reach: Reach, byHand?: ReadonlySet<ID>, asked?: Asked): LeftByHand | undefined {
  const { sankey } = laid
  const bars: NodeItem[] = []
  for (const { id } of laid.bars) {
    if (!Object.hasOwn(held.nodes, id)) return undefined
    bars.push(held.nodes[id])
  }
  const inHand = bars.filter((bar) => byHand?.has(bar.id) !== false && setAnew(start.nodes[bar.id], bar))
  if (inHand.length === 0) return undefined
  const ids = inHand.map((bar) => bar.id)
  const moved = new Set(inHand.filter((bar) => differs(bar.position, start.nodes[bar.id].position)))
  const step = oneStep(start, bars)
  if (step) return { bars: ids, record: carriedBy(sankey, step) ?? null, carried: true, again: [], placed: [] }

  const hands = new Map(Object.entries(sankey.hand ?? {}))
  const again: ID[] = []
  const placed: ID[] = []
  /**
   * How far a bar that the hand moved stands from its place in the even stack of its column, which the pull
   * does not move; nothing where it changes places and where it is laid again: put within reach of where the
   * Sankey lays it now, or named as laid beside where it was put.
   */
  const awayFromLaid = ({ id, position }: NodeItem): Partial<Vec2> => {
    const from = laidAt(laid, id)
    const now = { x: hundredth(position.x - from.x), z: hundredth(position.z - from.z) }
    if (moved.size === 1 && Math.abs(now.x) <= reach.lane && pastANeighbour(laid, id, position.z - sankey.at.z)) return {}
    const isNear = asked?.beside.has(id) === true || (Math.abs(now.x) <= reach.laid && Math.abs(now.z) <= reach.laid)
    if (isNear && !asked?.stays.has(id)) {
      again.push(id)
      return {}
    }
    placed.push(id)
    const slot = asked?.asSeen?.has(id) ? slotAsSeen(laid, id, position.z - sankey.at.z) : evenlyAt(laid.layout, id)
    const across = hundredth(position.z - hundredth(sankey.at.z + slot))
    // A record cannot say a step of nought: a bar that stays exactly on its place in the even stack says the least step.
    return { x: now.x, z: now.x === 0 && across === 0 ? LEAST_STEP : across }
  }
  for (const bar of inHand) {
    const { id, size } = bar
    const said = hands.get(id)
    const { x, z } = moved.has(bar) ? awayFromLaid(bar) : (said ?? {})
    const says = sankeyHandOf({ x, z, height: size.height !== start.nodes[id].size.height ? hundredth(size.height) : said?.height })
    if (says === null) return { bars: ids, record: null, carried: false, again: [], placed: [] }
    if (says) hands.set(id, says)
    else hands.delete(id)
  }
  const { hand: _before, ...rest } = sankey
  const record: Sankey = hands.size > 0 ? { ...rest, hand: Object.fromEntries(hands) } : rest
  return { bars: ids, record: isSankey(record) ? record : null, carried: false, again, placed }
}

/** Whether two records say one corner and the same of every bar by hand: its place, its height and whether its place is followed. */
function sameByHand(one: Sankey, other: Sankey): boolean {
  if (differs(one.at, other.at)) return false
  const said = one.hand ?? {}
  const says = other.hand ?? {}
  const bars = Object.keys(said)
  return bars.length === Object.keys(says).length && bars.every((bar) => Object.hasOwn(says, bar) && said[bar].x === says[bar].x && said[bar].z === says[bar].z && said[bar].height === says[bar].height && said[bar].followed === says[bar].followed)
}

/** A record with the corner and the bars by hand of another: what a hand writes of a Sankey, and nothing else of it. */
function withByHandOf(stands: Sankey, { at, hand }: Sankey): Sankey {
  const { hand: _before, ...rest } = stands
  return { ...rest, at, ...(hand && { hand }) }
}

/**
 * The diagram in which no Sankey says a place or a height by hand, or a column, for a shape that is no bar of
 * it: what the record says of a bar that was removed, or whose last band was, goes with it, and the last entry
 * takes its key along. `next` itself where every entry is of a bar.
 */
function withBarsByHandAlone<T extends Diagram>(next: T): T {
  let made = next
  for (const { sankey, bars } of sankeysLaid(next)) {
    if (!sankey.hand && !sankey.columns) continue
    const own = new Set(bars.map((bar) => bar.id))
    const ofBars = <Said>(said: Record<ID, Said> = {}): { kept: [ID, Said][]; all: boolean } => {
      const kept = Object.entries(said).filter(([shape]) => own.has(shape))
      return { kept, all: kept.length === Object.keys(said).length }
    }
    const [columns, hand] = [ofBars(sankey.columns), ofBars(sankey.hand)]
    if (columns.all && hand.all) continue
    const { columns: _columns, hand: _hand, ...rest } = sankey
    made = withSankey(made, { ...rest, ...(columns.kept.length > 0 && { columns: Object.fromEntries(columns.kept) }), ...(hand.kept.length > 0 && { hand: Object.fromEntries(hand.kept) }) })
  }
  return made
}

/**
 * The record of a Sankey with what its laying followed in the entry of each of these bars, which all say a
 * place by hand in it; the record itself where every entry says so already.
 */
function withFollowed(sankey: Sankey, followed: ReadonlyMap<ID, boolean>): Sankey {
  const said = sankey.hand
  if (!said || [...followed].every(([bar, yes]) => said[bar].followed === yes)) return sankey
  const entries = Object.entries(said).map(([bar, entry]): [ID, SankeyHand] => [bar, followed.has(bar) ? { ...entry, followed: followed.get(bar) } : entry])
  return { ...sankey, hand: Object.fromEntries(entries) }
}

/** How often a release lays a Sankey in hand at the most after its first laying, however many of its bars the hand moved. */
const RELEASE_LAYINGS_MORE = 3

/** What a hand leaves of one Sankey in hand, with the Sankey as it lay at the start and its record under the hand. */
interface Left extends LeftByHand {
  laid: SankeyLaid
  stands: Sankey
}

/**
 * Whether the drawing under the hand differs from the start in nothing of a Sankey in hand but the bars that the
 * hand set anew: the very connectors, every other bar the very shape, and a record that says the same of
 * everything that no hand writes. The Sankey then lies as at the start but for those bars.
 */
function liesAsAtStart(start: Diagram, held: Diagram, { laid, stands, bars }: Left): boolean {
  if (held.edges !== start.edges) return false
  const { at: _corner, hand: _said, ...stood } = laid.sankey
  const { at: _at, hand: _hand, ...says } = stands
  const words = Object.keys(stood) as (keyof typeof stood)[]
  if (words.length !== Object.keys(says).length || words.some((word) => stood[word] !== says[word])) return false
  const inHand = new Set(bars)
  return laid.bars.every(({ id }) => inHand.has(id) || held.nodes[id] === start.nodes[id])
}

/** Whether the layout follows every place by hand of the bars that were moved, and every one that it followed at the start. */
function followedAsSet(start: SankeyLaid, now: SankeyLaid | undefined, moved: readonly ID[]): boolean {
  if (!now) return false
  const inHand = new Set(moved)
  for (const [bar, place] of now.hand) if (!place.followed && (inHand.has(bar) || start.hand.get(bar)?.followed === true)) return false
  return true
}

/**
 * The diagram as a hand that moved bars leaves its Sankeys: `held` with the record of each Sankey of which a
 * bar stands at another place than in `start`, or taller or less tall, as the one writer says it (`leftByHand`), and with the corner
 * and the bars by hand of the start in every other one, so the way that a hand took to a place never shows.
 * Only the Sankeys in hand are laid, as they lay at the start, once for all the steps of a gesture; a gesture
 * that moved no bar lays none. A step reads the drawing under the hand once, and asks the layout once more for
 * each Sankey of which some bars moved, all of them with one table; a Sankey that is carried is not asked.
 * A bar that would be laid again stays by hand where that laying has it out of reach of where the hand put it,
 * so no bar travels from under a hand: the writer and the layout are then asked once more with that bar named.
 *
 * With `release` a bar that would stand by hand beside where its Sankey lays it is laid there. The bars that
 * stand by hand on the line of their column, where alone a Sankey lays a bar, are asked once: the writer names
 * them as laid again, and the laying of that record keeps each that it has within reach of where the hand put
 * it. Only in a Sankey of which a bar that the hand moved stood by hand at the start: every other one would lay
 * them where they lay then. A release lays a Sankey `RELEASE_LAYINGS_MORE` times more at the most: in its last
 * laying every bar that would still be laid again stands by hand where it was put. One bar that is put aside of
 * its column keeps its place in the order of it, unless it would then lie on another side of a neighbour than it
 * is seen: where a laying is left, it takes the place at which it is seen. In the line of its column, where the
 * others have no room on the sides of it on which they are seen, it cannot be kept there.
 *
 * Where a bar cannot be kept where it was put (a place past the bound, one that the layout does not follow,
 * one that ends the place by hand of another bar, one that lays a neighbour across it), the record says what it said at the start, and with
 * `release` the bars that the hand moved stand where they stood. Without it they stay under the hand, and
 * whoever asks the layout for the drawing that comes back is answered with the Sankey as it lay at the start,
 * which is at hand: every other bar where it stands, every band where it hung, those of the bars in hand
 * too. Not where something else of the Sankey changed since the start (`liesAsAtStart`): that drawing is laid
 * as it stands. `held` itself where nothing differs.
 * `byHand` names the shapes that the hand moved, where other steps moved shapes between `start` and `held` too;
 * without it every shape that stands elsewhere was moved by the hand.
 */
function withLeftByHand<T extends Diagram>(start: Diagram, held: T, reach: Reach, release: boolean, byHand?: ReadonlySet<ID>): T {
  if (start.nodes === held.nodes) return held
  const began = atStart(start)
  const asked = began.own
  const inHand = new Map<ID, SankeyLaid>()
  for (const [id, bar] of Object.entries(held.nodes)) {
    const stood = Object.hasOwn(start.nodes, id) ? start.nodes[id] : undefined
    if (!stood || stood === bar || byHand?.has(id) === false || !setAnew(stood, bar)) continue
    const laid = sankeyLaid(asked, id)
    if (laid) inHand.set(laid.sankey.id, laid)
  }

  const { sankeys: table } = held
  if (inHand.size === 0 && table === began.table) return held
  const under = readSankeys(held)
  /** `held` with a record for each Sankey in hand, where the record under the hand does not say the same. */
  const withRecords = (lefts: readonly Left[], record: (left: Left) => Sankey): T => {
    let made = held
    for (const left of lefts) if (!sameByHand(left.stands, record(left))) made = withSankey(made, withByHandOf(left.stands, record(left)))
    return made
  }
  /** What the hand leaves of each Sankey in hand, the drawing with those records, and each Sankey that is not carried as its record lays it. */
  const leaves = (asked?: Asked) => {
    const lefts: Left[] = []
    for (const laid of inHand.values()) {
      const stands = under.sankeyOf(laid.sankey.id)
      const left = stands && leftByHand(start, held, laid, reach, byHand, asked)
      if (stands && left) lefts.push({ ...left, laid, stands })
    }
    const written = withRecords(lefts, ({ record, laid }) => record ?? laid.sankey)
    const lies = new Map(lefts.flatMap((left) => (left.carried || !left.record ? [] : [[left, sankeyLaid(written, left.laid.sankey.id)]])))
    return { lefts, written, lies }
  }
  /** Whether a Sankey lays a bar further from where the hand has it than the hand reaches. */
  const outOfReach = (lies: SankeyLaid | undefined, bar: ID): boolean => {
    if (!lies) return false
    const at = laidAt(lies, bar)
    const { position } = held.nodes[bar]
    return Math.abs(hundredth(position.x - at.x)) > reach.laid || Math.abs(hundredth(position.z - at.z)) > reach.laid
  }
  /** The bars that stand by hand on the line of their column, in the Sankeys of which a bar that the hand moved stood by hand at the start. */
  const onTheLine = (lefts: readonly Left[]): Set<ID> => {
    const bars = new Set<ID>()
    for (const { laid, placed, again } of lefts) {
      if (![...placed, ...again].some((bar) => laid.hand.has(bar))) continue
      for (const bar of placed) if (Math.abs(hundredth(held.nodes[bar].position.x - laidAt(laid, bar).x)) <= reach.laid) bars.add(bar)
    }
    return bars
  }
  /** Whether the one bar that the hand moved would lie by hand past a bar of its column that it is not seen to pass, or not past one that it is. */
  const passesUnseen = ({ laid, placed, bars }: Left, now: SankeyLaid | undefined): boolean => {
    const [bar] = placed
    return now?.hand.get(bar)?.followed === true && placed.length === 1 && bars.length === 1 && liesAcross(laid, now, bar, held.nodes[bar].position.z - laid.sankey.at.z)
  }
  let leaving = leaves()
  const stays = new Set<ID>()
  const beside = release ? onTheLine(leaving.lefts) : new Set<ID>()
  let more = 0
  if (beside.size > 0) {
    leaving = leaves({ stays, beside })
    more++
  }
  // Each round names one bar more at the least, so the rounds end; a release ends them at its bound.
  for (;;) {
    const { lefts, lies } = leaving
    const far = lefts.flatMap((left) => left.again.filter((bar) => outOfReach(lies.get(left), bar)))
    if (far.length === 0) break
    const last = release && ++more === RELEASE_LAYINGS_MORE
    for (const bar of last ? lefts.flatMap((left) => left.again) : far) stays.add(bar)
    leaving = leaves({ stays, beside })
    if (last) break
  }
  const across = (now: typeof leaving, aside: boolean): Left[] => now.lefts.filter((left) => passesUnseen(left, now.lies.get(left)) && isAside(now.lies.get(left)!, left.placed[0]) === aside)
  if (release && more < RELEASE_LAYINGS_MORE) {
    const aside = across(leaving, true)
    if (aside.length > 0) {
      const seen = leaves({ stays, beside, asSeen: new Set(aside.map(({ placed }) => placed[0])) })
      if (across(seen, true).length === 0 && seen.lefts.every((left) => left.carried || followedAsSet(left.laid, seen.lies.get(left), left.bars))) leaving = seen
    }
  }
  const { lefts, written, lies } = leaving
  const back = new Set(lefts.filter((left) => !left.record || !followedAsSet(left.laid, left.carried ? left.laid : lies.get(left), left.bars)))
  if (release) for (const left of across(leaving, false)) back.add(left)
  let made = back.size === 0 ? written : withRecords(lefts, (left) => (back.has(left) ? left.laid.sankey : left.record!))
  let nodes: Diagram['nodes'] | undefined
  if (release) {
    for (const { bars } of back) {
      nodes ??= { ...held.nodes }
      for (const bar of bars) nodes[bar] = { ...nodes[bar], position: start.nodes[bar].position }
    }
  }
  // A Sankey that is not in hand says the corner and the bars by hand of the start: a hand that brought its
  // bars back to where they stood leaves nothing of what an earlier step of the same gesture said of them.
  if (table !== began.table) {
    const said = saidAtStart(began)
    const { sankeys: records } = under
    for (const stands of records) {
      const stood = inHand.has(stands.id) ? undefined : said.get(stands.id)
      if (stood && stood !== stands && !sameByHand(stands, stood)) made = withSankey(made, withByHandOf(stands, stood))
    }
  }
  if (release) return nodes ? { ...made, nodes } : made
  for (const left of lefts) {
    if (left.carried || !liesAsAtStart(start, held, left)) continue
    const now = back.has(left) ? undefined : lies.get(left)
    sankeyLaidAs(made, now ? laidUnderHand(left.laid, now, new Set(left.bars)) : left.laid)
  }
  return made
}

/**
 * One diagram with its Sankeys settled: `next` itself where nothing differs. `before` is the same diagram as it
 * stood before the edit; without it nothing is taken as carried. With `byHand` a hand moved the bars that stand
 * elsewhere than before (those of `moved` alone, where it is given), and they stay as the one writer says
 * (`leftByHand`).
 *
 * The layout forgets what it remembered for these tables first, so it answers for them as they are now even
 * where they were changed in place since somebody last asked with them (the operations change their copy of a
 * drawing in place). What it then works stays remembered for whoever asks after the edit.
 *
 * A Sankey whose laying did not end read as laid gets what that laying followed into its record
 * (`withFollowed`), once the bars and bands of every Sankey were asked: a record that changes is laid anew, and
 * until then no bar stands where it was laid.
 */
function settled<T extends Diagram>(before: Diagram | undefined, next: T, byHand?: Reach, moved?: ReadonlySet<ID>): T {
  if (before && sameSankeyTables(before, next)) return next
  sankeysForgotten(next)
  const asked = withBarsByHandAlone(before ? withCarried(before, byHand ? withLeftByHand(before, next, byHand, true, moved) : next) : next)

  let nodes = asked.nodes
  let edges = asked.edges
  const gone: ID[] = []
  const records: Sankey[] = []
  for (const { sankey } of sankeysLaid(asked)) {
    const says = settledOf(asked, sankey.id)
    if (!says) continue
    if (says.drop) gone.push(sankey.id)
    else if (says.followed) {
      const record = withFollowed(sankey, says.followed)
      if (record !== sankey) records.push(record)
    }
    for (const [bar, lies] of says.bars) {
      if (!barDiffers(nodes[bar], lies)) continue
      if (nodes === asked.nodes) nodes = { ...nodes }
      nodes[bar] = { ...nodes[bar], ...lies }
    }
    for (const [band, lies] of says.bands) {
      if (!bandDiffers(edges[band], lies)) continue
      if (edges === asked.edges) edges = { ...edges }
      const { source, target, ...rest } = lies
      edges[band] = { ...edges[band], ...rest, source: { ...edges[band].source, ...source }, target: { ...edges[band].target, ...target } }
    }
  }
  let written = nodes === asked.nodes && edges === asked.edges ? asked : { ...asked, nodes, edges }
  for (const record of records) written = withSankey(written, record)
  if (gone.length === 0) return written
  // A Sankey without a band is none: its record goes, and a connector that still names it is a plain connector.
  const without = withoutSankeys(written, gone)
  return Object.keys(edges).some((id) => without.edges[id] !== edges[id]) ? without : { ...without, edges }
}

/** Whether the tables at the top of two documents are those of one diagram: the one that is open in both. */
const sameOpen = (prev: ArchDocument | undefined, next: ArchDocument): prev is ArchDocument => prev !== undefined && (prev.openDiagramId ?? null) === (next.openDiagramId ?? null)

/**
 * The drawing while a hand holds bars of a Sankey of the open diagram: `held` with what the record of that
 * Sankey says of them once the hand lets go (`leftByHand`), so that the bands and the words of a bar, which ask
 * the layout, go with it at every step. `start` is the drawing as it stood when the hand took hold. Nothing
 * else is written: the places and the sizes follow once, at release (`withSankeysSettled` with `byHand`).
 * Where the bars cannot stay, the record says what it said at the start and the layout answers for the
 * drawing as the Sankey lay then, until the hand lets go. Where they can stay, every bar out of hand is laid
 * where it stood (`laidUnderHand`): the pull lays those about the bars in hand at release.
 * `moved` names the shapes that the hand moved, where steps that are no hand's moved shapes since `start` too.
 * `held` itself where nothing differs.
 */
export function withBarsInHand<T extends ArchDocument>(start: ArchDocument, held: T, moved?: ReadonlySet<ID>): T {
  return sameOpen(start, held) ? withLeftByHand(start, held, reachOf(held.settings), false, moved) : held
}

/**
 * The drawing with every Sankey as its layout says it, in the diagram that is open and in every other diagram
 * of the document. `prev` is the drawing before the edit; a drawing that was opened has none, and every Sankey
 * of it is settled once.
 *
 * Into each bar: its place, its size, no turn, and its height on the staircase. Into each band: the side and
 * the place at which it leaves and arrives, its curved course, and the mark that it goes back where the layout
 * newly took it as the return of a ring. Into the record: its corner, where the whole Sankey was carried,
 * no word by hand and no column of a shape that is no bar of it any more, and beside each place by hand
 * whether it is followed, in a Sankey whose record says that already or whose laying did not end read as
 * laid: no other Sankey gets it. A record without a band is left out. Numbers are written to a hundredth.
 *
 * With `byHand` the edit is a hand's: a drag that was let go, or an arrow key. A bar of the open diagram that
 * it moved stays where it was put, and the record says so (`leftByHand`). Without it such a bar is laid again.
 * Where the edit holds steps that are no hand's as well, `byHand` is the shapes that the hand moved: every
 * other bar is laid again.
 *
 * `laidAs` holds the diagrams, by their ids and `null` for the one at the top, whose Sankeys the caller laid
 * itself since `prev`, each as it was last laid (a batch of operations lays them after an operation that
 * changes one): there the bars stand where the records put them, so a Sankey is taken as carried only where
 * every bar stands one same step from where it was last laid.
 *
 * `next` itself comes back where nothing differs, so a second pass changes nothing; otherwise a document of
 * its own, in which only the tables that hold a changed item are new.
 */
export function withSankeysSettled<T extends ArchDocument>(prev: ArchDocument | undefined, next: T, byHand: boolean | ReadonlySet<ID> = false, laidAs?: ReadonlyMap<ID | null, Diagram>): T {
  // The tables at the top are those of the diagram that is open: they say the same diagram only while it stays open.
  const open = sameOpen(prev, next) ? prev : undefined
  let made = settled((open && laidAs?.get(next.openDiagramId ?? null)) ?? open, next, byHand ? reachOf(next.settings) : undefined, typeof byHand === 'boolean' ? undefined : byHand)
  const { trail, diagrams } = next
  if (trail && trail !== prev?.trail) {
    const frames = trail.map((frame, at) => settled(prev?.trail?.[at]?.diagramId === frame.diagramId ? prev.trail[at] : undefined, frame))
    if (frames.some((frame, at) => frame !== trail[at])) made = { ...made, trail: frames }
  }
  if (diagrams && diagrams !== prev?.diagrams) {
    let inside: typeof diagrams | undefined
    for (const id of Object.keys(diagrams)) {
      const diagram = settled(laidAs?.get(id) ?? (prev?.diagrams && Object.hasOwn(prev.diagrams, id) ? prev.diagrams[id] : undefined), diagrams[id])
      if (diagram !== diagrams[id]) (inside ??= { ...diagrams })[id] = diagram
    }
    if (inside) made = { ...made, diagrams: inside }
  }
  return made
}
