import { BACKGROUNDS, LAYER_COLORS, LINE_COLORS, PALETTE } from '../model/defaults'
import type { Color } from '../model/types'

/**
 * Colour lookups for the samples. They go through the app's own palettes, so an example always uses colours
 * the pickers offer (a shape taken from a sample then matches one drawn by hand), and a renamed or removed
 * swatch fails in the tests rather than leaving a stray hex value behind.
 */

function lookup(list: ReadonlyArray<{ id: string; color: Color }>, id: string, what: string): Color {
  const entry = list.find((item) => item.id === id)
  if (!entry) throw new Error(`Unknown ${what} "${id}"`)
  return entry.color
}

/** A fill from the shape palette, e.g. `fill('green')`. */
export function fill(id: string): Color {
  return lookup(PALETTE, id, 'fill colour')
}

/** One of the stronger connector colours, e.g. `lineColor('blue')`. */
export function lineColor(id: string): Color {
  return lookup(LINE_COLORS, id, 'line colour')
}

/** A scene background preset, e.g. `background('paper')`. */
export function background(id: string): Color {
  return lookup(BACKGROUNDS, id, 'background preset')
}

/** `LAYER_COLORS` has no names of its own; these are what the tints look like, in its order. */
const LAYER_TINTS = ['blue', 'green', 'orange', 'pink', 'violet', 'lime'] as const

/** A layer sheet tint, e.g. `layerTint('orange')`. */
export function layerTint(name: (typeof LAYER_TINTS)[number]): Color {
  const color = LAYER_COLORS[LAYER_TINTS.indexOf(name)]
  if (!color) throw new Error(`No layer tint "${name}"`)
  return color
}
