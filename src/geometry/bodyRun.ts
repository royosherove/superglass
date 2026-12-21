import { runInBox, sameColour } from '../art/run'
import type { Run } from '../art/run'
import type { Size3 } from '../model/types'

/**
 * The fill of a body that runs from one colour into another: how the run that a shape says lies in the body's
 * own units, and how far the top of one body may be cut for it.
 */

/** The most triangles that the top of one body is cut into where its fill runs: a top that would pass it is one colour. */
export const RUN_TOP_TRIANGLES = 1000

/** A run as a shape says it: its two ends in shares of the box of its seat, and its colours. */
export type SeatRun = Parameters<typeof runInBox>[0]

/** A run along a line in the units of a body. */
export type BodyRun = Extract<Run, { kind: 'linear' }>

/**
 * The run that a shape says, in the units of its body: the footprint centred on the origin, the share x from the
 * least x to the most, the share y from the least z (the upper side as the flat view shows the shape unturned) to
 * the most. Null where the body is one colour: every colour of the run is the same, or a side of the shape is
 * longer than a run may reach.
 */
export function bodyRun(said: SeatRun, size: Pick<Size3, 'width' | 'depth'>): BodyRun | null {
  const [first, ...rest] = said.stops
  if (!first || rest.every((stop) => sameColour(stop.color, first.color))) return null
  return runInBox(said, { x: -size.width / 2, y: -size.depth / 2, width: size.width, height: size.depth })
}
