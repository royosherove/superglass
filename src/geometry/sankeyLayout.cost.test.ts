import { describe, expect, it, vi } from 'vitest'
import { itByTheClock, quickestOf } from '../testing/time'
import { sankeyLayout } from './sankeyLayout'
import type { SankeyBandIn, SankeyLayoutIn } from './sankeyLayout'

/** A Sankey of so many bands in 12 columns, each band from a bar of one column to a bar of the next. */
function layered(count: number): SankeyLayoutIn {
  const columns = 12
  const each = Math.round(count / 50)
  const ids = Array.from({ length: columns * each }, (_, i) => `n${i}`)
  const bands: SankeyBandIn[] = []
  for (let i = 0; i < count; i++) {
    const column = i % (columns - 1)
    bands.push({ id: `e${i}`, from: ids[column * each + ((i * 7) % each)], to: ids[(column + 1) * each + ((i * 13) % each)], amount: 1 + (i % 9) })
  }
  return { bars: ids.map((id) => ({ id, thickness: 16 })), bands, along: 2640, across: 900 }
}

/**
 * A line of bars whose last bar feeds every bar before it, the amounts growing along the line: each ring gives
 * its first band back, so the walk forgets the whole line once for every bar. The heaviest drawing for the walk.
 */
function stairOfRings(count: number): SankeyLayoutIn {
  const length = count / 2
  const ids = Array.from({ length: length + 1 }, (_, i) => `n${i}`)
  const bands: SankeyBandIn[] = []
  for (let i = 0; i < length; i++) bands.push({ id: `on${i}`, from: ids[i], to: ids[i + 1], amount: i + 1 })
  for (let i = 0; i < length; i++) bands.push({ id: `round${i}`, from: ids[length], to: ids[i], amount: 2 * length })
  return { bars: ids.map((id) => ({ id, thickness: 16 })), bands, along: 2640, across: 900 }
}

/** How often the layout reads a value of what it is given, and how often one of its sorts compares two things. */
function workOf(input: SankeyLayoutIn): number {
  let work = 0
  const counted = <T extends object>(item: T): T =>
    new Proxy(item, {
      get(target, key, receiver) {
        work++
        return Reflect.get(target, key, receiver)
      },
    })
  const sort = Array.prototype.sort
  const spy = vi.spyOn(Array.prototype, 'sort').mockImplementation(function (this: unknown[], compare) {
    const countedCompare = (a: unknown, b: unknown) => {
      work++
      return compare!(a, b)
    }
    return sort.call(this, countedCompare)
  })
  try {
    sankeyLayout({ ...input, bars: input.bars.map(counted), bands: input.bands.map(counted) })
  } finally {
    spy.mockRestore()
  }
  return work
}

describe('what a layout costs', () => {
  it('is about twice the work for twice the bands', () => {
    const work = workOf(layered(2000))
    expect(work).toBeGreaterThan(2000)
    expect(workOf(layered(4000)) / work).toBeLessThan(2.5)
  })

  it('lays the heaviest 2,000 bands for the walk out whole', () => {
    const layout = sankeyLayout(stairOfRings(2000))
    expect(layout.taken).toHaveLength(1000)
    expect(layout.bands.size).toBe(2000)
  })

  itByTheClock('takes about four times as long for four times the bands', () => {
    const small = layered(4000)
    const large = layered(16000)
    const ms = quickestOf(9, () => sankeyLayout(small))
    // Work that grew with the square of the bands would take sixteen times as long.
    expect(quickestOf(9, () => sankeyLayout(large)) / ms).toBeLessThan(9)
  })
})
