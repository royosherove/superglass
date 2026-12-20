import { describe, expect, it, vi } from 'vitest'
import { sankeyBesideCounted } from '../../export/testing/sankeyCounted'
import { diagramPicture } from './picture'
import { holding } from './testing/holding'

/*
 * The words beside the bars of a Sankey are not in a small picture, so nothing of them is measured for it: the
 * names of the bars of one Sankey can take seconds, and a small picture is made while a card is drawn.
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

/** How many lines of words are measured for the small picture of a Sankey of so many pairs of bars. */
function measuredFor(pairs: number): number {
  const before = measured.lines
  const svg = diagramPicture(holding(sankeyBesideCounted(pairs).doc), 'inner') ?? ''
  expect(svg.match(/data-band=/g)).toHaveLength(pairs)
  return measured.lines - before
}

describe('the small picture of a diagram that holds a Sankey: the words of its bars', () => {
  it('measures no line of the words beside a bar, however many bars the Sankey has', () => {
    expect([measuredFor(3), measuredFor(30)]).toEqual([0, 0])
  })
})
