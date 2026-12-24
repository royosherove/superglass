import { LEAVE_FULL_SCREEN, MODES } from '../../ui/modes/words'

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
  play: { shows: 'Play', does: 'Play the diagram' },
} as const

/** What the control of Play does while the diagram plays (./playOfTheBar.ts). It shows a picture, so this is its name. */
export const STOP_PLAYING = 'Stop playing'

/** The words of the button at the end of the line that says how to turn the view (./turnHint.tsx). */
export const HINT_WORDS = { close: 'Close this hint', ask: 'How to turn the diagram' } as const

/**
 * The names of the last control, which turns the whole screen and shows a picture: what a press does now. They
 * are the names of the app's own button, read from its table.
 */
export const SCREEN_WORDS = { ask: MODES.fullScreen.title, leave: LEAVE_FULL_SCREEN } as const

/**
 * The words of the layers, which the bar offers while the diagram has the whole screen (./layerTicks.tsx): what
 * the control shows and does, the foot of its list, and what a layer whose name shows nothing is called, before
 * its number from the top.
 */
export const LAYER_WORDS = { shows: 'Layers', does: 'Show or hide layers', showAll: 'Show all', unnamed: 'Layer' } as const

/**
 * The words of the saved views, which the bar offers while the diagram has the whole screen
 * (./viewsOfTheBar.tsx): what the control shows and does, and what a view whose name shows nothing is called,
 * before its number in the order of the drawing.
 */
export const VIEW_WORDS = { shows: 'Views', does: 'Go to a saved view', unnamed: 'View' } as const

/**
 * The words of "Find", which the bar offers while the diagram has the whole screen (./nameFinder.tsx): what the
 * control shows and does, what its field says while nothing is typed, and the word at the end of the row of a
 * found shape that holds a diagram.
 */
export const FIND_WORDS = {
  shows: 'Find',
  does: 'Find a shape by its name',
  field: 'Type a name',
  /** What a reader who hears the page is told when the list changes: how many shapes were found, listed or not. */
  found: (count: number): string => (count === 0 ? 'No shape found' : count === 1 ? '1 shape found' : `${count} shapes found`),
  open: 'Open',
  /** What the word Open does, with the name of its shape: the sentence of the app for the mark in the corner of a shape (`badgeHint`, src/scene/nodes/badgeLayout.ts), which the viewer does not carry. */
  opens: (name: string): string => `Open the diagram inside ${name.trim().replace(/\s+/g, ' ') || 'this shape'}`,
} as const

/** A control of the bar, by its name in the table of words. */
export type BarControl = keyof typeof BAR_WORDS
