import type { Appears, MarkerShape, MarkerSize, Pulses } from './choice'

/** The words a person reads of the marker on what is selected: each stands here once. */

/** Its part of Settings. Not "mark": that is the word of what a piece of work wears. */
export const MARKER_TITLE = 'Marker on what is selected'

/** Where it never shows: the line that ends the part's rows. */
export const MARKER_WHOSE = 'Never in a picture, film or file of a drawing.'

export const SHAPE_ROW = 'Shape'
export const COLOUR_ROW = 'Colour'
export const PULSES_ROW = 'Pulses'
export const SIZE_ROW = 'Size'
/** When the marker comes to what is selected. Not "Shown": that is what the switch beside the heading says. */
export const APPEARS_ROW = 'Appears'

export const SHAPE_NAMES: Readonly<Record<MarkerShape, string>> = { drop: 'Drop', pin: 'Pin', arrow: 'Arrow' }
export const PULSES_NAMES: Readonly<Record<Pulses, string>> = { arriving: 'When it arrives', showing: 'Always', off: 'Never' }
export const SIZE_NAMES: Readonly<Record<MarkerSize, string>> = { small: 'Small', medium: 'Medium', large: 'Large' }
export const APPEARS_NAMES: Readonly<Record<Appears, string>> = { selecting: 'On every selection', going: 'After going to an item' }

/** Said under "Colour". */
export const COLOUR_SAYS = 'Auto is the colour of the selection.'

/** Said under "Pulses" where the system asks for less motion: whatever is chosen, the marker does not hop. */
export const STANDS_STILL = 'Your system asks for less motion, so the marker stands still.'

/** Said under "Appears" while "After going to an item" is chosen: what a going is, by the names the app has for each way. */
export const AFTER_GOING = 'It appears when Go to, Go back, Go forward or a key that selects the next shape took you there, and stays until you select something else.'

/** The part's own reset: the marker's defaults come back, and every other part of Settings stays as it is. */
export const RESET_MARKER = 'Reset the marker'

/** The most a marker's badge counts to: more is "9+". */
const COUNT_MOST = 9

/** What the badge at a marker's head says where several items are selected; null where one is, which needs no count. */
export function countSays(selected: number): string | null {
  if (selected < 2) return null
  return selected > COUNT_MOST ? `${COUNT_MOST}+` : String(selected)
}
