import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/**
 * What the stylesheet says of the bar over a selection folded to one button (FoldedTools.tsx, whose test holds
 * the class and the button these selectors name). What a window paints is measured in the app.
 */

const css = sheet('ui/stageRoom/foldedTools.css')

describe('the bar over a selection, folded', () => {
  it('takes every other child of a folded bar off the page: out of sight, of the keyboard’s reach and of a reader’s', () => {
    expect([...declarations(css, ".seltool[data-folded='true'] > :not(.seltool__folded)")]).toEqual([['display', 'none']])
  })

  it('takes the one button off the page of a bar that is not folded, in the same way', () => {
    expect([...declarations(css, ".seltool:not([data-folded='true']) > .seltool__folded")]).toEqual([['display', 'none']])
  })
})
