/** Wording of the small labels shown next to a handle. Pure, so it can be tested. */

/** A number as it reads best in a label: whole when it is whole, else one decimal. */
export function formatUnits(value: number): string {
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

export function sizeText(width: number, depth: number): string {
  return `${formatUnits(width)} × ${formatUnits(depth)}`
}

export function angleText(degrees: number): string {
  return `${formatUnits(degrees)}°`
}

export function heightText(height: number): string {
  return `Height ${formatUnits(height)}`
}

export function liftText(lift: number): string {
  return `Lift ${formatUnits(lift)}`
}

/** What the plate of a square that sets the width of a loop says after the number. */
export type LoopWidthSays = 'dragged' | 'thinnest' | 'circle' | 'plain' | 'neighbour' | 'atRest' | 'atRestShaped'

const LOOP_WIDTH_ENDS: Record<LoopWidthSays, string> = {
  dragged: '',
  thinnest: ', the thinnest',
  circle: ', a circle',
  plain: ', the plain width',
  neighbour: ', held by another loop',
  atRest: '. Drag in for thinner, out for rounder.',
  atRestShaped: '. Drag in for thinner, out for rounder. Double-click for the plain width.',
}

/**
 * The plate of a square that sets the width of a loop: the whole width of the loop as it lies, as a whole number,
 * and while the square is dragged what the loop waits at, or at rest under the pointer what the square does.
 */
export function loopWidthText(width: number, says: LoopWidthSays): string {
  return `Width ${Math.round(width)}${LOOP_WIDTH_ENDS[says]}`
}
