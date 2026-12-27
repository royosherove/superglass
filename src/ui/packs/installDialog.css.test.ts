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

  it('gives the views and rules of a pack lines of their own across its row, breaks a long word of a line anywhere, and keeps an id and a sentence under a line from turning the words around them', () => {
    expect(declarations(rules, '.pack-install__members').get('flex-basis')).toBe('100%')
    // The lines take the width of their row and give it none: a name of the most letters, which its chip does not break, widens no dialog.
    expect(declarations(rules, '.pack-install__members').get('contain')).toBe('inline-size')
    expect(declarations(rules, '.pack-install__member').get('overflow-wrap')).toBe('anywhere')
    expect(declarations(rules, '.pack-install__member-id').get('unicode-bidi')).toBe('isolate')
    expect(declarations(rules, '.pack-install__member-whole > .pack-install__why').get('unicode-bidi')).toBe('isolate')
  })

  it('draws the few words of a line as a button with no box of its own, in the letters of its line, kept whole beside the chip or under it, with the mark of a fold before them that turns when the line is unfolded', () => {
    const few = declarations(rules, '.pack-install__member-kept')
    expect(['display', 'max-width', 'padding', 'border', 'background', 'font', 'cursor'].map((property) => few.get(property))).toEqual(['inline-flex', '100%', '0', '0', 'none', 'inherit', 'pointer'])
    expect(declarations(rules, '.pack-install__member-mark::before').get('content')).toBe("'\\25B8'")
    expect(declarations(rules, ".pack-install__member-kept[aria-expanded='true'] .pack-install__member-mark::before").get('content')).toBe("'\\25BE'")
    expect(declarations(rules, '.pack-install__member-kept:focus-visible').get('outline')).toBe('2px solid var(--accent)')
    expect(declarations(rules, '.pack-install__member-whole').get('display')).toBe('block')
  })
})
