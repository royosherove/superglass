import { describe, expect, it } from 'vitest'
import { sankeyLayout } from './sankeyLayout'
import type { SankeyLayout } from './sankeyLayout'
import { seeded } from './testing/sankeysByHand'

/** Every bar and every band has a place that is a number, whatever amounts a float can hold flow through them. */

const AMOUNTS = [0, 5e-324, 1e-320, 2.2e-308, 3e-308, 1e-306, 1e-300, 1e-200, 0.5, 1, 1e15, 1e300, 1.7e308, Infinity, NaN, -1]
const BARS = ['a', 'b', 'c', 'd', 'e', 'f']

function laid(amounts: readonly number[]): SankeyLayout {
  return sankeyLayout({
    bars: BARS.map((id) => ({ id, thickness: 16 })),
    bands: amounts.map((amount, at) => ({ id: `band${at}`, from: BARS[at % 3], to: BARS[3 + ((at * 2) % 3)], amount })),
    along: 600,
    across: 400,
  })
}

/** The numbers of a layout that are no finite number, each by where it stands. */
function notFinite(layout: SankeyLayout): string[] {
  const bad: string[] = []
  const hold = (where: string, numbers: readonly number[]): void => void (numbers.every(Number.isFinite) || bad.push(where))
  for (const [id, { x, z, length }] of layout.bars) hold(`bar ${id}`, [x, z, length])
  for (const [id, { width, from, to }] of layout.bands) hold(`band ${id}`, [width, from.x, from.z, to.x, to.z])
  if (layout.scale !== null) hold('scale', [layout.scale])
  return bad
}

describe('the places of a Sankey of any amounts', () => {
  it.each([
    ['the least a float holds', [5e-324, 5e-324]],
    ['the least normal numbers', [3e-308, 3e-308]],
    ['one bar of 1e-306', [1e-306]],
  ])('are finite where every amount is %s, and each bar is the least bar', (_what, amounts) => {
    const layout = laid(amounts)
    expect(notFinite(layout)).toEqual([])
    expect(layout.scale).toBeNull()
    expect([...layout.bars.values()].map((bar) => bar.length)).toEqual([...laid(amounts.map(() => 0)).bars.values()].map((bar) => bar.length))
  })

  it('has the scale of the amounts that a bar can show where others beside them are too small to show', () => {
    const layout = laid([5e-324, 1, 3e-308])
    expect(notFinite(layout)).toEqual([])
    expect(layout.scale).toBeGreaterThan(0)
  })

  it('are finite in each of 500 seeded tables of amounts from the least to the most a float holds', () => {
    const bad: string[] = []
    for (let seed = 1; seed <= 500; seed++) {
      const next = seeded(seed)
      const amounts = Array.from({ length: 1 + Math.floor(next() * 9) }, () => AMOUNTS[Math.floor(next() * AMOUNTS.length)])
      const failed = notFinite(laid(amounts))
      if (failed.length > 0) bad.push(`${seed}: ${failed[0]} of ${amounts.join(' ')}`)
    }
    expect(bad).toEqual([])
  })
})
