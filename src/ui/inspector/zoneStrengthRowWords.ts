/**
 * The words of the three rows that unfold under the row "Opacity" of the Design tab while every selected shape is
 * a zone (./ZoneStrengthRows.tsx, folded and unfolded by ./zoneStrengthsFold.ts): what a listener hears of the button that unfolds them, the label of each row,
 * what a listener hears of its slider and of the button that takes all three off, and the line under "Opacity". Each name says "zones": beside a
 * connector the same bar holds the opacity of the connector. This file imports nothing.
 */

export const ZONE_STRENGTHS_FOLD = 'Floor, frame and title opacity of the selected zones'

/** A row for each part of a zone that a strength is set for. */
export const ZONE_STRENGTH_ROWS = {
  floor: { label: 'Floor', heard: 'Floor opacity of the selected zones' },
  frame: { label: 'Frame', heard: 'Frame opacity of the selected zones' },
  title: { label: 'Title', heard: 'Title opacity of the selected zones' },
} as const

export const REMOVE_ZONE_STRENGTHS = 'Remove the floor, frame and title opacity from the selected zones'

/** The line under the row "Opacity" while every selected zone says how strong its floor is: that row then moves no floor. */
export const OPACITY_LEAVES_FLOOR = `The floor follows the row ${ZONE_STRENGTH_ROWS.floor.label}`
