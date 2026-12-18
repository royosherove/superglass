import { describe, expect, it } from 'vitest'
import { sankeyOrder, weightedCrossings } from './sankeyOrder'
import type { SankeyOrderBand } from './sankeyOrder'
import { crossingsPairByPair, dealtPicture } from './testing/sankeyPictures'
import type { SankeyPicture } from './testing/sankeyPictures'

const band = (from: string, to: string, value: number, back?: true): SankeyOrderBand => ({ from, to, value, ...(back && { back }) })

/**
 * A made-up picture of where a town's water goes: 11 bars in three columns and 12 bands, written down in an
 * order that crosses a lot. One band skips the middle column and one goes back.
 */
const WATER: SankeyPicture = {
  columns: [
    ['river', 'well', 'rain'],
    ['works', 'farm', 'tank', 'mill'],
    ['homes', 'fields', 'shops', 'sea'],
  ],
  bands: [
    band('river', 'mill', 5),
    band('river', 'tank', 3),
    band('well', 'farm', 4),
    band('rain', 'works', 6),
    band('rain', 'farm', 2),
    band('works', 'sea', 6),
    band('farm', 'shops', 3),
    band('farm', 'fields', 3),
    band('tank', 'homes', 2),
    band('mill', 'homes', 4),
    band('river', 'sea', 2),
    band('sea', 'river', 9, true),
  ],
}

/** Sixty small pictures by the fixed rule: two to five columns of two to five bars, up to sixteen bands. */
const SMALL: SankeyPicture[] = Array.from({ length: 60 }, (_, at) => dealtPicture(at + 1, 2 + (at % 4), 2 + (at % 3) + (at % 2), 4 + (at % 13)))

const sorted = (columns: readonly (readonly string[])[]): string[][] => columns.map((column) => [...column].sort())

describe('what the crossings of a Sankey cost', () => {
  it('two bands between the same two columns cross when their ends stand in opposite order, and cost the product of their amounts', () => {
    const columns = [['a', 'b'], ['c', 'd']]
    expect(weightedCrossings(columns, [band('a', 'd', 3), band('b', 'c', 5)])).toBe(15)
    expect(weightedCrossings(columns, [band('a', 'c', 3), band('b', 'd', 5)])).toBe(0)
  })

  it('two bands that share a bar at either end do not cross', () => {
    const columns = [['a', 'b'], ['c', 'd']]
    expect(weightedCrossings(columns, [band('a', 'd', 3), band('a', 'c', 5)])).toBe(0)
    expect(weightedCrossings(columns, [band('a', 'c', 3), band('b', 'c', 5)])).toBe(0)
    expect(weightedCrossings(columns, [band('a', 'c', 3), band('a', 'c', 5)])).toBe(0)
  })

  it('the water picture as written costs 228, by sorting and pair by pair', () => {
    expect(weightedCrossings(WATER.columns, WATER.bands)).toBe(228)
    expect(crossingsPairByPair(WATER.columns, WATER.bands)).toBe(228)
  })

  it('the count by sorting is the count pair by pair on sixty small pictures', () => {
    for (const { columns, bands } of SMALL) {
      expect(weightedCrossings(columns, bands), JSON.stringify({ columns, bands })).toBe(crossingsPairByPair(columns, bands))
    }
    expect(SMALL.filter(({ columns, bands }) => weightedCrossings(columns, bands) > 0).length).toBeGreaterThan(40)
  })

  it('a band that skips a column is held against the bands between its own two columns only', () => {
    const columns = [['a', 'b'], ['c'], ['d', 'e']]
    expect(weightedCrossings(columns, [band('a', 'e', 2), band('b', 'd', 7)])).toBe(14)
    expect(weightedCrossings(columns, [band('a', 'e', 2), band('b', 'c', 7), band('c', 'd', 7)])).toBe(0)
  })

  it('a band that goes back costs nothing', () => {
    const columns = [['a', 'b'], ['c', 'd']]
    expect(weightedCrossings(columns, [band('a', 'd', 3), band('b', 'c', 5, true)])).toBe(0)
  })

  it('a band takes no part when it runs to no later column, has an end that stands nowhere, or carries no amount above nought', () => {
    const columns = [['a', 'b'], ['c', 'd']]
    const crossing = band('a', 'd', 3)
    for (const other of [band('c', 'b', 5), band('b', 'a', 5), band('b', 'b', 5), band('b', 'nowhere', 5), band('nowhere', 'c', 5)]) {
      expect(weightedCrossings(columns, [crossing, other]), `${other.from} to ${other.to}`).toBe(0)
    }
    for (const amount of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(weightedCrossings(columns, [crossing, band('b', 'c', amount)]), String(amount)).toBe(0)
    }
  })

  it('no column, one column, no band and one bar cost nothing', () => {
    expect(weightedCrossings([], [])).toBe(0)
    expect(weightedCrossings([], [band('a', 'b', 1)])).toBe(0)
    expect(weightedCrossings([['a', 'b', 'c']], [band('a', 'b', 1), band('c', 'a', 1)])).toBe(0)
    expect(weightedCrossings([['a', 'b'], ['c', 'd']], [])).toBe(0)
    expect(weightedCrossings([['a']], [])).toBe(0)
  })
})

