import { beforeEach, describe, expect, it } from 'vitest'
import { swatch } from '../model/defaults'
import { barsOf, sankeyOf } from '../model/sankey'
import { SANKEY_HUES } from '../model/sankeyStyle'
import { budget, withSankeyOf } from '../model/testing/sankeys'
import type { ID } from '../model/types'
import { useDoc } from './docStore'

/**
 * The look of a Sankey in the store: the word of its style, the word of its colours and how far its columns
 * step down in 3D change in one step for every Sankey that is named, and Undo gives the step back whole.
 */

const s = () => useDoc.getState()
const steps = (): number => s().past.length
const look = (id: ID) => {
  const { style, theme, fall } = sankeyOf(s().doc, id) ?? {}
  return { style, theme, fall }
}

beforeEach(() => s().setDocument(withSankeyOf(budget(), [['Mill', 'Flour', 40], ['Mill', 'Bran', 8]], 'sk2')))

describe('the look of a Sankey in the store', () => {
  it('changes the style, the colours and the fall of a Sankey in one step, which Undo gives back whole', () => {
    const before = s().doc
    s().setSankeyLook(['sk1'], { style: 'paper', theme: 'pastel', fall: 40 })
    expect(look('sk1')).toEqual({ style: 'paper', theme: 'pastel', fall: 40 })
    expect(look('sk2')).toEqual({ style: 'ribbons', theme: 'drawing', fall: 0 })
    expect(steps()).toBe(1)
    s().undo()
    expect(s().doc).toBe(before)
  })

  it('lets the bars of the Sankey follow its fall in the same step', () => {
    // A bar of a staircase stands on its layer and is taller: no bar is lifted.
    const high = (id: ID): number => s().doc.nodes[id].size.height
    const [salary, mill] = [high('Salary'), high('Mill')]
    s().setSankeyLook(['sk1'], { fall: 40 })
    expect(high('Salary')).toBeGreaterThan(salary)
    expect(s().doc.nodes.Salary.lift ?? 0).toBe(0)
    expect(high('Mill')).toBe(mill)
    expect(steps()).toBe(1)
  })

  it('changes every Sankey that is named in one step', () => {
    const before = s().doc
    s().setSankeyLook(['sk1', 'sk2'], { fall: 40 })
    expect([look('sk1').fall, look('sk2').fall]).toEqual([40, 40])
    expect(steps()).toBe(1)
    s().undo()
    expect(s().doc).toBe(before)
  })

  it('lays no step where nothing changes', () => {
    s().setSankeyLook(['sk1', 'sk2'], { style: 'ribbons', fall: 0 })
    expect(steps()).toBe(0)
  })

  it('passes by a Sankey that is not there and a look that breaks a bound', () => {
    s().setSankeyLook(['sk9'], { fall: 40 })
    s().setSankeyLook(['sk1'], { fall: 201 })
    s().setSankeyLook(['sk1'], { style: 'two words' })
    expect(steps()).toBe(0)
    s().setSankeyLook(['sk9', 'sk2'], { fall: 40 })
    expect([look('sk1').fall, look('sk2').fall]).toEqual([0, 40])
  })
})

/**
 * The colours of a Sankey in the store: a pick that deals other fills writes them into the bars in the step
 * that changes the word, and into each bar as it was drawn where the drawing is in a look.
 */
describe('the colours of a Sankey in the store', () => {
  const fills = (id: ID): string[] => barsOf(s().doc, id).map((bar) => bar.style.fill)
  const bars = (id: ID): number => barsOf(s().doc, id).length
  const TEAL = swatch('teal')
  const SLATE = swatch('slate')
  const hues = (count: number): string[] => Array.from({ length: count }, (_, at) => SANKEY_HUES[at % SANKEY_HUES.length])

  it('writes no fill between the drawing colours and Pastel, and replaces none', () => {
    const before = fills('sk1')
    expect(s().setSankeyLook(['sk1'], { theme: 'pastel' })).toBe(0)
    expect(fills('sk1')).toEqual(before)
    expect(look('sk1').theme).toBe('pastel')
    expect(s().setSankeyLook(['sk1'], { theme: 'drawing' })).toBe(0)
    expect(fills('sk1')).toEqual(before)
  })

  it('gives every bar of the named Sankey teal under One colour, in the one step that Undo gives back whole', () => {
    const before = s().doc
    const other = fills('sk2')
    s().setSankeyLook(['sk1'], { theme: 'one' })
    expect(fills('sk1')).toEqual(Array.from({ length: bars('sk1') }, () => TEAL))
    expect(fills('sk2')).toEqual(other)
    expect(steps()).toBe(1)
    s().undo()
    expect(s().doc).toBe(before)
  })

  it('is grey under By meaning, and deals the hues anew on the way back to the drawing colours', () => {
    s().setSankeyLook(['sk1'], { theme: 'meaning' })
    expect(fills('sk1')).toEqual(Array.from({ length: bars('sk1') }, () => SLATE))
    expect(s().setSankeyLook(['sk1'], { theme: 'drawing' })).toBe(0)
    expect(fills('sk1')).toEqual(hues(bars('sk1')))
  })

  it('answers how many colours of a person it replaced, over every Sankey that is named', () => {
    s().setSankeyLook(['sk1', 'sk2'], { theme: 'one' })
    s().updateNodes(['Salary', 'Mill'], { style: { fill: swatch('green') } })
    expect(s().setSankeyLook(['sk1', 'sk2'], { theme: 'meaning' })).toBe(2)
    expect(s().setSankeyLook(['sk1', 'sk2'], { theme: 'meaning' })).toBe(0)
  })

  it.each(['dark', 'neon'] as const)('under the look %s writes the colours into the bars as drawn: "As drawn" ends in them', (palette) => {
    s().setSankeyLook(['sk1'], { theme: 'meaning' })
    s().setSankeyLook(['sk1'], { theme: 'drawing' })
    s().setDrawingLook(palette)
    s().setSankeyLook(['sk1'], { theme: 'one' })
    s().setDrawingLook('none')
    expect(fills('sk1')).toEqual(Array.from({ length: bars('sk1') }, () => TEAL))
  })

  it.each(['dark', 'neon'] as const)('through the look %s and back a Sankey in its hues loses no colour', (palette) => {
    s().setSankeyLook(['sk1'], { theme: 'meaning' })
    s().setSankeyLook(['sk1'], { theme: 'drawing' })
    const before = fills('sk1')
    s().setDrawingLook(palette)
    s().setSankeyLook(['sk1'], { theme: 'pastel' })
    s().setDrawingLook('none')
    expect(fills('sk1')).toEqual(before)
  })
})
