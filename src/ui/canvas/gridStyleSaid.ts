import type { GridStyle } from '../../model/types'

/**
 * The styles and the colour of the grid as a person meets them, in one place: the row of the Design tab, the
 * commands of the list, the rows of the View menu and of the canvas's right-click menu, and the panel of the
 * colour all read these.
 */

export const GRID_STYLE = 'Grid style'

/** The name of each style where it is one choice among the three. */
export const GRID_STYLE_NAMES: Record<GridStyle, string> = { lines: 'Lines', dots: 'Dots', scanlines: 'Scanlines' }

/** What each style draws, in a few plain words: the second line of its command. */
export const GRID_STYLE_DRAWS: Record<GridStyle, string> = {
  lines: 'The usual grid of crossing lines',
  dots: 'A dot where the lines would cross',
  scanlines: 'Only the lines that run from left to right',
}

/** The id of the command that draws the grid in a style. */
export const gridStyleCommand = (style: GridStyle): string => `view.gridStyle.${style}`

export const GRID_COLOUR = 'Grid colour'

/** The id of the command that opens the panel of the grid's colour. */
export const GRID_COLOUR_COMMAND = 'view.gridColour'

/** What the panel offers, in a few plain words: the second line of its command. */
export const GRID_COLOUR_OFFERS = 'Any colour, or Auto for the usual one'

/** Said while the colour of the drawing is too near the canvas colour for the stage to draw it. */
export const COLOUR_NOT_DRAWN = 'This colour is too close to the canvas colour to show, so the usual grid is drawn.'
