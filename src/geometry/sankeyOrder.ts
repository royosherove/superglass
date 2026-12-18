/**
 * The search for an order of a Sankey's bars in which few bands cross. Plain values in and out: the bars of each
 * column from the top, and the bands. Columns come in and stay; only the order inside a column is searched.
 * The same picture gives the same answer at every run: nothing here is dealt by chance.
 *
 * Two bands between the same two columns cross when their ends stand in opposite order on the two sides, and a
 * crossing costs the product of the two amounts, so two wide bands that cross weigh more than two thin ones.
 * Two bands that share a bar do not cross.
 *
 * A band takes part when it runs from a bar of one column to a bar of a later column and carries an amount above
 * nought. A band that goes back takes no part. A band that skips columns is held against the bands between its
 * own two columns, and pulls its bars as every band does.
 */
import type { Band } from '../model/sankey'
import type { ID } from '../model/types'

/** A band as the search reads it: the ids of its two bars, and its amount and whether it goes back as a connector says them. */
export interface SankeyOrderBand extends Pick<Band, 'value' | 'back'> {
  from: ID
  to: ID
}

/** The ids of the bars of each column, from the top. */
export type SankeyColumns = readonly (readonly string[])[]

export const SANKEY_ORDER_RULES = {
  /** Rounds of one sweep right and one sweep left. */
  rounds: 6,
  /** The most passes over every pair of neighbours. A kept swap lowers the count, so the passes end by themselves; this bounds a picture that would take long. */
  swapPasses: 32,
} as const

/** The bars a bar is fed by (`feeders`, in earlier columns) or feeds (`followers`, in later columns). */
type Side = 'feeders' | 'followers'

const SIDES: readonly Side[] = ['feeders', 'followers']

interface Tie {
  far: Bar
  band: SankeyOrderBand
}

/** The ties of one side of a bar, by the column of the far bar. */
type Ties = Map<number, Tie[]>

interface Bar {
  id: string
  column: number
  /** Where it stands in its column now, 0 at the top. */
  place: number
  feeders: Ties
  followers: Ties
}

interface Flow {
  from: Bar
  to: Bar
  band: SankeyOrderBand
}

function tie(ties: Ties, far: Bar, band: SankeyOrderBand): void {
  const there = ties.get(far.column)
  if (there) there.push({ far, band })
  else ties.set(far.column, [{ far, band }])
}

/** The bars as they stand and the bands that take part. An id that stands twice is read where it stands first. */
function standing(columns: SankeyColumns, bands: readonly SankeyOrderBand[]): { bars: Bar[][]; flows: Flow[] } {
  const byId = new Map<string, Bar>()
  const bars = columns.map((ids, column) =>
    ids.map((id, place) => {
      const bar: Bar = { id, column, place, feeders: new Map(), followers: new Map() }
      if (!byId.has(id)) byId.set(id, bar)
      return bar
    }),
  )
  const flows: Flow[] = []
  for (const band of bands) {
    const from = byId.get(band.from)
    const to = byId.get(band.to)
    if (band.back || !from || !to || from.column >= to.column || !Number.isFinite(band.value) || band.value <= 0) continue
    flows.push({ from, to, band })
    tie(to.feeders, from, band)
    tie(from.followers, to, band)
  }
  return { bars, flows }
}

/**
 * What the ties that stand out of order cost, sorting them by the place of their far bar as it goes: a merge
 * sort, in which a tie that is merged in after ties of the later half has crossed each of those.
 */
function costOutOfOrder(ties: Tie[]): number {
  if (ties.length < 2) return 0
  const first = ties.slice(0, ties.length >> 1)
  const second = ties.slice(ties.length >> 1)
  let cost = costOutOfOrder(first) + costOutOfOrder(second)
  let passed = 0
  let a = 0
  let b = 0
  for (let at = 0; at < ties.length; at++) {
    if (b === second.length || (a < first.length && first[a].far.place <= second[b].far.place)) {
      cost += first[a].band.value * passed
      ties[at] = first[a++]
    } else {
      passed += second[b].band.value
      ties[at] = second[b++]
    }
  }
  return cost
}

