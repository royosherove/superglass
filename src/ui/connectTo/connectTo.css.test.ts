import { describe, expect, it } from 'vitest'
import { declarations, rules, sheet } from '../../styles/testing/sheet'

/**
 * The dialog's style sheet and the words of the list: a row that cannot be chosen is greyed by the mark the row
 * itself carries, and the heading of the group of such rows is hidden as the one heading the list has, whatever
 * it says. Its words stand in words.ts alone, so a change of them cannot take the grey away. And what the sheet
 * says of the window round the dialog, on which the mark of the highlighted row's shape rests: where the dialog
 * hangs, that no veil lies on the stage, and that the floating bar of the shape in hand is not drawn meanwhile.
 */
describe('the style sheet of "Connect this shape to…"', () => {
  const css = sheet('ui/connectTo/connectTo.css')
  const heads = rules(css).map((rule) => rule.head)
  /** What the sheet says of the kit's veil where the dialog on it is this one. */
  const veil = declarations(css, '.k-scrim:has(> .connect-to-dialog)')

  it('hides the heading of the shapes that cannot be chosen as the one heading of the list, and spells none of its words', () => {
    expect(heads.filter((head) => head.includes('data-section'))).toEqual(['.connect-to__list .picks__group[data-section] .picks__title'])
  })

  it('greys a row by the row’s own mark that it cannot be chosen', () => {
    expect(heads.filter((head) => head.includes('aria-disabled'))).toEqual([".connect-to__list .pick[aria-disabled='true']"])
  })

  it('hangs the dialog from the top of the window at its right-hand edge: a place the window alone decides, so that its search field stands still', () => {
    expect(veil.get('place-items')).toBe('start end')
  })

  it('lays no veil over the stage, where the shape of the highlighted row is marked', () => {
    expect(veil.get('background')).toBe('none')
  })

  it('does not draw the floating bar of the shape in hand while the dialog is open: it lay on shapes that the rows mark', () => {
    expect(declarations(css, 'body:has(.connect-to-dialog) .seltool').get('visibility')).toBe('hidden')
  })
})
