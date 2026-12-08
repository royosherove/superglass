import { describe, expect, it } from 'vitest'
import { declarations, followed, sheet } from '../../../styles/testing/sheet'
import { EYE_HOST_ATTRIBUTE } from './eyeHost'

/**
 * Where the eyes of the layers' name tabs stand in the stacking of the page. Their overlay is the stage's LAST, for
 * Tab (eyeHost.test.ts), and with the level of the others it lay over the stage's bars, cards and legend and took
 * their clicks: a click on the button "Side view" hid the layer whose name had slid under it. One rule of the
 * shell's sheet puts it under them. These tests read the sheets; that the bar takes the click is seen in the app.
 */
const SHELL = sheet('styles/shell.css')
const TOKENS = declarations(sheet('styles/tokens.css'), ':root')

/** The level at which a rule of the shell's sheet stacks what its selector names; not a number where it gives none. */
const levelOf = (selector: string): number => Number(followed(declarations(SHELL, selector).get('z-index') ?? 'none', TOKENS))

describe('the overlay of the eyes in the stacking of the page', () => {
  it('stands under the stage’s other overlays: a bar, a card or the legend that lies over an eye covers it and takes the click', () => {
    expect(levelOf(`.app__overlay[${EYE_HOST_ATTRIBUTE}]`)).toBeLessThan(levelOf('.app__overlay'))
  })

  it('stands over the canvas, which has no level of its own', () => {
    expect(levelOf(`.app__overlay[${EYE_HOST_ATTRIBUTE}]`)).toBeGreaterThan(0)
    expect(declarations(SHELL, '.app__canvas').has('z-index')).toBe(false)
  })
})
