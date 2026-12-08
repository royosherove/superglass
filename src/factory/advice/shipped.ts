import type { BuildCode } from './types'

/**
 * The rules of a drawing that the app ships, by code and short name, in the order of the list (`RULES` of
 * rules.ts: a test holds the two to each other). The six short names are said here and nowhere else: the table
 * of every code's short name (`TITLES`) takes them from this file.
 *
 * A leaf that imports no code: the rules the app ships can be named from it without loading the rules.
 */
export const SHIPPED_RULE_TITLES: Readonly<Record<BuildCode, string>> = {
  releaseWithoutReview: 'No review on the way',
  softOutcomeLost: 'Sent back to nowhere',
  storeNeverRead: 'Never read',
  startsInsideHoldsNothing: 'Starts inside, holds nothing',
  wayInNotSaid: 'Way in not said',
  leavesAsOnePart: 'Leaves as one part',
}
