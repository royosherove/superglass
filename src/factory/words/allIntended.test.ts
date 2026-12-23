import { describe, expect, it } from 'vitest'
import { canBeLeftWords, MARK_ALL, MARK_ALL_HINT, MARK_ALL_TITLE, markAllName, markedAllSaid, NONE_CAN_BE_LEFT } from './allIntended'

describe('the words of marking every listed finding as intended', () => {
  it('counts on the line of the dock, thousands with a comma, and names the button with the count', () => {
    expect([2, 4321].map(canBeLeftWords)).toEqual(['2 listed findings can be left as they are.', '4,321 listed findings can be left as they are.'])
    expect(markAllName(3)).toBe(`${MARK_ALL}: 3 listed findings`)
  })

  it('says how many were marked, how many are still listed where some are, and the way back last', () => {
    expect(markedAllSaid(3, 0, ' (Ctrl+Z)')).toBe('Marked 3 findings as intended. Undo (Ctrl+Z) brings them back.')
    expect(markedAllSaid(1, 1, '')).toBe('Marked 1 finding as intended. 1 is still listed. Undo brings it back.')
    expect(markedAllSaid(1234, 2, ' (Ctrl+Z)')).toBe('Marked 1,234 findings as intended. 2 are still listed. Undo (Ctrl+Z) brings them back.')
  })

  it('keeps the saying without its way back to 80 letters with both counts at 9,999', () => {
    const whole = markedAllSaid(9999, 9999, '')
    expect(whole.slice(0, whole.lastIndexOf(' Undo')).length).toBeLessThanOrEqual(80)
  })

  it('keeps the second line and the reason of the command to the room of its row', () => {
    // A row of the list of commands has room for 492 px: 6.1 a letter of the title, 5.05 a letter under it.
    for (const line of [MARK_ALL_HINT, NONE_CAN_BE_LEFT]) expect(MARK_ALL_TITLE.length * 6.1 + line.length * 5.05, line).toBeLessThanOrEqual(492)
    expect(NONE_CAN_BE_LEFT).toMatch(/^[A-Z].*[a-z]$/)
  })
})
