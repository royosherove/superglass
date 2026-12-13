import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/** Two rules of the dialog that installs packs (./installDialog.css) which no row of the page can see: read from the sheet, nothing is drawn. */
describe('the style of the dialog that installs packs', () => {
  const rules = sheet('ui/packs/installDialog.css')

  it('lets a long list scroll in the dialog’s body and squeezes nothing in it: the field keeps its height over twelve packs', () => {
    expect(declarations(rules, '.pack-install .k-dialog__body > *').get('flex')).toBe('none')
  })

  it('keeps the repository and the folder, which others wrote, from turning the words around them', () => {
    expect(declarations(rules, '.pack-install__from > span').get('unicode-bidi')).toBe('isolate')
    expect(declarations(rules, '.pack-install__from > code').get('unicode-bidi')).toBe('isolate')
  })
})
