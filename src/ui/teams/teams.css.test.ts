import { describe, expect, it } from 'vitest'
import { declarations, sheet } from '../../styles/testing/sheet'

/**
 * The row "Team" of the Design panel, as its sheet lays it. Where no selected shape has a team the row draws no
 * words (TeamRow.test.tsx), and the sheet alone keeps the button where it stands beside them: no test of the
 * row sees it.
 */
const CSS = sheet('ui/teams/teams.css')

describe('the button of the row "Team"', () => {
  it('stands at the row’s right end where no words are drawn: its left margin takes the room that the words took', () => {
    expect(declarations(CSS, '.team-row__value > .k-btn').get('margin-left')).toBe('auto')
  })
})
