import { describe, expect, it } from 'vitest'
import { MARK_FORMS } from '../model/choices'
import { DIAMOND_REACH, FORM_CODE, GLYPH_HALF, ringAndForm, TRIANGLE_HALF_BASE, TRIANGLE_MIDDLE_DOWN } from './forms'

describe('the forms of a marked tile', () => {
  it('ride to the shader as numbers of their own, none of them the tile as it comes', () => {
    const codes = MARK_FORMS.map((form) => FORM_CODE[form])
    expect(new Set(codes).size).toBe(MARK_FORMS.length)
    expect(codes.every((code) => Number.isInteger(code) && code > 0)).toBe(true)
  })

  it('leave a tile with no form the number it always had: 0, or 1 with the ring of the followed piece', () => {
    expect(ringAndForm(false, undefined)).toBe(0)
    expect(ringAndForm(true, undefined)).toBe(1)
  })

  it('share one number with the ring, and both can be read back from it', () => {
    for (const form of MARK_FORMS) {
      for (const ring of [false, true]) {
        const sent = ringAndForm(ring, form)
        expect(sent % 2 === 1, `${form} ring`).toBe(ring)
        expect(Math.floor(sent / 2), `${form} code`).toBe(FORM_CODE[form])
      }
    }
  })

  it('print the glyph inside the form: its four corners lie within the outline', () => {
    const corner = (form: keyof typeof GLYPH_HALF) => GLYPH_HALF[form]
    // A dot: the corner is nearer the middle than the circle.
    expect(Math.hypot(corner('dot'), corner('dot'))).toBeLessThan(1)
    // A diamond: x + y of the corner is under its reach.
    expect(2 * corner('diamond')).toBeLessThan(DIAMOND_REACH)
    // A triangle: the upper corners lie under its slanting sides, which fall from the point by the square root of three.
    const top = 2 - (1 - TRIANGLE_MIDDLE_DOWN)
    expect(corner('triangle') + Math.sqrt(3) * corner('triangle')).toBeLessThan(top)
    expect(corner('triangle')).toBeLessThan(TRIANGLE_HALF_BASE)
  })
})
