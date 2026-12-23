import type { GridStyle } from '../../model/types'

/**
 * The styles of the grid as a person meets them, in one place: the row of the Design tab, the commands of the
 * list and the row of the canvas's right-click menu all read these.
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
