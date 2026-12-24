import { describe, expect, it } from 'vitest'
import { canBeLeftWords, MARK_ALL, MARK_ALL_HINT, MARK_ALL_TITLE, markAllName, markedAllSaid, markedByOperationSaid, NONE_CAN_BE_LEFT, NOTHING_LISTED } from './allIntended'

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

  it('says for the operation of an agent how many were marked on how many shapes and, by their sorts, what stays', () => {
    const none = { wontRun: 0, scenario: 0, full: 0, other: 0 }
    expect(markedByOperationSaid(1, 1, none, 24, NOTHING_LISTED)).toBe('Marked 1 finding as intended on 1 shape.')
    expect(markedByOperationSaid(1234, 1001, { ...none, wontRun: 1 }, 24, NOTHING_LISTED)).toBe('Marked 1,234 findings as intended on 1,001 shapes; 1 stays to fix: 1 will not run.')
    expect(markedByOperationSaid(2, 2, { wontRun: 2, scenario: 3, full: 1, other: 1 }, 24, NOTHING_LISTED)).toBe(
      'Marked 2 findings as intended on 2 shapes; 7 stay to fix: 2 will not run, 3 about a scenario, 1 at a shape that holds 24 facts, as many as a file keeps, 1 that cannot be left as it is.',
    )
    expect(markedByOperationSaid(3, 1, { ...none, other: 2 }, 24, NOTHING_LISTED)).toBe('Marked 3 findings as intended on 1 shape; 2 stay to fix: 2 that cannot be left as they are.')
  })

  it('says for the operation why nothing was marked: nothing is listed, or none of what is listed can be left as it is', () => {
    const none = { wontRun: 0, scenario: 0, full: 0, other: 0 }
    expect(markedByOperationSaid(0, 0, none, 24, NOTHING_LISTED)).toBe('Nothing is listed to fix, so nothing was marked.')
    expect(markedByOperationSaid(0, 0, none, 24, 'Nothing is drawn')).toBe('Nothing is drawn, so nothing was marked.')
    expect(markedByOperationSaid(0, 0, { ...none, full: 1 }, 24, NOTHING_LISTED)).toBe(`${NONE_CAN_BE_LEFT} (1 finding: 1 at a shape that holds 24 facts, as many as a file keeps), so nothing was marked.`)
    expect(markedByOperationSaid(0, 0, { ...none, wontRun: 1200, scenario: 34 }, 24, NOTHING_LISTED)).toBe(`${NONE_CAN_BE_LEFT} (1,234 findings: 1,200 will not run, 34 about a scenario), so nothing was marked.`)
  })

  it('keeps the second line and the reason of the command to the room of its row', () => {
    // A row of the list of commands has room for 492 px: 6.1 a letter of the title, 5.05 a letter under it.
    for (const line of [MARK_ALL_HINT, NONE_CAN_BE_LEFT]) expect(MARK_ALL_TITLE.length * 6.1 + line.length * 5.05, line).toBeLessThanOrEqual(492)
    expect(NONE_CAN_BE_LEFT).toMatch(/^[A-Z].*[a-z]$/)
  })
})
