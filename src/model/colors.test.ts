import { describe, expect, it } from 'vitest'
import { contrast, edgeTextColors, INK_DARK, INK_LIGHT, mix, NO_TEXT_PLATE } from './colors'
import { createEdge } from './defaults'
import type { EdgeStyle } from './types'

describe('contrast', () => {
  it('is 21 for black on white', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 10)
  })

  it('is 1 for a colour against itself', () => {
    expect(contrast('#5877b0', '#5877b0')).toBe(1)
  })

  it('is the same whichever colour is named first', () => {
    expect(contrast('#0f2440', '#9bacca')).toBe(contrast('#9bacca', '#0f2440'))
  })

  it('gives the WCAG ratio: the grey #767676 is the darkest that is 4.5 to 1 on white', () => {
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2)
    expect(contrast('#777777', '#ffffff')).toBeLessThan(4.5)
  })
})

describe('the colours of the text of a connector and of the plate under it', () => {
  const LIGHT = '#ffffff'
  const DARK = '#0f2440'
  const line = (style: Partial<EdgeStyle> = {}) => createEdge({ id: 'e', source: 'a', target: 'b', label: 'asks', style })

  it('with neither said: the text in the colour of the line and the plate in the colour of the ground, light and dark', () => {
    expect(edgeTextColors(line(), LIGHT)).toEqual({ text: INK_DARK, plate: LIGHT, ownPlate: false })
    expect(edgeTextColors(line(), DARK)).toEqual({ text: INK_LIGHT, plate: DARK, ownPlate: false })
    expect(edgeTextColors(line({ color: '#e5383b' }), DARK)).toEqual({ text: '#e5383b', plate: DARK, ownPlate: false })
  })

  it('a colour of the text alone: the text in it, the plate in the colour of the ground', () => {
    expect(edgeTextColors(line({ color: '#e5383b', textColor: '#ffe066' }), DARK)).toEqual({ text: '#ffe066', plate: DARK, ownPlate: false })
  })

  it('a colour of the plate alone: the plate in it and the text in the ink that reads on it, whatever the ground and the line', () => {
    for (const ground of [LIGHT, DARK]) {
      expect(edgeTextColors(line({ color: '#e5383b', textBackground: '#101820' }), ground)).toEqual({ text: INK_LIGHT, plate: '#101820', ownPlate: true })
      expect(edgeTextColors(line({ textBackground: '#ffe066' }), ground)).toEqual({ text: INK_DARK, plate: '#ffe066', ownPlate: true })
    }
  })

  it('both: each as it is said', () => {
    expect(edgeTextColors(line({ textColor: '#ffe066', textBackground: '#101820' }), LIGHT)).toEqual({ text: '#ffe066', plate: '#101820', ownPlate: true })
  })

  it('a see-through connector: its text is mixed toward the ground, its plate never', () => {
    expect(edgeTextColors(line({ color: '#e5383b', opacity: 0.25 }), DARK)).toEqual({ text: mix(DARK, '#e5383b', 0.25), plate: DARK, ownPlate: false })
    expect(edgeTextColors(line({ textColor: '#ffe066', textBackground: '#101820', opacity: 0.25 }), LIGHT)).toEqual({ text: mix(LIGHT, '#ffe066', 0.25), plate: '#101820', ownPlate: true })
    // An opacity outside nought to one is held there.
    expect(edgeTextColors(line({ textColor: '#ffe066', opacity: 3 }), DARK).text).toBe('#ffe066')
    expect(edgeTextColors(line({ textColor: '#ffe066', opacity: -1 }), DARK).text).toBe(mix(DARK, '#ffe066', 0))
  })
})

describe('the colours of the text of a connector that says that no plate is drawn under it', () => {
  const LIGHT = '#ffffff'
  const DARK = '#0f2440'
  const line = (style: Partial<EdgeStyle> = {}) => createEdge({ id: 'e', source: 'a', target: 'b', label: 'asks', style })
  const bare = (style: Partial<EdgeStyle> = {}) => line({ ...style, textPlate: NO_TEXT_PLATE })

  it('the word is none', () => {
    expect(NO_TEXT_PLATE).toBe('none')
  })

  it('with no colour of the text: the text in the colour of the line as with nothing said, on a light and on a dark ground', () => {
    expect(edgeTextColors(bare(), LIGHT)).toEqual({ text: INK_DARK, plate: LIGHT, ownPlate: false, noPlate: true })
    expect(edgeTextColors(bare(), DARK)).toEqual({ text: INK_LIGHT, plate: DARK, ownPlate: false, noPlate: true })
    expect(edgeTextColors(bare({ color: '#e5383b' }), DARK)).toEqual({ text: '#e5383b', plate: DARK, ownPlate: false, noPlate: true })
  })

  it('with a colour of the text: the text in it, on a light and on a dark ground', () => {
    for (const ground of [LIGHT, DARK]) {
      expect(edgeTextColors(bare({ color: '#e5383b', textColor: '#ffe066' }), ground)).toEqual({ text: '#ffe066', plate: ground, ownPlate: false, noPlate: true })
    }
  })

  it('a see-through connector: its text is mixed toward the ground as with nothing said', () => {
    expect(edgeTextColors(bare({ color: '#e5383b', opacity: 0.25 }), DARK)).toEqual({ text: mix(DARK, '#e5383b', 0.25), plate: DARK, ownPlate: false, noPlate: true })
    expect(edgeTextColors(bare({ textColor: '#ffe066', opacity: 0.25 }), LIGHT)).toEqual({ text: mix(LIGHT, '#ffe066', 0.25), plate: LIGHT, ownPlate: false, noPlate: true })
  })

  it('but for that one answer it is the answer of a connector that says nothing for the plate', () => {
    for (const style of [{}, { color: '#e5383b' }, { textColor: '#ffe066' }, { opacity: 0.25 }] as Array<Partial<EdgeStyle>>) {
      const { noPlate, ...rest } = edgeTextColors(bare(style), DARK)
      expect(noPlate).toBe(true)
      expect(rest).toEqual(edgeTextColors(line(style), DARK))
    }
  })

  it('with a colour of the plate beside the word: the answer of the word alone, the colour is not drawn', () => {
    for (const style of [{}, { color: '#e5383b' }, { textColor: '#ffe066' }, { opacity: 0.25 }] as Array<Partial<EdgeStyle>>) {
      expect(edgeTextColors(bare({ ...style, textBackground: '#101820' }), DARK)).toEqual(edgeTextColors(bare(style), DARK))
    }
  })

  it('says so only where the word stands: no other connector has that answer, nor one with another word', () => {
    for (const style of [{}, { textColor: '#ffe066' }, { textBackground: '#101820' }, { textBackground: '#ffffff' }, { textPlate: 'None' }, { textPlate: 'drawn', textBackground: '#101820' }] as Array<Partial<EdgeStyle>>) {
      const { textPlate: _word, ...without } = style
      expect(edgeTextColors(line(style), DARK)).toEqual(edgeTextColors(line(without), DARK))
      expect('noPlate' in edgeTextColors(line(style), DARK)).toBe(false)
    }
  })
})
