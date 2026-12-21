import type { NodeStyle, ShapeKind } from './types'

/** Under this opacity a floor that runs from one colour into another reads as one faint colour. */
const RUN_SEEN_FROM = 0.5

/**
 * How strongly the fill of a shape is drawn: as its opacity says, but for the floor of a zone whose fill runs from
 * one colour into another, which is never fainter than a half, so that the run is seen. The wall, the line and
 * the dashes of that zone stay as faint as the zone.
 */
export function floorOpacity(shape: { readonly kind: ShapeKind; readonly style: Pick<NodeStyle, 'opacity'> }, runs: boolean): number {
  const said = shape.style.opacity
  return shape.kind === 'zone' && runs ? Math.max(said, RUN_SEEN_FROM) : said
}
