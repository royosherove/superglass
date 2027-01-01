import { SANKEY_LIMITS } from '../model/sankey'
import { SANKEY_PICTURE } from '../model/sankeyStyle'
import type { Vec2 } from '../model/types'

/**
 * Where a Sankey lies: from the amounts of its bands to the places of its bars and bands. The one place for it:
 * whoever stores or draws a Sankey stores or draws what this file lays.
 *
 * The flow runs toward +x. A place is measured from the corner of the Sankey's frame: `x` along the flow, `z`
 * across it. Plain values come in and plain values go out; an id is only ever a key of a `Map`.
 *
 * The steps, in their order:
 * 1. Bands that go back. A band marked `back` goes back. The other bands are walked depth first; a band that
 *    arrives at a bar on the path being walked closes a ring, and of that ring the band of the smallest amount
 *    goes back.
 * 2. Columns. A bar that no forward band feeds stands in column 0, every other bar one column after the
 *    farthest of its feeders, and a bar that is fed and feeds nothing in the last column.
 * 3. One scale for the whole Sankey, so that the fullest column fits the room across.
 * 4. Places. The columns stand evenly along the frame; each is stacked in the order in which its bars stand,
 *    with a gap, and centred across the frame. Asked to pull, a few rounds then move each bar across the flow
 *    toward where its bands run level, in its order and inside the frame, and the places of the smallest slant
 *    seen stand. A chain, in which every column holds one bar, is not pulled: it keeps its form about the middle.
 *    A bar that a hand holds stays where it stands, with its slot of the stack kept free, and the other bars are
 *    pulled toward where their bands run level with it.
 * 5. Slots. On each side of a bar its bands are stacked from the bar's top, edge to edge.
 *
 * The layout never changes the order of a column by itself, so the layout of its own answer is that answer.
 */
export const SANKEY_LAYOUT_RULES = {
  /** The most columns: a bar past the last one stands in the last. */
  columns: SANKEY_LIMITS.columns,
  /** No bar is shorter than this, so that a bar through which nothing flows is still seen. */
  leastBar: SANKEY_PICTURE.leastBar,
  /** No amount is larger than this; a larger one counts as nought, as one that is no number does. */
  mostAmount: SANKEY_LIMITS.amount,
  /** The gap between two bars of a column, as a share of the room across ... */
  gapShare: 0.03,
  /** ... never under this ... */
  leastGap: 8,
  /** ... and never over this. */
  mostGap: 24,
  /** All the gaps of one column take no more than this share of the room across: a fuller column has smaller gaps. */
  gapsShare: 0.4,
  /**
   * The amounts of a column have at least this share of the room across, however many gaps and bars of nought
   * stand in it: such a column then stands out of the frame, and the scale stays above nought.
   */
  leastRoomShare: 0.1,
  /** The rounds of the pull: in each the bars are pulled once by what feeds them and once by what they feed ... */
  pullRounds: 6,
  /** ... in the first round the whole way to where their bands run level ... */
  pullShare: 1,
  /** ... and in each later round this share of the way of the round before. */
  pullShrinks: 0.8,
} as const

export interface SankeyBarIn {
  id: string
  /** How thick the bar is along the flow. */
  thickness: number
  /** Where the bar stands across the flow now. The bars of a column keep this order; left out: the order made. */
  stands?: number
  /** The column that a person or an agent set. */
  column?: number
}

export interface SankeyBandIn {
  id: string
  /** The id of the bar it leaves ... */
  from: string
  /** ... and of the bar it reaches. */
  to: string
  amount: number
  /** This band is the return of its ring. */
  back?: boolean
}

/** A bar that a hand holds: how far from where the even stack lays it, along the flow and across it. */
export interface SankeyBarHeld extends Vec2 {
  /** Aside of its column: whether the bar next above it is pulled no further down than the middle of this one ... */
  above?: boolean
  /** ... and the bar next below it no further up. */
  below?: boolean
}

