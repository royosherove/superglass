import { LINE_COLORS } from '../../model/defaults'
import type { Color } from '../../model/types'

/**
 * The mark of the shape that a view starts at (`StandOut.start`): the outline that a selected shape wears, in
 * the one colour that a view of a threat model gives to what is open. It is the red of the palette of lines,
 * which a person gives to a flow that nothing checks. The shape keeps its own colours.
 */
function paletteRed(): Color {
  const red = LINE_COLORS.find((swatch) => swatch.id === 'red')
  if (!red) throw new Error('The palette of lines has no red')
  return red.color
}

export const START_COLOR: Color = paletteRed()
