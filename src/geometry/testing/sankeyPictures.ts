import type { SankeyColumns, SankeyOrderBand } from '../sankeyOrder'

/** A Sankey as the search for an order reads it: the bars of each column from the top, and the bands. */
export interface SankeyPicture {
  columns: string[][]
  bands: SankeyOrderBand[]
}

/**
 * A picture made by a fixed rule from one number, so that every run reads the same one: that many columns of
 * that many bars each, and that many bands of amounts 1 to 9. Three bands of four run to the next column, the
 * fourth to any later one.
 */
export function dealtPicture(seed: number, columns: number, bars: number, bands: number): SankeyPicture {
  let state = seed
  const next = (below: number): number => {
    state = (state * 48271) % 2147483647
    return state % below
  }
  const id = (column: number, bar: number): string => `c${column}b${bar}`
  const picture: SankeyPicture = {
    columns: Array.from({ length: columns }, (_, column) => Array.from({ length: bars }, (__, bar) => id(column, bar))),
    bands: [],
  }
  if (columns < 2) return picture
  for (let made = 0; made < bands; made++) {
    const from = next(columns - 1)
    const to = from + 1 + (next(4) === 0 ? next(columns - from - 1) : 0)
    picture.bands.push({ from: id(from, next(bars)), to: id(to, next(bars)), value: 1 + next(9) })
  }
  return picture
}

/**
 * The plain rule of what the crossings of a picture cost: every band asked against every other band between the
 * same two columns. Slow, and it stands here alone: the search's own count must give its figure.
 */
export function crossingsPairByPair(columns: SankeyColumns, bands: readonly SankeyOrderBand[]): number {
  const stands = new Map<string, { column: number; place: number }>()
  columns.forEach((bars, column) => bars.forEach((bar, place) => stands.set(bar, { column, place })))
  const forward = bands.flatMap((band) => {
    const from = stands.get(band.from)
    const to = stands.get(band.to)
    return !band.back && from && to && from.column < to.column ? [{ from, to, value: band.value }] : []
  })
  let cost = 0
  forward.forEach((one, at) => {
    for (const other of forward.slice(at + 1)) {
      const between = one.from.column === other.from.column && one.to.column === other.to.column
      if (between && (one.from.place - other.from.place) * (one.to.place - other.to.place) < 0) cost += one.value * other.value
    }
  })
  return cost
}
