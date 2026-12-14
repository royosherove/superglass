import { describe, expect, it } from 'vitest'
import { AS_THE_GROUP_FIRST, cornerHeldSays, GROUP_AT_LEAST, GROUP_COUNTS_AS_ONE, groupAmongTooFew, groupedSays, GROUP_HINT, GROUP_KEEPS_PROPORTIONS, groupsStaySays, GROUP_TITLE, groupTitle, NO_GROUP_SELECTED, oneOfGroupSays, reasonIsOfAGroup, UNGROUP_HINT, UNGROUP_TITLE, UNGROUP_TO_LINE_UP, ungroupedSays, wholeGroupSays, whyNoGroupSays } from './words'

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
  groupAmongTooFew('Select three shapes or more first'),
  // The word of the key is handed in by the line that says the sentence: here a word that is no key.
  cornerHeldSays(3, 'that key'),
  GROUP_AT_LEAST,
  groupsStaySays(1, 0),
  groupsStaySays(0, 2),
  groupsStaySays(1, 1),
  AS_THE_GROUP_FIRST,
  GROUP_KEEPS_PROPORTIONS,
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
    for (const reason of [whyNoGroupSays('few', 1), whyNoGroupSays('already', 1), whyNoGroupSays('layers', 2), NO_GROUP_SELECTED, UNGROUP_TO_LINE_UP, GROUP_COUNTS_AS_ONE, groupAmongTooFew('Select three shapes or more first')]) expect(reason).not.toMatch(/\.$/)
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

  it('says that groups stay as they are after Make the same size, by their count and by what their shapes cannot get', () => {
    expect(groupsStaySays(1, 0)).toBe('The group stays as it is: its shapes cannot get that small.')
    expect(groupsStaySays(0, 1)).toBe('The group stays as it is: its shapes cannot get that large.')
    expect(groupsStaySays(2, 0)).toBe('2 groups stay as they are: their shapes cannot get that small.')
    expect(groupsStaySays(0, 3)).toBe('3 groups stay as they are: their shapes cannot get that large.')
    expect(groupsStaySays(1, 1)).toBe('2 groups stay as they are: their shapes cannot get that size.')
    // Every group has two shapes or more: half of the most shapes is the most groups.
    expect(groupsStaySays(MOST / 4, MOST / 4).length).toBeLessThanOrEqual(120)
  })

  it('says the second line of Make the same size over a group, short enough for one line of the list of commands', () => {
    expect(AS_THE_GROUP_FIRST).toBe('As wide and deep as the group selected first')
    expect(GROUP_KEEPS_PROPORTIONS).toBe('A group keeps its proportions')
    expect(`${AS_THE_GROUP_FIRST}. ${GROUP_KEEPS_PROPORTIONS}`.length).toBeLessThanOrEqual(80)
  })

  it('says both ways on where a group is one of too few for Space evenly, in 80 letters at the most', () => {
    const reason = groupAmongTooFew('Select three shapes or more first')
    expect(reason).toBe('A group counts as one shape. Select three shapes or more first, or ungroup')
    expect(reason.length).toBeLessThanOrEqual(80)
  })

  it('knows a reason of a group from the reason of too few shapes', () => {
    expect([UNGROUP_TO_LINE_UP, groupAmongTooFew('Select three shapes or more first')].map(reasonIsOfAGroup)).toEqual([true, true])
    expect(['Select two shapes or more first', 'Select three shapes or more first'].map(reasonIsOfAGroup)).toEqual([false, false])
  })

  it('types no key by hand and says no "member"', () => {
    for (const sentence of EVERY_SENTENCE) expect(sentence).not.toMatch(/member|Ctrl|Cmd|Alt|Option|Enter|Return|Shift/i)
  })
})
