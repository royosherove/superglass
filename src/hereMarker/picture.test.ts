import { describe, expect, it } from 'vitest'
import { SHAPES, SIZES } from './choice'
import { RIM_DARK, RIM_WHITE } from './colours'
import { SIZE_PX } from './outline'
import { pictureOf } from './picture'

const BLUEPRINT = '#0f2440'
const PAPER = '#f3f5f9'
const PINK = '#cc79a7'

describe('the picture of a marker, as both painters read it', () => {
  it('lays the rim that stands off the canvas first, 2 px seen, then the other, 1 px seen, then the form in the marker\'s colour', () => {
    for (const shape of SHAPES) {
      const [outer, inner, form] = pictureOf({ shape, colour: PINK }, SIZE_PX.medium, BLUEPRINT, 'down')
      expect(outer).toMatchObject({ fill: null, stroke: { colour: RIM_WHITE, width: 6 } })
      expect(inner).toMatchObject({ fill: null, stroke: { colour: RIM_DARK, width: 2 } })
      expect(form).toMatchObject({ fill: PINK, stroke: null })
      expect(inner.lines).toEqual(outer.lines)
      expect(form.lines[0]).toEqual(outer.lines[0])
    }
  })

  it('puts the dark rim outside on a light canvas', () => {
    const [outer, inner] = pictureOf({ shape: 'drop', colour: PINK }, SIZE_PX.medium, PAPER, 'down')
    expect([outer.stroke?.colour, inner.stroke?.colour]).toEqual([RIM_DARK, RIM_WHITE])
  })

  it('paints "auto" in the colour of the selection on that canvas: amber on a dark one, blue on a light one', () => {
    expect(pictureOf({ shape: 'drop', colour: 'auto' }, SIZE_PX.medium, BLUEPRINT, 'down')[2].fill).toBe('#ffb627')
    expect(pictureOf({ shape: 'drop', colour: 'auto' }, SIZE_PX.medium, PAPER, 'down')[2].fill).toBe('#1f55e0')
  })

  it('ends a drop with its white dot, and a pin with the thin edge of its hole, through which the canvas is seen', () => {
    const drop = pictureOf({ shape: 'drop', colour: PINK }, SIZE_PX.medium, BLUEPRINT, 'down')
    expect(drop).toHaveLength(4)
    expect(drop[3]).toMatchObject({ fill: RIM_WHITE, stroke: null })
    const pin = pictureOf({ shape: 'pin', colour: PINK }, SIZE_PX.medium, BLUEPRINT, 'down')
    expect(pin).toHaveLength(4)
    expect(pin[2].lines).toHaveLength(2)
    expect(pin[3]).toMatchObject({ fill: null, stroke: { colour: RIM_DARK, width: 1 } })
    expect(pin[3].lines[0]).toEqual(pin[2].lines[1])
    expect(pictureOf({ shape: 'arrow', colour: PINK }, SIZE_PX.medium, BLUEPRINT, 'down')).toHaveLength(3)
  })

  it('keeps every line, with its rims, inside the marker\'s size, at every size and of every form', () => {
    for (const shape of SHAPES) for (const size of SIZES) for (const side of ['down', 'up'] as const) {
      const { width, height } = SIZE_PX[size]
      for (const layer of pictureOf({ shape, colour: PINK }, SIZE_PX[size], BLUEPRINT, side)) for (const { x, y } of layer.lines.flat()) {
        expect(x).toBeGreaterThanOrEqual(3 - 1e-9)
        expect(x).toBeLessThanOrEqual(width - 3 + 1e-9)
        expect(y).toBeGreaterThanOrEqual(3 - 1e-9)
        expect(y).toBeLessThanOrEqual(height - 3 + 1e-9)
      }
    }
  })

  it('has its tip, with its rims, at the middle of the lower edge where it points down, and of the upper edge where it points up', () => {
    for (const shape of SHAPES) for (const size of SIZES) {
      const { width, height } = SIZE_PX[size]
      expect(pictureOf({ shape, colour: PINK }, SIZE_PX[size], BLUEPRINT, 'down')[0].lines[0][0]).toEqual({ x: width / 2, y: height - 3 })
      expect(pictureOf({ shape, colour: PINK }, SIZE_PX[size], BLUEPRINT, 'up')[0].lines[0][0]).toEqual({ x: width / 2, y: 3 })
    }
  })
})
