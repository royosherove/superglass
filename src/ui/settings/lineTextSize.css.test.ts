import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

describe('the style sheet of Settings and the text size on the lines of a drawing', () => {
  it('keeps the field short at the end of its heading\'s line: its box does not grow and is six letters wide, so the heading has the rest of the line', () => {
    expect([...declarations(sheet('ui/settings/settings.css'), '.settings__line-text-size')]).toEqual([
      ['flex', 'none'],
      ['width', '6em'],
    ])
  })
})