export interface SankeyLayoutIn {
  /** The bars, in the order made. */
  bars: readonly SankeyBarIn[]
  /** The bands, in the order made. */
  bands: readonly SankeyBandIn[]
  /** The frame's length along the flow ... */
  along: number
  /** ... and its room across it. */
  across: number
  /**
   * Pull each bar across the flow toward where its bands run level, as far as its column lets it: fewer bands
   * then cross the picture on a long slant. Left out, and in a chain of one bar a column: each column is one even
   * stack in the middle of the frame.
   */
  pulled?: boolean
  /**
   * Asked to pull: the bars that a hand holds, each with how far from where the even stack lays it, along the
   * flow and across it. It is asked once, with the Sankey as the even stack lays it. A bar that is held is
   * answered at that place of the stack, which stays its own, and the other bars are pulled toward where their
   * bands run level with it as it stands.
   */
  held?: (evenly: SankeyLayout) => ReadonlyMap<string, SankeyBarHeld>
}

/** What the layout says beside the places. Every list is in the order made, but `taken`: the order taken. */
export interface SankeyNotes {
  /** The bands that the walk newly took as the return of a ring. */
  taken: string[]
  /** The bars whose column by hand was not kept: it is not right of the bar's feeders, or is no column. */
  notKept: string[]
  /** The bars that stand in the last column because there are no more columns. */
  pastLast: string[]
  /** The bands that are no bands: of a bar that is not there, from a bar to itself, or of an id seen before. */
  leftOut: string[]
}

export interface SankeyColumns extends SankeyNotes {
  /** The column of each bar. */
  column: Map<string, number>
  /** The bands that go back: those marked and those newly taken. */
  back: Set<string>
}

export interface SankeyBarPlace {
  column: number
  /** The middle of the bar. */
  x: number
  z: number
  /** How long the bar is across the flow. */
  length: number
  /** What comes into the bar and what goes out of it; the bar is as long as the larger of the two. */
  in: number
  out: number
}

export interface SankeyBandPlace {
  /** How wide the band is: its amount by the scale. */
  width: number
  back: boolean
  /** The middle of its slot on the east edge of the bar it leaves ... */
  from: Vec2
  /** ... and on the west edge of the bar it reaches. */
  to: Vec2
}

export interface SankeyLayout extends SankeyNotes {
  bars: Map<string, SankeyBarPlace>
  bands: Map<string, SankeyBandPlace>
  /** Units of length for one unit of amount; `null` where nothing flows, or what flows is too small for a finite scale to show. */
  scale: number | null
  /** How many bands of an amount above nought are thinner than 1. */
  thin: number
  /** Asked to pull: the middle of each bar across the flow in the even stack, where the pull began. */
  evenly?: Map<string, number>
}

/** A band as the steps read it: its bars by their number in the order made. */
interface Band {
  id: string
  from: number
  to: number
  amount: number
  /** Its number in the order made. */
  made: number
  back: boolean
}

interface Drawing {
  bars: SankeyBarIn[]
  bands: Band[]
  leftOut: string[]
}

const RULES = SANKEY_LAYOUT_RULES

const lengthOr0 = (value: number): number => (Number.isFinite(value) && value > 0 ? value : 0)

const amountOf = (value: number): number => (value <= RULES.mostAmount ? lengthOr0(value) : 0)

const lists = <T>(count: number): T[][] => Array.from({ length: count }, () => [])

/** The largest of numbers that are none below nought; nought where there is none. */
function largestOf(values: readonly number[]): number {
  let largest = 0
  for (const value of values) largest = Math.max(largest, value)
  return largest
}

/** The bars and the bands that are bands, each once. */
function drawingOf(barsIn: readonly SankeyBarIn[], bandsIn: readonly SankeyBandIn[]): Drawing {
  const numberOf = new Map<string, number>()
  const bars: SankeyBarIn[] = []
  for (const bar of barsIn) {
    if (numberOf.has(bar.id)) continue
    numberOf.set(bar.id, bars.length)
    bars.push(bar)
  }
  const seen = new Set<string>()
  const bands: Band[] = []
  const leftOut: string[] = []
  for (const band of bandsIn) {
    const from = numberOf.get(band.from)
    const to = numberOf.get(band.to)
    if (from === undefined || to === undefined || from === to || seen.has(band.id)) {
      leftOut.push(band.id)
      continue
    }
    seen.add(band.id)
    bands.push({ id: band.id, from, to, amount: amountOf(band.amount), made: bands.length, back: band.back === true })
  }
  return { bars, bands, leftOut }
}

