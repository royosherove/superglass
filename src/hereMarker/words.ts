import type { MarkerShape, MarkerSize, Pulses, Shown } from './choice'

/** The words a person reads of the marker on what is selected: each stands here once. */

/** Its part of Settings. Not "mark": that is the word of what a piece of work wears. */
export const MARKER_TITLE = 'Marker on what is selected'

/** What it is and where it never shows, under the heading. */
export const MARKER_WHOSE = 'A marker like the pin of a map stands over what you select, so that you and a room see where you are. It is in no picture, film or file of a drawing.'

export const SHOWN_ROW = 'Shown'
export const SHAPE_ROW = 'Shape'
export const COLOUR_ROW = 'Colour'
export const PULSES_ROW = 'Pulses'
export const SIZE_ROW = 'Size'

export const SHOWN_NAMES: Readonly<Record<Shown, string>> = { always: 'Whenever something is selected', never: 'Never' }
export const SHAPE_NAMES: Readonly<Record<MarkerShape, string>> = { drop: 'Drop', pin: 'Pin', arrow: 'Arrow' }
export const PULSES_NAMES: Readonly<Record<Pulses, string>> = { arriving: 'When it arrives', off: 'Never' }
export const SIZE_NAMES: Readonly<Record<MarkerSize, string>> = { small: 'Small', medium: 'Medium', large: 'Large' }

/** Said under "Colour". */
export const COLOUR_SAYS = 'Auto is the colour of the selection: amber on a dark canvas, blue on a light one. Every marker has a white and a dark rim.'

/** Said under "Pulses" where the system asks for less motion: whatever is chosen, the marker does not hop. */
export const STANDS_STILL = 'Your system asks for less motion, so the marker stands still.'

/** The part's own reset: the marker's defaults come back, and every other part of Settings stays as it is. */
export const RESET_MARKER = 'Reset the marker'

/** The most a marker's badge counts to: more is "9+". */
const COUNT_MOST = 9

/** What the badge at a marker's head says where several items are selected; null where one is, which needs no count. */
export function countSays(selected: number): string | null {
  if (selected < 2) return null
  return selected > COUNT_MOST ? `${COUNT_MOST}+` : String(selected)
}
