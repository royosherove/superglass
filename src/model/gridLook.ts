import { GRID_STYLES } from './choices'
import type { GridStyle } from './types'

/** The style that a grid is drawn in: the word that the drawing says where it is one of the list, else lines. */
export function gridStyleOf(word: unknown): GridStyle {
  return GRID_STYLES.find((style) => style === word) ?? 'lines'
}
