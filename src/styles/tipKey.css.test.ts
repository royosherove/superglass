import { describe, expect, it } from 'vitest'
import { declarations, sheet } from './testing/sheet'

/**
 * A tip that shows a key cap (src/ui/kit/Tooltip.tsx) is as wide as its words and the cap need: the kit's sheet
 * gives the words the room they have in a tip without a cap, so a sentence that stands on one line there does
 * not break when its key is shown. What a page paints is measured in the running app.
 */
const CSS = sheet('styles/kit.css')
const px = (value: string | undefined): number => Number.parseFloat(value ?? '')

describe('the kit’s sheet for a tip with a key cap', () => {
  it('gives the words the width of a tip without a cap, less its padding at both sides', () => {
    const tip = declarations(CSS, '.k-tooltip')
    const [, side] = (tip.get('padding') ?? '').split(' ')
    expect(declarations(CSS, '.k-tooltip > span:has(+ .k-kbd)').get('max-width')).toBe(`${px(tip.get('max-width')) - 2 * px(side)}px`)
  })

  it('lets the tip grow by its cap', () => {
    expect(declarations(CSS, '.k-tooltip:has(> .k-kbd)').get('max-width')).toBe('none')
  })
})
