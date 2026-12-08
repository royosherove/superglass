import { describe, expect, it } from 'vitest'
import { LABEL_FONTS, labelFont, MONO_FONT_LICENCE } from './fonts'

describe('the fonts of the scene', () => {
  it('draws a label in the usual font unless its shape says the monospace one', () => {
    expect(labelFont(false, false)).toBe(LABEL_FONTS.regular)
    expect(labelFont(true, true)).toBe(LABEL_FONTS.boldItalic)
    expect(labelFont(false, false, 'mono')).toMatch(/DejaVuSansMono/)
    expect(labelFont(false, false, 'mono')).not.toBe(LABEL_FONTS.regular)
  })

  it('has a regular and a bold cut of the monospace font: slanted words in it stand upright', () => {
    expect(labelFont(true, false, 'mono')).toMatch(/DejaVuSansMono-Bold/)
    expect(labelFont(false, true, 'mono')).toBe(labelFont(false, false, 'mono'))
    expect(labelFont(true, true, 'mono')).toBe(labelFont(true, false, 'mono'))
  })

  it('carries the monospace font\'s licence as a file of its own', () => {
    expect(MONO_FONT_LICENCE).toMatch(/dejavu-sans-mono\/LICENSE\.txt/)
  })
})