/** Of two bands of a ring, the one that goes back sooner: the smaller amount, then the one made later. */
const goesBackSooner = (band: Band, than: Band): boolean => band.amount < than.amount || (band.amount === than.amount && band.made > than.made)

const UNSEEN = 0
const ON_PATH = 1
const WALKED = 2

/**
 * Step 1: marks the return of every ring among the forward bands and answers the bands newly marked.
 *
 * The walk begins at each bar that no forward band feeds, in the order made, and then at each bar not reached
 * yet, in the order made: where every bar is fed, that is the bar made first. Once a band of the path is taken
 * as a return, the walk forgets what it reached through that band and goes on from the bar the band leaves, as
 * if the band had never been there.
 */
function returnsTaken(count: number, bands: Band[]): Band[] {
  const leaving = lists<Band>(count)
  const fed = new Uint8Array(count)
  for (const band of bands) {
    if (band.back) continue
    leaving[band.from].push(band)
    fed[band.to] = 1
  }
  const state = new Uint8Array(count)
  const placeOnPath = new Int32Array(count)
  /** The path being walked: each bar with the band it was reached by, the next of its bands to take, and how many bars had been entered before it. */
  const path: { bar: number; via: Band | null; next: number; entered: number }[] = []
  const entered: number[] = []
  const taken: Band[] = []

  const enter = (bar: number, via: Band | null) => {
    state[bar] = ON_PATH
    placeOnPath[bar] = path.length
    path.push({ bar, via, next: 0, entered: entered.length })
    entered.push(bar)
  }
  const forgetFrom = (place: number) => {
    for (let i = path[place].entered; i < entered.length; i++) state[entered[i]] = UNSEEN
    entered.length = path[place].entered
    path.length = place
  }
  const closeRing = (closing: Band) => {
    let back = closing
    let place = path.length
    for (let i = placeOnPath[closing.to] + 1; i < path.length; i++) {
      const via = path[i].via!
      if (goesBackSooner(via, back)) {
        back = via
        place = i
      }
    }
    back.back = true
    taken.push(back)
    if (place < path.length) forgetFrom(place)
  }
  const walkFrom = (start: number) => {
    enter(start, null)
    while (path.length > 0) {
      const step = path[path.length - 1]
      const band = leaving[step.bar][step.next++]
      if (!band) {
        state[step.bar] = WALKED
        path.pop()
      } else if (!band.back) {
        if (state[band.to] === UNSEEN) enter(band.to, band)
        else if (state[band.to] === ON_PATH) closeRing(band)
      }
    }
  }

  for (let bar = 0; bar < count; bar++) if (!fed[bar]) walkFrom(bar)
  for (let bar = 0; bar < count; bar++) if (state[bar] === UNSEEN) walkFrom(bar)
  return taken
}

const isColumn = (value: number): boolean => Number.isInteger(value) && value >= 0 && value < RULES.columns

