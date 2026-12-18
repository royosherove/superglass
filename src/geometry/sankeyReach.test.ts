import { describe, expect, it } from 'vitest'
import { sankeyReach, type ReachBand } from './sankeyReach'

/** Bands by the bars they join: `a>b` leaves a and reaches b, and is named so. */
const bands = (...links: string[]): ReachBand[] =>
  links.map((link) => {
    const [from, to] = link.split('>')
    return { id: link, source: { nodeId: from }, target: { nodeId: to } }
  })

const reached = (all: readonly ReachBand[], from: Parameters<typeof sankeyReach>[1]): string[] => [...sankeyReach(all, from)].sort()

/** Two incomes into a budget that pays two costs, one of which pays on; and a second flow beside it that shares no bar. */
const BUDGET = bands('salary>budget', 'other>budget', 'budget>rent', 'budget>food', 'food>waste', 'x>y')

describe('the bands up and down the flow', () => {
  it('from a bar in the middle: everything that comes to it and everything that goes on from it', () => {
    expect(reached(BUDGET, { bar: 'budget' })).toEqual(['budget>food', 'budget>rent', 'food>waste', 'other>budget', 'salary>budget'])
  })

  it('from a first bar: its own bands and all that they feed, not the other income', () => {
    expect(reached(BUDGET, { bar: 'salary' })).toEqual(['budget>food', 'budget>rent', 'food>waste', 'salary>budget'])
  })

  it('from a last bar: the way to it and no band that leaves a bar further up for another', () => {
    expect(reached(BUDGET, { bar: 'waste' })).toEqual(['budget>food', 'food>waste', 'other>budget', 'salary>budget'])
  })

  it('from a band: itself, what comes to the bar it leaves and what goes on from the bar it reaches', () => {
    expect(reached(BUDGET, { band: 'budget>food' })).toEqual(['budget>food', 'food>waste', 'other>budget', 'salary>budget'])
  })

  it('a flow that shares no bar is never reached, and reaches only itself', () => {
    expect(reached(BUDGET, { bar: 'x' })).toEqual(['x>y'])
    expect(reached(BUDGET, { band: 'x>y' })).toEqual(['x>y'])
  })

  it('a bar or a band that is not of these bands reaches nothing', () => {
    expect(reached(BUDGET, { bar: 'nobody' })).toEqual([])
    expect(reached(BUDGET, { band: 'no>band' })).toEqual([])
  })
})

describe('the walk stops at a bar that it meets twice', () => {
  const RING = bands('a>b', 'b>c', 'c>a', 'c>d')

  it('a ring is walked once round and ends', () => {
    expect(reached(RING, { bar: 'a' })).toEqual(['a>b', 'b>c', 'c>a', 'c>d'])
    expect(reached(RING, { band: 'c>d' })).toEqual(['a>b', 'b>c', 'c>a', 'c>d'])
  })

  it('a band from a bar to itself is of its reach and holds nothing up', () => {
    expect(reached(bands('a>a', 'a>b'), { bar: 'a' })).toEqual(['a>a', 'a>b'])
  })

  it('reads each band a bounded number of times: 2,000 bands in a chain of rings', () => {
    let reads = 0
    const many: ReachBand[] = Array.from({ length: 2000 }, (_, at) => {
      const band = { id: `e${at}`, source: { nodeId: `n${at % 500}` }, target: { nodeId: `n${(at * 7 + 1) % 500}` } }
      return new Proxy(band, { get: (target, key) => (key === 'id' && reads++, Reflect.get(target, key)) })
    })
    expect(sankeyReach(many, { bar: 'n0' }).size).toBeGreaterThan(0)
    // Each band is laid into the reach once down the flow and once up at the most.
    expect(reads).toBeLessThanOrEqual(2 * many.length)
  })
})
