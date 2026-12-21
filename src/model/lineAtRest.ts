import { meaningOf } from './lineMeaning'
import type { DashStyle, EdgeItem } from './types'

/**
 * How wide a connector's line is while nothing marks or lights it, in units of the drawing. THE ONE place of
 * these numbers: the stage draws by them, and a bundle leaves each of its strands a lane of that width.
 */

/** The width of a connector's own line: what it is drawn at when it is not selected. */
export function ownWidth(edge: EdgeItem): number {
  return Math.max(0.1, edge.style.width)
}

/** Width the line is drawn at for a dash style: dots are drawn as a wider line cut into discs. */
export function strokeWidth(style: DashStyle, width: number): number {
  return style === 'dotted' ? width * 1.3 : width
}

/** The two lines of a connector that means trust, with the page seen between them. */
export const PAIR_OF_LINES = {
  /** Each of the two lines, as a share of the connector's width: never thinner than `leastLine`. */
  line: 0.5,
  leastLine: 1.1,
  /** The gap between them, as a share of the connector's width: never narrower than `leastGap`. */
  gap: 0.8,
  leastGap: 2,
} as const

/** A pair of lines: how wide the whole of it is, and how much of that is the gap in its middle. */
export interface TwoLines {
  whole: number
  gap: number
}

/**
 * Whether a connector is drawn as two lines, and then how wide the pair is where its one line would be `width`
 * wide: null for one line. The word alone decides, whatever role or look the connector stores beside it.
 */
export function twoLines(edge: Pick<EdgeItem, 'means'>, width: number): TwoLines | null {
  if (meaningOf(edge) !== 'trusts') return null
  const gap = Math.max(PAIR_OF_LINES.leastGap, PAIR_OF_LINES.gap * width)
  return { whole: gap + 2 * Math.max(PAIR_OF_LINES.leastLine, PAIR_OF_LINES.line * width), gap }
}

/** The pair of a connector as the stage draws it at rest: null for one line. */
function pairAtRest(edge: EdgeItem): TwoLines | null {
  return twoLines(edge, strokeWidth(edge.style.dash, ownWidth(edge)))
}

/**
 * The room a connector takes across a bundle: the whole of its pair as the stage draws it at rest where it is
 * drawn as two lines, and the width its file stores for every other connector.
 */
export function widthInLane(edge: EdgeItem): number {
  return pairAtRest(edge)?.whole ?? edge.style.width
}

/** The page seen between the two lines of a connector at rest, which a bundle keeps clear beside it too: nothing for one line. */
export function gapInLane(edge: EdgeItem): number {
  return pairAtRest(edge)?.gap ?? 0
}