/** Step 2: the column of each bar, once no ring is left among the forward bands. */
function columnsOf(bars: SankeyBarIn[], bands: Band[]): { column: number[]; notKept: number[]; pastLast: number[] } {
  const count = bars.length
  const feeds = lists<number>(count)
  const waitsFor = new Int32Array(count)
  const fed = new Uint8Array(count)
  for (const band of bands) {
    if (band.back) continue
    feeds[band.from].push(band.to)
    waitsFor[band.to]++
    fed[band.to] = 1
  }
  /** The column of the farthest feeder of each bar; -1 where nothing feeds it. */
  const farthest = new Int32Array(count).fill(-1)
  const column = new Array<number>(count).fill(0)
  const byHand = new Uint8Array(count)
  const notKept: number[] = []
  const ready: number[] = []
  for (let bar = 0; bar < count; bar++) if (waitsFor[bar] === 0) ready.push(bar)
  for (let i = 0; i < ready.length; i++) {
    const bar = ready[i]
    const set = bars[bar].column
    if (set !== undefined && isColumn(set) && set > farthest[bar]) byHand[bar] = 1
    else if (set !== undefined) notKept.push(bar)
    column[bar] = byHand[bar] ? set! : farthest[bar] + 1
    for (const to of feeds[bar]) {
      farthest[to] = Math.max(farthest[to], column[bar])
      if (--waitsFor[to] === 0) ready.push(to)
    }
  }
  const last = Math.min(largestOf(column), RULES.columns - 1)
  const pastLast: number[] = []
  for (let bar = 0; bar < count; bar++) {
    if (column[bar] > last) pastLast.push(bar)
    const anEnd = fed[bar] === 1 && feeds[bar].length === 0 && !byHand[bar]
    if (anEnd || column[bar] > last) column[bar] = last
  }
  notKept.sort((a, b) => a - b)
  return { column, notKept, pastLast }
}

/** Steps 1 and 2 on the bars by their numbers. */
function columnsRead(drawing: Drawing) {
  const taken = returnsTaken(drawing.bars.length, drawing.bands)
  return { taken, ...columnsOf(drawing.bars, drawing.bands) }
}

type ColumnsRead = ReturnType<typeof columnsRead>

function notesOf(drawing: Drawing, read: ColumnsRead): SankeyNotes {
  const idOf = (bar: number) => drawing.bars[bar].id
  return { taken: read.taken.map((band) => band.id), notKept: read.notKept.map(idOf), pastLast: read.pastLast.map(idOf), leftOut: drawing.leftOut }
}

/**
 * The column of each bar, and which bands go back (steps 1 and 2). `bars` and `bands` are in the order made.
 * A band that it newly takes as the return of a ring is in `taken`: who marks it keeps the picture from turning
 * round when an amount changes later.
 */
export function sankeyColumns(bars: readonly SankeyBarIn[], bands: readonly SankeyBandIn[]): SankeyColumns {
  const drawing = drawingOf(bars, bands)
  const read = columnsRead(drawing)
  return {
    column: new Map(drawing.bars.map((bar, i) => [bar.id, read.column[i]])),
    back: new Set(drawing.bands.filter((band) => band.back).map((band) => band.id)),
    ...notesOf(drawing, read),
  }
}

/** The bars of each column from the top: as they stand, and in the order made where two stand alike or nowhere. */
function stacksOf(bars: SankeyBarIn[], column: number[]): number[][] {
  const stacks = lists<number>(largestOf(column) + 1)
  column.forEach((at, bar) => stacks[at].push(bar))
  const stands = bars.map((bar) => (bar.stands !== undefined && Number.isFinite(bar.stands) ? bar.stands : Infinity))
  const byStanding = (a: number, b: number) => (stands[a] === stands[b] ? 0 : stands[a] < stands[b] ? -1 : 1)
  for (const stack of stacks) stack.sort(byStanding)
  return stacks
}

/** The gap between the bars of a column of so many bars. */
function gapOf(count: number, across: number): number {
  if (count < 2) return 0
  const gap = Math.min(RULES.mostGap, Math.max(RULES.leastGap, across * RULES.gapShare))
  return Math.min(gap, (across * RULES.gapsShare) / (count - 1))
}

/**
 * Step 3: the one scale: the smallest over the columns through which something flows, or none. Amounts so small
 * that no finite scale brings their column to its room show nothing: such a column sets no scale.
 */
function scaleOf(stacks: number[][], amount: Float64Array, across: number): number | null {
  let scale: number | null = null
  for (const stack of stacks) {
    let sum = 0
    let noughts = 0
    for (const bar of stack) {
      sum += amount[bar]
      if (amount[bar] === 0) noughts++
    }
    if (sum === 0) continue
    const room = Math.max(across - gapOf(stack.length, across) * (stack.length - 1) - RULES.leastBar * noughts, across * RULES.leastRoomShare)
    const fills = room / sum
    if (Number.isFinite(fills)) scale = Math.min(scale ?? fills, fills)
  }
  return scale
}

