import { describe, expect, it } from 'vitest'
import { contrast, toHex } from '../model/colors'
import { BACKGROUNDS } from '../model/defaults'
import { colourOn, READY_COLOURS, RIM_DARK, RIM_WHITE, rimsOn } from './colours'

describe('the colours of the marker on what is selected', () => {
  it('offers pink, sky blue, blue and orange: not the green of a shape at work nor the red near a breakpoint', () => {
    expect(READY_COLOURS.map(({ name }) => name)).toEqual(['Pink', 'Sky blue', 'Blue', 'Orange'])
  })

  it('paints "auto" in the colour of the selection, told from each canvas the app offers at 5.5 to 1 at the least', () => {
    for (const { name, color } of BACKGROUNDS) expect(contrast(colourOn('auto', color), color), name).toBeGreaterThanOrEqual(5.5)
  })

  it('paints a colour of the person\'s own as it is, on any canvas', () => {
    for (const { color } of BACKGROUNDS) expect(colourOn('#cc79a7', color)).toBe('#cc79a7')
  })

  it('offers only colours told from each canvas the app offers at 2 to 1 at the least', () => {
    for (const ready of READY_COLOURS) for (const { name, color } of BACKGROUNDS) expect(contrast(ready.color, color), `${ready.name} on ${name}`).toBeGreaterThanOrEqual(2)
  })

  it('gives every marker a white rim and a dark one', () => {
    for (const { color } of BACKGROUNDS) expect(Object.values(rimsOn(color)).sort()).toEqual([RIM_DARK, RIM_WHITE])
  })

  it('puts outside the rim that stands off the canvas, at 4 to 1 at the least on each canvas the app offers', () => {
    for (const { name, color } of BACKGROUNDS) expect(contrast(rimsOn(color).outer, color), name).toBeGreaterThanOrEqual(4)
  })

  it('has a rim that stands off any colour a person can give a canvas: the better of the two at 4 to 1, on 4,096 colours', () => {
    const steps = Array.from({ length: 16 }, (_, step) => step * 17)
    let worst = Number.POSITIVE_INFINITY
    for (const r of steps) for (const g of steps) for (const b of steps) {
      const canvas = toHex({ r, g, b })
      worst = Math.min(worst, Math.max(contrast(RIM_WHITE, canvas), contrast(RIM_DARK, canvas)))
    }
    expect(worst).toBeGreaterThanOrEqual(4)
  })
})
