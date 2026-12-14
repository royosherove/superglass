import type { whyNoGroup } from '../../model/group'

/*
 * Every sentence of Group and Ungroup, in one place. A key is never typed here: the row that shows one prints
 * it from the registry.
 */

export const GROUP_TITLE = 'Group'
export const UNGROUP_TITLE = 'Ungroup'

/** The second, quieter line of each row, where a row has one. */
export const GROUP_HINT = 'They move as one'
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

/** The message after Group ran, with the count of the shapes of the new group. */
export const groupedSays = (shapes: number): string => `Grouped ${shapes} shapes.`

/** The message after Ungroup ran, with the count of the shapes that are separate again. */
export const ungroupedSays = (shapes: number): string => `Ungrouped ${shapes} shapes.`
