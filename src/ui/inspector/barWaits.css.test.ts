import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/**
 * What the stylesheet says of the bar over a selection while it waits for the place of another selection
 * (useFollowSelection.ts, whose test holds when the bar says `data-waits`). What a window paints is measured in
 * the app.
 */

const css = sheet('ui/inspector/inspector.css')

describe('the bar over a selection while it waits for its place', () => {
  it('is not painted and takes no press, whatever the fade of its entry says of its opacity meanwhile', () => {
    expect([...declarations(css, ".seltool[data-waits='true']")]).toEqual([
      ['opacity', '0 !important'],
      ['pointer-events', 'none'],
    ])
  })
})
