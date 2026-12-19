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
 *    with a gap, and centred across the frame.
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

export interface SankeyLayoutIn {
  /** The bars, in the order made. */
  bars: readonly SankeyBarIn[]
  /** The bands, in the order made. */
  bands: readonly SankeyBandIn[]
  /** The frame's length along the flow ... */
  along: number
  /** ... and its room across it. */
  across: number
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
  const top = new Float64Array(bars.length)
  for (const stack of stacks) {
    const gap = gapOf(stack.length, across)
    let at = (across - stack.reduce((sum, bar) => sum + length[bar], gap * (stack.length - 1))) / 2
    for (const bar of stack) {
      top[bar] = at
      at += length[bar] + gap
    }
  }

  const leaving = lists<Band>(bars.length)
  const arriving = lists<Band>(bars.length)
  for (const band of bands) {
    leaving[band.from].push(band)
    arriving[band.to].push(band)
  }
  /** The middle of each band's slot on one side of each bar: the returns at the top, then by where the far end stands, then as made (a sort keeps that order). */
  const slotsOf = (side: Band[][], far: (band: Band) => number): Float64Array => {
    const middle = new Float64Array(bands.length)
    side.forEach((stack, bar) => {
      stack.sort((a, b) => Number(b.back) - Number(a.back) || top[far(a)] - top[far(b)])
      let at = top[bar]
      for (const band of stack) {
        const width = band.amount * (scale ?? 0)
        middle[band.made] = at + width / 2
        at += width
      }
    })
    return middle
  }
  const leaves = slotsOf(leaving, (band) => band.to)
  const arrives = slotsOf(arriving, (band) => band.from)

  const xOf = (bar: number) => widest / 2 + read.column[bar] * pitch
  let thin = 0
  const bandPlaces = new Map<string, SankeyBandPlace>()
  for (const band of bands) {
    const width = band.amount * (scale ?? 0)
    if (band.amount > 0 && width < 1) thin++
    bandPlaces.set(band.id, {
      width,
      back: band.back,
      from: { x: xOf(band.from) + thickness[band.from] / 2, z: leaves[band.made] },
      to: { x: xOf(band.to) - thickness[band.to] / 2, z: arrives[band.made] },
    })
  }
  const barPlaces = new Map<string, SankeyBarPlace>(
    bars.map((bar, i) => [bar.id, { column: read.column[i], x: xOf(i), z: top[i] + length[i] / 2, length: length[i], in: into[i], out: out[i] }]),
  )
  return { bars: barPlaces, bands: bandPlaces, scale, thin, ...notesOf(drawing, read) }
}