describe('the search for an order of the bars with few crossings', () => {
  it('the water picture falls from 228 to 0, every bar in its own column still', () => {
    const order = sankeyOrder(WATER.columns, WATER.bands)
    expect(order).toEqual([
      ['river', 'well', 'rain'],
      ['tank', 'mill', 'farm', 'works'],
      ['homes', 'fields', 'shops', 'sea'],
    ])
    expect(weightedCrossings(order, WATER.bands)).toBe(0)
  })

  // Held to the figure: with the sweep left, the best order seen or the swaps taken out, this picture ends higher.
  it('thirty bands dealt over five columns of six bars fall from 302 to 106', () => {
    const { columns, bands } = dealtPicture(51, 5, 6, 30)
    expect(weightedCrossings(columns, bands)).toBe(302)
    expect(weightedCrossings(sankeyOrder(columns, bands), bands)).toBe(106)
  })

  it('the same picture twice gives the same order, and what came in is not changed', () => {
    const before = JSON.stringify(WATER)
    const first = sankeyOrder(WATER.columns, WATER.bands)
    expect(sankeyOrder(WATER.columns, WATER.bands)).toEqual(first)
    expect(JSON.stringify(WATER)).toBe(before)
    for (const { columns, bands } of SMALL) expect(sankeyOrder(columns, bands)).toEqual(sankeyOrder(columns, bands))
  })

  it('on sixty small pictures the count never rises above what went in, and no bar leaves its column', () => {
    let fell = 0
    for (const { columns, bands } of SMALL) {
      const order = sankeyOrder(columns, bands)
      const [was, is] = [weightedCrossings(columns, bands), weightedCrossings(order, bands)]
      expect(is, JSON.stringify({ columns, bands })).toBeLessThanOrEqual(was)
      expect(sorted(order)).toEqual(sorted(columns))
      if (is < was) fell++
    }
    expect(fell).toBeGreaterThan(40)
  })

  it('in what comes out, no swap of two neighbours lowers the count', () => {
    for (const { columns, bands } of [WATER, ...SMALL]) {
      const order = sankeyOrder(columns, bands)
      const count = weightedCrossings(order, bands)
      order.forEach((column, at) => {
        for (let place = 0; place + 1 < column.length; place++) {
          const swapped = order.map((bars, other) => (other === at ? [...bars.slice(0, place), bars[place + 1], bars[place], ...bars.slice(place + 2)] : bars))
          expect(weightedCrossings(swapped, bands), JSON.stringify({ columns, bands, at, place })).toBeGreaterThanOrEqual(count)
        }
      })
    }
  })

  it('a bar that no band ties keeps its place while the bars round it change theirs', () => {
    const bands = [band('a', 'd', 3), band('b', 'c', 5)]
    expect(sankeyOrder([['a', 'b'], ['loose', 'c', 'd']], bands)).toEqual([['a', 'b'], ['loose', 'd', 'c']])
    expect(sankeyOrder([['a', 'b'], ['c', 'loose', 'd']], bands)).toEqual([['a', 'b'], ['d', 'loose', 'c']])
    expect(sankeyOrder([['a', 'b'], ['c', 'd', 'loose']], bands)).toEqual([['a', 'b'], ['d', 'c', 'loose']])
  })

  it('bars that are pulled alike keep their order', () => {
    const columns = [['a'], ['d', 'c', 'b']]
    expect(sankeyOrder(columns, [band('a', 'b', 4), band('a', 'c', 4), band('a', 'd', 4)])).toEqual(columns)
  })

  it('weights that sum to nought move nothing', () => {
    const columns = [['a', 'b'], ['c', 'd']]
    for (const amount of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(sankeyOrder(columns, [band('a', 'd', amount), band('b', 'c', amount)]), String(amount)).toEqual(columns)
    }
  })

  it('a band that goes back moves nothing', () => {
    const columns = [['a', 'b'], ['c', 'd']]
    expect(sankeyOrder(columns, [band('a', 'd', 3, true), band('b', 'c', 5, true)])).toEqual(columns)
    const forward = [band('a', 'c', 3), band('b', 'd', 5)]
    expect(sankeyOrder(columns, [...forward, band('d', 'a', 50, true)])).toEqual(sankeyOrder(columns, forward))
  })

  it('a band that skips a column pulls its bars as every band does', () => {
    expect(sankeyOrder([['a', 'b'], ['c'], ['d', 'e']], [band('a', 'e', 2), band('b', 'd', 7)])).toEqual([['a', 'b'], ['c'], ['e', 'd']])
  })

  it('no column, one column, no band and one bar come out as they went in', () => {
    expect(sankeyOrder([], [])).toEqual([])
    expect(sankeyOrder([['c', 'a', 'b']], [band('a', 'b', 1)])).toEqual([['c', 'a', 'b']])
    expect(sankeyOrder([['b', 'a'], [], ['d', 'c']], [])).toEqual([['b', 'a'], [], ['d', 'c']])
    expect(sankeyOrder([['a']], [])).toEqual([['a']])
  })

  it('an id is a key and nothing more: ids that an object would read as its own, and an id that stands twice', () => {
    const under = String.fromCodePoint(95, 95)
    const [first, second] = [`${under}proto${under}`, 'constructor']
    expect(sankeyOrder([[first, second], ['c', 'd']], [band(first, 'd', 3), band(second, 'c', 5)])).toEqual([[first, second], ['d', 'c']])
    const twice = sankeyOrder([['a', 'b'], ['c', 'd', 'c']], [band('a', 'd', 3), band('b', 'c', 5)])
    expect(sorted(twice)).toEqual([['a', 'b'], ['c', 'c', 'd']])
  })
})
