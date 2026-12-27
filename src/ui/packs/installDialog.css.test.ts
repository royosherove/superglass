import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/** Rules of the dialog that installs packs (./installDialog.css) which no row of the page can see: read from the sheet, nothing is drawn. */
describe('the style of the dialog that installs packs', () => {
  const rules = sheet('ui/packs/installDialog.css')

  it('lets a long list scroll in the dialog’s body and squeezes nothing in it: the field keeps its height over twelve packs', () => {
    expect(declarations(rules, '.pack-install .k-dialog__body > *').get('flex')).toBe('none')
  })

  it('keeps the repository and the folder, which others wrote, from turning the words around them', () => {
    expect(declarations(rules, '.pack-install__from > span').get('unicode-bidi')).toBe('isolate')
    expect(declarations(rules, '.pack-install__from > code').get('unicode-bidi')).toBe('isolate')
  })

  it('gives the samples of a pack a line of their own in its row, on which no picture is squeezed, and marks a place that holds nothing by a dashed edge', () => {
    expect(declarations(rules, '.pack-install__samples').get('flex-basis')).toBe('100%')
    expect(declarations(rules, '.pack-install__sample').get('flex')).toBe('none')
    expect(declarations(rules, '.pack-install__sample:empty').get('border')).toBe('1px dashed var(--line-strong)')
  })

  it('gives the views and rules of a pack lines of their own across its row, breaks a long word of a line anywhere, and keeps an id and a sentence from turning the words around them', () => {
    expect(declarations(rules, '.pack-install__members').get('flex-basis')).toBe('100%')
    // The lines take the width of their row and give it none: a name of the most letters, which its chip does not break, widens no dialog.
    expect(declarations(rules, '.pack-install__members').get('contain')).toBe('inline-size')
    expect(declarations(rules, '.pack-install__member').get('overflow-wrap')).toBe('anywhere')
    expect(declarations(rules, '.pack-install__member-id').get('unicode-bidi')).toBe('isolate')
    expect(declarations(rules, '.pack-install__member > .pack-install__why').get('unicode-bidi')).toBe('isolate')
  })
})