/** The middle of each band's slot on the bar it leaves and on the bar it reaches, by its number in the order made. */
interface Slots {
  leaves: Float64Array
  arrives: Float64Array
}

/** What the pull reads of a Sankey that is stacked: its bars and bands by their numbers. */
interface Stacked {
  /** The bars of each column from the top. */
  stacks: number[][]
  length: Float64Array
  across: number
  bands: Band[]
  leaving: Band[][]
  arriving: Band[][]
  /** The slots of the bands where the bars have these tops. */
  slotsAt: (top: Float64Array) => Slots
  /** How far a hand holds each bar from its place in the even stack; nothing for a bar that no hand holds. */
  held: ReadonlyArray<SankeyBarHeld | undefined>
  /** The line of each bar along the flow, and how near two bars stand along it to lie in one line. */
  lineOf: (bar: number) => number
  inLine: number
}

/** A band pulls the bars at its two ends: one that goes forward, of an amount above nought. */
const pulls = (band: Band): boolean => !band.back && band.amount > 0

/** The slant: over the bands that pull, the amount times the distance across the flow between the middles of the two slots. */
function slantOf(bands: Band[], { leaves, arrives }: Slots): number {
  let slant = 0
  for (const band of bands) if (pulls(band)) slant += band.amount * Math.abs(leaves[band.made] - arrives[band.made])
  return slant
}

/** The bars of a column that the pull moves together: all of them, or those that stand between two bars that a hand holds. */
interface Stretch {
  stack: number[]
  gap: number
  /** The room of the bars across the flow. */
  from: number
  to: number
  /** Whether a held bar bounds the room: the even stack may then lay a bar outside it. */
  bounded: boolean
}

/** The bars of a stretch that has room, pushed apart in their order: from the top down, then from the bottom up. */
function pushApart({ stack, gap, from, to }: Stretch, length: Float64Array, top: Float64Array): void {
  let least = from
  for (const bar of stack) {
    top[bar] = Math.max(top[bar], least)
    least = top[bar] + length[bar] + gap
  }
  let most = to
  for (let i = stack.length - 1; i >= 0; i--) {
    const bar = stack[i]
    top[bar] = Math.min(top[bar], most - length[bar])
    most = top[bar] - gap
  }
}

/**
 * The stretches of the columns that the pull moves. A column that is fuller than its room is none. A bar that a
 * hand holds is in none: it keeps its slot of the even stack and, where it stands in the line of its column, the
 * room in which it stands, and the bars above and below it are stretches of their own. Where one of those has no
 * room for its bars, or a bar of another column is held in the line of the column, the column is none either.
 * A bar that is held aside of that line takes no room there: the bars next to it may be kept on their sides of its
 * middle (`SankeyBarHeld`), and are where their stretch has room for its bars so.
 */
function stretchesOf(even: Float64Array, { stacks, length, across, held, lineOf, inLine }: Stacked): Stretch[] {
  const heldLines = held.flatMap((by, bar) => (by ? [{ own: lineOf(bar), stands: lineOf(bar) + by.x }] : []))
  return stacks.flatMap((stack) => {
    if (stack.length === 0) return []
    const gap = gapOf(stack.length, across)
    const line = lineOf(stack[0])
    if (heldLines.some((other) => other.own !== line && Math.abs(other.stands - line) < inLine)) return []
    const hasRoom = ({ stack: bars, from, to }: Stretch): boolean => bars.reduce((sum, bar) => sum + length[bar], gap * (bars.length - 1)) < to - from
    const narrowed = (stretch: Stretch, to: Partial<Stretch>): Stretch => (hasRoom({ ...stretch, ...to }) ? { ...stretch, ...to } : stretch)
    const stretches: Stretch[] = []
    let open: Stretch = { stack: [], gap, from: 0, to: across, bounded: false }
    /** The middle of the bar held aside over the open stretch, where the first bar of the stretch stays below it. */
    let over: number | undefined
    const close = (stretch: Stretch, under?: number): void => {
      const { stack: bars, from, to } = stretch
      if (bars.length === 0) return
      const below = over === undefined ? stretch : narrowed(stretch, { from: Math.max(from, over - length[bars[0]] / 2) })
      stretches.push(under === undefined ? below : narrowed(below, { to: Math.min(to, under + length[bars[bars.length - 1]] / 2) }))
    }
    for (const bar of stack) {
      const by = held[bar]
      if (!by) {
        open.stack.push(bar)
        continue
      }
      const aside = Math.abs(by.x) < inLine ? by.z : 0
      const middle = even[bar] + by.z + length[bar] / 2
      close({ ...open, to: even[bar] + Math.min(0, aside) - gap, bounded: true }, by.above ? middle : undefined)
      over = by.below ? middle : undefined
      open = { stack: [], gap, from: even[bar] + length[bar] + Math.max(0, aside) + gap, to: across, bounded: true }
    }
    close(open)
    return stretches.every(hasRoom) ? stretches : []
  })
}

