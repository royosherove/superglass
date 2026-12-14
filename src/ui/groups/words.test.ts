import { describe, expect, it } from 'vitest'
import { cornerHeldSays, GROUP_AT_LEAST, GROUP_COUNTS_AS_ONE, groupedSays, GROUP_HINT, GROUP_TITLE, groupTitle, NO_GROUP_SELECTED, oneOfGroupSays, UNGROUP_HINT, UNGROUP_TITLE, UNGROUP_TO_LINE_UP, ungroupedSays, wholeGroupSays, whyNoGroupSays } from './words'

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
  GROUP_COUNTS_AS_ONE,
  // The word of the key is handed in by the line that says the sentence: here a word that is no key.
  cornerHeldSays(3, 'that key'),
  GROUP_AT_LEAST,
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
    for (const reason of [whyNoGroupSays('few', 1), whyNoGroupSays('already', 1), whyNoGroupSays('layers', 2), NO_GROUP_SELECTED, UNGROUP_TO_LINE_UP, GROUP_COUNTS_AS_ONE]) expect(reason).not.toMatch(/\.$/)
  })

  it('counts the shapes in the two messages', () => {
    expect(groupedSays(3)).toBe('Grouped 3 shapes.')
    expect(ungroupedSays(2)).toBe('Ungrouped 2 shapes.')
  })

  it('says a group that is selected whole, with the count of its shapes and of those that are hidden', () => {
    expect(wholeGroupSays(3, 0)).toBe('Group of 3 shapes. Drag to move it. Drag a corner to resize it.')
    expect(wholeGroupSays(3, 1)).toBe('Group of 3 shapes. Drag to move it. Drag a corner to resize it. 1 shape of this group is hidden.')
    expect(wholeGroupSays(4, 2)).toBe('Group of 4 shapes. Drag to move it. Drag a corner to resize it. 2 shapes of this group are hidden.')
    expect(GROUP_HINT).toBe('They move and resize as one')
  })

  it('says a corner of the frame of a group that is held, with the word of the key that it is handed, and the stop at the least size', () => {
    expect(cornerHeldSays(3, 'Alt')).toBe('Group of 3 shapes. Hold Alt to resize it from the centre. Esc cancels.')
    expect(cornerHeldSays(12, 'Option')).toBe('Group of 12 shapes. Hold Option to resize it from the centre. Esc cancels.')
    expect(GROUP_AT_LEAST).toBe('This group cannot get smaller.')
  })

  it('says one shape of a group, the title of a group and why lining up rests', () => {
    expect(oneOfGroupSays(3)).toBe('One shape of a group of 3. To select the whole group, click an empty place, then one of its shapes.')
    expect(groupTitle(3)).toBe('Group of 3 shapes')
    expect(UNGROUP_TO_LINE_UP).toBe('Ungroup first to line up the shapes of a group')
  })

  it('keeps every status line of the largest group within 120 letters, with the longest word of a key', () => {
    for (const sentence of [wholeGroupSays(MOST, MOST - 2), oneOfGroupSays(MOST), cornerHeldSays(MOST, 'Option'), GROUP_AT_LEAST]) expect(sentence.length, sentence).toBeLessThanOrEqual(120)
  })

  it('types no key by hand and says no "member"', () => {
    for (const sentence of EVERY_SENTENCE) expect(sentence).not.toMatch(/member|Ctrl|Cmd|Alt|Option|Enter|Return|Shift/i)
  })
})
