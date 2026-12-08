import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../../../styles/testing/sheet'

/**
 * What the stylesheet says of a row of Simulate's ready-made what-ifs (`WhatIfSection.tsx`): a button and, where
 * the what-if does not fit, the reason beside it. What a window paints is measured in the app.
 */

const css = sheet('ui/factory/simulate/panel/panel.css')
const REASON = '.sim-panel-offer > .sim-panel-why'

describe('the reason of a ready-made what-if that does not fit', () => {
  it('goes under its button where it would have less than 86 px beside it: a long name never squeezes it into a column of single words', () => {
    expect(declarations(css, '.sim-panel-offer').get('flex-wrap')).toBe('wrap')
    expect(declarations(css, REASON).get('flex')).toBe('1 1 86px')
  })

  it('takes the room it had where it stays beside its button: no wider than its words, and the button keeps its own width', () => {
    expect(declarations(css, REASON).get('max-width')).toBe('max-content')
    expect(declarations(css, '.sim-panel-pick').get('flex')).toBe('none')
  })
})