/**
 * The tops of the bars after the pull, which begins at the even stack; a bar that a hand holds has its top
 * where it stands, and the bars beside it begin clear of it. In each round the bars are pulled twice, stretch by
 * stretch (`stretchesOf`): by the bands that feed them, from the first column on, then by the bands that they
 * feed, from the last column back. A bar goes a share of the way to where its bands on that side run level on
 * the average by their amounts, and the bars of its stretch are then pushed apart in their order. A bar that no
 * band pulls moves only where a neighbour pushes it. The places of the smallest slant seen are answered, those
 * at which the pull begins being the first seen.
 */
function pulledFrom(even: Float64Array, stacked: Stacked): Float64Array {
  const { length, bands, leaving, arriving, slotsAt, held } = stacked
  const free = stretchesOf(even, stacked)
  const top = Float64Array.from(even, (at, bar) => at + (held[bar]?.z ?? 0))
  for (const stretch of free) if (stretch.bounded) pushApart(stretch, length, top)
  let slots = slotsAt(top)
  let best = Float64Array.from(top)
  let least = slantOf(bands, slots)

  /**
   * One pull of the stretches by the bands of one side of their bars: each band pulls by how far its slot on the far
   * bar lies from its slot on this bar. The slots are those stacked before the pull, each carried along with its bar.
   */
  const pull = (stretches: Stretch[], side: Band[][], near: Float64Array, far: Float64Array, farOf: (band: Band) => number, share: number) => {
    const stood = Float64Array.from(top)
    for (const stretch of stretches) {
      for (const bar of stretch.stack) {
        let weight = 0
        let away = 0
        for (const band of side[bar]) {
          if (!pulls(band)) continue
          const other = farOf(band)
          weight += band.amount
          away += band.amount * (far[band.made] + top[other] - stood[other] - (near[band.made] + top[bar] - stood[bar]))
        }
        if (weight > 0) top[bar] += (share * away) / weight
      }
      pushApart(stretch, length, top)
    }
  }
  const seen = () => {
    slots = slotsAt(top)
    const slant = slantOf(bands, slots)
    if (slant < least) {
      least = slant
      best = Float64Array.from(top)
    }
  }

  const fromTheLast = [...free].reverse()
  let share: number = RULES.pullShare
  for (let round = 0; round < RULES.pullRounds; round++) {
    pull(free, arriving, slots.arrives, slots.leaves, (band) => band.from, share)
    seen()
    pull(fromTheLast, leaving, slots.leaves, slots.arrives, (band) => band.to, share)
    seen()
    share *= RULES.pullShrinks
  }
  return best
}

/**
 * Where the bars and the bands of a Sankey lie (the steps at the head of this file). A second layout of what
 * the first answered, each bar standing at its `z` and each return marked, answers the same places.
 */
