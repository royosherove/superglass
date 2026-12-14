import { describe, expect, it } from 'vitest'
import { groupedSays, GROUP_HINT, GROUP_TITLE, groupTitle, NO_GROUP_SELECTED, oneOfGroupSays, UNGROUP_HINT, UNGROUP_TITLE, UNGROUP_TO_LINE_UP, ungroupedSays, wholeGroupSays, whyNoGroupSays } from './words'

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
  wholeGroupSays(3, 0),
  wholeGroupSays(3, 1),
  wholeGroupSays(4, 2),
  oneOfGroupSays(3),
  groupTitle(3),
  UNGROUP_TO_LINE_UP,
]

/** The most shapes that a drawing holds, and so the most that a group does. */
const MOST = 20000

describe('the words of Group and Ungroup', () => {
  it('says each reason why Group rests, and counts the layers', () => {
    expect(whyNoGroupSays('few', 1)).toBe('Select two or more shapes')
    expect(whyNoGroupSays('already', 1)).toBe('These shapes are already a group')
    expect(whyNoGroupSays('layers', 2)).toBe('These shapes are on 2 layers. Put them on one layer first')
    expect(whyNoGroupSays('layers', 3)).toBe('These shapes are on 3 layers. Put them on one layer first')
    expect(NO_GROUP_SELECTED).toBe('Select a group first')
  })

  it('ends no reason with a full stop, as the reasons of the other commands', () => {
    for (const reason of [whyNoGroupSays('few', 1), whyNoGroupSays('already', 1), whyNoGroupSays('layers', 2), NO_GROUP_SELECTED, UNGROUP_TO_LINE_UP]) expect(reason).not.toMatch(/\.$/)
  })

  it('counts the shapes in the two messages', () => {
    expect(groupedSays(3)).toBe('Grouped 3 shapes.')
    expect(ungroupedSays(2)).toBe('Ungrouped 2 shapes.')
  })

  it('says a group that is selected whole, with the count of its shapes and of those that are hidden', () => {
    expect(wholeGroupSays(3, 0)).toBe('Group of 3 shapes. Drag to move it.')
    expect(wholeGroupSays(3, 1)).toBe('Group of 3 shapes. Drag to move it. 1 shape of this group is hidden.')
    expect(wholeGroupSays(4, 2)).toBe('Group of 4 shapes. Drag to move it. 2 shapes of this group are hidden.')
  })

  it('says one shape of a group, the title of a group and why lining up rests', () => {
    expect(oneOfGroupSays(3)).toBe('One shape of a group of 3.')
    expect(groupTitle(3)).toBe('Group of 3 shapes')
    expect(UNGROUP_TO_LINE_UP).toBe('Ungroup first to line up the shapes of a group')
  })

  it('keeps the status line of the largest group within 120 letters, with room for 28 more', () => {
    expect(wholeGroupSays(MOST, MOST - 2).length + 28).toBeLessThanOrEqual(120)
    expect(oneOfGroupSays(MOST).length).toBeLessThanOrEqual(120)
  })

  it('names no key, and says neither "member" nor "resize"', () => {
    for (const sentence of EVERY_SENTENCE) expect(sentence).not.toMatch(/member|resize|Ctrl|Cmd|Alt|Option|Enter|Return|Shift/i)
  })
})
