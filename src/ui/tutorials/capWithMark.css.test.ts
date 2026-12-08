import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/**
 * A key cap with the full stop or comma after it (`Words` of ./Card.tsx lays the two in one element), as the
 * sheet has it: what a page breaks where is measured in the running app.
 */
describe('a key cap and the mark after it, as the sheet has them', () => {
  it('are never parted by a line’s end', () => {
    expect(declarations(sheet('ui/tutorials/tutorials.css'), '.tutorial-cap-with-mark').get('white-space')).toBe('nowrap')
  })
})
