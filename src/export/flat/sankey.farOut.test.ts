import { describe, expect, it, vi } from 'vitest'
import { sankeysOf } from '../../model/sankey'
import { budget } from '../../model/testing/sankeys'
import { bandsDrawn } from '../../scene/sankey/bandArrays'
import { renderSvg } from '../svg'
import { buildFlatDiagram } from './build'

/*
 * A band whose outline is no place that a file can hold (not a number, or far past any drawing) writes no path:
 * the flat drawing leaves it out and tells of it by its id, and lays every other band.
 */

/** Where the first band of the stage begins, where a row sets it: the stage itself lets no such place through. */
const far = vi.hoisted(() => ({ x: null as number | null }))

vi.mock('../../scene/sankey/bandArrays', async (original) => {
  const stage = await original<typeof import('../../scene/sankey/bandArrays')>()
  return {
    ...stage,
    bandsDrawn: (...asked: Parameters<typeof stage.bandsDrawn>) =>
      stage.bandsDrawn(...asked).map((band, at) => (far.x !== null && at === 0 && band.ends ? { ...band, ends: { ...band.ends, from: { ...band.ends.from, x: far.x } } } : band)),
  }
})

describe('a band of a Sankey whose outline is no place of a file', () => {
  it.each([
    ['not a number', Number.NaN],
    ['boundless', Number.POSITIVE_INFINITY],
    ['1e308', 1e308],
    ['a hundred million', 1e8],
  ])('%s: the band is left out and told once by its id, the others are laid, and the text holds no such number', (_what, x) => {
    const doc = budget()
    far.x = null
    const stage = sankeysOf(doc).flatMap((sankey) => bandsDrawn(doc, sankey.id))
    far.x = x
    const told: [string, string][] = []
    const flat = buildFlatDiagram(doc, { bands: true, tell: (why, band) => told.push([why, band]) })
    const laid = flat.layers.flatMap((layer) => layer.bands ?? []).map((band) => band.id)
    expect(told).toEqual([['band-no-place', stage[0].id]])
    expect(laid.toSorted()).toEqual(stage.slice(1).map((band) => band.id).toSorted())
    expect([flat.bounds.x, flat.bounds.y, flat.bounds.width, flat.bounds.height].every((side) => Math.abs(side) < 1e6)).toBe(true)
    const { svg } = renderSvg(doc, { tell: () => undefined })
    expect(svg).not.toMatch(/NaN|Infinity|e\+\d/)
    far.x = null
  })

  it('tells of no band of a drawing as the stage draws it', () => {
    far.x = null
    const told: string[] = []
    buildFlatDiagram(budget(), { bands: true, tell: (why) => told.push(why) })
    expect(told).toEqual([])
  })
})
