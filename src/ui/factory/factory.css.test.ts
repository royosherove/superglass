import { describe, expect, it } from 'vitest'
import { contrast, parseHex } from '../../model/colors'
import { declarations, sheet } from '../../styles/testing/sheet'
import { colourOf } from '../../styles/testing/themes'

/*
 * What the frame's sheet says of the run chip's tones, held by its text and by the page's tokens.
 */

/** What small words must stand out by to be read. */
const READABLE = 4.5

describe('the run chip’s headline', () => {
  it('wears a warning in the warning’s own colour: an amber that is read on the strip, in the dark theme and in the light one', () => {
    const colour = declarations(sheet('ui/factory/factory.css'), ".factory-chip__text[data-tone='warn']").get('color') ?? ''
    const strip = declarations(sheet('styles/shell.css'), '.app__strip').get('background') ?? ''

    expect(colour).toBe('var(--warn)')
    for (const theme of ['dark', 'light'] as const) {
      const warning = colourOf(theme, colour)
      const { r, g, b } = parseHex(warning)

      expect(r > g && g > b, `an amber in the ${theme} theme: ${warning}`).toBe(true)
      expect(contrast(warning, colourOf(theme, strip)), `on the strip in the ${theme} theme`).toBeGreaterThanOrEqual(READABLE)
    }
  })
})
