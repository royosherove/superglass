import { describe, expect, it } from 'vitest'
import { TONE_COLORS } from '../../../../model/factory'
import { chartColor, contrast, lineColor, STANDS_OUT, toneColor } from './chartColor'

/** The dock's ground and text in the two themes (src/styles/tokens.css). */
const DARK = { ground: '#0e1d35', text: '#e8eefb' }
const LIGHT = { ground: '#f6f8fc', text: '#13223a' }

describe('contrast', () => {
  it('is 21 for black on white and 1 for a colour on itself', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 5)
    expect(contrast('#3b82f6', '#3b82f6')).toBeCloseTo(1, 5)
  })

  it('reads the colours of a document and the colours a browser computes', () => {
    expect(contrast('#FFF', '#000')).toBeCloseTo(21, 5)
    expect(contrast('rgb(255, 255, 255)', 'rgb(0 0 0)')).toBeCloseTo(21, 5)
    expect(contrast('rgba(255, 255, 255, 1)', 'rgb(0 0 0 / 100%)')).toBeCloseTo(21, 5)
    expect(contrast(' #ffffff ', '#000000')).toBeCloseTo(21, 5)
  })

  it('is unknown for what is see-through or no colour', () => {
    expect(contrast('rgba(0, 0, 0, 0)', '#ffffff')).toBeNull()
    expect(contrast('rgba(14, 29, 53, 0.5)', '#ffffff')).toBeNull()
    expect(contrast('rgb(14 29 53 / 50%)', '#ffffff')).toBeNull()
    expect(contrast('rgb(300, 0, 0)', '#ffffff')).toBeNull()
    expect(contrast('auto', '#ffffff')).toBeNull()
    expect(contrast('', '#ffffff')).toBeNull()
    expect(contrast('currentColor', '#ffffff')).toBeNull()
    expect(contrast('#ffffff', undefined)).toBeNull()
    expect(contrast(null, '#ffffff')).toBeNull()
  })
})

describe('chartColor', () => {
  it('is the fill of the shape when it stands out from the ground by three to one', () => {
    expect(chartColor('#41e0ff', DARK.ground, DARK.text)).toBe('#41e0ff')
    expect(chartColor('#1f55e0', LIGHT.ground, LIGHT.text)).toBe('#1f55e0')
  })

  it('is the colour of the text when the fill does not', () => {
    // A dark shape on the dark dock, a pale one on the light dock.
    expect(contrast('#162946', DARK.ground)).toBeLessThan(STANDS_OUT)
    expect(chartColor('#162946', DARK.ground, DARK.text)).toBe(DARK.text)
    expect(contrast('#ffe9a8', LIGHT.ground)).toBeLessThan(STANDS_OUT)
    expect(chartColor('#ffe9a8', LIGHT.ground, LIGHT.text)).toBe(LIGHT.text)
  })

  it('draws the same fill in the fill on one ground and in the text colour on the other', () => {
    expect(chartColor('#ffe9a8', DARK.ground, DARK.text)).toBe('#ffe9a8')
    expect(chartColor('#162946', LIGHT.ground, LIGHT.text)).toBe('#162946')
  })

  it('is the colour of the text for a shape with no fill, and when the fill or the ground cannot be read', () => {
    expect(chartColor(undefined, DARK.ground, DARK.text)).toBe(DARK.text)
    expect(chartColor(null, DARK.ground, DARK.text)).toBe(DARK.text)
    expect(chartColor('#41e0ff', '', 'currentColor')).toBe('currentColor')
    expect(chartColor('not a colour', DARK.ground, DARK.text)).toBe(DARK.text)
  })
})

describe('toneColor', () => {
  it('leaves a tone that stands out as it is', () => {
    for (const tone of Object.values(TONE_COLORS)) expect(toneColor(tone, DARK.ground, DARK.text)).toBe(tone)
  })

  it('moves a tone towards the text until it stands out, and keeps the tones apart', () => {
    const shown = Object.values(TONE_COLORS).map((tone) => toneColor(tone, LIGHT.ground, LIGHT.text))
    for (const color of shown) {
      expect(contrast(color, LIGHT.ground)).toBeGreaterThanOrEqual(STANDS_OUT)
      expect(color).not.toBe(LIGHT.text)
    }
    expect(new Set(shown).size).toBe(shown.length)
  })

  it('is the colour of the text for a tone that is the ground itself', () => {
    expect(toneColor(LIGHT.ground, LIGHT.ground, LIGHT.text)).not.toBe(LIGHT.ground)
    expect(contrast(toneColor(LIGHT.ground, LIGHT.ground, LIGHT.text), LIGHT.ground)).toBeGreaterThanOrEqual(STANDS_OUT)
  })

  it('returns the tone as it is when a colour cannot be read', () => {
    expect(toneColor('#2fc55e', '', 'currentColor')).toBe('#2fc55e')
    expect(toneColor('var(--ok)', LIGHT.ground, LIGHT.text)).toBe('var(--ok)')
  })
})

describe('lineColor', () => {
  it('is the fill of a shape that stands out, as chartColor has it', () => {
    for (const fill of ['#1f9d55', '#a8ecc0', '#2fc55e', '#6b70f0']) {
      expect(lineColor(fill, DARK.ground, DARK.text)).toBe(fill)
      expect(lineColor(fill, DARK.ground, DARK.text)).toBe(chartColor(fill, DARK.ground, DARK.text))
    }
    expect(lineColor('#1f9d55', LIGHT.ground, LIGHT.text)).toBe('#1f9d55')
  })

  it('draws two pale shapes in two colours where chartColor gives both the colour of the text', () => {
    // The coding agents and the merge queue of the example on the light ground: 1.28 and 2.13 to one.
    const pale = ['#a8ecc0', '#2fc55e']
    expect(pale.map((fill) => chartColor(fill, LIGHT.ground, LIGHT.text))).toEqual([LIGHT.text, LIGHT.text])
    const shown = pale.map((fill) => lineColor(fill, LIGHT.ground, LIGHT.text))
    expect(shown[0]).not.toBe(shown[1])
    for (const color of shown) {
      expect(color).not.toBe(LIGHT.text)
      expect(contrast(color, LIGHT.ground)).toBeGreaterThanOrEqual(STANDS_OUT)
    }
    // Each is still a green: more green in it than red or blue.
    for (const color of shown) {
      const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16))
      expect(g).toBeGreaterThan(r)
      expect(g).toBeGreaterThan(b)
    }
  })

  it('is the colour of the text for a shape with no fill, or one that cannot be read', () => {
    expect(lineColor(undefined, LIGHT.ground, LIGHT.text)).toBe(LIGHT.text)
    expect(lineColor(null, DARK.ground, DARK.text)).toBe(DARK.text)
    expect(lineColor('transparent', LIGHT.ground, LIGHT.text)).toBe(LIGHT.text)
    expect(lineColor('rgba(168, 236, 192, 0.4)', LIGHT.ground, LIGHT.text)).toBe(LIGHT.text)
    expect(lineColor('var(--fill)', LIGHT.ground, LIGHT.text)).toBe(LIGHT.text)
  })

  it('follows chartColor where the ground or the text colour cannot be read', () => {
    expect(lineColor('#a8ecc0', '', LIGHT.text)).toBe(LIGHT.text)
    expect(lineColor('#a8ecc0', LIGHT.ground, 'currentColor')).toBe('currentColor')
    expect(lineColor('#1f9d55', LIGHT.ground, 'currentColor')).toBe('#1f9d55')
  })
})
