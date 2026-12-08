import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/**
 * The band down the left edge of what is on the drawing is ONE band: an item's row has square left corners, as
 * the heading over it has. The list's own sheet rounds every corner of a row and is loaded after this one, so
 * the rule here must be the stronger of the two by its selector, not by its place.
 */
describe('the style sheet of what is on the drawing, in the list of commands', () => {
  const css = sheet('ui/find/find.css')
  const SQUARE_LEFT = '0 var(--radius-sm) var(--radius-sm) 0'

  it('squares the left corners of an item’s row by a selector stronger than the list’s own round corners', () => {
    expect(declarations(sheet('commands/palette/palette.css'), '.palette__row').get('border-radius')).toBe('var(--radius-sm)')
    expect(declarations(css, '.palette__row.find-row').get('border-radius')).toBe(SQUARE_LEFT)
  })

  it('draws the band on each heading, of the open drawing’s items and of the other drawings’, and on every row under it alike', () => {
    expect(declarations(css, ".palette__heading[data-heading='elsewhere']")).toEqual(declarations(css, ".palette__heading[data-heading='on-drawing']"))
    expect(declarations(css, ".palette__heading[data-heading='explained']")).toEqual(declarations(css, ".palette__heading[data-heading='on-drawing']"))
    const heading = declarations(css, ".palette__heading[data-heading='on-drawing']")
    const row = declarations(css, '.palette__row.find-row')
    expect([heading.get('border-radius'), heading.get('box-shadow')]).toEqual([SQUARE_LEFT, row.get('box-shadow')])
    expect(row.get('box-shadow')).toBe('inset 3px 0 0 var(--goto)')
  })
})