/** What the crossings cost as the bars stand: the bands between each two columns in the order of their near ends, their far ends counted by sorting. */
function crossings(flows: readonly Flow[]): number {
  const inOrder = [...flows].sort(
    (a, b) => a.from.column - b.from.column || a.to.column - b.to.column || a.from.place - b.from.place || a.to.place - b.to.place,
  )
  let cost = 0
  let between: Tie[] = []
  inOrder.forEach(({ from, to, band }, at) => {
    between.push({ far: to, band })
    const next = inOrder.at(at + 1)
    if (next?.from.column === from.column && next.to.column === to.column) return
    cost += costOutOfOrder(between)
    between = []
  })
  return cost
}

/**
 * One column sorted by the weighted middle of the places (0 at the top) of the bars at the far ends of one side.
 * The bars that are pulled take the places those bars held, and bars pulled alike keep their order; a bar that
 * nothing pulls keeps its place. Says whether a bar moved.
 */
function sweep(column: Bar[], side: Side): boolean {
  const pulled: { bar: Bar; toward: number }[] = []
  for (const bar of column) {
    let weight = 0
    let sum = 0
    for (const ties of bar[side].values()) {
      for (const { far, band } of ties) {
        const amount = band.value
        weight += amount
        sum += amount * far.place
      }
    }
    if (weight > 0) pulled.push({ bar, toward: sum / weight })
  }
  const inOrder = [...pulled].sort((a, b) => a.toward - b.toward)
  let moved = false
  pulled.forEach(({ bar }, at) => {
    const next = inOrder[at].bar
    if (next !== bar) moved = true
    column[bar.place] = next
  })
  column.forEach((bar, place) => {
    bar.place = place
  })
  return moved
}

/** What the ties of a bar cost against the ties of the bar under it, all to one column: a pair crosses where the upper bar's band ends lower. */
function crossedBetween(above: readonly Tie[], below: readonly Tie[]): number {
  const byPlace = (a: Tie, b: Tie): number => a.far.place - b.far.place
  const lower = [...below].sort(byPlace)
  let cost = 0
  let passed = 0
  let at = 0
  for (const { far, band } of [...above].sort(byPlace)) {
    while (at < lower.length && lower[at].far.place < far.place) passed += lower[at++].band.value
    cost += band.value * passed
  }
  return cost
}

/** What the count changes by when two neighbours of a column change places: only the bands of the two can cross anew or cease to. */
function changeBySwap(upper: Bar, lower: Bar): number {
  let change = 0
  for (const side of SIDES) {
    for (const [column, ofUpper] of upper[side]) {
      const ofLower = lower[side].get(column)
      if (ofLower) change += crossedBetween(ofLower, ofUpper) - crossedBetween(ofUpper, ofLower)
    }
  }
  return change
}

/** What the crossings of the bands cost with the bars in this order. */
export function weightedCrossings(columns: SankeyColumns, bands: readonly SankeyOrderBand[]): number {
  return crossings(standing(columns, bands).flows)
}

/**
 * The columns, each in an order with few crossings: rounds of sweeps right (by the feeders) and left (by the
 * followers), then swaps of two neighbours while one lowers the count. The count is taken after every sweep and
 * the best order seen comes out, not the last, so the count never rises above what went in.
 */
export function sankeyOrder(columns: SankeyColumns, bands: readonly SankeyOrderBand[]): string[][] {
  const { bars, flows } = standing(columns, bands)
  let best = bars.map((column) => [...column])
  let least = crossings(flows)
  const look = (): void => {
    const cost = crossings(flows)
    if (cost >= least) return
    least = cost
    best = bars.map((column) => [...column])
  }
  for (let round = 0, moved = true; moved && round < SANKEY_ORDER_RULES.rounds; round++) {
    moved = false
    for (let at = 1; at < bars.length; at++) moved = sweep(bars[at], 'feeders') || moved
    look()
    for (let at = bars.length - 2; at >= 0; at--) moved = sweep(bars[at], 'followers') || moved
    look()
  }
  best.forEach((column, at) => {
    column.forEach((bar, place) => {
      bars[at][place] = bar
      bar.place = place
    })
  })
  for (let pass = 0, lowered = true; lowered && pass < SANKEY_ORDER_RULES.swapPasses; pass++) {
    lowered = false
    for (const column of bars) {
      for (let place = 0; place + 1 < column.length; place++) {
        const [upper, lower] = [column[place], column[place + 1]]
        if (changeBySwap(upper, lower) >= 0) continue
        column[place] = lower
        column[place + 1] = upper
        lower.place = place
        upper.place = place + 1
        lowered = true
      }
    }
  }
  look()
  return best.map((column) => column.map((bar) => bar.id))
}