export function sankeyLayout(input: SankeyLayoutIn): SankeyLayout {
  const drawing = drawingOf(input.bars, input.bands)
  const read = columnsRead(drawing)
  const { bars, bands } = drawing
  const along = lengthOr0(input.along)
  const across = lengthOr0(input.across)

  const into = new Float64Array(bars.length)
  const out = new Float64Array(bars.length)
  for (const band of bands) {
    out[band.from] += band.amount
    into[band.to] += band.amount
  }
  const amount = into.map((sum, bar) => Math.max(sum, out[bar]))
  const stacks = stacksOf(bars, read.column)
  const scale = scaleOf(stacks, amount, across)
  const length = amount.map((sum) => Math.max(RULES.leastBar, sum * (scale ?? 0)))

  const thickness = bars.map((bar) => lengthOr0(bar.thickness))
  const widest = largestOf(thickness)
  const pitch = stacks.length > 1 ? Math.max(0, along - widest) / (stacks.length - 1) : 0
  const even = new Float64Array(bars.length)
  for (const stack of stacks) {
    const gap = gapOf(stack.length, across)
    let at = (across - stack.reduce((sum, bar) => sum + length[bar], gap * (stack.length - 1))) / 2
    for (const bar of stack) {
      even[bar] = at
      at += length[bar] + gap
    }
  }

  const leaving = lists<Band>(bars.length)
  const arriving = lists<Band>(bars.length)
  for (const band of bands) {
    leaving[band.from].push(band)
    arriving[band.to].push(band)
  }
  /** The middle of each band's slot on one side of each bar: the returns at the top, then by where the far end stands, then as made. */
  const slotsOf = (side: Band[][], far: (band: Band) => number, top: Float64Array): Float64Array => {
    const middle = new Float64Array(bands.length)
    side.forEach((stack, bar) => {
      stack.sort((a, b) => Number(b.back) - Number(a.back) || top[far(a)] - top[far(b)] || a.made - b.made)
      let at = top[bar]
      for (const band of stack) {
        const width = band.amount * (scale ?? 0)
        middle[band.made] = at + width / 2
        at += width
      }
    })
    return middle
  }
  const slotsAt = (top: Float64Array): Slots => ({ leaves: slotsOf(leaving, (band) => band.to, top), arrives: slotsOf(arriving, (band) => band.from, top) })
  const xOf = (bar: number) => widest / 2 + read.column[bar] * pitch
  /** What the layout answers where the bars have these tops. A bar that a hand holds `heldAcross` away is answered at its place of the stack, and the ends of its bands with it. */
  const answered = (stands: Float64Array, heldAcross: (bar: number) => number): SankeyLayout => {
    const { leaves, arrives } = slotsAt(stands)
    let thin = 0
    const bandPlaces = new Map<string, SankeyBandPlace>()
    for (const band of bands) {
      const width = band.amount * (scale ?? 0)
      if (band.amount > 0 && width < 1) thin++
      bandPlaces.set(band.id, {
        width,
        back: band.back,
        from: { x: xOf(band.from) + thickness[band.from] / 2, z: leaves[band.made] - heldAcross(band.from) },
        to: { x: xOf(band.to) - thickness[band.to] / 2, z: arrives[band.made] - heldAcross(band.to) },
      })
    }
    const barPlaces = new Map<string, SankeyBarPlace>(
      bars.map((bar, i) => [bar.id, { column: read.column[i], x: xOf(i), z: stands[i] - heldAcross(i) + length[i] / 2, length: length[i], in: into[i], out: out[i] }]),
    )
    return { bars: barPlaces, bands: bandPlaces, scale, thin, ...notesOf(drawing, read) }
  }
  const notHeld = (): number => 0
  if (input.pulled !== true) return answered(even, notHeld)

  const evenly = new Map(bars.map((bar, i) => [bar.id, even[i] + length[i] / 2]))
  const byHand = input.held?.({ ...answered(even, notHeld), evenly })
  if (stacks.every((stack) => stack.length < 2)) return { ...answered(even, notHeld), evenly }
  const held = bars.map(({ id }) => {
    const by = byHand?.get(id)
    return by && Number.isFinite(by.x) && Number.isFinite(by.z) ? by : undefined
  })
  const stands = pulledFrom(even, { stacks, length, across, bands, leaving, arriving, slotsAt, held, lineOf: xOf, inLine: widest })
  return { ...answered(stands, (bar) => held[bar]?.z ?? 0), evenly }
}
