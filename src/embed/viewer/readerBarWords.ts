/**
 * The words of the bar that a reader of an embedded diagram is given: what each control shows, and what it
 * does, which is its name for a screen reader and the hint under the pointer.
 */
export const BAR_NAME = 'Diagram view'

export const BAR_WORDS = {
  flat: { shows: '2D', does: '2D view' },
  space: { shows: '3D', does: '3D view' },
  fit: { shows: 'Fit', does: 'Fit the diagram' },
  zoomOut: { shows: '−', does: 'Zoom out' },
  zoomIn: { shows: '+', does: 'Zoom in' },
} as const

/** A control of the bar, by its name in the table of words. */
export type BarControl = keyof typeof BAR_WORDS
