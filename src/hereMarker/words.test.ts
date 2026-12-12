import { describe, expect, it } from 'vitest'
import { PULSES } from './choice'
import { countSays, PULSES_NAMES } from './words'

describe('what "Pulses" offers', () => {
  it('names each choice: "When it arrives", "Always", "Never"', () => {
    expect(PULSES.map((pulses) => PULSES_NAMES[pulses])).toEqual(['When it arrives', 'Always', 'Never'])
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
