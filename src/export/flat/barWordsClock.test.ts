import { describe, expect, it, vi } from 'vitest'
import type { ArchDocument } from '../../model/types'
import { parseDocument } from '../../model/validate'
import { itByTheClock, roomFor } from '../../testing/time'
import { sankeyBesideCounted } from '../testing/sankeyCounted'
import { buildFlatDiagram } from './build'

/*
 * The clock while the stage measures the words of the bars of one Sankey: it is asked between the words of any
 * two bars, so the longest silence of a flat drawing does not grow with the bars of a Sankey or with their names.
 */

const measured = vi.hoisted(() => ({ lines: 0 }))

vi.mock('../../scene/names/nameRules', async (rules) => {
  const real = await rules<typeof import('../../scene/names/nameRules')>()
  const lineWidth: typeof real.lineWidth = (...line) => {
    measured.lines++
    return real.lineWidth(...line)
  }
  return { ...real, lineWidth }
})

/** How many lines of words are measured at the most between two askings of the clock while a Sankey of so many pairs of bars is laid. */
function mostMeasuredBetweenAskings(pairs: number): number {
  const { doc } = sankeyBesideCounted(pairs)
  let before = measured.lines
  let most = 0
  const whileWorking = (): void => {
    most = Math.max(most, measured.lines - before)
    before = measured.lines
  }
  buildFlatDiagram(doc, { bands: true, whileWorking })
  return most
}

/** A Sankey of so many pairs of bars as a file gives it, the name of every bar as long as a file keeps a name: 2,000 words of four letters. */
function withLongNames(pairs: number): ArchDocument {
  const { doc } = sankeyBesideCounted(pairs)
  for (const bar of Object.values(doc.nodes)) bar.label = Array.from({ length: 2000 }, (_, nth) => `w${String(nth % 1000).padStart(3, '0')}`).join(' ')
  return parseDocument(JSON.parse(JSON.stringify(doc))).doc
}

describe('the words of the bars of a Sankey in a flat drawing: the clock', () => {
  it('measures the words of no more bars between two askings of the clock for a Sankey of more bars', () => {
    const few = mostMeasuredBetweenAskings(3)
    expect(few).toBeGreaterThan(0)
    expect(mostMeasuredBetweenAskings(30)).toBeLessThanOrEqual(few)
  })

  // Measured: 1,000 pairs are laid in about 6 s, the longest silence about 0.02 s; with the words of all bars in one step it was 1.4 s and more.
  itByTheClock(
    'the longest silence between two askings stays under half a second for 1,000 pairs of bars whose names have 10,000 letters',
    () => {
      const doc = withLongNames(1000)
      let last: number | undefined
      let longest = 0
      const whileWorking = (): void => {
        const now = performance.now()
        if (last !== undefined) longest = Math.max(longest, now - last)
        last = now
      }
      buildFlatDiagram(doc, { bands: true, whileWorking })
      expect(longest).toBeLessThan(500)
    },
    roomFor(12),
  )
})
