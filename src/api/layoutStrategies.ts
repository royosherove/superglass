/**
 * The ways a layout can arrange shapes, and the directions each takes. Data alone, with no import, so that the
 * operation, the command line, the tools and the app can all read it without the arranger.
 */

export const LAYOUT_DIRECTIONS = ['right', 'down'] as const

export type LayoutDirection = (typeof LAYOUT_DIRECTIONS)[number]

/** For each strategy: what it is for, in words that a help line and a page can quote, and the directions it takes. */
export const LAYOUT_STRATEGIES = {
  flow: { use: 'follows the connectors, each shape after the ones that lead to it', directions: LAYOUT_DIRECTIONS },
  grid: { use: 'rows and columns of equal cells in the order of the drawing, for shapes that no connector orders', directions: LAYOUT_DIRECTIONS },
} as const

export type LayoutStrategy = keyof typeof LAYOUT_STRATEGIES

export const LAYOUT_STRATEGY_NAMES = Object.keys(LAYOUT_STRATEGIES) as LayoutStrategy[]

/** The strategy of a layout that names none. */
export const DEFAULT_LAYOUT_STRATEGY: LayoutStrategy = 'flow'
