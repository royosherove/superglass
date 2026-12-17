import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DiagramContent } from '../../model/types'
import { laidOut } from './index'
import type { Drawn } from './index'
import { LAID_LIMITS } from './limits'
import { chain, fan, inTowers } from './testing/drawn'

type Places = Record<string, number[]>
const placesOf = (content: Pick<DiagramContent, 'nodes'>): Places =>
  Object.fromEntries(Object.values(content.nodes).map((node) => [node.id, [node.position.x, node.position.z, node.size.width, node.size.depth]]))
const longest = (places: Places): number => {
  const all = Object.values(places)
  const side = (at: 0 | 1): number => Math.max(...all.map((p) => p[at] + p[at + 2] / 2)) - Math.min(...all.map((p) => p[at] - p[at + 2] / 2))
  return Math.max(side(0), side(1))
}

// Every arrangement is written down with the places before and after it; the arrangement is the real one.
const arranged = vi.hoisted(() => ({ list: [] as Array<{ strategy: string; before: Places; after: Places; fits: boolean }> }))
vi.mock('../../api/layout', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../api/layout')>()
  const layoutDiagram: typeof real.layoutDiagram = (content, options, leftToFix) => {
    const before = placesOf(content)
    const outcome = real.layoutDiagram(content, options, leftToFix)
    const past = real.pastAFile(Object.values(content.nodes))
    arranged.list.push({ strategy: options.strategy ?? 'flow', before, after: placesOf(content), fits: past.shapes + past.zones === 0 })
    return outcome
  }
  return { ...real, layoutDiagram }
})

function opened(drawn: Drawn): Places {
  const out = laidOut('plan.mmd', drawn)
  if ('refused' in out) throw new Error(out.refused.kind)
  return placesOf(out.doc)
}

describe('the one or two arrangements of a drawing that is laid out', () => {
  beforeEach(() => {
    arranged.list = []
  })

  it('arranges a drawing once where its flow is no longer than the figure: a chain of three hundred', () => {
    const stands = opened(chain(300))
    expect(arranged.list.map((one) => one.strategy)).toEqual(['flow'])
    expect(longest(stands)).toBeLessThanOrEqual(LAID_LIMITS.longestFlow)
    expect(stands).toEqual(arranged.list[0].after)
  })

  it('arranges a long flow a second time in equal cells, from the same first places, and keeps the shorter: one shape joined to 999', () => {
    const stands = opened(fan(999))
    const [flow, cells] = arranged.list
    expect(arranged.list.map((one) => one.strategy)).toEqual(['flow', 'grid'])
    expect(cells.before).toEqual(flow.before)
    expect([flow.fits, cells.fits]).toEqual([true, true])
    expect(longest(flow.after)).toBeGreaterThan(LAID_LIMITS.longestFlow)
    expect(longest(cells.after)).toBeLessThan(longest(flow.after))
    expect(stands).toEqual(cells.after)
  })

  it('keeps the flow where equal cells fit a file too and are longer: one shape joined to 150, seven zones deep', () => {
    const stands = opened(fan(150, 7))
    const [flow, cells] = arranged.list
    expect(arranged.list.map((one) => one.strategy)).toEqual(['flow', 'grid'])
    expect([flow.fits, cells.fits]).toEqual([true, true])
    expect(longest(flow.after)).toBeGreaterThan(LAID_LIMITS.longestFlow)
    expect(longest(cells.after)).toBeGreaterThan(longest(flow.after))
    expect(stands).toEqual(flow.after)
  })

  it('keeps the flow where equal cells do not fit a file: zones ten deep with a thousand connectors', () => {
    const stands = opened(inTowers(900, 1000))
    const [flow, cells] = arranged.list
    expect([flow.fits, cells.fits]).toEqual([true, false])
    expect(stands).toEqual(flow.after)
  })

  it('keeps the cells where the flow does not fit a file, however short the flow is elsewhere: one zone longer than a side may be', () => {
    const stands = opened(fan(800, 1))
    const [flow, cells] = arranged.list
    expect([flow.fits, cells.fits]).toEqual([false, true])
    expect(stands).toEqual(cells.after)
  })
})
