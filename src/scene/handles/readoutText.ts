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
