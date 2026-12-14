import { describe, expect, it } from 'vitest'
import { groupedSays, GROUP_HINT, GROUP_TITLE, NO_GROUP_SELECTED, UNGROUP_HINT, UNGROUP_TITLE, ungroupedSays, whyNoGroupSays } from './words'

const EVERY_SENTENCE = [
  GROUP_TITLE,
  UNGROUP_TITLE,
  GROUP_HINT,
  UNGROUP_HINT,
  whyNoGroupSays('few', 1),
  whyNoGroupSays('already', 1),
  whyNoGroupSays('layers', 2),
  NO_GROUP_SELECTED,
  groupedSays(3),
  ungroupedSays(3),
]

describe('the words of Group and Ungroup', () => {
  it('says each reason why Group rests, and counts the layers', () => {
    expect(whyNoGroupSays('few', 1)).toBe('Select two or more shapes')
    expect(whyNoGroupSays('already', 1)).toBe('These shapes are already a group')
    expect(whyNoGroupSays('layers', 2)).toBe('These shapes are on 2 layers. Put them on one layer first')
    expect(whyNoGroupSays('layers', 3)).toBe('These shapes are on 3 layers. Put them on one layer first')
    expect(NO_GROUP_SELECTED).toBe('Select a group first')
  })

  it('ends no reason with a full stop, as the reasons of the other commands', () => {
    for (const reason of [whyNoGroupSays('few', 1), whyNoGroupSays('already', 1), whyNoGroupSays('layers', 2), NO_GROUP_SELECTED]) expect(reason).not.toMatch(/\.$/)
  })

  it('counts the shapes in the two messages', () => {
    expect(groupedSays(3)).toBe('Grouped 3 shapes.')
    expect(ungroupedSays(2)).toBe('Ungrouped 2 shapes.')
  })

  it('names no key, and says neither "member" nor "resize"', () => {
    for (const sentence of EVERY_SENTENCE) expect(sentence).not.toMatch(/member|resize|Ctrl|Cmd|Alt|Option|Enter|Return|Shift/i)
  })
})
