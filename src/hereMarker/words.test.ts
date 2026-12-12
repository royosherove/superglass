import { describe, expect, it } from 'vitest'
import { APPEARS, PULSES } from './choice'
import { AFTER_GOING, APPEARS_NAMES, APPEARS_ROW, countSays, PULSES_NAMES } from './words'

describe('what "Pulses" offers', () => {
  it('names each choice: "When it arrives", "Always", "Never"', () => {
    expect(PULSES.map((pulses) => PULSES_NAMES[pulses])).toEqual(['When it arrives', 'Always', 'Never'])
  })
})

describe('what "Appears" offers', () => {
  it('names each choice: "On every selection", "After going to an item"', () => {
    expect(APPEARS_ROW).toBe('Appears')
    expect(APPEARS.map((appears) => APPEARS_NAMES[appears])).toEqual(['On every selection', 'After going to an item'])
  })

  it('says in one sentence what a going is, and types no key', () => {
    expect(AFTER_GOING).toBe('It appears when Go to, Go back, Go forward or a key that selects the next shape took you there, and stays until you select something else.')
    expect(AFTER_GOING).not.toMatch(/\b(Alt|Option|Ctrl|Cmd|Enter|Return|Tab)\b/)
  })
})

describe('what the badge at the marker\'s head says', () => {
  it('says nothing of one item, or of none', () => {
    expect(countSays(1)).toBeNull()
    expect(countSays(0)).toBeNull()
  })

  it('says how many are selected, from two to nine', () => {
    for (let selected = 2; selected <= 9; selected++) expect(countSays(selected)).toBe(String(selected))
  })

  it('says "9+" of ten and of any more', () => {
    for (const selected of [10, 11, 99, 1000]) expect(countSays(selected)).toBe('9+')
  })
})
