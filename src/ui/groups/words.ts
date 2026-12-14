import type { whyNoGroup } from '../../model/group'

/*
 * Every sentence of a group, in one place. A key is never typed here: the row that shows one prints
 * it from the registry.
 */

export const GROUP_TITLE = 'Group'
export const UNGROUP_TITLE = 'Ungroup'

/** The second, quieter line of each row, where a row has one. */
export const GROUP_HINT = 'They move and resize as one'
export const UNGROUP_HINT = 'They are separate shapes again'

/** Why the selected shapes cannot be made a group, as the model says it. */
export type WhyNoGroup = NonNullable<ReturnType<typeof whyNoGroup>>

/** What a greyed "Group" says. `layers`: how many layers the selected shapes stand on. */
export function whyNoGroupSays(why: WhyNoGroup, layers: number): string {
  if (why === 'few') return 'Select two or more shapes'
  if (why === 'already') return 'These shapes are already a group'
  return `These shapes are on ${layers} layers. Put them on one layer first`
}

/** What a greyed "Ungroup" says. */
export const NO_GROUP_SELECTED = 'Select a group first'

/** The title of Properties while a whole group is selected, with the count of all shapes of the group. */
export const groupTitle = (shapes: number): string => `Group of ${shapes} shapes`

/**
 * The status line while a whole group is selected: one frame stands round it. `hidden`: how many shapes of the
 * group are kept off the stage and so are not selected with the others.
 */
export function wholeGroupSays(shapes: number, hidden: number): string {
  const whole = `${groupTitle(shapes)}. Drag to move it. Drag a corner to resize it.`
  if (hidden === 0) return whole
  return `${whole} ${hidden === 1 ? '1 shape of this group is' : `${hidden} shapes of this group are`} hidden.`
}

/**
 * The status line while one shape of a group is selected alone, with the count of all shapes of its group, and
 * how the whole group is selected again.
 */
export const oneOfGroupSays = (shapes: number): string => `One shape of a group of ${shapes}. To select the whole group, click an empty place, then one of its shapes.`

/** The status line while a corner of the frame of a group is dragged. `alt`: the word of that key on this keyboard. */
export const cornerHeldSays = (shapes: number, alt: string): string => `${groupTitle(shapes)}. Hold ${alt} to resize it from the centre. Esc cancels.`

/** The status line while a corner is held where the first shape of the group has reached its least size. */
export const GROUP_AT_LEAST = 'This group cannot get smaller.'

/**
 * The message after Make the same size left groups as they were, each whole. `small`: how many of them have a
 * shape that cannot get as small as was asked; `large`: how many have one that cannot get as large.
 */
export function groupsStaySays(small: number, large: number): string {
  const size = large === 0 ? 'that small' : small === 0 ? 'that large' : 'that size'
  const groups = small + large
  return groups === 1 ? `The group stays as it is: its shapes cannot get ${size}.` : `${groups} groups stay as they are: their shapes cannot get ${size}.`
}

/** The second line of Make the same size where the first one selected is a whole group: the box round it gives the size. */
export const AS_THE_GROUP_FIRST = 'As wide and deep as the group selected first'

/** What the second line of Make the same size ends with where a whole group stands after the first one selected. */
export const GROUP_KEEPS_PROPORTIONS = 'A group keeps its proportions'

/** What a greyed Align, Space evenly or Make the same size says while one whole group is selected and nothing else. */
export const UNGROUP_TO_LINE_UP = 'Ungroup first to line up the shapes of a group'

/**
 * What a greyed Space evenly says first while a group is one of two selected blocks; the sentence of too few
 * shapes follows it.
 */
export const GROUP_COUNTS_AS_ONE = 'A group counts as one shape'

/**
 * What a greyed Space evenly says while a group is one of two selected blocks, with both ways on. `few`: the
 * sentence of too few shapes, as that command says it.
 */
export const groupAmongTooFew = (few: string): string => `${GROUP_COUNTS_AS_ONE}. ${few}, or ungroup`

/** Whether a reason why Align, Space evenly or Make the same size rests is one of a group: a long menu gives it a line. */
export const reasonIsOfAGroup = (reason: string): boolean => reason === UNGROUP_TO_LINE_UP || reason.startsWith(GROUP_COUNTS_AS_ONE)

/** The message after Group ran, with the count of the shapes of the new group. */
export const groupedSays = (shapes: number): string => `Grouped ${shapes} shapes.`

/** The message after Ungroup ran, with the count of the shapes that are separate again. */
export const ungroupedSays = (shapes: number): string => `Ungrouped ${shapes} shapes.`
