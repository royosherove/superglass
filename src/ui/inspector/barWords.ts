import type { BarLength } from '../../geometry/sankeyBar'
import { AMOUNTS } from '../sankeySheet/words'

/**
 * In "Position and size" of a bar of a Sankey, where a width and a depth would stand: how long the bar is drawn
 * (of several bars, no number), and under it the amount that makes it so and where a person changes it: the tab
 * of a bar's options, named where it stands beside the row (the dialog of one bar). The right bar names no tab:
 * it has none. The number is short and the sentence is the line under it, which wraps: the right bar is narrow.
 */
export const BAR_LENGTH = 'Length'
export const barLengthSaid = (one: BarLength | null): string => (one ? String(one.length) : 'Their amounts')
export const barLengthHint = (one: BarLength | null, besideAmounts: boolean): string =>
  `${one ? `What it takes in or sends on, ${one.amount}.` : 'What each bar takes in or sends on.'} ${besideAmounts ? `Change it under ${AMOUNTS}.` : 'Change the amounts in the options of a bar.'}`
